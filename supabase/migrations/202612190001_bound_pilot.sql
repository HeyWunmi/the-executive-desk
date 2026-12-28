begin;
-- A permanent two-slot ledger. Consumption and revocation are append-only facts.
create table assessment_private.pilot_grant (
 candidate uuid primary key references auth.users(id),
 family text unique not null check (family in ('summit','willow')),
 edition text not null check (edition='executive-desk-v3-pilot'),
 bundle text unique not null references assessment_private.v3_bundles(id),
 digest text not null, policy_digest text not null,
 authorization_id uuid not null, issued_at timestamptz not null default clock_timestamp(),
 issued_by name not null default session_user, expires_at timestamptz not null,
 check(bundle=family||'-v3-workplace-5' and expires_at>issued_at)
);
create table assessment_private.pilot_event (
 id uuid primary key default gen_random_uuid(), candidate uuid not null,
 happened_at timestamptz not null default clock_timestamp(),
 actor text not null, kind text not null check(kind in ('issued','rejected','consumed','revoked')),
 reason text not null, attempt uuid unique references assessment_private.v3_sessions(attempt_id),
 check((kind='consumed')=(attempt is not null))
);
create unique index pilot_once on assessment_private.pilot_event(candidate,kind) where kind<>'rejected';
alter table assessment_private.pilot_grant enable row level security;
alter table assessment_private.pilot_event enable row level security;
revoke all on assessment_private.pilot_grant, assessment_private.pilot_event from public,anon,authenticated,service_role;
create function assessment_private.pilot_immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Immutable pilot record'; end $$;
create trigger immutable_grant before update or delete or truncate on assessment_private.pilot_grant
 for each statement execute function assessment_private.pilot_immutable();
create trigger immutable_event before update or delete or truncate on assessment_private.pilot_event
 for each statement execute function assessment_private.pilot_immutable();

-- While the pair exists, the general switch must stay closed even to the admin RPC.
create function assessment_private.pilot_keep_closed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.bundle in ('summit-v3-workplace-5','willow-v3-workplace-5')
   and (new.enabled or not new.test_only) and exists(select from assessment_private.pilot_grant)
 then raise exception 'Pilot availability must remain closed'; end if;
 return new;
end $$;
revoke all on function assessment_private.pilot_keep_closed() from public,anon,authenticated,service_role;
create trigger pilot_closed before insert or update on assessment_private.v3_availability
 for each row execute function assessment_private.pilot_keep_closed();

-- Private database owner only. Pins are provided by the private approved manifest.
create function assessment_private.pilot_issue(target text, approval uuid, summit uuid, willow uuid,
 deadline timestamptz, pins jsonb) returns boolean language plpgsql security invoker set search_path='' as $$
declare
 slot record;
begin
 if current_user<>'postgres' or session_user<>'postgres' or target is distinct from 'rmrxjlmwjtlxaqvdsdjb'
 then raise exception 'Staging owner required'; end if;
 if summit is null or willow is null or approval is null then raise exception 'Incomplete authorization_id'; end if;
 perform pg_advisory_xact_lock(hashtextextended(least(summit,willow)::text,0));
 perform pg_advisory_xact_lock(hashtextextended(greatest(summit,willow)::text,0));
 lock table assessment_private.pilot_grant in exclusive mode;
 lock table assessment_private.v3_availability in share mode;
 for slot in select * from (values(summit,'summit'),(willow,'willow')) s(uid,fam) loop
  if summit=willow or deadline is null or not isfinite(deadline) or deadline<=clock_timestamp()
   or exists(select from assessment_private.pilot_grant)
   or exists(select from public.assessment_attempts where candidate_id=slot.uid)
   or exists(select from assessment_private.v3_availability where bundle in ('summit-v3-workplace-5','willow-v3-workplace-5') and (enabled or not test_only))
   or not exists(select from assessment_private.operators where user_id=slot.uid and tester and not administrator)
   or not exists(select from assessment_private.v3_bundles b
     join assessment_private.v3_availability av on av.bundle=b.id
     join assessment_private.v3_policies p on p.id=b.policy and p.edition=b.edition
     where b.id=slot.fam||'-v3-workplace-5' and b.family=slot.fam and b.edition='executive-desk-v3-pilot'
       and b.digest=pins->slot.fam->>'bundle' and p.digest=pins->slot.fam->>'policy')
  then
   insert into assessment_private.pilot_event(candidate,actor,kind,reason)
   values(slot.uid,session_user,'rejected','issuance precondition');
   return false;
  end if;
 end loop;
 insert into assessment_private.pilot_grant(candidate,family,edition,bundle,digest,policy_digest,authorization_id,expires_at)
 select case b.family when 'summit' then summit else willow end,b.family,b.edition,b.id,b.digest,p.digest,approval,deadline
 from assessment_private.v3_bundles b join assessment_private.v3_policies p on p.id=b.policy
 where b.id in ('summit-v3-workplace-5','willow-v3-workplace-5');
 insert into assessment_private.pilot_event(candidate,actor,kind,reason)
 select candidate,session_user,'issued',approval::text from assessment_private.pilot_grant;
 return true;
