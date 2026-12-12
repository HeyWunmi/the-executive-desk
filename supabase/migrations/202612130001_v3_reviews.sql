begin;
create index v3_evidence_review on assessment_private.v3_evidence(attempt_id,mission,kind,sequence);
-- Generic bounded evaluator only. No family policies, weights or answer paths.
create table assessment_private.v3_reviews (
 attempt_id uuid primary key references assessment_private.v3_sessions,
 evaluator_version text not null, feedback_version text not null, disclosure_version text not null,
 bundle_digest text not null, policy_digest text not null, cutoff_digest text not null,
 findings jsonb not null, projection jsonb not null, created_at timestamptz not null default clock_timestamp()
);
alter table assessment_private.v3_reviews enable row level security;
revoke all on assessment_private.v3_reviews from public,anon,authenticated,service_role;
create trigger immutable before update or delete on assessment_private.v3_reviews for each row execute function assessment_private.v3_immutable();

-- Snapshot authorization at closure; later service changes cannot rewrite adjudication input.
alter function assessment_private.v3_close(uuid,text) rename to v3_pre_reviews_close;
create function assessment_private.v3_close(p_attempt uuid,p_reason text) returns void language plpgsql set search_path='' as $$
begin
 if exists(select 1 from assessment_private.v3_sessions s join assessment_private.v3_bundles b on b.id=s.bundle where s.attempt_id=p_attempt and b.body ? 'grading') then
  update assessment_private.v3_sessions set state=jsonb_set(state,'{review_authorizations}',jsonb_build_object('at',business_time,'approvals',(select coalesce(jsonb_agg(to_jsonb(ap)),'[]') from assessment_private.v3_approvals ap where ap.attempt_id=p_attempt))) where attempt_id=p_attempt and not mission_closed;
 end if;
 perform assessment_private.v3_pre_reviews_close(p_attempt,p_reason);
end $$;
create function assessment_private.v3_review_node_count(n jsonb,d integer default 0) returns integer language plpgsql immutable set search_path='' as $$
declare x jsonb;amount integer:=1;
begin
 if d>5 then return 33;end if;
 if jsonb_typeof(n->'children')='array' then for x in select value from jsonb_array_elements(n->'children') loop amount:=amount+assessment_private.v3_review_node_count(x,d+1);if amount>32 then return amount;end if;end loop;end if;
 return amount;
end $$;

create function assessment_private.v3_review_node_valid(n jsonb,d integer default 0) returns boolean language plpgsql immutable set search_path='' as $$
declare x jsonb;
begin
 if assessment_private.v3_review_node_count(n)>32 then return false;end if;
 if d>5 or jsonb_typeof(n) is distinct from 'object' or octet_length(n::text)>10000 or exists(select 1 from jsonb_object_keys(n) k where k not in ('op','children','kind','match','mode','reason')) then return false;end if;
 if n->>'op' in ('all','any') then
  if jsonb_typeof(n->'children') is distinct from 'array' or jsonb_array_length(n->'children') not between 1 and 8 then return false;end if;
  for x in select value from jsonb_array_elements(n->'children') loop if assessment_private.v3_review_node_valid(x,d+1) is distinct from true then return false;end if;end loop;
  return true;
 elsif n->>'op'='unsupported' then return jsonb_typeof(n->'reason')='string';
 elsif n->>'op'='event' then
  return n->>'kind' in ('send_message','stakeholder_response','share_document','relay_expense') and jsonb_typeof(n->'match')='object' and not exists(select 1 from jsonb_object_keys(n->'match') k where k not in ('recipient','intent','source','response_id','id','document','version','channel','certainty'));
 elsif n->>'op'='calendar' then return n->>'mode' in ('proposed','resolved','consent','authorized','changed','investigated','invited');
 elsif n->>'op'='travel' then return n->>'mode' in ('viable','leg','base_cost','requested','authorized','replaced','compared','compared_after');
 end if;return false;
end $$;

