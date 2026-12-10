begin;
-- Versioned foundation only. No scenario/policy data or allocation is seeded.
create table assessment_private.v3_editions (
 id text primary key check(length(id) between 1 and 80),
 timing jsonb not null check(timing = '{"version":"v3-135-1","global_seconds":8100,"missions":[1500,1500,1800,1500,1800]}'::jsonb)
);
create table assessment_private.v3_families (
 edition text references assessment_private.v3_editions, id text check(length(id) between 1 and 80), primary key(edition,id)
);
create table assessment_private.v3_policies (
 id text primary key check(length(id) between 1 and 80), edition text not null references assessment_private.v3_editions,
 body jsonb not null check(jsonb_typeof(body)='object'), digest text not null
);
create table assessment_private.v3_bundles (
 id text primary key check(length(id) between 1 and 80), edition text not null, family text not null,
 policy text not null references assessment_private.v3_policies, body jsonb not null, digest text not null,
 foreign key(edition,family) references assessment_private.v3_families
);
-- Allocation switches are separate from immutable registered content.
create table assessment_private.v3_availability (
 bundle text primary key references assessment_private.v3_bundles, enabled boolean not null default false, test_only boolean not null default true
);
create table assessment_private.v3_legacy_families (
 scenario_version text primary key, family text not null
);
create table assessment_private.v3_sessions (
 attempt_id uuid primary key references public.assessment_attempts,
 bundle text not null references assessment_private.v3_bundles, bundle_digest text not null,
 policy text not null references assessment_private.v3_policies, policy_digest text not null,
 runtime_version text not null default 'v3-foundation-1', evidence_version text not null default 'v3-evidence-1',
 state jsonb not null, mission integer not null default 1 check(mission between 1 and 5),
 revision bigint not null default 0, sequence bigint not null default 0,
 mission_seconds integer not null default 0 check(mission_seconds>=0),
 business_time timestamptz not null, lease_token uuid, lease_until timestamptz, accounted_at timestamptz,
 mission_closed boolean not null default false, safety_review boolean not null default false, coverage_review boolean not null default false
);
create table assessment_private.v3_evidence (
 attempt_id uuid references assessment_private.v3_sessions, sequence bigint,
 mission integer not null, actor text not null, kind text not null,
 outcome text not null check(outcome in ('accepted','rejected','presented','unavailable','corrected','missing','system')),
 target text, details jsonb not null default '{}', state_revision bigint not null,
 business_time timestamptz not null, recorded_at timestamptz not null default clock_timestamp(),
 primary key(attempt_id,sequence)
);
create table assessment_private.v3_receipts (
 attempt_id uuid references assessment_private.v3_sessions, command_id uuid,
 request jsonb not null, response jsonb not null, primary key(attempt_id,command_id)
);
create table assessment_private.v3_cutoffs (
 attempt_id uuid references assessment_private.v3_sessions, mission integer,
 sequence bigint not null, state jsonb not null, active_seconds integer not null,
 reason text not null check(reason in ('submitted','expired')), created_at timestamptz not null default clock_timestamp(), primary key(attempt_id,mission)
);
create table assessment_private.v3_approvals (
 id uuid primary key default gen_random_uuid(), attempt_id uuid not null references assessment_private.v3_sessions,
 mission integer not null, target text not null, proposal_revision integer not null default 1,
 scope jsonb not null, scope_digest text not null, authority text not null,
 status text not null check(status in ('proposed','requested','granted','rejected','invalidated','expired','executed','confirmed')),
 expires_at timestamptz, granted_sequence bigint, created_at timestamptz not null default clock_timestamp()
);
create index v3_approval_attempt on assessment_private.v3_approvals(attempt_id);
create table assessment_private.v3_diagnostics (
 attempt_id uuid primary key references assessment_private.v3_sessions,
 score numeric not null check(score between 0 and 100), evidence_through bigint not null,
 policy_digest text not null, created_at timestamptz not null default clock_timestamp()
);

create function assessment_private.v3_hash(p jsonb) returns text language sql immutable set search_path='' as $$
 select encode(sha256(convert_to(p::text,'UTF8')),'hex')
