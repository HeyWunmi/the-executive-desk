do $guard$
begin
 if current_user<>'postgres' or session_user<>'postgres' or current_database()<>'postgres'
 or not exists(select from pg_stat_ssl where pid=pg_backend_pid() and ssl)
 then raise exception 'Operator, TLS or database mismatch'; end if;
 if to_regprocedure('public.v3_start(text)') is null
 or to_regclass('assessment_private.pilot_grant') is null
 or not exists(select from pg_trigger where tgrelid='public.assessment_attempts'::regclass and tgname='pilot_attempt' and tgenabled='O')
 or exists(select from assessment_private.v3_availability where enabled or not test_only)
 then raise exception 'Prerequisites or availability mismatch'; end if;
end $guard$;
