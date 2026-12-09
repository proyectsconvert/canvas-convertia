
-- profiles email
alter table public.profiles add column if not exists email text;
update public.profiles p set email = u.email from auth.users u where u.id = p.id;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), new.email);
  insert into public.user_roles (user_id, role) values (new.id, 'asesor');
  return new;
end $$;

-- permissions matrix
create table public.role_permissions (
  role app_role not null,
  action text not null check (action in ('upload','generate','create','edit','publish','assign')),
  allowed boolean not null default false,
  primary key (role, action)
);
grant select, insert, update on public.role_permissions to authenticated;
grant all on public.role_permissions to service_role;
alter table public.role_permissions enable row level security;
insert into public.role_permissions(role, action, allowed)
select r::app_role, a, r not in ('bo','asesor')
from unnest(array['super_admin','admin','gerente','formador','supervisor','analista','docente','bo','asesor']) r,
     unnest(array['upload','generate','create','edit','publish','assign']) a;

create or replace function public.has_permission(_user_id uuid, _action text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(_user_id,'super_admin') or exists (
    select 1 from public.user_roles ur join public.role_permissions rp on rp.role = ur.role
    where ur.user_id = _user_id and rp.action = _action and rp.allowed)
$$;
create or replace function public.is_staff(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id=_user_id and role not in ('bo','asesor'))
$$;
create or replace function public.can_view_user(_viewer uuid, _target uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select _viewer = _target or public.is_org_admin(_viewer) or (public.is_staff(_viewer) and exists (
    select 1 from public.campaign_members a join public.campaign_members b on a.campaign_id = b.campaign_id
    where a.user_id = _viewer and b.user_id = _target))
$$;
create or replace function public.my_permissions()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a), '{}') from unnest(array['upload','generate','create','edit','publish','assign']) a
  where public.has_permission(auth.uid(), a)
$$;

create policy "perm read" on public.role_permissions for select to authenticated using (true);
create policy "perm super write" on public.role_permissions for update to authenticated using (public.has_role(auth.uid(),'super_admin')) with check (public.has_role(auth.uid(),'super_admin'));
create policy "perm super insert" on public.role_permissions for insert to authenticated with check (public.has_role(auth.uid(),'super_admin'));

-- visibility of people
create policy "staff profile read" on public.profiles for select to authenticated using (public.can_view_user(auth.uid(), id));
create policy "staff roles read" on public.user_roles for select to authenticated using (public.can_view_user(auth.uid(), user_id));
create policy "staff members read" on public.campaign_members for select to authenticated using (public.can_view_user(auth.uid(), user_id));