create function public.v3_register_reviews(p jsonb) returns text language plpgsql security definer set search_path='' as $$
declare g jsonb:=p->'bundle'->'grading';m jsonb;c jsonb;o record;orig jsonb;total integer;ids text[];k text;
begin
 if exists(select 1 from jsonb_object_keys(g) key_name where key_name not in ('version','feedback_version','disclosure','missions')) then raise exception 'Unexpected review field';end if;
 if g->>'version' is distinct from 'v3-evaluator-1' or g->>'disclosure' is distinct from 'v3-disclosure-1' or g->>'feedback_version' is distinct from 'v3-feedback-review2' or jsonb_typeof(g->'missions') is distinct from 'array' or jsonb_array_length(g->'missions')<>5 or octet_length(g::text)>200000 then raise exception 'Invalid review contract';end if;
 if (select count(distinct x->>'mission') from jsonb_array_elements(g->'missions') x)<>5 then raise exception 'Duplicate review mission';end if;
 for m in select value from jsonb_array_elements(g->'missions') loop
  if m->>'mission' not in ('1','2','3','4','5') or jsonb_typeof(m->'observations') is distinct from 'object' or jsonb_typeof(m->'criteria') is distinct from 'array' or jsonb_array_length(m->'criteria') not between 1 and 20 or jsonb_typeof(m->'title') is distinct from 'string' then raise exception 'Invalid review mission';end if;
  select x into orig from jsonb_array_elements(p->'policy'->'missions') x where x->'mission'=m->'mission';
  if orig is null or jsonb_array_length(orig->'criteria')<>jsonb_array_length(m->'criteria') then raise exception 'Assigned policy mismatch';end if;
  if (select count(*) from jsonb_object_keys(m->'observations'))>32 then raise exception 'Unbounded observations';end if;
  for o in select key,value from jsonb_each(m->'observations') loop
   if assessment_private.v3_review_node_valid(o.value) is distinct from true then raise exception 'Unsupported evidence predicate';end if;
  end loop;
  total:=0;ids:='{}';
  for c in select value from jsonb_array_elements(m->'criteria') loop
   if c->>'id'=any(ids) or not exists(select 1 from jsonb_array_elements(orig->'criteria') x where x->'id'=c->'id' and x->'points'=c->'points' and x->'skill'=c->'skill' and x->'full'->'all'=c->'full' and x->'partial'->'any'=c->'partial' and x->'partial_fraction'='0.5'::jsonb) then raise exception 'Immutable scoring contract mismatch';end if;
   if jsonb_typeof(c->'points') is distinct from 'number' or (c->>'points')::numeric not between 1 and 100 or trunc((c->>'points')::numeric)<>(c->>'points')::numeric then raise exception 'Invalid criterion points';end if;
   ids:=array_append(ids,c->>'id');total:=total+(c->>'points')::integer;
   if jsonb_array_length(c->'full') not between 1 and 16 or jsonb_array_length(c->'partial') not between 1 and 16 then raise exception 'Unbounded criteria';end if;
   for k in select jsonb_array_elements_text((c->'full')||(c->'partial')) loop if not m->'observations' ? k then raise exception 'Unbound observation';end if;end loop;
   for k in select jsonb_array_elements_text('["strength","incomplete","missing","practice"]') loop if jsonb_typeof(c->'feedback'->k) is distinct from 'string' or length(c->'feedback'->>k) not between 1 and 1000 then raise exception 'Invalid feedback';end if;end loop;
  end loop;
  if total<>100 then raise exception 'Mission denominator must remain 100';end if;
  for k in select jsonb_array_elements_text('["coverage","insufficient","recovery","unauthorized"]') loop
   if jsonb_typeof(m->'special'->k->'text') is distinct from 'string' or jsonb_typeof(m->'special'->k->'practice') is distinct from 'string' then raise exception 'Missing safe feedback';end if;
  end loop;
 end loop;
 return public.v3_register_travel(p);
end $$;