end $$;

create function assessment_private.pilot_revoke(target text, uid uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 if current_user<>'postgres' or session_user<>'postgres' or target is distinct from 'rmrxjlmwjtlxaqvdsdjb'
 then raise exception 'Staging owner required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 insert into assessment_private.pilot_event(candidate,actor,kind,reason)
 select candidate,session_user,'revoked','close new allocation' from assessment_private.pilot_grant
 where candidate=uid on conflict do nothing;
 return found;
end $$;

-- Block legacy starts even if an approved user follows an old dashboard link.
create function assessment_private.pilot_attempt_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.candidate_id::text,0));
 if exists(select from assessment_private.pilot_grant g where g.candidate=new.candidate_id
   and (new.is_test is not true or new.scenario_version is distinct from 'v3:'||g.bundle
     or exists(select from assessment_private.pilot_event where candidate=g.candidate and kind in ('consumed','revoked'))))
 then raise exception 'Pilot assignment required'; end if;
 return new;
end $$;
create trigger pilot_attempt before insert on public.assessment_attempts
 for each row execute function assessment_private.pilot_attempt_guard();

alter function public.v3_start(text) rename to v3_before_pilot_start;
revoke all on function public.v3_before_pilot_start(text),
 assessment_private.pilot_attempt_guard(),assessment_private.pilot_immutable(),
 assessment_private.pilot_issue(text,uuid,uuid,uuid,timestamptz,jsonb),
 assessment_private.pilot_revoke(text,uuid) from public,anon,authenticated,service_role;

create function public.v3_start(p_edition text) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid();
 g assessment_private.pilot_grant;
 b assessment_private.v3_bundles;
 aid uuid;
 denial text;
begin
 if uid is null then raise exception 'Authentication required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select * into g from assessment_private.pilot_grant where candidate=uid;
 if not found then
  if p_edition='executive-desk-v3-pilot' and exists(select from assessment_private.pilot_grant)
    and not exists(select from assessment_private.v3_bundles x join assessment_private.v3_availability av
     on av.bundle=x.id where x.edition=p_edition and av.enabled)
    and not exists(select from public.assessment_attempts where candidate_id=uid and status in ('in_progress','submitted'))
  then denial:='unassigned';
  else return public.v3_before_pilot_start(p_edition); end if;
 elsif p_edition is distinct from g.edition then denial:='edition';
 elsif exists(select from assessment_private.pilot_event where candidate=uid and kind='consumed') then
  if exists(select from assessment_private.pilot_event e join public.assessment_attempts a on a.id=e.attempt
   where e.candidate=uid and a.candidate_id=uid and a.status in ('in_progress','submitted'))
  then return public.v3_before_pilot_start(p_edition); end if;
  denial:='spent';
 elsif exists(select from assessment_private.pilot_event where candidate=uid and kind='revoked') then denial:='revoked';
 elsif exists(select from public.assessment_attempts where candidate_id=uid) then denial:='history';
 else
  select x.* into b from assessment_private.v3_bundles x
   join assessment_private.v3_policies p on p.id=x.policy
   join assessment_private.v3_availability av on av.bundle=x.id
   join assessment_private.operators o on o.user_id=uid
   where x.id=g.bundle and x.family=g.family and x.edition=g.edition and x.digest=g.digest
    and p.digest=g.policy_digest and not av.enabled and av.test_only and o.tester and not o.administrator
   for share of av,o;
  if not found then denial:='ineligible';
  elsif clock_timestamp()>=g.expires_at then denial:='expired';
  end if;
 end if;
 -- Raise would roll back the rejection record. Return a generic failure instead.
 if denial is not null then
  insert into assessment_private.pilot_event(candidate,actor,kind,reason) values(uid,uid::text,'rejected',denial);
  perform set_config('response.status','403',true);
  return jsonb_build_object('error','allocation_unavailable');
 end if;
 insert into public.assessment_attempts(candidate_id,scenario_version,status,started_at,is_test,timing_policy)
 select uid,'v3:'||b.id,'in_progress',clock_timestamp(),true,timing
 from assessment_private.v3_editions where id=g.edition returning id into aid;
 insert into assessment_private.v3_sessions(attempt_id,bundle,bundle_digest,policy,policy_digest,state,business_time)
 values(aid,b.id,b.digest,b.policy,g.policy_digest,jsonb_build_object('objects',b.body->'objects'),(b.body->'anchors'->>0)::timestamptz);
 perform assessment_private.v3_log(aid,'attempt_started','system',null,'{}','server');
 perform assessment_private.v3_present(aid);
 insert into assessment_private.pilot_event(candidate,actor,kind,reason,attempt)
 values(uid,uid::text,'consumed',g.authorization_id::text,aid);
 return public.v3_before_pilot_start(p_edition);
end $$;
revoke all on function public.v3_start(text) from public,anon,service_role;
grant execute on function public.v3_start(text) to authenticated;
commit;