-- set access rpc
create or replace function public.set_user_access(_target uuid, _role app_role, _campaigns uuid[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_org_admin(auth.uid()) then raise exception 'No autorizado'; end if;
  if _role = 'super_admin' and not public.has_role(auth.uid(),'super_admin') then raise exception 'Solo el súper administrador asigna ese rol'; end if;
  if public.has_role(_target,'super_admin') and not public.has_role(auth.uid(),'super_admin') then raise exception 'No autorizado'; end if;
  delete from public.user_roles where user_id = _target;
  insert into public.user_roles(user_id, role) values (_target, _role);
  delete from public.campaign_members where user_id = _target;
  insert into public.campaign_members(user_id, campaign_id) select _target, unnest(_campaigns);
end $$;

-- documents
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.campaigns(id) on delete cascade,
  topic text not null default 'General',
  title text not null,
  file_path text not null,
  mime text,
  size_bytes int,
  extracted_text text not null default '',
  created_by uuid not null,
  created_at timestamptz not null default now()
);
grant select, insert, delete on public.documents to authenticated;
grant all on public.documents to service_role;
alter table public.documents enable row level security;
create policy "docs read" on public.documents for select to authenticated using (
  public.is_org_admin(auth.uid()) or (campaign_id is null) or public.can_access_campaign(auth.uid(), campaign_id));
create policy "docs insert" on public.documents for insert to authenticated with check (
  created_by = auth.uid() and public.has_permission(auth.uid(),'upload') and (campaign_id is null or public.can_access_campaign(auth.uid(), campaign_id)));
create policy "docs delete" on public.documents for delete to authenticated using (
  created_by = auth.uid() or public.is_org_admin(auth.uid()));

drop policy if exists "docs admin read" on storage.objects;
drop policy if exists "docs admin insert" on storage.objects;
drop policy if exists "docs admin delete" on storage.objects;
create policy "documents bucket read" on storage.objects for select to authenticated using (
  bucket_id = 'documents' and exists (select 1 from public.documents d where d.file_path = storage.objects.name));
create policy "documents bucket insert" on storage.objects for insert to authenticated with check (
  bucket_id = 'documents' and public.has_permission(auth.uid(),'upload'));
create policy "documents bucket delete" on storage.objects for delete to authenticated using (
  bucket_id = 'documents' and (owner = auth.uid() or public.is_org_admin(auth.uid())));

comment on table public.resources is 'DEPRECATED: replaced by documents and courses';
comment on table public.resource_assignments is 'DEPRECATED: replaced by course_assignments';

-- courses extension
alter table public.courses add column if not exists description text not null default '';
alter table public.courses add column if not exists kind text not null default 'course' check (kind in ('course','quiz','test','certification'));
alter table public.courses add column if not exists status text not null default 'draft' check (status in ('draft','published'));
alter table public.courses add column if not exists campaign_id uuid references public.campaigns(id) on delete set null;
alter table public.courses add column if not exists is_institutional boolean not null default false;
alter table public.courses add column if not exists pass_score int not null default 80 check (pass_score between 0 and 100);
alter table public.courses add column if not exists max_attempts int not null default 3 check (max_attempts between 1 and 20);
alter table public.courses add column if not exists xp int not null default 20 check (xp between 0 and 100);
alter table public.courses add column if not exists created_by uuid;
alter table public.courses add column if not exists updated_at timestamptz not null default now();
alter table public.courses alter column slug set default ('c-' || substr(md5(random()::text),1,10));
alter table public.courses alter column summary set default '';

create table public.course_assignments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  campaign_id uuid references public.campaigns(id) on delete cascade,
  role app_role,
  user_id uuid,
  due_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.is_assigned(_user_id uuid, _course_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.course_assignments a where a.course_id = _course_id and (
    a.user_id = _user_id
    or (a.role is not null and a.user_id is null and exists (select 1 from public.user_roles r where r.user_id=_user_id and r.role=a.role)
        and (a.campaign_id is null or exists (select 1 from public.campaign_members m where m.user_id=_user_id and m.campaign_id=a.campaign_id)))
    or (a.role is null and a.user_id is null and a.campaign_id is not null and exists (select 1 from public.campaign_members m where m.user_id=_user_id and m.campaign_id=a.campaign_id))
  ))
$$;
create or replace function public.can_see_course(_user_id uuid, _course_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.courses c where c.id = _course_id and (
    public.has_permission(_user_id,'edit') or public.has_permission(_user_id,'create') or c.created_by = _user_id
    or (c.status = 'published' and (c.is_institutional or public.is_assigned(_user_id, c.id)))))
$$;
create or replace function public.can_edit_course(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_permission(_user_id,'edit') or public.has_permission(_user_id,'create')
$$;

drop policy if exists "courses read" on public.courses;
grant insert, update, delete on public.courses to authenticated;
create policy "courses read" on public.courses for select to authenticated using (public.can_see_course(auth.uid(), id));
create policy "courses insert" on public.courses for insert to authenticated with check (public.has_permission(auth.uid(),'create') and created_by = auth.uid() and status = 'draft');
create policy "courses update" on public.courses for update to authenticated using (public.can_edit_course(auth.uid()));
create policy "courses delete" on public.courses for delete to authenticated using (public.can_edit_course(auth.uid()));

create or replace function public.guard_course_publish()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and not public.has_permission(auth.uid(),'publish') then
    raise exception 'No tienes permiso para publicar o retirar';
  end if;
  new.updated_at = now();
  return new;
end $$;
create trigger courses_publish_guard before update on public.courses for each row execute function public.guard_course_publish();

grant select, insert, update, delete on public.course_assignments to authenticated;
grant all on public.course_assignments to service_role;
alter table public.course_assignments enable row level security;
create policy "assign read" on public.course_assignments for select to authenticated using (public.is_staff(auth.uid()) or user_id = auth.uid() or public.is_assigned(auth.uid(), course_id));
create policy "assign insert" on public.course_assignments for insert to authenticated with check (public.has_permission(auth.uid(),'assign'));
create policy "assign update" on public.course_assignments for update to authenticated using (public.has_permission(auth.uid(),'assign'));
create policy "assign delete" on public.course_assignments for delete to authenticated using (public.has_permission(auth.uid(),'assign'));

create table public.course_modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  position int not null default 0,
  title text not null
);
create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.course_modules(id) on delete cascade,
  position int not null default 0,
  title text not null,
  content text not null default '',
  document_id uuid references public.documents(id) on delete set null,
  video_url text
);
create table public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  position int not null default 0,
  prompt text not null,
  qtype text not null default 'single' check (qtype in ('single','multiple','truefalse')),
  options jsonb not null default '[]'::jsonb
);
create table public.quiz_answer_keys (
  question_id uuid primary key references public.quiz_questions(id) on delete cascade,
  correct int[] not null default '{}',
  explanation text not null default ''
);
grant select, insert, update, delete on public.course_modules, public.lessons, public.quiz_questions, public.quiz_answer_keys to authenticated;
grant all on public.course_modules, public.lessons, public.quiz_questions, public.quiz_answer_keys to service_role;
alter table public.course_modules enable row level security;
alter table public.lessons enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_answer_keys enable row level security;