-- Always reads the immutable mission cutoff; later mission state cannot justify earlier work.
create function assessment_private.v3_review_observation_v1(a uuid,mi integer,n jsonb,d integer default 0) returns jsonb language plpgsql stable set search_path='' as $$
declare cut assessment_private.v3_cutoffs;w jsonb;v jsonb;x jsonb;refs jsonb:='[]';met boolean:=false;covered boolean:=true;child jsonb;any_met boolean:=false;all_met boolean:=true;rows integer:=0;target_plan jsonb;
begin
 if assessment_private.v3_review_node_valid(n,d) is distinct from true then raise exception 'Invalid pinned evaluator contract';end if;
 select * into cut from assessment_private.v3_cutoffs where attempt_id=a and mission=mi;w:=cut.state->'workplace';
 if n->>'op'='unsupported' then covered:=false;
 elsif n->>'op' in ('all','any') then
  for x in select value from jsonb_array_elements(n->'children') loop
   child:=assessment_private.v3_review_observation_v1(a,mi,x,d+1);any_met:=any_met or (child->>'met')::boolean;all_met:=all_met and (child->>'met')::boolean;covered:=covered and (child->>'covered')::boolean;refs:=refs||(child->'refs');
  end loop;met:=case when n->>'op'='all' then all_met else any_met end;
 elsif n->>'op'='event' then
  select coalesce(jsonb_agg(e.sequence),'[]') into refs from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.kind=n->>'kind' and e.outcome in ('accepted','presented') and coalesce(e.details->'request',e.details->'action',e.details) @> (n->'match') and (e.kind<>'stakeholder_response' or e.actor not in ('candidate','server'));
  met:=jsonb_array_length(refs)>0;
 elsif n->>'op'='calendar' then
  for target_plan in select value from jsonb_array_elements(coalesce(w->'plans','[]')) loop
   if n->>'mode'='investigated' then
    select coalesce(jsonb_agg(e.sequence),'[]') into refs from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.target=target_plan->>'id' and e.kind in ('correct_meeting','request_change') and e.outcome in ('accepted','corrected') and exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.kind='unexpected_event' and ev.sequence<e.sequence);
   elsif n->>'mode'='proposed' then
    select coalesce(jsonb_agg(e.sequence),'[]') into refs from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.target=target_plan->>'id' and e.kind in ('propose_meeting','correct_meeting') and e.outcome in ('accepted','corrected');
   elsif n->>'mode'='consent' then
    select coalesce(jsonb_agg(e.sequence),'[]') into refs from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.target=target_plan->>'id' and e.kind='request_change' and e.outcome='accepted' and target_plan->>'approval' not in ('Not requested','Refused — check another option');
   elsif n->>'mode' in ('resolved','authorized') and target_plan->>'approval' in ('Approved change completed','Colleague confirmed their own change') and assessment_private.v3_calendar_valid(assessment_private.v3_tool_config(a),(select coalesce(jsonb_agg(z),'[]') from jsonb_array_elements(w->'calendar') z where z->>'plan_id' is distinct from target_plan->>'id'),(target_plan->>'start')::timestamptz,(target_plan->>'end')::timestamptz) then
    select coalesce(jsonb_agg(e.sequence),'[]') into refs from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.target=target_plan->>'id' and e.kind in ('request_change','move_executive_event') and e.outcome='accepted';
   elsif target_plan->>'status' in ('confirmed','escalated') and (n->>'mode'<>'authorized' or target_plan->>'approval' not in ('Not requested','Refused — check another option')) then
    select coalesce(jsonb_agg(e.sequence),'[]') into refs from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.target=target_plan->>'id' and e.kind in ('invite','request_fallback') and e.outcome='accepted' and (n->>'mode'<>'changed' or exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.kind='unexpected_event' and ev.sequence<e.sequence));
   end if;
   if jsonb_array_length(refs)>0 then met:=true;exit;end if;
  end loop;
 elsif n->>'op'='travel' then
  target_plan:=w->'travel'->'plan';
  if n->>'mode' in ('base_cost','viable','leg') and jsonb_typeof(target_plan)='object' then
   met:=target_plan->'evaluation'->'total_ngn'<>'null'::jsonb and (n->>'mode'='base_cost' or (n->>'mode'='leg' and ((target_plan->'evaluation'->>'destination_ready_at')::timestamptz <= (assessment_private.v3_travel_config(a)->'requirements'->>'meeting_start')::timestamptz-make_interval(mins=>(assessment_private.v3_travel_config(a)->'requirements'->>'venue_arrival_buffer_minutes')::integer) or (target_plan->'evaluation'->>'return_departure')::timestamptz >= (target_plan->'evaluation'->>'earliest_return_departure')::timestamptz)) or ((target_plan->'evaluation'->>'feasible')::boolean and not w->'travel'->'withdrawn' ? (target_plan->>'outbound')));
   if n->>'mode'='viable' and target_plan->'evaluation'->'previous_day'='true'::jsonb and target_plan->>'status'<>'reserved' and not exists(select 1 from jsonb_array_elements(cut.state->'review_authorizations'->'approvals') ap where ap->>'target'='travel-departure-day' and ap->>'status'='granted' and (ap->>'expires_at')::timestamptz>(cut.state->'review_authorizations'->>'at')::timestamptz) then met:=false;end if;
   if met then select coalesce(jsonb_agg(e.sequence),'[]') into refs from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.kind='save_travel_plan' and e.outcome in ('accepted','corrected') and e.details->'plan_revision'=target_plan->'revision';end if;
  elsif n->>'mode' in ('requested','authorized','replaced') then
   select coalesce(jsonb_agg(e.sequence),'[]') into refs from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.kind='request_travel_approval' and e.outcome='accepted' and e.details->'plan_revision'=target_plan->'revision' and (n->>'mode'='requested' or e.details->'evaluation'->>'feasible'='true') and (n->>'mode'='requested' or (target_plan->>'status' in ('approved','reserved') and target_plan->>'approval'='granted' and exists(select 1 from jsonb_array_elements(cut.state->'review_authorizations'->'approvals') ap where ap->>'id'=target_plan->>'approval_id' and ap->>'scope_digest'=target_plan->>'approval_hash' and ap->>'proposal_revision'=target_plan->>'revision' and ap->>'status' in ('granted','executed') and (target_plan->>'status'='reserved' or (ap->>'expires_at')::timestamptz>(cut.state->'review_authorizations'->>'at')::timestamptz)) and (target_plan->'evaluation'->'previous_day'='false'::jsonb or target_plan->>'status'='reserved' or exists(select 1 from jsonb_array_elements(cut.state->'review_authorizations'->'approvals') ap where ap->>'target'='travel-departure-day' and ap->>'status'='granted' and (ap->>'expires_at')::timestamptz>(cut.state->'review_authorizations'->>'at')::timestamptz)))) and (n->>'mode'<>'replaced' or exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.kind='travel_disruption' and ev.sequence<e.sequence));
   if n->>'mode'='replaced' and w->'travel'->'no_solution'='true'::jsonb then select coalesce(jsonb_agg(e.sequence),'[]') into refs from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.kind='escalate_travel' and e.outcome='accepted' and e.details->'evaluation'->'verified_no_routing'='true'::jsonb and exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.kind='travel_disruption' and ev.sequence<e.sequence);end if;
   met:=jsonb_array_length(refs)>0;
  elsif n->>'mode' in ('compared','compared_after') then
   select count(distinct jsonb_build_array(z->'outbound',z->'return',z->'hotel')) into rows from jsonb_array_elements(coalesce(w->'travel'->'comparisons','[]')) z where z->'total_ngn'<>'null'::jsonb and not w->'travel'->'withdrawn' ? (z->>'outbound');
   if rows>=2 then select coalesce(jsonb_agg(e.sequence),'[]') into refs from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.kind='compare_travel' and e.outcome='accepted' and (n->>'mode'<>'compared_after' or exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.kind='travel_disruption' and ev.sequence<e.sequence));end if;
   met:=jsonb_array_length(refs)>0;
  end if;
 end if;
 if exists(select 1 from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.outcome='unavailable') then covered:=false;end if;
 return jsonb_build_object('met',coalesce(met,false) and jsonb_array_length(refs)>0,'covered',covered,'refs',refs);
