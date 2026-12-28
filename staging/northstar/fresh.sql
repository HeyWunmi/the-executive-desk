do $guard$
begin
 if exists(select from pg_class where relnamespace='assessment_private'::regnamespace and left(relname,3)='ns_')
 or exists(select from pg_proc where pronamespace in ('public'::regnamespace,'assessment_private'::regnamespace) and left(proname,3)='ns_')
 or exists(select from pg_trigger where tgrelid='public.assessment_attempts'::regclass and tgname='ns_exclusive')
 then raise exception 'Previous or partial installation'; end if;
end $guard$;
