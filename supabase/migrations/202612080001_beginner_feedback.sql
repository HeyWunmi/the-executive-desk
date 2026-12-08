begin;
-- Forward-only. Existing versioned policies and stored results are not rewritten.
create or replace function assessment_private.grade_suite(p_attempt uuid) returns void language plpgsql set search_path='' as $$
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
    evidence_detail:=evidence_detail||jsonb_build_array(jsonb_build_object('critical_failed',coalesce((c->>'critical')::boolean,false) and best=0,'criterion',c->>'id','policy_explanation',c->>'explanation','mission',m,'competency',c->>'competency','earned',points*best,'possible',points,'evidence_ids',refs,'explanation',case when best=1 then 'Recorded evidence meets this criterion.' when best>0 then 'Recorded evidence meets a partial-credit condition.' else 'Recorded evidence does not meet this criterion.' end));
    mp:=mp+points;me:=me+points*best;
   end loop;
   if mp<=0 then raise exception 'Missing mission scoring policy';end if;
   possible:=possible+mp;earned:=earned+me;
   mission_scores:=mission_scores||jsonb_build_array(jsonb_build_object('mission',m,'score',round(100*me/mp,2)));
  end loop;
  select coalesce(jsonb_agg(x),'[]') into competency from (select value->>'competency' as skill,round(100*sum((value->>'earned')::numeric)/sum((value->>'possible')::numeric),2) as score from jsonb_array_elements(evidence_detail) where (value->>'possible')::numeric>0 group by value->>'competency' order by value->>'competency') x;
  -- Feedback is generic per skill: no predicates, thresholds, criterion IDs or model answers.
  select coalesce(jsonb_agg(jsonb_build_object('skill',skill.value->>'skill','review_missions',(select coalesce(jsonb_agg(distinct (d->>'mission')::integer),'[]') from jsonb_array_elements(evidence_detail) d where d->>'competency'=skill.value->>'skill' and (d->>'earned')::numeric<(d->>'possible')::numeric),
  'summary',case when (skill.value->>'score')::numeric=100 then case skill.value->>'skill'
   when 'prioritization' then 'Your saved priorities matched the measured workplace needs.'
   when 'coordination' then 'Your recorded arrangements met the checked coordination requirements.'
   when 'authorization' then 'Your recorded decisions met the measured approval and information-sharing requirements.'
   when 'execution' then 'Your saved completion order met the checked dependencies.'
   when 'record_accuracy' then 'Your saved references matched the checked records.'
   else 'Your saved actions met the measured requirements for this skill.' end else case skill.value->>'skill'
   when 'prioritization' then 'Some priority decisions did not meet the measured requirements. Compare deadlines and the consequences of delay before choosing a priority.'
   when 'coordination' then 'Some coordination steps were missing or incomplete. Check availability, record an owner and tell affected people what will happen next.'
   when 'authorization' then 'Some decisions did not meet the authority requirements. Check who can approve or receive information before acting; record who will make the decision.'
   when 'execution' then 'Some follow-through was missing or out of order. Check dependencies and complete the required earlier work before recording the next step.'
   when 'record_accuracy' then 'Some saved records did not match the required information. Check the source and save the corrected reference before finishing.'
   else 'Review the saved work in the missions listed below.' end end,'evidence_ids',(select coalesce(jsonb_agg(distinct e),'[]') from jsonb_array_elements(evidence_detail) d cross join lateral jsonb_array_elements(d->'evidence_ids') e where d->>'competency'=skill.value->>'skill' and (d->>'earned')::numeric>0))),'[]') into feedback from jsonb_array_elements(competency) skill;
  insert into assessment_private.suite_results values(p_attempt,jsonb_build_object('score',round(100*earned/possible,2),'missions',mission_scores,'competencies',competency,'feedback',feedback,'decision',case when not (policy->>'validated')::boolean then 'provisional' when critical or 100*earned/possible<(policy->>'pass_threshold')::numeric then 'fail' else 'pass' end,'safety_review_required',critical,'safety_review_missions',(select coalesce(jsonb_agg(distinct (d->>'mission')::integer),'[]') from jsonb_array_elements(evidence_detail) d where (d->>'critical_failed')::boolean),'test_only',(select test_only from assessment_private.suites where 'suite:'||version=a.scenario_version),'is_test',a.is_test,'certification_eligible',false,'policy_version',policy->>'version'));
  update assessment_private.suite_grades set status='complete',policy_version=policy->>'version',detail=evidence_detail,last_error=null where attempt_id=p_attempt;
  update public.assessment_attempts set status='completed',completed_at=clock_timestamp() where id=p_attempt;
 exception when others then
  update assessment_private.suite_grades set status='exception',last_error='Evidence or scoring policy could not be evaluated; administrator investigation required.' where attempt_id=p_attempt;
 end;