create policy "cm read" on public.course_modules for select to authenticated using (public.can_see_course(auth.uid(), course_id));
create policy "cm write" on public.course_modules for all to authenticated using (public.can_edit_course(auth.uid())) with check (public.can_edit_course(auth.uid()));
create policy "ls read" on public.lessons for select to authenticated using (exists (select 1 from public.course_modules m where m.id = module_id and public.can_see_course(auth.uid(), m.course_id)));
create policy "ls write" on public.lessons for all to authenticated using (public.can_edit_course(auth.uid())) with check (public.can_edit_course(auth.uid()));
create policy "qq read" on public.quiz_questions for select to authenticated using (public.can_see_course(auth.uid(), course_id));
create policy "qq write" on public.quiz_questions for all to authenticated using (public.can_edit_course(auth.uid())) with check (public.can_edit_course(auth.uid()));
create policy "qk editors" on public.quiz_answer_keys for all to authenticated using (public.can_edit_course(auth.uid())) with check (public.can_edit_course(auth.uid()));

create table public.lesson_progress (
  user_id uuid not null,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
grant select, insert, delete on public.lesson_progress to authenticated;
grant all on public.lesson_progress to service_role;
alter table public.lesson_progress enable row level security;
create policy "lp read" on public.lesson_progress for select to authenticated using (public.can_view_user(auth.uid(), user_id));
create policy "lp insert" on public.lesson_progress for insert to authenticated with check (user_id = auth.uid());
create policy "lp delete" on public.lesson_progress for delete to authenticated using (user_id = auth.uid());

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  course_id uuid not null references public.courses(id) on delete cascade,
  score int not null,
  passed boolean not null,
  created_at timestamptz not null default now()
);
grant select on public.quiz_attempts to authenticated;
grant all on public.quiz_attempts to service_role;
alter table public.quiz_attempts enable row level security;
create policy "qa read" on public.quiz_attempts for select to authenticated using (public.can_view_user(auth.uid(), user_id));

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  course_id uuid not null references public.courses(id) on delete cascade,
  code text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text),1,10)),
  issued_at timestamptz not null default now(),
  unique (user_id, course_id)
);
grant select on public.certificates to authenticated;
grant all on public.certificates to service_role;
alter table public.certificates enable row level security;
create policy "cert read" on public.certificates for select to authenticated using (public.can_view_user(auth.uid(), user_id));

create or replace function public.submit_quiz(_course_id uuid, _answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c record; total int; good int := 0; q record; picked int[]; used int; sc int; ok boolean; res jsonb := '[]'::jsonb; cert text;
begin
  select * into c from public.courses where id = _course_id;
  if c is null or c.status <> 'published' or not public.can_see_course(auth.uid(), _course_id) then raise exception 'Curso no disponible'; end if;
  select count(*) into used from public.quiz_attempts where user_id = auth.uid() and course_id = _course_id;
  if used >= c.max_attempts then raise exception 'Ya usaste todos los intentos permitidos'; end if;
  select count(*) into total from public.quiz_questions where course_id = _course_id;
  if total = 0 then raise exception 'Este curso no tiene preguntas'; end if;
  for q in select qq.id, k.correct, k.explanation from public.quiz_questions qq left join public.quiz_answer_keys k on k.question_id = qq.id where qq.course_id = _course_id loop
    select coalesce(array_agg(x::int order by x::int), '{}') into picked from jsonb_array_elements_text(coalesce(_answers->(q.id::text), '[]'::jsonb)) x;
    ok := picked = (select coalesce(array_agg(y order by y), '{}') from unnest(coalesce(q.correct,'{}')) y);
    if ok then good := good + 1; end if;
    res := res || jsonb_build_object('question_id', q.id, 'correct', ok, 'answer', to_jsonb(q.correct), 'explanation', q.explanation);
  end loop;
  sc := round(good * 100.0 / total);
  insert into public.quiz_attempts(user_id, course_id, score, passed) values (auth.uid(), _course_id, sc, sc >= c.pass_score);
  if sc >= c.pass_score then
    insert into public.learning_events(user_id, activity_key, points) values (auth.uid(), 'course:' || _course_id, c.xp) on conflict do nothing;
    insert into public.certificates(user_id, course_id) values (auth.uid(), _course_id) on conflict (user_id, course_id) do nothing;
    select code into cert from public.certificates where user_id = auth.uid() and course_id = _course_id;
  end if;
  return jsonb_build_object('score', sc, 'passed', sc >= c.pass_score, 'results', res, 'certificate', cert, 'attempts_left', c.max_attempts - used - 1);
end $$;

create or replace function public.verify_certificate(_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', p.full_name, 'course', c.title, 'issued_at', ce.issued_at)
  from public.certificates ce join public.profiles p on p.id = ce.user_id join public.courses c on c.id = ce.course_id
  where ce.code = upper(trim(_code))
$$;
grant execute on function public.verify_certificate(text) to anon, authenticated;
