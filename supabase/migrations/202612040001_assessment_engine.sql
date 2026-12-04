begin;
create schema assessment_private;
revoke all on schema assessment_private from public, anon, authenticated;
create table assessment_private.scenarios(version text primary key, content jsonb not null, rubric jsonb not null, enabled boolean not null default false, test_only boolean not null default true);
create table public.mission_sessions (
 attempt_id uuid primary key references public.assessment_attempts(id) on delete cascade,
 mission integer not null default 1 check(mission between 1 and 5),
 state jsonb not null,
 active_seconds integer not null default 0 check(active_seconds>=0),
 revision integer not null default 0,
 lease_token uuid,
 lease_until timestamptz,
 accounted_at timestamptz,
 submitted_at timestamptz
);
create table assessment_private.reviews (
 attempt_id uuid primary key references public.assessment_attempts(id) on delete cascade,
 evidence jsonb not null, review_status text not null default 'queued',
 created_at timestamptz not null default now()
);
alter table assessment_private.scenarios enable row level security;
alter table assessment_private.reviews enable row level security;
alter table public.mission_sessions enable row level security;
revoke all on public.mission_sessions from public, anon, authenticated;
grant select on public.mission_sessions to authenticated;
-- Raw session rows contain lease credentials. Only RPC snapshots are exposed.
-- No SELECT policy: even the owner uses the sanitized snapshot.
revoke all on all tables in schema assessment_private from public, anon, authenticated;
alter table public.assessment_attempts add column is_test boolean not null default false;
alter table public.assessment_attempts add column timing_policy jsonb not null default '{"version":"pilot-1","global_seconds":10800,"missions":[2100,1800,2700,2100,2100]}';
create table assessment_private.settings (id boolean primary key default true check(id), timing jsonb not null);
insert into assessment_private.settings values(true,'{"version":"pilot-1","global_seconds":10800,"missions":[2100,1800,2700,2100,2100]}');
create table assessment_private.operators (user_id uuid primary key references auth.users(id) on delete cascade, tester boolean not null default false, administrator boolean not null default false);
create table assessment_private.audit (id uuid primary key default gen_random_uuid(), actor uuid, action text not null, target uuid, created_at timestamptz not null default now());
create table assessment_private.grading_jobs (
 id uuid primary key default gen_random_uuid(), attempt_id uuid not null unique references public.assessment_attempts(id) on delete cascade,
 status text not null default 'queued' check(status in ('queued','running','retry','complete','exception')),
 tries integer not null default 0, available_at timestamptz not null default now(), locked_until timestamptz, claim_token uuid,
 result jsonb, model_version text, rubric_version text, last_error text, updated_at timestamptz not null default now()
);
alter table assessment_private.settings enable row level security;
alter table assessment_private.operators enable row level security;
alter table assessment_private.audit enable row level security;
alter table assessment_private.grading_jobs enable row level security;
revoke all on all tables in schema assessment_private from public,anon,authenticated;
create unique index one_initial_assessment on public.assessment_attempts(candidate_id) where scenario_version like 'mission1:%' and not is_test;

