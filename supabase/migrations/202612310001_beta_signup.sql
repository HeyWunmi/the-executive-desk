-- Registration has its own abuse quota. Assessment eligibility stays in beta_step.
do $guard$
declare fn regprocedure:='public.beta_limit(text,text)'::regprocedure;
begin
 if not exists(select from assessment_private.beta_gate where singleton and not enabled)
 then raise exception 'Expected closed beta gate'; end if;
 if not exists(select from pg_proc where oid=fn and prosecdef and proconfig @> array['search_path=""']
 and encode(sha256(convert_to(replace(prosrc,E'\r\n',E'\n'),'UTF8')),'hex')='17b67ac82d175c656bef83ce83730db67b365e654cf78012701e86695eee734a')
 or has_function_privilege('anon',fn,'execute') or has_function_privilege('authenticated',fn,'execute')
 or not has_function_privilege('service_role',fn,'execute')
 then raise exception 'Rate limiter version or grants differ. Stop.'; end if;
end $guard$;
create or replace function public.beta_limit(p_scope text,p_key text) returns boolean
language plpgsql security definer set search_path='' as $$
declare quota int; n int; window_id bigint;
begin
 if not exists(select from assessment_private.beta_gate where singleton and (enabled or p_scope='signup')) then return null; end if;
 if p_key is null or p_key !~ '^[0-9a-f]{64}$' then return false; end if;
 quota:=case p_scope when 'signup' then 5 when 'network' then 600 when 'actor' then 180 else 0 end;
 if quota=0 then return false; end if;
 window_id:=floor(extract(epoch from clock_timestamp())/case when p_scope='signup' then 900 else 60 end);
 insert into assessment_private.beta_limits as b values(p_scope||p_key,window_id,1)
 on conflict(bucket) do update set period=excluded.period,
 hits=case when b.period=excluded.period then least(b.hits+1,quota+1) else 1 end returning hits into n;
 return n<=quota;
end $$;
do $guard$
declare fn regprocedure:='public.beta_limit(text,text)'::regprocedure;
begin
 if not exists(select from assessment_private.beta_gate where singleton and not enabled)
 then raise exception 'Expected closed beta gate'; end if;
 if not exists(select from pg_proc where oid=fn and prosecdef and proconfig @> array['search_path=""']
 and encode(sha256(convert_to(replace(prosrc,E'\r\n',E'\n'),'UTF8')),'hex')='d32c2126b0acf480b3d99eb13eb277933c98ef0bbc01fad4dba2b2674eb31592')
 or has_function_privilege('anon',fn,'execute') or has_function_privilege('authenticated',fn,'execute')
 or not has_function_privilege('service_role',fn,'execute')
 then raise exception 'Rate limiter version or grants differ. Stop.'; end if;
end $guard$;