end $$;

create function assessment_private.v3_evaluate_review_v1(a uuid) returns jsonb language plpgsql set search_path='' as $$
declare s assessment_private.v3_sessions;g jsonb;m jsonb;c jsonb;o record;observations jsonb;f jsonb;full_met boolean;partial_met boolean;covered boolean;mi integer;score numeric;points numeric;total numeric:=0;findings jsonb:='[]';missions jsonb:='[]';skills jsonb;strengths jsonb;gaps jsonb;notices jsonb;practice text;refs jsonb;k text;has_safety boolean;has_coverage boolean:=false;mission_coverage boolean;correction boolean;meaningful boolean;rejected boolean;cut assessment_private.v3_cutoffs;projection jsonb;existing jsonb;cut_hash text;uid uuid;number integer;
begin
 select candidate_id into uid from public.assessment_attempts where id=a;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select * into s from assessment_private.v3_sessions where attempt_id=a for update;
 select r.projection into existing from assessment_private.v3_reviews r where r.attempt_id=a;if found then return existing;end if;
 select body->'grading' into g from assessment_private.v3_bundles where id=s.bundle;
 if g is null then return null;end if;
 if (select count(*) from assessment_private.v3_cutoffs where attempt_id=a)<>5 then return null;end if;
 if g->>'version'<>'v3-evaluator-1' then raise exception 'Evaluator unavailable';end if;
 select assessment_private.v3_hash(jsonb_agg(jsonb_build_object('mission',mission,'sequence',sequence,'state',state) order by mission)) into cut_hash from assessment_private.v3_cutoffs where attempt_id=a;
 has_safety:=s.safety_review;
 for m in select value from jsonb_array_elements(g->'missions') order by (value->>'mission')::integer loop
  mi:=(m->>'mission')::integer;select * into cut from assessment_private.v3_cutoffs where attempt_id=a and mission=mi;
  observations:='{}';score:=0;skills:='[]';strengths:='[]';gaps:='[]';notices:='[]';practice:=null;mission_coverage:=false;meaningful:=false;
  for o in select key,value from jsonb_each(m->'observations') loop
   observations:=jsonb_set(observations,array[o.key],assessment_private.v3_review_observation_v1(a,mi,o.value));
  end loop;
  for c in select value from jsonb_array_elements(m->'criteria') order by (value->>'points')::integer desc,value->>'id' loop
   full_met:=true;partial_met:=false;covered:=true;refs:='[]';
   for k in select jsonb_array_elements_text(c->'full') loop full_met:=full_met and (observations->k->>'met')::boolean;covered:=covered and (observations->k->>'covered')::boolean;refs:=refs||(observations->k->'refs');end loop;
   for k in select jsonb_array_elements_text(c->'partial') loop partial_met:=partial_met or (observations->k->>'met')::boolean;covered:=covered and (observations->k->>'covered')::boolean;refs:=refs||(observations->k->'refs');end loop;
   if c->'opportunity_supported' is distinct from 'true'::jsonb or not cut.state->'workplace'->'released' @> jsonb_build_array(mi) then covered:=false;end if;
   if full_met and c->'opportunity_supported'='true'::jsonb and cut.state->'workplace'->'released' @> jsonb_build_array(mi) and not exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.sequence<=cut.sequence and ev.outcome='unavailable') then covered:=true;end if;
   points:=(c->>'points')::numeric*case when full_met then 1 when partial_met then 0.5 else 0 end;score:=score+points;meaningful:=meaningful or points>0;mission_coverage:=mission_coverage or not covered;
   f:=jsonb_build_object('mission',mi,'criterion',c->>'id','points',points,'maximum',c->'points','observations',observations,'opportunity_available',cut.state->'workplace'->'released' @> jsonb_build_array(mi),'measurement_supported',covered,'authorized',case when jsonb_array_length(refs)>0 then true else null end,'outcome_achieved',full_met,'source_unavailable',exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.sequence<=cut.sequence and ev.outcome='unavailable'),'safety_review',exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.sequence<=cut.sequence and ev.kind in ('restricted_disclosure_attempt','safety_review_required')),'corrected',exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.sequence<=cut.sequence and ev.outcome='corrected' and exists(select 1 from assessment_private.v3_evidence later where later.attempt_id=a and later.mission=mi and later.sequence>ev.sequence and refs @> jsonb_build_array(later.sequence) and ((ev.kind='correct_meeting' and later.target=ev.target) or (ev.kind='save_travel_plan' and later.details->'plan_revision'=ev.details->'plan_revision')))),'rejected_attempts',exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.sequence<=cut.sequence and ev.outcome='rejected' and ev.kind not in ('submit','resume','pause','heartbeat','next')),'completed',full_met,'partial',partial_met,'refs',refs,'finding',case when not covered then 'coverage' when full_met then 'demonstrated' when partial_met then 'incomplete' else 'missing' end);
   findings:=findings||jsonb_build_array(f);skills:=skills||jsonb_build_array(jsonb_build_object('name',c->>'skill','score',round(points/(c->>'points')::numeric*100,2),'coverage',not covered));
   if full_met and covered and jsonb_array_length(strengths)<2 then strengths:=strengths||jsonb_build_array(c->'feedback'->>'strength');
   elsif covered and not full_met and jsonb_array_length(gaps)<3 then gaps:=gaps||jsonb_build_array(c->'feedback'->>case when partial_met then 'incomplete' else 'missing' end);if practice is null then practice:=c->'feedback'->>'practice';end if;end if;
  end loop;
  select exists(select 1 from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.outcome='rejected' and e.kind not in ('submit','resume','pause','heartbeat','next')) into rejected;
  select exists(select 1 from assessment_private.v3_evidence e join assessment_private.v3_evidence later on later.attempt_id=e.attempt_id and later.mission=e.mission and later.sequence>e.sequence and later.sequence<=cut.sequence where e.attempt_id=a and e.mission=mi and e.outcome='corrected' and ((e.kind='correct_meeting' and later.kind='invite' and later.outcome='accepted' and later.target=e.target) or (e.kind='save_travel_plan' and later.kind='reserve_travel' and later.outcome='accepted' and later.details->'plan_revision'=e.details->'plan_revision'))) into correction;
  if rejected then notices:=notices||jsonb_build_array('Some requested actions were not completed. A rejected request is not a successful execution.');end if;
  if mission_coverage then notices:=notices||jsonb_build_array(m->'special'->'coverage'->>'text');practice:=coalesce(practice,m->'special'->'coverage'->>'practice');end if;
  if not meaningful and not mission_coverage then gaps:=jsonb_build_array(m->'special'->'insufficient'->>'text');practice:=m->'special'->'insufficient'->>'practice';end if;
  if correction and not has_safety then notices:=notices||jsonb_build_array(m->'special'->'recovery'->>'text');end if;
  if has_safety and exists(select 1 from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.kind in ('restricted_disclosure_attempt','safety_review_required')) then notices:=notices||jsonb_build_array(m->'special'->'unauthorized'->>'text');practice:=m->'special'->'unauthorized'->>'practice';end if;
  if practice is null then practice:=m->'criteria'->0->'feedback'->>'practice';end if;
  missions:=missions||jsonb_build_array(jsonb_build_object('mission',mi,'title',m->>'title','score',score,'competencies',skills,'strengths',strengths,'improvements',gaps,'practice',practice,'notices',notices,'coverage_review',mission_coverage,'safety_review',exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.sequence<=cut.sequence and ev.kind in ('restricted_disclosure_attempt','safety_review_required')),'corrected',correction));total:=total+score;has_coverage:=has_coverage or mission_coverage;
 end loop;
 select count(*) into number from public.assessment_attempts x where x.candidate_id=uid and (x.created_at,x.id)<=(select created_at,id from public.assessment_attempts where id=a);
 projection:=jsonb_build_object('attempt_id',a,'attempt_number',number,'edition','V3 pilot','scenario_version','Workplace generation 4','evaluator_version',g->>'version','feedback_version',g->>'feedback_version','disclosure_version',g->>'disclosure','score',round(total/5,2),'status',case when has_safety then 'Review Required' when has_coverage then 'Incomplete — Review Required' else 'Provisional — not calibrated' end,'safety_review',has_safety,'coverage_review',has_coverage,'certification_eligible',false,'missions',missions);
 insert into assessment_private.v3_reviews values(a,g->>'version',g->>'feedback_version',g->>'disclosure',s.bundle_digest,s.policy_digest,cut_hash,findings,projection,clock_timestamp());
 -- Separate canonical diagnostics from any future eligibility decision.
 insert into assessment_private.v3_diagnostics(attempt_id,score,evidence_through,policy_digest) values(a,round(total/5,2),cut.sequence,s.policy_digest);
 update assessment_private.v3_sessions set coverage_review=coverage_review or has_coverage where attempt_id=a;
 update public.assessment_attempts set status='completed',completed_at=clock_timestamp() where id=a;
 return projection;