end $$;
create or replace function public.import_assessment_suite(p_version text,p_content jsonb,p_policy jsonb,p_test_only boolean default true)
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
  if coalesce(length(c->>'id'),0)=0 or c->>'id'=any(seen) or coalesce(c->>'competency','') not in ('prioritization','coordination','authorization','execution','record_accuracy') or jsonb_typeof(c->'mission') is distinct from 'number' or jsonb_typeof(c->'points') is distinct from 'number' or (c->>'mission')::numeric<>trunc((c->>'mission')::numeric) or (c->>'mission')::integer not between 1 and 5 or (c->>'points')::numeric<0 or ((c->>'points')::numeric=0 and not coalesce((c->>'critical')::boolean,false)) or jsonb_typeof(c->'tiers') is distinct from 'array' or jsonb_array_length(c->'tiers')=0 then raise exception 'Invalid scoring criterion';end if;
  seen:=array_append(seen,c->>'id');
  for tier in select value from jsonb_array_elements(c->'tiers') loop
   r:=tier->'rule';
   if (c->>'points')::numeric=0 and (r->>'type' is distinct from 'absent' or (tier->>'fraction')::numeric is distinct from 1) then raise exception 'Zero-point gates must be critical absence checks';end if;
if jsonb_typeof(tier->'fraction') is distinct from 'number' or (tier->>'fraction')::numeric not between 0 and 1 or coalesce(r->>'type','') not in ('state','action','absent','before') then raise exception 'Unsupported scoring rule';end if;
   if r->>'type'='state' and r ? 'action' and coalesce(r->>'action','') not in ('priority','schedule','decision','work_done','document') then raise exception 'Invalid state evidence action';end if;
   if r->>'type'='state' and (coalesce(r->>'collection','') not in ('messages','workboard') or jsonb_typeof(r->'equals') is distinct from 'object' or r->'equals'='{}'::jsonb or coalesce(length(r->>'id'),0)=0) then raise exception 'Invalid state predicate';end if;
   if r->>'type' in ('action','absent','before') and coalesce(r->>'action','') not in ('priority','send','task','task_done','schedule','decision','work_done','document') then raise exception 'Unsupported action predicate';end if;
   if r->>'type' in ('action','absent') and (jsonb_typeof(r->'match') is distinct from 'object' or r->'match'='{}'::jsonb) then raise exception 'Click-count scoring is not allowed';end if;
   if r->>'type'='before' and (jsonb_typeof(r->'first') is distinct from 'object' or jsonb_typeof(r->'second') is distinct from 'object' or r->'first'='{}'::jsonb or r->'second'='{}'::jsonb) then raise exception 'Invalid sequence rule';end if;
  end loop;
 end loop;
 for n in 1..5 loop if not exists(select 1 from jsonb_array_elements(p_policy->'criteria') where (value->>'mission')::integer=n and (value->>'points')::numeric>0) then raise exception 'Every mission requires criteria';end if;end loop;
 insert into assessment_private.suites(version,content,policy,test_only) values(p_version,p_content,p_policy,p_test_only);
 insert into assessment_private.audit(action) values('suite_import:'||p_version);
end $$;
revoke all on function assessment_private.grade_suite(uuid) from public,anon,authenticated;
revoke all on function public.import_assessment_suite(text,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.import_assessment_suite(text,jsonb,jsonb,boolean) to service_role;
commit;