create function public.assessment_command(p_command text, p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 uid uuid := auth.uid(); a public.assessment_attempts; s public.mission_sessions;
 v jsonb; st jsonb; msg jsonb; items jsonb; item jsonb; ix integer; n integer;
 token uuid; t timestamptz := clock_timestamp(); delta integer; ver text; timing jsonb; mission_limit integer; global_limit integer; test_account boolean;
begin
 if uid is null then raise exception 'Authentication required'; end if;
 if p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text)>30000 then raise exception 'Invalid request'; end if;
 if exists(select 1 from jsonb_object_keys(p_payload) k where k not in ('token','revision','message_id','value','mode','recipient','body','title','task_id')) then raise exception 'Unexpected request fields'; end if;
 if p_command is null or p_command not in ('load','start','resume','pause','heartbeat','read','flag','priority','draft','send','task','task_done','submit') then raise exception 'Unknown action'; end if;
 -- Serialize creation and every operation for this identity, including competing tabs.
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 t:=clock_timestamp();
 select coalesce((select tester from assessment_private.operators where user_id=uid),false) into test_account;
 select * into a from public.assessment_attempts where candidate_id=uid and scenario_version like 'mission1:%' and status<>'abandoned' order by created_at desc limit 1 for update;
 if a.id is null then
  if p_command='load' then return null; end if;
  if p_command<>'start' then raise exception 'Begin your assessment first'; end if;
  select version,content into ver,v from assessment_private.scenarios where enabled and (test_account or not test_only) order by random() limit 1;
  if ver is null then raise exception 'Scenarios are not configured'; end if;
  select settings.timing into timing from assessment_private.settings where id;
  insert into public.assessment_attempts(candidate_id,scenario_version,status,started_at,is_test,timing_policy)
   values(uid,'mission1:'||ver,'in_progress',t,test_account,timing) returning * into a;
  st := jsonb_build_object('title',v->'title','briefing',v->'briefing','contacts',v->'contacts','messages',v->'messages','drafts','[]'::jsonb,'sent','[]'::jsonb,'tasks','[]'::jsonb,'events_released',0);
  insert into public.mission_sessions(attempt_id,state) values(a.id,st);
  insert into public.assessment_action_events(attempt_id,event_type) values(a.id,'attempt_started');
 end if;
 select * into s from public.mission_sessions where attempt_id=a.id for update;
 select content into v from assessment_private.scenarios where 'mission1:'||version=a.scenario_version;
 st:=s.state;
 mission_limit:=(a.timing_policy->'missions'->>(s.mission-1))::integer;
 global_limit:=(a.timing_policy->>'global_seconds')::integer;
 -- Charge only the server-issued lease, never caller durations or timestamps.
 if s.accounted_at is not null and s.lease_until is not null then
  delta:=greatest(0,floor(extract(epoch from least(t,s.lease_until)-s.accounted_at))::integer);
  delta:=least(delta,greatest(0,mission_limit-s.active_seconds),greatest(0,global_limit-a.active_seconds));
  a.active_seconds:=a.active_seconds+delta;
  s.active_seconds:=s.active_seconds+delta;
  s.accounted_at:=s.accounted_at+make_interval(secs=>delta);
 end if;
 if (a.active_seconds>=global_limit or s.active_seconds>=mission_limit) and a.status='in_progress' then
  a.status:='submitted'; s.submitted_at:=t; s.lease_until:=null; s.lease_token:=null;
  insert into public.assessment_action_events(attempt_id,event_type) values(a.id,'time_limit_reached');
 end if;
 if p_command in ('start','resume') and a.status='in_progress' then
  if s.lease_until>t and s.lease_token::text is distinct from p_payload->>'token' then raise exception 'Assessment is active in another tab. Pause it or wait 60 seconds.'; end if;
  s.lease_token:=gen_random_uuid(); s.lease_until:=t+make_interval(secs=>least(60,mission_limit-s.active_seconds,global_limit-a.active_seconds)); s.accounted_at:=t;
 elsif p_command not in ('load','start','resume') and a.status='in_progress' then
  if s.lease_token is null or s.lease_token::text is distinct from p_payload->>'token' or s.lease_until<=t then raise exception 'Session paused or expired. Resume before making changes.'; end if;
  if p_command='pause' then s.lease_until:=t; s.lease_token:=null;
  elsif p_command='heartbeat' then s.lease_until:=t+make_interval(secs=>least(60,mission_limit-s.active_seconds,global_limit-a.active_seconds));
  else
   if (p_payload->>'revision')::integer is distinct from s.revision then raise exception 'Your view is out of date. Reload before saving.'; end if;
   if p_command in ('read','flag','priority','draft','send','task') then
    select value into msg from jsonb_array_elements(st->'messages') where value->>'id'=p_payload->>'message_id';
    if msg is null then raise exception 'Message not found'; end if;
   end if;
   if p_command in ('read','flag','priority') then
    if p_command in ('read','flag') and jsonb_typeof(p_payload->'value') is distinct from 'boolean' then raise exception 'Invalid value'; end if;
    if p_command='priority' and coalesce(p_payload->>'value','') not in ('unassigned','high','normal','low') then raise exception 'Invalid priority'; end if;
    select jsonb_agg(case when value->>'id'=msg->>'id' then jsonb_set(value,array[case when p_command='flag' then 'flagged' else p_command end],p_payload->'value') else value end) into items from jsonb_array_elements(st->'messages');
    st:=jsonb_set(st,'{messages}',items);
   elsif p_command in ('draft','send') then
    if p_command='send' and jsonb_array_length(st->'sent')>=200 then raise exception 'Simulated sent-message limit reached'; end if;
    if coalesce(p_payload->>'mode','') not in ('reply','forward') or (p_payload->>'body') is null or length(btrim(p_payload->>'body')) not between (case when p_command='draft' then 0 else 1 end) and 10000 then raise exception 'Enter a message of 1–10000 characters'; end if;
    if not (st->'contacts' ? coalesce(p_payload->>'recipient','')) then raise exception 'Choose a recipient from the fictional workplace directory'; end if;
    item:=jsonb_build_object('id',gen_random_uuid(),'message_id',msg->>'id','subject',msg->>'subject','mode',p_payload->>'mode','recipient',p_payload->>'recipient','body',btrim(p_payload->>'body'),'saved_at',t);
    select coalesce(jsonb_agg(value),'[]') into items from jsonb_array_elements(st->'drafts') where value->>'message_id'<>msg->>'id';
    st:=jsonb_set(st,'{drafts}',items);
    if p_command='draft' then if length(btrim(p_payload->>'body'))>0 then st:=jsonb_set(st,'{drafts}',items||jsonb_build_array(item)); end if;
    else st:=jsonb_set(st,'{sent}',(st->'sent')||jsonb_build_array(item)); end if;
   elsif p_command='task' then
    if coalesce(length(btrim(p_payload->>'title')),0) not between 1 and 300 then raise exception 'Enter a task title of 1–300 characters'; end if;
    if jsonb_array_length(st->'tasks')>=100 then raise exception 'Task limit reached'; end if;
    st:=jsonb_set(st,'{tasks}',(st->'tasks')||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'message_id',msg->>'id','title',btrim(p_payload->>'title'),'done',false)));
   elsif p_command='task_done' then
    if not exists(select 1 from jsonb_array_elements(st->'tasks') where value->>'id'=p_payload->>'task_id') then raise exception 'Task not found'; end if;
    select jsonb_agg(case when value->>'id'=p_payload->>'task_id' then jsonb_set(value,'{done}','true') else value end) into items from jsonb_array_elements(st->'tasks');
    st:=jsonb_set(st,'{tasks}',items);
   elsif p_command='submit' then
    if (st->>'events_released')::integer<3 then raise exception 'Continue triaging and communicating before submitting; workplace updates are still pending.'; end if;
    if not exists(select 1 from jsonb_array_elements(st->'sent') where value->>'recipient'='daniel@northstar.example') then raise exception 'Send Daniel your recommendation before submitting'; end if;
    a.status:='submitted';s.submitted_at:=t;s.lease_until:=null;s.lease_token:=null;
   end if;
   s.revision:=s.revision+1;
   insert into public.assessment_action_events(attempt_id,event_type,event_payload) values(a.id,p_command,p_payload-'token'-'revision');
   -- Three controlled updates, based on distinct decisions and communication.
   select count(*) into n from jsonb_array_elements(st->'messages') where value->>'priority'<>'unassigned';
   ix:=(st->>'events_released')::integer;
   if ix<3 and ((ix=0 and n>=3) or (ix=1 and jsonb_array_length(st->'sent')>=1) or (ix=2 and n>=6 and jsonb_array_length(st->'sent')>=2)) then
    st:=jsonb_set(st,'{messages}',(st->'messages')||jsonb_build_array(v->'events'->ix));
    st:=jsonb_set(st,'{events_released}',to_jsonb(ix+1));
    insert into public.assessment_action_events(attempt_id,event_type,event_payload) values(a.id,'workplace_update',jsonb_build_object('message_id',v->'events'->ix->>'id'));
   end if;
  end if;
 elsif p_command not in ('load','start','resume') then
  -- Expiry is committed and returned, rather than rolled back by an exception.
  null;
 end if;
 if a.status='submitted' then
  insert into assessment_private.reviews(attempt_id,evidence) values(a.id,jsonb_build_object('snapshot',st,'active_seconds',a.active_seconds,'reason',case when a.active_seconds>=global_limit or s.active_seconds>=mission_limit then 'time_limit' else 'candidate_submission' end,'rubric_version',(select rubric->>'version' from assessment_private.scenarios where 'mission1:'||version=a.scenario_version),'unprioritized_message_ids',(select coalesce(jsonb_agg(value->'id'),'[]') from jsonb_array_elements(st->'messages') where value->>'priority'='unassigned'),'unread_message_ids',(select coalesce(jsonb_agg(value->'id'),'[]') from jsonb_array_elements(st->'messages') where value->>'read'='false'),'open_tasks',(select coalesce(jsonb_agg(value),'[]') from jsonb_array_elements(st->'tasks') where value->>'done'='false'))) on conflict do nothing;
  insert into assessment_private.grading_jobs(attempt_id) values(a.id) on conflict do nothing;
 end if;
 update public.assessment_attempts set active_seconds=a.active_seconds,status=a.status where id=a.id;
 update public.mission_sessions set active_seconds=s.active_seconds,state=st,revision=s.revision,lease_token=s.lease_token,lease_until=s.lease_until,accounted_at=s.accounted_at,submitted_at=s.submitted_at where attempt_id=a.id;
 return jsonb_build_object('is_test',a.is_test,'mission_active_seconds',s.active_seconds,'mission_limit_seconds',mission_limit,'global_limit_seconds',global_limit,'server_now',t,'lease_until',s.lease_until,'deadline',case when s.lease_until>t then t+make_interval(secs=>least(mission_limit-s.active_seconds,global_limit-a.active_seconds)) else null end,'remaining_seconds',least(mission_limit-s.active_seconds,global_limit-a.active_seconds),'id',a.id,'status',a.status,'active_seconds',a.active_seconds,'revision',s.revision,'state',st,'submitted_at',s.submitted_at,'running',s.lease_until>t,'token',case when s.lease_until>t and (p_command in ('start','resume') or s.lease_token::text=p_payload->>'token') then s.lease_token else null end);