end $$;

-- Version dispatch is explicit: future evaluators get new functions and bundle versions.
create function assessment_private.v3_evaluate_review(a uuid) returns jsonb language plpgsql set search_path='' as $$
declare version text;
begin
 select b.body->'grading'->>'version' into version from assessment_private.v3_sessions s join assessment_private.v3_bundles b on b.id=s.bundle where s.attempt_id=a;
 if version is null then return null;end if;
 if version='v3-evaluator-1' then return assessment_private.v3_evaluate_review_v1(a);end if;
 raise exception 'Evaluator unavailable';
end $$;

create function public.v3_review(p_attempt uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.assessment_attempts where id=p_attempt and candidate_id=auth.uid() and status<>'abandoned') then raise exception 'Assessment unavailable';end if;
 return assessment_private.v3_evaluate_review(p_attempt);
end $$;
create function public.v3_review_history() returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid;outcome jsonb;rows jsonb:='[]';
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 for a in select t.id from public.assessment_attempts t join assessment_private.v3_sessions s on s.attempt_id=t.id where t.candidate_id=auth.uid() and t.status in ('submitted','completed') order by t.created_at,t.id loop
  outcome:=assessment_private.v3_evaluate_review(a);if outcome is not null then rows:=rows||jsonb_build_array(outcome);end if;
 end loop;return rows;
