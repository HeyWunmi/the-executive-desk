begin;
-- Forward-only: existing Mission 1 pilot records and applied migrations are unchanged.
alter table public.assessment_attempts add column attempt_number smallint check(attempt_number between 1 and 2);
alter table public.assessment_attempts add constraint full_attempt_slot check(scenario_version not like 'suite:%' or is_test or attempt_number is not null);
create unique index full_attempt_slot_unique on public.assessment_attempts(candidate_id,attempt_number) where not is_test and attempt_number is not null;
create table assessment_private.suites(version text primary key, content jsonb not null, policy jsonb not null, enabled boolean not null default true, test_only boolean not null default true);
create table public.suite_sessions (
 attempt_id uuid references public.assessment_attempts(id) on delete cascade, mission integer check(mission between 1 and 5),
 state jsonb not null, active_seconds integer not null default 0 check(active_seconds>=0), revision integer not null default 0,
 lease_token uuid, lease_until timestamptz, accounted_at timestamptz, submitted_at timestamptz,
 primary key(attempt_id,mission)
);
create table assessment_private.suite_grades(attempt_id uuid primary key references public.assessment_attempts(id) on delete cascade, policy_version text, detail jsonb, status text not null default 'pending',tries integer not null default 0,last_error text);
create table assessment_private.suite_results(attempt_id uuid primary key references public.assessment_attempts(id) on delete cascade,result jsonb not null);
alter table assessment_private.suites enable row level security;
alter table assessment_private.suite_grades enable row level security;
alter table assessment_private.suite_results enable row level security;
alter table public.suite_sessions enable row level security;
revoke all on public.suite_sessions from public,anon,authenticated;
revoke all on all tables in schema assessment_private from public,anon,authenticated;
create function assessment_private.initial_mission(v jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('title',v->'title','briefing',v->'briefing','contacts',v->'contacts','messages',v->'messages','workboard',coalesce(v->'workboard','[]'),'drafts','[]'::jsonb,'sent','[]'::jsonb,'tasks','[]'::jsonb,'events_released',0)
$$;
-- Public code is a predicate interpreter, not a scenario answer key.
create function assessment_private.rule_match(p_attempt uuid,p_mission integer,p_rule jsonb,p_state jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare ids jsonb; ok boolean:=false; first_time timestamptz; second_time timestamptz; obj jsonb;
begin
 if p_rule->>'type' in ('action','absent') then
  select coalesce(jsonb_agg(id),'[]') into ids from public.assessment_action_events where attempt_id=p_attempt and event_payload->>'mission'=p_mission::text and event_type=p_rule->>'action' and event_payload @> (p_rule->'match');
  ok:=jsonb_array_length(ids)>0;
  if p_rule->>'type'='absent' then ok:=not ok; end if;
 elsif p_rule->>'type'='state' then
  select value into obj from jsonb_array_elements(case when p_rule->>'collection'='messages' then p_state->'messages' else p_state->'workboard' end) where value->>'id'=p_rule->>'id';
  ok:=coalesce(obj @> (p_rule->'equals'),false);
  select coalesce(jsonb_agg(id),'[]') into ids from public.assessment_action_events where attempt_id=p_attempt and event_payload->>'mission'=p_mission::text and (event_payload->>'object_id'=p_rule->>'id' or event_payload->>'message_id'=p_rule->>'id')
   and event_type=coalesce(p_rule->>'action',case when p_rule->'equals' ? 'priority' then 'priority' when p_rule->'equals' ? 'reference' then 'document' when p_rule->'equals' ? 'start_at' or p_rule->'equals' ? 'end_at' then 'schedule' when p_rule->'equals' ? 'done' then 'work_done' else 'decision' end);
  -- No credit for merely leaving an initially correct value untouched.
  ok:=ok and jsonb_array_length(ids)>0;
 elsif p_rule->>'type'='before' then
  select min(created_at) into first_time from public.assessment_action_events where attempt_id=p_attempt and event_payload->>'mission'=p_mission::text and event_type=p_rule->>'action' and event_payload @> (p_rule->'first');
  select min(created_at) into second_time from public.assessment_action_events where attempt_id=p_attempt and event_payload->>'mission'=p_mission::text and event_type=p_rule->>'action' and event_payload @> (p_rule->'second');
  ok:=coalesce(first_time<second_time,false);
  select coalesce(jsonb_agg(id),'[]') into ids from public.assessment_action_events where attempt_id=p_attempt and event_payload->>'mission'=p_mission::text and event_type=p_rule->>'action' and (event_payload @> (p_rule->'first') or event_payload @> (p_rule->'second'));
 else raise exception 'Unsupported scoring predicate'; end if;
 return jsonb_build_object('matched',ok,'evidence_ids',ids);
end $$;
create function assessment_private.grade_suite(p_attempt uuid) returns void language plpgsql set search_path='' as $$
declare a public.assessment_attempts; policy jsonb; c jsonb; tier jsonb; match jsonb; best numeric; points numeric; possible numeric:=0; earned numeric:=0; critical boolean:=false; evidence_detail jsonb:='[]'; mission_scores jsonb:='[]'; feedback jsonb:='[]'; m integer; st jsonb; mp numeric; me numeric; refs jsonb; competency jsonb;
begin
 select * into a from public.assessment_attempts where id=p_attempt for update;
 if exists(select 1 from assessment_private.suite_results where attempt_id=p_attempt) then return; end if;
 if (select count(*) from public.suite_sessions where attempt_id=p_attempt and submitted_at is not null)<>5 then raise exception 'Five terminal missions required'; end if;
 insert into assessment_private.suite_grades(attempt_id) values(p_attempt) on conflict do nothing;
 if (select tries from assessment_private.suite_grades where attempt_id=p_attempt)>=3 then return; end if;
 update assessment_private.suite_grades set tries=tries+1 where attempt_id=p_attempt;
 begin
  select suites.policy into policy from assessment_private.suites where 'suite:'||version=a.scenario_version;
  for m in 1..5 loop
   select state into st from public.suite_sessions where attempt_id=p_attempt and mission=m;
   mp:=0;me:=0;
   for c in select value from jsonb_array_elements(policy->'criteria') where (value->>'mission')::integer=m loop
    best:=0;refs:='[]'; points:=(c->>'points')::numeric;
    for tier in select value from jsonb_array_elements(c->'tiers') loop
     match:=assessment_private.rule_match(p_attempt,m,tier->'rule',st);
     if (match->>'matched')::boolean and (tier->>'fraction')::numeric>best then best:=(tier->>'fraction')::numeric;refs:=match->'evidence_ids';end if;
    end loop;
    if coalesce((c->>'critical')::boolean,false) and best=0 then critical:=true;end if;
    evidence_detail:=evidence_detail||jsonb_build_array(jsonb_build_object('criterion',c->>'id','policy_explanation',c->>'explanation','mission',m,'competency',c->>'competency','earned',points*best,'possible',points,'evidence_ids',refs,'explanation',case when best=1 then 'Recorded evidence meets this criterion.' when best>0 then 'Recorded evidence meets a partial-credit condition.' else 'Recorded evidence does not meet this criterion.' end));
    mp:=mp+points;me:=me+points*best;
   end loop;
   if mp<=0 then raise exception 'Missing mission scoring policy';end if;
   possible:=possible+mp;earned:=earned+me;
   mission_scores:=mission_scores||jsonb_build_array(jsonb_build_object('mission',m,'score',round(100*me/mp,2)));
  end loop;
  select coalesce(jsonb_agg(x),'[]') into competency from (select value->>'competency' as skill,round(100*sum((value->>'earned')::numeric)/sum((value->>'possible')::numeric),2) as score from jsonb_array_elements(evidence_detail) group by value->>'competency' order by value->>'competency') x;
  -- Feedback is generic per skill: no predicates, thresholds, criterion IDs or model answers.
  select coalesce(jsonb_agg(jsonb_build_object('skill',skill.value->>'skill','summary',case when (skill.value->>'score')::numeric>=70 then 'Recorded outcomes met the objective checks for this skill; review the supporting action count.' else 'Review your workplace decisions and follow-through in this skill.' end,'evidence_ids',(select coalesce(jsonb_agg(distinct e),'[]') from jsonb_array_elements(evidence_detail) d cross join lateral jsonb_array_elements(d->'evidence_ids') e where d->>'competency'=skill.value->>'skill' and (d->>'earned')::numeric>0))),'[]') into feedback from jsonb_array_elements(competency) skill;
  insert into assessment_private.suite_results values(p_attempt,jsonb_build_object('score',round(100*earned/possible,2),'missions',mission_scores,'competencies',competency,'feedback',feedback,'decision',case when not (policy->>'validated')::boolean then 'provisional' when critical or 100*earned/possible<(policy->>'pass_threshold')::numeric then 'fail' else 'pass' end,'is_test',a.is_test,'certification_eligible',false,'policy_version',policy->>'version'));
  update assessment_private.suite_grades set status='complete',policy_version=policy->>'version',detail=evidence_detail,last_error=null where attempt_id=p_attempt;
  update public.assessment_attempts set status='completed',completed_at=clock_timestamp() where id=p_attempt;
 exception when others then
  update assessment_private.suite_grades set status='exception',last_error='Evidence or scoring policy could not be evaluated; administrator investigation required.' where attempt_id=p_attempt;
 end;
end $$;
create function public.suite_command(p_command text, p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 uid uuid := auth.uid(); a public.assessment_attempts; s public.suite_sessions;
 v jsonb; st jsonb; msg jsonb; items jsonb; item jsonb; ix integer; n integer;
 token uuid; t timestamptz := clock_timestamp(); delta integer; ver text; timing jsonb; mission_limit integer; global_limit integer; test_account boolean; used integer; terminal integer; suite jsonb; prior text[]; grade jsonb;
begin
 if uid is null then raise exception 'Authentication required'; end if;
 if p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text)>30000 then raise exception 'Invalid request'; end if;
 if exists(select 1 from jsonb_object_keys(p_payload) k where k not in ('token','revision','message_id','value','mode','recipient','body','title','task_id','object_id','start_at','end_at','owner','channel','decision','reference')) then raise exception 'Unexpected request fields'; end if;
 if p_command is null or p_command not in ('load','start','resume','pause','heartbeat','read','flag','priority','draft','send','task','task_done','submit','next','retake','schedule','decision','work_done','document') then raise exception 'Unknown action'; end if;
 -- Serialize creation and every operation for this identity, including competing tabs.
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 t:=clock_timestamp();
 select coalesce((select tester from assessment_private.operators where user_id=uid),false) into test_account;
 select * into a from public.assessment_attempts where candidate_id=uid and scenario_version like 'suite:%' and status<>'abandoned' order by created_at desc limit 1 for update;
 select count(*),coalesce(array_agg(scenario_version),'{}') into used,prior from public.assessment_attempts where candidate_id=uid and scenario_version like 'suite:%' and not is_test;
 if p_command='retake' then
  if a.id is null or a.status not in ('completed','submitted') then raise exception 'Complete the current assessment before retaking'; end if;
  if not test_account and exists(select 1 from assessment_private.suite_results where attempt_id=a.id and result->>'decision'='pass') then raise exception 'Your passing result is retained; no retake required'; end if;
  if a.status='submitted' then raise exception 'Evaluation must resolve before retaking'; end if;
  a.id:=null;
 end if;
 if a.id is null then
  if p_command='load' then return null; end if;
  if p_command not in ('start','retake') then raise exception 'Begin your assessment first'; end if;
  if used>=2 and not test_account then raise exception 'Both free full-assessment attempts have been used'; end if;
  select version,content into ver,suite from assessment_private.suites where enabled and (test_account or not test_only) and (test_account or not ('suite:'||version=any(prior))) order by random() limit 1;
  if ver is null then raise exception 'A different eligible scenario set is not configured'; end if;
  select settings.timing into timing from assessment_private.settings where id;
  insert into public.assessment_attempts(candidate_id,scenario_version,status,started_at,is_test,timing_policy,attempt_number)
   values(uid,'suite:'||ver,'in_progress',t,test_account,timing,case when test_account then null else used+1 end) returning * into a;
  v:=suite->'missions'->0;
  st:=assessment_private.initial_mission(v);
  insert into public.suite_sessions(attempt_id,mission,state) values(a.id,1,st);
  insert into public.assessment_action_events(attempt_id,event_type,event_payload) values(a.id,'attempt_started',jsonb_build_object('mission',1));
  if not test_account then used:=used+1; end if;
 end if;
 select content into suite from assessment_private.suites where 'suite:'||version=a.scenario_version;
 select * into s from public.suite_sessions where attempt_id=a.id order by mission desc limit 1 for update;
 if p_command='next' then
  if s.submitted_at is null then raise exception 'Submit or finish the current mission first'; end if;
  if s.mission>=5 then raise exception 'All five missions are finished'; end if;
  v:=suite->'missions'->s.mission;
  insert into public.suite_sessions(attempt_id,mission,state) values(a.id,s.mission+1,assessment_private.initial_mission(v)) returning * into s;
  p_command:='resume';
 end if;
 v:=suite->'missions'->(s.mission-1); st:=s.state;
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
 if (a.active_seconds>=global_limit or s.active_seconds>=mission_limit) and s.submitted_at is null then
  s.submitted_at:=t; s.lease_until:=null; s.lease_token:=null;
  insert into public.assessment_action_events(attempt_id,event_type,event_payload) values(a.id,'time_limit_reached',jsonb_build_object('mission',s.mission));
 end if;
 if p_command in ('start','resume','retake') and s.submitted_at is null then
  if s.lease_until>t and s.lease_token::text is distinct from p_payload->>'token' then raise exception 'Assessment is active in another tab. Pause it or wait 60 seconds.'; end if;
  s.lease_token:=gen_random_uuid(); s.lease_until:=t+make_interval(secs=>least(60,mission_limit-s.active_seconds,global_limit-a.active_seconds)); s.accounted_at:=t;
 elsif p_command not in ('load','start','resume','retake') and s.submitted_at is null then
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
   elsif p_command in ('schedule','decision','work_done','document') then
    select value into item from jsonb_array_elements(st->'workboard') where value->>'id'=p_payload->>'object_id';
    if item is null then raise exception 'Work item not found'; end if;
    if p_command='schedule' then
     if item->>'kind'<>'meeting' or p_payload->>'start_at' is null or p_payload->>'end_at' is null or (p_payload->>'end_at')::timestamptz<=(p_payload->>'start_at')::timestamptz then raise exception 'Enter a valid meeting interval'; end if;
     item:=item||jsonb_build_object('start_at',p_payload->>'start_at','end_at',p_payload->>'end_at');
    elsif p_command='decision' then
     if not (item->'options' ? coalesce(p_payload->>'decision','')) or not (st->'contacts' ? coalesce(p_payload->>'owner','')) or coalesce(p_payload->>'channel','') not in ('email','secure_portal','executive_briefing','internal_chat') then raise exception 'Choose an available disposition, owner and channel'; end if;
     item:=item||jsonb_build_object('decision',p_payload->>'decision','owner',p_payload->>'owner','channel',p_payload->>'channel');
    elsif p_command='work_done' then
     if item->>'kind'<>'task' then raise exception 'Not a task'; end if;
     item:=item||jsonb_build_object('done',true);
    else
     if item->>'kind'<>'document' or coalesce(length(btrim(p_payload->>'reference')),0) not between 1 and 200 then raise exception 'Enter a corrected document reference'; end if;
     item:=item||jsonb_build_object('reference',btrim(p_payload->>'reference'));
    end if;
    select jsonb_agg(case when value->>'id'=item->>'id' then item else value end) into items from jsonb_array_elements(st->'workboard');
    st:=jsonb_set(st,'{workboard}',items);
   elsif p_command='submit' then
    s.submitted_at:=t;s.lease_until:=null;s.lease_token:=null;
   end if;
   s.revision:=s.revision+1;
   insert into public.assessment_action_events(attempt_id,event_type,event_payload) values(a.id,p_command,(p_payload-'token'-'revision')||jsonb_build_object('mission',s.mission));
   -- Three controlled updates, based on distinct decisions and communication.
   select count(*) into n from jsonb_array_elements(st->'messages') where value->>'priority'<>'unassigned';
   select n+count(*) into n from jsonb_array_elements(st->'workboard') where value ? 'decision' or value->>'done'='true';
   ix:=(st->>'events_released')::integer;
   if s.submitted_at is null and ix<3 and ((ix=0 and n>=3) or (ix=1 and jsonb_array_length(st->'sent')>=1) or (ix=2 and n>=6 and jsonb_array_length(st->'sent')>=2)) then
    st:=jsonb_set(st,'{messages}',(st->'messages')||jsonb_build_array(v->'events'->ix));
    st:=jsonb_set(st,'{events_released}',to_jsonb(ix+1));
    if v->'updates'->ix is not null and jsonb_typeof(v->'updates'->ix)='object' then
     select jsonb_agg(case when value->>'id'=v->'updates'->ix->>'id' then value||(v->'updates'->ix) else value end) into items from jsonb_array_elements(st->'workboard');
     st:=jsonb_set(st,'{workboard}',coalesce(items,'[]'));
    end if;
    insert into public.assessment_action_events(attempt_id,event_type,event_payload) values(a.id,'workplace_update',jsonb_build_object('mission',s.mission,'message_id',v->'events'->ix->>'id'));
   end if;
  end if;
 elsif p_command not in ('load','start','resume','retake') then
  -- Expiry is committed and returned, rather than rolled back by an exception.
  null;
 end if;
 update public.suite_sessions set active_seconds=s.active_seconds,state=st,revision=s.revision,lease_token=s.lease_token,lease_until=s.lease_until,accounted_at=s.accounted_at,submitted_at=s.submitted_at where attempt_id=a.id and mission=s.mission;
 select count(*) into terminal from public.suite_sessions where attempt_id=a.id and submitted_at is not null;
 if terminal=5 and a.status='in_progress' then a.status:='submitted'; end if;
 update public.assessment_attempts set active_seconds=a.active_seconds,status=a.status where id=a.id;
 if terminal=5 then
  perform assessment_private.grade_suite(a.id);
  select * into a from public.assessment_attempts where id=a.id;
 end if;
 select result into grade from assessment_private.suite_results where attempt_id=a.id;
 return jsonb_build_object('is_test',a.is_test,'mission_active_seconds',s.active_seconds,'mission_limit_seconds',mission_limit,'global_limit_seconds',global_limit,'server_now',t,'lease_until',s.lease_until,'deadline',case when s.lease_until>t then t+make_interval(secs=>least(mission_limit-s.active_seconds,global_limit-a.active_seconds)) else null end,'remaining_seconds',least(mission_limit-s.active_seconds,global_limit-a.active_seconds),'id',a.id,'status',case when s.submitted_at is not null then 'submitted' else 'in_progress' end,'attempt_status',a.status,'mission',s.mission,'terminal_missions',terminal,'attempt_number',a.attempt_number,'attempts_remaining',case when test_account then null else greatest(0,2-used) end,'result',grade,'active_seconds',a.active_seconds,'revision',s.revision,'state',st,'submitted_at',s.submitted_at,'running',s.lease_until>t,'token',case when s.lease_until>t and (p_command in ('start','resume','retake') or s.lease_token::text=p_payload->>'token') then s.lease_token else null end);
end;
$$;
revoke all on function public.suite_command(text,jsonb) from public, anon;
grant execute on function public.suite_command(text,jsonb) to authenticated;

create function public.import_assessment_suite(p_version text,p_content jsonb,p_policy jsonb,p_test_only boolean default true)
returns void language plpgsql security definer set search_path='' as $$
declare m jsonb; x jsonb; c jsonb; tier jsonb; r jsonb; k text; ids text[]; seen text[]:='{}'; n integer:=0;
begin
 if p_version is null or p_version !~ '^[a-z0-9-]{3,80}$' or p_test_only is null or jsonb_typeof(p_content->'missions') is distinct from 'array' or jsonb_array_length(p_content->'missions')<>5 then raise exception 'A versioned set of five missions is required';end if;
 if exists(select 1 from jsonb_object_keys(p_content) t where t<>'missions') then raise exception 'Unexpected suite content field';end if;
 for m in select value from jsonb_array_elements(p_content->'missions') loop
  n:=n+1;ids:='{}';
  if exists(select 1 from jsonb_object_keys(m) t where t not in ('title','briefing','contacts','messages','events','workboard','updates')) then raise exception 'Unexpected mission field';end if;
  if coalesce(length(m->>'title'),0) not between 1 and 200 or coalesce(length(m->>'briefing'),0) not between 1 and 10000 or jsonb_typeof(m->'contacts') is distinct from 'array' or jsonb_typeof(m->'messages') is distinct from 'array' or jsonb_typeof(m->'events') is distinct from 'array' or jsonb_typeof(m->'workboard') is distinct from 'array' then raise exception 'Invalid mission content';end if;
  if jsonb_array_length(m->'messages')<(case when n=1 then 12 else 3 end) or jsonb_array_length(m->'events')<>3 then raise exception 'Missing workplace messages';end if;
  for x in select value from jsonb_array_elements((m->'messages')||(m->'events')) loop
   if exists(select 1 from jsonb_object_keys(x) t where t not in ('id','sender','to','subject','body','time','read','flagged','priority')) then raise exception 'Unexpected message field';end if;
   foreach k in array array['id','sender','to','subject','body','time'] loop if jsonb_typeof(x->k) is distinct from 'string' or coalesce(length(x->>k),0) not between 1 and 10000 then raise exception 'Invalid message';end if;end loop;
   if x->>'id'=any(ids) then raise exception 'Duplicate message ID';end if;ids:=array_append(ids,x->>'id');
   if x->'read' is distinct from 'false'::jsonb or x->'flagged' is distinct from 'false'::jsonb or x->>'priority' is distinct from 'unassigned' then raise exception 'Invalid initial message state';end if;
  end loop;
  ids:='{}';
  for x in select value from jsonb_array_elements(m->'workboard') loop
   if exists(select 1 from jsonb_object_keys(x) t where t not in ('id','kind','title','description','options','start_at','end_at','reference','dependencies')) then raise exception 'Unexpected work item field';end if;
   if coalesce(x->>'kind','') not in ('meeting','case','task','document') or coalesce(length(x->>'id'),0)=0 or x->>'id'=any(ids) or jsonb_typeof(x->'options') is distinct from 'array' then raise exception 'Invalid work item';end if;ids:=array_append(ids,x->>'id');
  end loop;
  for x in select value from jsonb_array_elements(m->'workboard') loop
   if jsonb_typeof(x->'title') is distinct from 'string' or coalesce(length(x->>'title'),0) not between 1 and 200 or jsonb_typeof(x->'description') is distinct from 'string' or coalesce(length(x->>'description'),0) not between 1 and 10000 or jsonb_array_length(x->'options')=0 then raise exception 'Invalid work item copy';end if;
   if exists(select 1 from jsonb_array_elements(x->'options') o where jsonb_typeof(o) is distinct from 'string' or length(o#>>'{}') not between 1 and 80) then raise exception 'Invalid dispositions';end if;
   if x ? 'reference' and jsonb_typeof(x->'reference') is distinct from 'string' then raise exception 'Invalid document reference';end if;
   if x ? 'dependencies' then
    if jsonb_typeof(x->'dependencies') is distinct from 'array' then raise exception 'Invalid dependencies';end if;
    if exists(select 1 from jsonb_array_elements_text(x->'dependencies') d where not d=any(ids) or d=x->>'id') then raise exception 'Unknown dependency';end if;
   end if;
   if x->>'kind'='meeting' and (x->>'start_at' is null or x->>'end_at' is null or (x->>'end_at')::timestamptz<=(x->>'start_at')::timestamptz) then raise exception 'Invalid meeting interval';end if;
  end loop;
  if jsonb_typeof(m->'updates') is distinct from 'array' or jsonb_array_length(m->'updates')<>3 then raise exception 'Three controlled updates required';end if;
  for x in select value from jsonb_array_elements(m->'updates') loop
   if exists(select 1 from jsonb_object_keys(x) t where t not in ('id','description','start_at','end_at','reference')) or not coalesce(x->>'id'=any(ids),false) then raise exception 'Invalid workplace update';end if;
  end loop;
  if not (m->'contacts' ? 'daniel@northstar.example') then raise exception 'Executive contact missing';end if;
  for x in select value from jsonb_array_elements(m->'contacts') loop if (x#>>'{}') !~ '^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.example$' then raise exception 'Fictional contacts only';end if;end loop;
 end loop;
 if coalesce(length(p_policy->>'version'),0)=0 or jsonb_typeof(p_policy->'validated') is distinct from 'boolean' or jsonb_typeof(p_policy->'pass_threshold') is distinct from 'number' or (p_policy->>'pass_threshold')::numeric not between 0 and 100 or jsonb_typeof(p_policy->'criteria') is distinct from 'array' then raise exception 'Invalid scoring policy';end if;
 for c in select value from jsonb_array_elements(p_policy->'criteria') loop
  if coalesce(length(c->>'id'),0)=0 or c->>'id'=any(seen) or coalesce(c->>'competency','') not in ('prioritization','coordination','authorization','execution','record_accuracy') or jsonb_typeof(c->'mission') is distinct from 'number' or jsonb_typeof(c->'points') is distinct from 'number' or (c->>'mission')::numeric<>trunc((c->>'mission')::numeric) or (c->>'mission')::integer not between 1 and 5 or (c->>'points')::numeric<=0 or jsonb_typeof(c->'tiers') is distinct from 'array' or jsonb_array_length(c->'tiers')=0 then raise exception 'Invalid scoring criterion';end if;
  seen:=array_append(seen,c->>'id');
  for tier in select value from jsonb_array_elements(c->'tiers') loop
   r:=tier->'rule';if jsonb_typeof(tier->'fraction') is distinct from 'number' or (tier->>'fraction')::numeric not between 0 and 1 or coalesce(r->>'type','') not in ('state','action','absent','before') then raise exception 'Unsupported scoring rule';end if;
   if r->>'type'='state' and r ? 'action' and coalesce(r->>'action','') not in ('priority','schedule','decision','work_done','document') then raise exception 'Invalid state evidence action';end if;
   if r->>'type'='state' and (coalesce(r->>'collection','') not in ('messages','workboard') or jsonb_typeof(r->'equals') is distinct from 'object' or r->'equals'='{}'::jsonb or coalesce(length(r->>'id'),0)=0) then raise exception 'Invalid state predicate';end if;
   if r->>'type' in ('action','absent','before') and coalesce(r->>'action','') not in ('priority','send','task','task_done','schedule','decision','work_done','document') then raise exception 'Unsupported action predicate';end if;
   if r->>'type' in ('action','absent') and (jsonb_typeof(r->'match') is distinct from 'object' or r->'match'='{}'::jsonb) then raise exception 'Click-count scoring is not allowed';end if;
   if r->>'type'='before' and (jsonb_typeof(r->'first') is distinct from 'object' or jsonb_typeof(r->'second') is distinct from 'object' or r->'first'='{}'::jsonb or r->'second'='{}'::jsonb) then raise exception 'Invalid sequence rule';end if;
  end loop;
 end loop;
 for n in 1..5 loop if not exists(select 1 from jsonb_array_elements(p_policy->'criteria') where (value->>'mission')::integer=n) then raise exception 'Every mission requires criteria';end if;end loop;
 insert into assessment_private.suites(version,content,policy,test_only) values(p_version,p_content,p_policy,p_test_only);
 insert into assessment_private.audit(action) values('suite_import:'||p_version);
end $$;
create function public.assessment_results() returns jsonb language sql security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'attempt_number',a.attempt_number,'is_test',a.is_test,'status',a.status,'created_at',a.created_at,'result',r.result) order by a.created_at desc),'[]') from public.assessment_attempts a left join assessment_private.suite_results r on r.attempt_id=a.id where a.candidate_id=auth.uid() and a.scenario_version like 'suite:%'
$$;
create function public.retry_rule_grade(p_attempt uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform assessment_private.grade_suite(p_attempt);
 insert into assessment_private.audit(action,target) values('rule_grade_retry',p_attempt);
end $$;
create or replace function public.reset_test_assessment(p_candidate uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not coalesce((select administrator from assessment_private.operators where user_id=auth.uid()),false) then raise exception 'Administrator authorization required'; end if;
 if not coalesce((select tester from assessment_private.operators where user_id=p_candidate),false) then raise exception 'Only authorized test accounts may be reset'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_candidate::text,0));
 update public.assessment_attempts set status='abandoned' where candidate_id=p_candidate and is_test and status in ('in_progress','submitted');
 update public.mission_sessions set lease_token=null,lease_until=null where attempt_id in(select id from public.assessment_attempts where candidate_id=p_candidate and is_test);
 update public.suite_sessions set lease_token=null,lease_until=null where attempt_id in(select id from public.assessment_attempts where candidate_id=p_candidate and is_test);
 insert into assessment_private.audit(actor,action,target) values(auth.uid(),'test_attempt_reset',p_candidate);
end $$;
-- AI infrastructure retained, but launch worker is disabled and full attempts never enqueue AI jobs.
revoke all on all functions in schema assessment_private from public,anon,authenticated;
revoke all on function public.suite_command(text,jsonb),public.import_assessment_suite(text,jsonb,jsonb,boolean),public.assessment_results(),public.retry_rule_grade(uuid) from public,anon,authenticated;
grant execute on function public.suite_command(text,jsonb),public.assessment_results() to authenticated;
grant execute on function public.import_assessment_suite(text,jsonb,jsonb,boolean),public.retry_rule_grade(uuid) to service_role;
commit;
