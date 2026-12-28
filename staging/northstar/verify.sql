do $guard$
declare tab regclass; who text; fn regprocedure:='public.ns_step(uuid,text,text,jsonb)'::regprocedure;
begin
 foreach tab in array array['assessment_private.ns_roster'::regclass,'assessment_private.ns_run'::regclass,'assessment_private.ns_log'::regclass,'assessment_private.ns_cutover'::regclass] loop
  if not (select relrowsecurity from pg_class where oid=tab) or exists(select from pg_policy where polrelid=tab) then raise exception 'RLS mismatch'; end if;
  foreach who in array array['anon','authenticated','service_role'] loop
   if has_table_privilege(who,tab,'SELECT,UPDATE,INSERT,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(who,tab,'SELECT,INSERT,UPDATE,REFERENCES') or
    has_function_privilege(who,fn,'execute')<>(who='service_role') or
    has_function_privilege(who,'assessment_private.ns_exclusive()','execute') or
    has_function_privilege(who,'assessment_private.ns_sealed()','execute')
    then raise exception 'Grant mismatch'; end if;
  end loop;
 end loop;
 if not (select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid=fn)
 or not exists(select from pg_trigger where tgrelid='public.assessment_attempts'::regclass and tgname='ns_exclusive' and tgenabled='O')
 or not exists(select from pg_trigger where tgrelid='assessment_private.ns_log'::regclass and tgname='ns_sealed' and tgenabled='O')
 or not exists(select from assessment_private.ns_cutover where not retired)
 or exists(select from assessment_private.ns_roster) or exists(select from assessment_private.ns_log) or exists(select from assessment_private.ns_run)
 then raise exception 'Unexpected initial state'; end if;
end $guard$;
