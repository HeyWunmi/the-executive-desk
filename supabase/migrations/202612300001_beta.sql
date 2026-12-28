-- Separate beta storage. No historical runs, grants, or cutover flags are updated.
-- The verified account is the unique key. Starting uses the entitlement, viewing does not.
create table assessment_private.beta_gate (
 singleton boolean primary key check(singleton), enabled boolean not null default false
);
insert into assessment_private.beta_gate(singleton) values(true);
create table assessment_private.beta_limits(
 bucket text primary key, period bigint not null, hits int not null);
alter table assessment_private.beta_gate enable row level security;
alter table assessment_private.beta_limits enable row level security;
revoke all on assessment_private.beta_gate,assessment_private.beta_limits from public,anon,authenticated,service_role;

-- Only the trusted edge supplies a hashed network or account key.
create function public.beta_limit(p_scope text,p_key text) returns boolean
language plpgsql security definer set search_path='' as $$
declare quota int; n int; window_id bigint;
begin
 if not exists(select from assessment_private.beta_gate where enabled) then return null; end if;
 if p_key is null or p_key !~ '^[0-9a-f]{64}$' then return false; end if;
 quota:=case p_scope when 'signup' then 5 when 'network' then 600 when 'actor' then 180 else 0 end;
 if quota=0 then return false; end if;
 window_id:=floor(extract(epoch from clock_timestamp())/case when p_scope='signup' then 900 else 60 end);
 insert into assessment_private.beta_limits as b values(p_scope||p_key,window_id,1)
 on conflict(bucket) do update set period=excluded.period,
 hits=case when b.period=excluded.period then least(b.hits+1,quota+1) else 1 end returning hits into n;
 return n<=quota;
end $$;
revoke all on function public.beta_limit(text,text) from public,anon,authenticated;
grant execute on function public.beta_limit(text,text) to service_role;

create table assessment_private.beta_run(
 actor uuid primary key references auth.users(id),
 edition text not null default 'northstar-beta-110-v1' check(edition='northstar-beta-110-v1'),
 digest text not null check(digest ~ '^[a-f0-9]{64}$'),
 revision integer not null default 0,
 mission integer not null default 1 check(mission between 1 and 5),
 phase text not null default 'ready' check(phase in ('ready','active','paused','finished')),
 remaining interval not null default interval '20 minutes',
 deadline timestamptz, draft jsonb, check((phase='active')=(deadline is not null)));
create table assessment_private.beta_log(
 actor uuid references assessment_private.beta_run, revision integer, request uuid not null,
 mission integer not null, operation text not null, evidence jsonb not null, review jsonb,
 recorded timestamptz not null default clock_timestamp(),
 primary key(actor,revision), unique(actor,request));
create unique index beta_cut on assessment_private.beta_log(actor,mission) where review is not null;
alter table assessment_private.beta_run enable row level security;
alter table assessment_private.beta_log enable row level security;
revoke all on assessment_private.beta_run,assessment_private.beta_log from public,anon,authenticated,service_role;
create trigger beta_sealed before update or delete on assessment_private.beta_log for each row execute function assessment_private.ns_sealed();

create function public.beta_step(p_actor uuid,p_digest text,p_op text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 r assessment_private.beta_run; t timestamptz; id uuid; n int; history jsonb; reviews jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text,110));
 if not exists(select from assessment_private.beta_gate where enabled for share)
 or not exists(select from auth.users u where u.id=p_actor and email_confirmed_at is not null and nullif(trim(email),'') is not null
 and deleted_at is null and (banned_until is null or banned_until<=clock_timestamp()) and is_anonymous is false)
 then raise exception 'Verified beta account required'; end if;
 select * into r from assessment_private.beta_run where actor=p_actor for update;
 if not found then
   if p_op='load' then return jsonb_build_object('phase','ready','mission',1,'revision',0,'seconds',1200,'history','[]'::jsonb,'reviews','[]'::jsonb); end if;
   if p_op<>'start' then raise exception 'Start required'; end if;
   insert into assessment_private.beta_run(actor,digest) values(p_actor,p_digest) returning * into r;
 end if;
 if r.digest is distinct from p_digest then raise exception 'Edition mismatch'; end if;
 t:=clock_timestamp();
 id:=(p_data->>'request')::uuid;
 if p_op<>'load' and not exists(select from assessment_private.beta_log where actor=p_actor and request=id) then
   if r.phase='finished' or r.revision is distinct from (p_data->>'revision')::int or r.mission is distinct from (p_data->>'mission')::int or octet_length(p_data::text)>524288 then raise exception 'Stale or invalid'; end if;
   n:=r.mission;
   if jsonb_typeof(p_data->'events') is distinct from 'array' or
      (p_data->'events' @> '[{"type":"incoming"}]' and (n<>1 or r.deadline>t+interval '19 minutes')) then
     raise exception 'Invalid evidence time';
   end if;
   if p_op='start' and r.phase in ('ready','paused') then
     r.phase:='active'; r.deadline:=t+r.remaining;
   elsif r.phase='active' and ((r.deadline<=t)=(p_op='expire')) then
     if p_op='pause' then r.phase:='paused'; r.remaining:=r.deadline-t; r.deadline:=null;
     elsif p_op in ('submit','expire') then
       if jsonb_typeof(p_data->'review') is distinct from 'object' then raise exception 'Missing review'; end if;
       r.phase:=case when n=5 then 'finished' else 'ready' end;
       r.mission:=least(n+1,5); r.deadline:=null;
       r.remaining:=make_interval(mins=>(array[20,20,25,20,25])[r.mission]);
     elsif p_op<>'save' then raise exception 'Invalid operation'; end if;
   else raise exception 'Clock closed'; end if;
   insert into assessment_private.beta_log(actor,revision,request,mission,operation,evidence,review)
    values(p_actor,r.revision+1,id,n,p_op,p_data->'events',case when p_op in ('expire','submit') then p_data->'review' end);
   update assessment_private.beta_run set revision=revision+1,phase=r.phase,mission=r.mission,remaining=r.remaining,deadline=r.deadline,draft=p_data->'draft'
    where actor=p_actor returning * into r;
 end if;
 select coalesce(jsonb_agg(e.value order by l.revision,e.ord),'[]') into history
 from assessment_private.beta_log l cross join lateral jsonb_array_elements(l.evidence) with ordinality e(value,ord)
 where l.actor=p_actor and l.mission=r.mission;
 select coalesce(jsonb_agg(review order by mission),'[]') into reviews from assessment_private.beta_log where actor=p_actor and review is not null;
 return jsonb_build_object('revision',r.revision,'mission',r.mission,'phase',r.phase,'draft',r.draft,
 'seconds',greatest(0,ceil(extract(epoch from coalesce(r.deadline-clock_timestamp(),r.remaining)))),
 'history',history,'reviews',reviews,'duplicate',exists(select from assessment_private.beta_log where actor=p_actor and request=id));
end $$;
revoke all on function public.beta_step(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.beta_step(uuid,text,text,jsonb) to service_role;
