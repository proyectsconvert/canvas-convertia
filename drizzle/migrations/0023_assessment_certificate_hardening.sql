CREATE OR REPLACE FUNCTION public.guard_course_publish()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare bad int;
begin
  if new.status is distinct from old.status and auth.uid() is not null and not public.has_permission(auth.uid(),'publish') then
    raise exception 'No tienes permiso para publicar o retirar';
  end if;
  if new.status='published' and old.status is distinct from 'published' then
    if new.pass_score<1 or new.pass_score>100 or new.max_attempts<1 or new.quiz_minutes<0 then
      raise exception 'Configuración de evaluación inválida (puntaje 1-100, intentos al menos 1, minutos no negativos)';
    end if;
    select count(*) into bad from public.quiz_questions q left join public.quiz_answer_keys k on k.question_id=q.id
     where q.course_id=new.id and (
       length(trim(q.prompt))=0 or jsonb_typeof(q.options)<>'array' or jsonb_array_length(q.options)<2
       or k.question_id is null or coalesce(array_length(k.correct,1),0)=0
       or exists(select 1 from unnest(k.correct) x where x<0 or x>=jsonb_array_length(q.options))
       or (select count(distinct x) from unnest(k.correct) x)<>array_length(k.correct,1)
       or (q.qtype<>'multiple' and array_length(k.correct,1)<>1));
    if bad>0 then raise exception 'No se puede publicar: % pregunta(s) sin enunciado, opciones o respuesta correcta válida', bad; end if;
  end if;
  new.updated_at = now();
  return new;
end $function$;

DROP POLICY IF EXISTS "qq read" ON public.quiz_questions;
CREATE POLICY "qq read" ON public.quiz_questions FOR SELECT TO authenticated
USING (public.can_modify_course(auth.uid(), course_id) OR (public.can_see_course(auth.uid(), course_id) AND EXISTS (
  SELECT 1 FROM public.courses c WHERE c.id=course_id AND (c.quiz_minutes=0 OR EXISTS (
    SELECT 1 FROM public.quiz_sessions s WHERE s.user_id=auth.uid() AND s.course_id=c.id AND now() <= s.started_at + make_interval(mins=>c.quiz_minutes))))));

ALTER TABLE public.certificates ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'vigente',
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz, ADD COLUMN IF NOT EXISTS revoked_by uuid,
  ADD COLUMN IF NOT EXISTS revoked_reason text, ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE public.certificates ADD CONSTRAINT certificates_status_chk CHECK (status IN ('vigente','revocado'));

CREATE OR REPLACE FUNCTION public.revoke_certificate(_certificate uuid, _reason text, _restore boolean DEFAULT false)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare ce record;
begin
  select * into ce from public.certificates where id=_certificate for update;
  if ce is null then raise exception 'Certificado no encontrado'; end if;
  if not public.has_permission(auth.uid(),'sign_certificates') or not public.course_scope(auth.uid(), ce.course_id) or not public.can_view_user(auth.uid(), ce.user_id) then
    raise exception 'No tienes permiso para gestionar este certificado';
  end if;
  if ce.user_id=auth.uid() then raise exception 'No puedes revocar tu propio certificado'; end if;
  if _restore then
    update public.certificates set status='vigente', revoked_at=null, revoked_by=null, revoked_reason=null where id=_certificate;
  else
    if length(trim(coalesce(_reason,'')))<5 then raise exception 'Indica el motivo de la revocación'; end if;
    update public.certificates set status='revocado', revoked_at=now(), revoked_by=auth.uid(), revoked_reason=trim(_reason) where id=_certificate;
  end if;
end $function$;
REVOKE ALL ON FUNCTION public.revoke_certificate(uuid,text,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.revoke_certificate(uuid,text,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_certificate(_code text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT jsonb_build_object('name',coalesce(ce.design_snapshot->>'name',p.full_name),'course',coalesce(ce.design_snapshot->>'course',c.title),'issued_at',ce.issued_at,'code',ce.code,'snapshot',ce.design_snapshot,
  'status', CASE WHEN ce.status='revocado' THEN 'revocado' WHEN ce.expires_at IS NOT NULL AND ce.expires_at<now() THEN 'vencido' ELSE 'vigente' END,
  'revoked_at',ce.revoked_at,'expires_at',ce.expires_at,
  'signatures',coalesce((SELECT jsonb_agg(jsonb_build_object('name',s.signer_name,'role',s.signer_role,'kind',s.kind,'signed_at',s.signed_at) ORDER BY s.signed_at) FROM public.certificate_signatures s WHERE s.certificate_id=ce.id),'[]'::jsonb),
  'participant_signed',EXISTS(SELECT 1 FROM public.certificate_signatures s WHERE s.certificate_id=ce.id AND s.kind='participante'),
  'responsible_signed',EXISTS(SELECT 1 FROM public.certificate_signatures s WHERE s.certificate_id=ce.id AND s.kind<>'participante'))
 FROM public.certificates ce JOIN public.profiles p ON p.id=ce.user_id JOIN public.courses c ON c.id=ce.course_id WHERE ce.code=upper(trim(_code))
$function$;