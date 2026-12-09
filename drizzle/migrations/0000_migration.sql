
create type public.app_role as enum ('super_admin','admin','gerente','formador','supervisor','analista','docente','bo','asesor');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  country_code text,
  created_at timestamptz not null default now()
);
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "own profile read" on public.profiles for select to authenticated using (auth.uid() = id);
create policy "own profile update" on public.profiles for update to authenticated using (auth.uid() = id);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
create or replace function public.is_org_admin(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role in ('super_admin','admin','gerente'))
$$;
create policy "own roles read" on public.user_roles for select to authenticated using (auth.uid() = user_id or public.has_role(auth.uid(),'super_admin'));

create table public.countries (
  code text primary key,
  name text not null,
  sort int not null default 0
);
grant select on public.countries to authenticated;
grant all on public.countries to service_role;
alter table public.countries enable row level security;
create policy "countries read" on public.countries for select to authenticated using (true);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  country_code text not null references public.countries(code),
  mark text not null,
  mark_bg text not null default '#e4eee9',
  mark_fg text not null default '#126d68',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.campaign_members (
  user_id uuid not null,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, campaign_id)
);
create or replace function public.can_access_campaign(_user_id uuid, _campaign_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_org_admin(_user_id) or exists (select 1 from public.campaign_members where user_id=_user_id and campaign_id=_campaign_id)
$$;
grant select on public.campaigns to authenticated;
grant all on public.campaigns to service_role;
alter table public.campaigns enable row level security;
create policy "campaigns read scoped" on public.campaigns for select to authenticated using (public.can_access_campaign(auth.uid(), id));
create policy "campaigns admin write" on public.campaigns for all to authenticated using (public.has_role(auth.uid(),'super_admin')) with check (public.has_role(auth.uid(),'super_admin'));
grant insert, update, delete on public.campaigns to authenticated;

grant select, insert, delete on public.campaign_members to authenticated;
grant all on public.campaign_members to service_role;
alter table public.campaign_members enable row level security;
create policy "members read" on public.campaign_members for select to authenticated using (user_id = auth.uid() or public.is_org_admin(auth.uid()));
create policy "members admin write" on public.campaign_members for insert to authenticated with check (public.is_org_admin(auth.uid()));
create policy "members admin delete" on public.campaign_members for delete to authenticated using (public.is_org_admin(auth.uid()));

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  summary text not null,
  tone text not null default 'mint',
  sort int not null default 0
);
grant select on public.courses to authenticated;
grant all on public.courses to service_role;
alter table public.courses enable row level security;
create policy "courses read" on public.courses for select to authenticated using (true);

create table public.campaign_modules (
  id serial primary key,
  position int not null unique,
  title text not null,
  description text not null
);
grant select on public.campaign_modules to authenticated;
grant all on public.campaign_modules to service_role;
alter table public.campaign_modules enable row level security;
create policy "modules read" on public.campaign_modules for select to authenticated using (true);