end;
$$;
revoke all on function public.assessment_command(text,jsonb) from public, anon;
grant execute on function public.assessment_command(text,jsonb) to authenticated;

-- Privileged deployment API. Version immutability protects in-flight attempts.
create function public.import_assessment_scenario(p_version text,p_content jsonb,p_rubric jsonb,p_test_only boolean default true)
returns void language plpgsql security definer set search_path='' as $$
declare m jsonb; ids text[] := '{}'; k text; weight_total numeric:=0; weight numeric;
begin
 if p_version !~ '^[a-z0-9-]{3,80}$' or p_version is null or p_test_only is null then raise exception 'Invalid version'; end if;
 if jsonb_typeof(p_content) is distinct from 'object' or jsonb_typeof(p_rubric) is distinct from 'object' then raise exception 'Invalid document'; end if;
 if exists(select 1 from jsonb_object_keys(p_content) x where x not in ('title','briefing','contacts','messages','events')) then raise exception 'Unknown candidate content field'; end if;
 if coalesce(length(p_content->>'title'),0) not between 1 and 200 or coalesce(length(p_content->>'briefing'),0) not between 1 and 10000 then raise exception 'Missing briefing'; end if;
 if jsonb_typeof(p_content->'messages') is distinct from 'array' or jsonb_typeof(p_content->'events') is distinct from 'array' or jsonb_typeof(p_content->'contacts') is distinct from 'array' then raise exception 'Invalid arrays'; end if;
 if jsonb_array_length(p_content->'messages') not between 12 and 40 or jsonb_array_length(p_content->'events')<>3 or jsonb_array_length(p_content->'contacts') not between 1 and 50 then raise exception 'Invalid content counts'; end if;
 for m in select value from jsonb_array_elements((p_content->'messages')||(p_content->'events')) loop
  if jsonb_typeof(m)<>'object' or exists(select 1 from jsonb_object_keys(m) x where x not in ('id','sender','to','subject','body','time','read','flagged','priority')) then raise exception 'Unknown message field'; end if;
  foreach k in array array['id','sender','to','subject','body','time'] loop
   if jsonb_typeof(m->k) is distinct from 'string' or coalesce(length(m->>k),0) not between 1 and 10000 then raise exception 'Invalid message'; end if;
  end loop;
  if m->>'id'=any(ids) then raise exception 'Duplicate message ID'; end if;
  ids:=array_append(ids,m->>'id');
  if m->'read' is distinct from 'false'::jsonb or m->'flagged' is distinct from 'false'::jsonb or m->>'priority' is distinct from 'unassigned' then raise exception 'Invalid initial state'; end if;
  perform (m->>'time')::timestamptz;
 end loop;
 for m in select value from jsonb_array_elements(p_content->'contacts') loop
  if jsonb_typeof(m)<>'string' or (m#>>'{}') !~ '^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.example$' then raise exception 'Only fictional contacts allowed'; end if;
 end loop;
 if not (p_content->'contacts' ? 'daniel@northstar.example') then raise exception 'Executive contact required'; end if;
 if coalesce(length(p_rubric->>'version'),0) not between 1 and 100 or coalesce(length(p_rubric->>'instructions'),0) not between 1 and 30000 or jsonb_typeof(p_rubric->'weights') is distinct from 'object' then raise exception 'Invalid rubric'; end if;
 if (select count(*) from jsonb_object_keys(p_rubric->'weights'))<>7 then raise exception 'Seven competency weights required'; end if;
 foreach k in array array['critical_thinking','judgment','prioritization','proactiveness','communication','problem_solving','attention_to_detail'] loop
  if jsonb_typeof(p_rubric->'weights'->k) is distinct from 'number' then raise exception 'Invalid competency weight'; end if;
  weight:=(p_rubric->'weights'->>k)::numeric;
  if weight<=0 or weight>100 then raise exception 'Invalid competency weight'; end if;
  weight_total:=weight_total+weight;
 end loop;
 if abs(weight_total-100)>0.001 or jsonb_typeof(p_rubric->'threshold') is distinct from 'number' or jsonb_typeof(p_rubric->'minimum_confidence') is distinct from 'number' or jsonb_typeof(p_rubric->'blocked_forwards') is distinct from 'array' then raise exception 'Invalid scoring policy'; end if;
 if (p_rubric->>'threshold')::numeric not between 0 and 100 or (p_rubric->>'minimum_confidence')::numeric not between 0 and 1 then raise exception 'Invalid scoring thresholds'; end if;
 for m in select value from jsonb_array_elements(p_rubric->'blocked_forwards') loop
  if not coalesce(m->>'message_id'=any(ids),false) or jsonb_typeof(m->'allowed_recipients') is distinct from 'array' then raise exception 'Invalid forwarding policy'; end if;
 end loop;
 insert into assessment_private.scenarios(version,content,rubric,test_only,enabled) values(p_version,p_content,p_rubric,p_test_only,true);
 insert into assessment_private.audit(action) values('scenario_import:'||p_version);
end $$;
create function public.configure_assessment_timing(p_timing jsonb) returns void language plpgsql security definer set search_path='' as $$
declare n integer; total integer:=0; v jsonb;
begin
 if jsonb_typeof(p_timing) is distinct from 'object' or coalesce(length(p_timing->>'version'),0)=0 or jsonb_typeof(p_timing->'missions') is distinct from 'array' then raise exception 'Invalid timing policy'; end if;
 if jsonb_array_length(p_timing->'missions')<>5 then raise exception 'Five mission allocations required'; end if;
 for v in select value from jsonb_array_elements(p_timing->'missions') loop n:=(v#>>'{}')::integer; if n not between 60 and 10800 then raise exception 'Invalid allocation'; end if; total:=total+n; end loop;
 if (p_timing->>'global_seconds')::integer is distinct from total then raise exception 'Allocations must equal global allowance'; end if;
 update assessment_private.settings set timing=p_timing where id;
 insert into assessment_private.audit(action) values('timing_policy:'||(p_timing->>'version'));
end $$;
create function public.reset_test_assessment(p_candidate uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not coalesce((select administrator from assessment_private.operators where user_id=auth.uid()),false) then raise exception 'Administrator authorization required'; end if;
 if not coalesce((select tester from assessment_private.operators where user_id=p_candidate),false) then raise exception 'Only authorized test accounts may be reset'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_candidate::text,0));
 update public.assessment_attempts set status='abandoned' where candidate_id=p_candidate and is_test and status in ('in_progress','submitted');
 update public.mission_sessions set lease_token=null,lease_until=null where attempt_id in(select id from public.assessment_attempts where candidate_id=p_candidate and is_test);
 insert into assessment_private.audit(actor,action,target) values(auth.uid(),'test_attempt_reset',p_candidate);
end $$;
create function public.claim_assessment_grade() returns jsonb language plpgsql security definer set search_path='' as $$
declare j assessment_private.grading_jobs; result jsonb;
begin
 update assessment_private.grading_jobs set status='exception',last_error='Retry budget exhausted',updated_at=now() where tries>=3 and status='running' and locked_until<now();
 select * into j from assessment_private.grading_jobs where tries<3 and ((status in ('queued','retry') and available_at<=now()) or (status='running' and locked_until<now())) order by available_at for update skip locked limit 1;
 if j.id is null then return null; end if;
 update assessment_private.grading_jobs set status='running',tries=tries+1,locked_until=now()+interval '5 minutes',claim_token=gen_random_uuid(),updated_at=now() where id=j.id returning * into j;
 select jsonb_build_object('job_id',j.id,'claim_token',j.claim_token,'try',j.tries,'attempt_id',a.id,'is_test',a.is_test,'scenario_version',a.scenario_version,'context',sc.content,'rubric',sc.rubric,'evidence',r.evidence,'actions',(select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'type',e.event_type,'payload',e.event_payload,'created_at',e.created_at) order by e.created_at),'[]') from public.assessment_action_events e where e.attempt_id=a.id)) into result
 from public.assessment_attempts a join assessment_private.scenarios sc on a.scenario_version='mission1:'||sc.version join assessment_private.reviews r on r.attempt_id=a.id where a.id=j.attempt_id;
 return result;