$$;
create function assessment_private.v3_immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Immutable V3 record'; end $$;
do $$ declare t text; begin
 foreach t in array array['v3_editions','v3_families','v3_policies','v3_bundles','v3_legacy_families','v3_evidence','v3_cutoffs','v3_receipts','v3_diagnostics'] loop
  execute format('create trigger immutable before update or delete on assessment_private.%I for each row execute function assessment_private.v3_immutable()',t);
 end loop;
 foreach t in array array['v3_editions','v3_families','v3_policies','v3_bundles','v3_availability','v3_legacy_families','v3_sessions','v3_evidence','v3_receipts','v3_cutoffs','v3_approvals','v3_diagnostics'] loop
  execute format('alter table assessment_private.%I enable row level security',t);
  execute format('revoke all on assessment_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- Trusted registration is generic; it never accepts a browser-provided policy.
create function public.v3_register(p jsonb) returns text language plpgsql security definer set search_path='' as $$
declare e text:=p->>'edition'; f text:=p->>'family'; pol text:=p->>'policy_id'; bid text:=p->>'bundle_id'; o jsonb; k text; h text;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>2000000 or
    exists(select 1 from jsonb_object_keys(p) x where x not in ('edition','family','policy_id','policy','bundle_id','bundle')) or
    jsonb_typeof(p->'policy') is distinct from 'object' or jsonb_typeof(p->'bundle') is distinct from 'object' then raise exception 'Invalid registration'; end if;
 if jsonb_typeof(p->'bundle'->'objects') is distinct from 'object' or jsonb_typeof(p->'bundle'->'anchors') is distinct from 'array' or jsonb_array_length(p->'bundle'->'anchors')<>5 then raise exception 'Invalid bundle'; end if;
 for o in select value from jsonb_array_elements(p->'bundle'->'anchors') loop perform (o#>>'{}')::timestamptz; end loop;
 if exists(select 1 from jsonb_array_elements_text(p->'bundle'->'anchors') with ordinality a(v,n) join jsonb_array_elements_text(p->'bundle'->'anchors') with ordinality b(v,n) on b.n=a.n+1 where b.v::timestamptz<=a.v::timestamptz) then raise exception 'Invalid chronology'; end if;
 for k,o in select * from jsonb_each(p->'bundle'->'objects') loop
  if length(k) not between 1 and 100 or jsonb_typeof(o) is distinct from 'object' or
     coalesce(o->>'kind','') not in ('record','calendar','document','task') or coalesce(o->>'visibility','') not in ('visible','metadata','private') or
     coalesce(o->>'owner','')='' or coalesce(o->>'authority','')='' or coalesce(o->>'from_mission','') !~ '^[1-5]$' or
     jsonb_typeof(o->'title') is distinct from 'string' or length(o->>'title')>200 or
     (o ? 'body' and (jsonb_typeof(o->'body')<>'string' or length(o->>'body')>10000)) then raise exception 'Invalid object contract'; end if;
 end loop;
 insert into assessment_private.v3_editions values(e,'{"version":"v3-135-1","global_seconds":8100,"missions":[1500,1500,1800,1500,1800]}') on conflict do nothing;
 insert into assessment_private.v3_families values(e,f) on conflict do nothing;
 h:=assessment_private.v3_hash(p->'policy');
 insert into assessment_private.v3_policies values(pol,e,p->'policy',h) on conflict do nothing;
 if not exists(select 1 from assessment_private.v3_policies where id=pol and edition=e and digest=h) then raise exception 'Policy version conflict'; end if;
 h:=assessment_private.v3_hash(p);
 insert into assessment_private.v3_bundles values(bid,e,f,pol,p->'bundle',h) on conflict do nothing;
 if not exists(select 1 from assessment_private.v3_bundles where id=bid and digest=h) then raise exception 'Bundle version conflict'; end if;
 insert into assessment_private.v3_availability(bundle) values(bid) on conflict do nothing;
 return h;
end $$;
create function public.v3_set_allocation(p_bundle text,p_enabled boolean,p_test_only boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 update assessment_private.v3_availability set enabled=p_enabled,test_only=p_test_only where bundle=p_bundle;
 if not found then raise exception 'Unknown bundle'; end if;
 insert into assessment_private.audit(action) values('v3_allocation_configuration');
end $$;
create function public.v3_map_legacy_family(p_version text,p_family text) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_version not like 'suite:%' and p_version not like 'mission1:%' then raise exception 'Legacy version required'; end if;
 if not exists(select 1 from assessment_private.v3_families where id=p_family) then raise exception 'Unknown family'; end if;
 insert into assessment_private.v3_legacy_families values(p_version,p_family) on conflict do nothing;
 if not exists(select 1 from assessment_private.v3_legacy_families where scenario_version=p_version and family=p_family) then raise exception 'Family mapping conflict'; end if;
end $$;

-- A single insert guard protects allocation across OLD and NEW RPCs without rewriting
-- historical rows or old handlers. Same advisory lock as both legacy runtimes.
create function assessment_private.v3_allocation_guard() returns trigger language plpgsql set search_path='' as $$
declare n integer;
begin
 perform pg_advisory_xact_lock(hashtextextended(new.candidate_id::text,0));
 if exists(select 1 from public.assessment_attempts where candidate_id=new.candidate_id and status in ('in_progress','submitted')) then raise exception 'Resume the existing assessment using its assigned runtime'; end if;
 if new.is_test then return new; end if;
 select count(*) into n from public.assessment_attempts where candidate_id=new.candidate_id and not is_test;
 if n>=2 then raise exception 'Both assessment attempts have been used'; end if;
 if new.scenario_version not like 'v3:%' and exists(select 1 from public.assessment_attempts where candidate_id=new.candidate_id and scenario_version like 'v3:%') then raise exception 'Use the versioned assessment entry point'; end if;
 if exists(select 1 from assessment_private.suite_results r join public.assessment_attempts a on a.id=r.attempt_id where a.candidate_id=new.candidate_id and not a.is_test and r.result->>'decision'='pass') then raise exception 'Passing result retained'; end if;
 new.attempt_number:=n+1;
 return new;
end $$;
create trigger versioned_attempt_allocation before insert on public.assessment_attempts for each row execute function assessment_private.v3_allocation_guard();

revoke all on all functions in schema assessment_private from public,anon,authenticated,service_role;
revoke all on function public.v3_register(jsonb),public.v3_set_allocation(text,boolean,boolean),public.v3_map_legacy_family(text,text) from public,anon,authenticated;
grant execute on function public.v3_register(jsonb),public.v3_set_allocation(text,boolean,boolean),public.v3_map_legacy_family(text,text) to service_role;
commit;