create table public.learning_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  activity_key text not null,
  points int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, activity_key)
);
grant select, insert on public.learning_events to authenticated;
grant all on public.learning_events to service_role;
alter table public.learning_events enable row level security;
create policy "events own read" on public.learning_events for select to authenticated using (user_id = auth.uid());
create policy "events own insert" on public.learning_events for insert to authenticated with check (user_id = auth.uid() and points between 0 and 100);

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  title text not null,
  body text not null default '',
  file_path text,
  status text not null default 'draft' check (status in ('draft','published')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.resource_assignments (
  resource_id uuid not null references public.resources(id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (resource_id, user_id)
);
grant select, insert, update, delete on public.resources to authenticated;
grant all on public.resources to service_role;
alter table public.resources enable row level security;
create policy "resources read" on public.resources for select to authenticated using (
  public.is_org_admin(auth.uid()) or created_by = auth.uid()
  or (status='published' and public.can_access_campaign(auth.uid(), campaign_id)
      and exists (select 1 from public.resource_assignments a where a.resource_id = id and a.user_id = auth.uid())));
create policy "resources write" on public.resources for insert to authenticated with check (created_by = auth.uid() and public.is_org_admin(auth.uid()));
create policy "resources update" on public.resources for update to authenticated using (public.is_org_admin(auth.uid()));
create policy "resources delete" on public.resources for delete to authenticated using (public.is_org_admin(auth.uid()));

grant select, insert, delete on public.resource_assignments to authenticated;
grant all on public.resource_assignments to service_role;
alter table public.resource_assignments enable row level security;
create policy "assign read" on public.resource_assignments for select to authenticated using (user_id = auth.uid() or public.is_org_admin(auth.uid()));
create policy "assign write" on public.resource_assignments for insert to authenticated with check (public.is_org_admin(auth.uid()));
create policy "assign delete" on public.resource_assignments for delete to authenticated using (public.is_org_admin(auth.uid()));

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)));
  insert into public.user_roles (user_id, role) values (new.id, 'asesor');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- storage policies for private bucket 'documents'
create policy "docs admin read" on storage.objects for select to authenticated using (bucket_id='documents' and public.is_org_admin(auth.uid()));
create policy "docs admin insert" on storage.objects for insert to authenticated with check (bucket_id='documents' and public.is_org_admin(auth.uid()));
create policy "docs admin delete" on storage.objects for delete to authenticated using (bucket_id='documents' and public.is_org_admin(auth.uid()));

insert into public.countries(code,name,sort) values ('CO','Colombia',1),('PE','Perú',2),('CL','Chile',3),('CR','Costa Rica',4);
insert into public.campaigns(slug,name,country_code,mark,mark_bg,mark_fg) values
('directv-co','DIRECTV Colombia','CO','DTV','#e6f3fb','#1b8fd2'),
('wom-co','WOM Colombia','CO','WOM','#3c1053','#ffffff'),
('tigo','Tigo','CO','tigo','#00377b','#ffffff'),
('etb','ETB','CO','etb','#e6f5fb','#0a96d0'),
('movistar-pe','Movistar Perú','PE','movi','#e6f4fb','#019df4'),
('win-pe','Win Perú','PE','win','#fff1e6','#f26b0f'),
('wow-pe','Wow Perú','PE','wow','#5a2a8a','#ffffff'),
('directv-pe','DIRECTV Perú','PE','DTV','#e6f3fb','#1b8fd2'),
('claro-pe','Claro Perú','PE','claro','#e3262c','#ffffff'),
('zaaz','ZAAZ','PE','ZAAZ','#143e3b','#b5ecc5'),
('wom-cl','WOM Chile','CL','WOM','#3c1053','#ffffff'),
('mundo-cl','Mundo Chile','CL','mundo','#e6f7f6','#0a9a95'),
('claro-cr','Claro Costa Rica','CR','claro','#e3262c','#ffffff');
insert into public.courses(slug,title,summary,tone,sort) values
('bienvenidos','Bienvenidos a Convertia','Cultura, valores y nuestra forma de trabajar.','mint',1),
('seguridad','Seguridad de la Información','Protección de datos y buenas prácticas RGPD.','sky',2),
('etica','Código de Ética','Decisiones responsables en cada interacción.','sand',3);
insert into public.campaign_modules(position,title,description) values
(1,'Capacitación inicial','Todo lo que necesitas para empezar en la operación.'),
(2,'Formación continua','Refuerzos breves para seguir mejorando.'),
(3,'Actualización de oferta del mes','Planes, precios y novedades vigentes.'),
(4,'Encuestas del mes','Tu opinión ayuda a mejorar la experiencia.'),
(5,'Certificaciones del mes','Demuestra lo aprendido y obtén tu certificado.'),
(6,'Registro histórico','Consulta tus logros y actividades anteriores.'),
(7,'Declaración jurada y firma','Confirma la lectura de políticas obligatorias.');