end $$;
create function public.finish_assessment_grade(p_job uuid,p_claim uuid,p_result jsonb) returns void language plpgsql security definer set search_path='' as $$
declare j assessment_private.grading_jobs;
begin
 select * into j from assessment_private.grading_jobs where id=p_job for update;
 if j.id is null or j.claim_token is distinct from p_claim or j.status<>'running' or j.locked_until<now() then raise exception 'Stale grading claim'; end if;
 if p_result->>'status' not in ('graded','retry','exception') or p_result->>'status' is null then raise exception 'Invalid grading outcome'; end if;
 update assessment_private.grading_jobs set status=case when p_result->>'status'='retry' then case when tries>=3 then 'exception' else 'retry' end when p_result->>'status'='graded' then 'complete' else 'exception' end,
 result=case when p_result->>'status'='graded' then p_result else null end,
 model_version=p_result->>'model_version',rubric_version=p_result->>'rubric_version',last_error=case when p_result->>'status'<>'graded' then left(p_result->>'error',200) else null end,
 available_at=now()+make_interval(secs=>60*power(2,j.tries)::integer),locked_until=null,claim_token=null,updated_at=now() where id=j.id;
 insert into assessment_private.audit(action,target) values('grade_job:'||(p_result->>'status'),j.attempt_id);
end $$;
revoke all on function public.import_assessment_scenario(text,jsonb,jsonb,boolean),public.configure_assessment_timing(jsonb),public.claim_assessment_grade(),public.finish_assessment_grade(uuid,uuid,jsonb),public.reset_test_assessment(uuid) from public,anon,authenticated;
grant execute on function public.import_assessment_scenario(text,jsonb,jsonb,boolean),public.configure_assessment_timing(jsonb),public.claim_assessment_grade(),public.finish_assessment_grade(uuid,uuid,jsonb) to service_role;
grant execute on function public.reset_test_assessment(uuid) to authenticated;
commit;
