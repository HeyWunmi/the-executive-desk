-- One invited run per fresh identity. No public allocation or family fallback.
-- Standalone opt-in retirement gate. Activate only after replacement validation.
create table assessment_private.ns_cutover(
 singleton boolean primary key check(singleton),retired boolean not null default false);
alter table assessment_private.ns_cutover enable row level security;
revoke all on assessment_private.ns_cutover from public,anon,authenticated,service_role;
insert into assessment_private.ns_cutover(singleton) values(true);
create table assessment_private.ns_roster(
 actor uuid primary key references auth.users(id), expires_at timestamptz not null,
 enabled boolean not null default false);
create table assessment_private.ns_run(
 actor uuid primary key references assessment_private.ns_roster,
 edition text not null default 'northstar-110-v1' check(edition='northstar-110-v1'),
 digest text not null check(digest ~ '^[a-f0-9]{64}$'),
 revision integer not null default 0,
 mission integer not null default 1 check(mission between 1 and 5),
 phase text not null default 'ready' check(phase in ('ready','active','paused','finished')),
 remaining interval not null default interval '20 minutes',
 deadline timestamptz, draft jsonb, check((phase='active')=(deadline is not null)));
create table assessment_private.ns_log(
 actor uuid references assessment_private.ns_run, revision integer, request uuid not null,
 mission integer not null, operation text not null, evidence jsonb not null, review jsonb,
 recorded timestamptz not null default clock_timestamp(),
 primary key(actor,revision), unique(actor,request));
create unique index ns_cut on assessment_private.ns_log(actor,mission) where review is not null;
alter table assessment_private.ns_roster enable row level security;
alter table assessment_private.ns_run enable row level security;
alter table assessment_private.ns_log enable row level security;
revoke all on assessment_private.ns_roster,assessment_private.ns_run,assessment_private.ns_log from public,anon,authenticated,service_role;

create function assessment_private.ns_exclusive() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.candidate_id::text,110));
 if (select retired from assessment_private.ns_cutover where singleton for share) or exists(select from assessment_private.ns_roster where actor=new.candidate_id) then raise exception 'Use the assigned edition'; end if;
 return new;
end $$;
revoke all on function assessment_private.ns_exclusive() from public,anon,authenticated,service_role;
create trigger ns_exclusive before insert on public.assessment_attempts for each row execute function assessment_private.ns_exclusive();

create function assessment_private.ns_sealed() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Sealed evidence'; end $$;
revoke all on function assessment_private.ns_sealed() from public,anon,authenticated,service_role;
create trigger ns_sealed before update or delete on assessment_private.ns_log for each row execute function assessment_private.ns_sealed();

create function public.ns_step(p_actor uuid,p_digest text,p_op text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 r assessment_private.ns_run; t timestamptz; id uuid; n int; history jsonb; reviews jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text,110));
 if not exists(select from assessment_private.ns_roster where actor=p_actor and enabled and expires_at>clock_timestamp() for share)
 or exists(select from public.assessment_attempts where candidate_id=p_actor)
 or exists(select from assessment_private.pilot_grant where candidate=p_actor)
 then raise exception 'Not eligible'; end if;
 select * into r from assessment_private.ns_run where actor=p_actor for update;
 if not found then
   if p_op='load' then return jsonb_build_object('phase','ready','mission',1,'revision',0,'seconds',1200,'history','[]'::jsonb,'reviews','[]'::jsonb); end if;
   if p_op<>'start' then raise exception 'Start required'; end if;
   insert into assessment_private.ns_run(actor,digest) values(p_actor,p_digest) returning * into r;
 end if;
 if r.digest is distinct from p_digest then raise exception 'Edition mismatch'; end if;
 t:=clock_timestamp();
 id:=(p_data->>'request')::uuid;
 if p_op<>'load' and not exists(select from assessment_private.ns_log where actor=p_actor and request=id) then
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
   insert into assessment_private.ns_log(actor,revision,request,mission,operation,evidence,review)
    values(p_actor,r.revision+1,id,n,p_op,p_data->'events',case when p_op in ('expire','submit') then p_data->'review' end);
   update assessment_private.ns_run set revision=revision+1,phase=r.phase,mission=r.mission,remaining=r.remaining,deadline=r.deadline,draft=p_data->'draft'
    where actor=p_actor returning * into r;
 end if;
 select coalesce(jsonb_agg(e.value order by l.revision,e.ord),'[]') into history
 from assessment_private.ns_log l cross join lateral jsonb_array_elements(l.evidence) with ordinality e(value,ord)
 where l.actor=p_actor and l.mission=r.mission;
 select coalesce(jsonb_agg(review order by mission),'[]') into reviews from assessment_private.ns_log where actor=p_actor and review is not null;
 return jsonb_build_object('revision',r.revision,'mission',r.mission,'phase',r.phase,'draft',r.draft,
 'seconds',greatest(0,ceil(extract(epoch from coalesce(r.deadline-clock_timestamp(),r.remaining)))),
 'history',history,'reviews',reviews,'duplicate',exists(select from assessment_private.ns_log where actor=p_actor and request=id));
end $$;
revoke all on function public.ns_step(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.ns_step(uuid,text,text,jsonb) to service_role;