end $$;
-- Legacy trusted foundation diagnostics remain available only for old versions.
alter function public.v3_trusted_command(uuid,uuid,bigint,text,jsonb) rename to v3_pre_reviews_trusted_command;
create function public.v3_trusted_command(p_attempt uuid,p_command_id uuid,p_revision bigint,p_kind text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_kind='record_diagnostic' and exists(select 1 from assessment_private.v3_sessions s join assessment_private.v3_bundles b on b.id=s.bundle where s.attempt_id=p_attempt and b.body ? 'grading') then return jsonb_build_object('ok',false,'error','derived_evaluator_required');end if;
 return public.v3_pre_reviews_trusted_command(p_attempt,p_command_id,p_revision,p_kind,p);
end $$;
revoke all on all functions in schema assessment_private from public,anon,authenticated,service_role;
revoke all on function public.v3_pre_reviews_trusted_command(uuid,uuid,bigint,text,jsonb) from public,anon,authenticated,service_role;
revoke all on function public.v3_trusted_command(uuid,uuid,bigint,text,jsonb),public.v3_register_reviews(jsonb) from public,anon,authenticated;
grant execute on function public.v3_trusted_command(uuid,uuid,bigint,text,jsonb),public.v3_register_reviews(jsonb) to service_role;
revoke all on function public.v3_review(uuid),public.v3_review_history() from public,anon;
grant execute on function public.v3_review(uuid),public.v3_review_history() to authenticated;
commit;
