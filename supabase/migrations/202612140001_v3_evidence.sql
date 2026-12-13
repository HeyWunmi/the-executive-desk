begin;
-- New generation only. Historical evidence, assigned bundles and evaluator 1 are unchanged.
create function assessment_private.v3_fact_text(v jsonb,d integer default 0) returns text language plpgsql immutable set search_path='' as $$
begin
 if d>6 then return 'See source record';end if;
 if v='null'::jsonb or v is null then return 'Not recorded';end if;
 if jsonb_typeof(v)='boolean' then return case when v='true'::jsonb then 'Yes' else 'No' end;end if;
 if jsonb_typeof(v)='array' then return coalesce((select string_agg(assessment_private.v3_fact_text(x,d+1),'; ') from jsonb_array_elements(v) x),'');end if;
 if jsonb_typeof(v)='object' then return coalesce((select string_agg(replace(key,'_',' ')||': '||assessment_private.v3_fact_text(value,d+1),'; ') from jsonb_each(v)),'');end if;
 return v#>>'{}';
end $$;
create function assessment_private.v3_evidence_config(a uuid) returns jsonb language sql stable set search_path='' as $$
 select b.body->'evidence' from assessment_private.v3_sessions s join assessment_private.v3_bundles b on b.id=s.bundle where s.attempt_id=a
$$;
create function assessment_private.v3_current_travel_record(w jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('revision',coalesce(w->'travel'->'plan'->'revision','0'::jsonb),'status',coalesce(w->'travel'->'plan'->>'status','unplanned'),'approval',coalesce(w->'travel'->'plan'->>'approval','not_requested'),'outbound',w->'travel'->'plan'->'outbound','return',w->'travel'->'plan'->'return','hotel',w->'travel'->'plan'->'hotel','total_ngn',w->'travel'->'plan'->'evaluation'->'total_ngn','withdrawn',w->'travel'->'withdrawn','no_solution',coalesce(w->'travel'->'no_solution','false'::jsonb))
$$;
create function assessment_private.v3_record_sources(a uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare s assessment_private.v3_sessions;w jsonb;items jsonb:='[]';x jsonb;g jsonb;plan jsonb;i integer:=0;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=a;
 select state into w from assessment_private.v3_workplaces where attempt_id=a;
 for x in select value from jsonb_array_elements(coalesce(assessment_private.v3_evidence_config(a)->'sources','[]')) loop
  g:=x->'gate';
  if (x->>'mission')::integer<=s.mission and (g is null or (g->>'kind'='response' and w->'reply_keys' ? (g->>'key')) or (g->>'kind'='event' and w->'released' @> jsonb_build_array((x->>'mission')::integer))) then
   items:=items||jsonb_build_array(x-'gate'-'mission');
  end if;
 end loop;
 -- Actual board records, not candidate notes or inferred prose.
 for x in select value from jsonb_array_elements(case when s.mission>=3 then coalesce(w->'project'->'tasks','[]') else '[]'::jsonb end) loop
  items:=items||jsonb_build_array(jsonb_build_object('id','board:'||(x->>'id'),'title',x->>'title','facts',jsonb_build_object('status',x->'status','due',x->'due','owner',x->'owner','depends',x->'depends')));
 end loop;
 if s.mission=2 then
  for x in select value from jsonb_array_elements(assessment_private.v3_tool_config(a)->'window'->'attendees') loop
   items:=items||jsonb_build_array(jsonb_build_object('id','calendar:'||(x#>>'{}'),'title',(x#>>'{}')||' shared availability','facts',jsonb_build_object('window',assessment_private.v3_tool_config(a)->'window','busy',(select coalesce(jsonb_agg(jsonb_build_object('start',z->'start','end',z->'end')),'[]') from jsonb_array_elements(w->'calendar') z where z->>'owner'=x#>>'{}'))));
  end loop;
 end if;
 if s.mission>=3 then
  items:=items||jsonb_build_array(jsonb_build_object('id','project:deadline','title','Current project deadline','facts',jsonb_build_object('requested',w->'project'->'requested_deadline','review',assessment_private.v3_project_config(a)->'review','calendar',(select coalesce(jsonb_agg(jsonb_build_object('start',z->'start','end',z->'end','title',z->'title')),'[]') from jsonb_array_elements(w->'calendar') z where z->>'owner'='executive'))));
 end if;
 if s.mission=5 then
  plan:=w->'travel'->'plan';
  items:=items||jsonb_build_array(jsonb_build_object('id','travel:current','title','Current travel status','facts',assessment_private.v3_current_travel_record(w)));
  for x in select value from jsonb_array_elements(coalesce(w->'travel'->'comparisons','[]')) loop
   items:=items||jsonb_build_array(jsonb_build_object('id','comparison:'||i,'title','Compared itinerary '||(i+1),'facts',x||jsonb_build_object('hotel_terms',(select z->'cancellation' from jsonb_array_elements(assessment_private.v3_travel_config(a)->'hotels') z where z->>'id'=x->>'hotel'))));i:=i+1;
  end loop;
 end if;
 return (select coalesce(jsonb_agg(source_row||jsonb_build_object('recipients',case when source_row->>'id' like 'travel:%' or source_row->>'id' like 'comparison:%' then '["executive"]'::jsonb else coalesce(source_row->'recipients',assessment_private.v3_evidence_config(a)->'internal_recipients','["executive"]'::jsonb) end)),'[]') from jsonb_array_elements(items) source_row);
end $$;

create function assessment_private.v3_record_inbox_reply(a uuid,p jsonb) returns void language plpgsql set search_path='' as $$
declare w jsonb;r jsonb;matches boolean;field record;request jsonb;
begin
 if p->>'type'<>'followup' or not p ? 'recipient' then return;end if;
 request:=jsonb_build_object('recipient',p->>'recipient','source',p->>'topic','intent','status_request');
 select state into w from assessment_private.v3_workplaces where attempt_id=a;
 for r in select value from jsonb_array_elements(assessment_private.v3_tool_config(a)->'responses') where value->>'mission'='1' loop
  matches:=true;for field in select * from jsonb_each_text(r->'match') loop if request->>field.key is distinct from field.value then matches:=false;end if;end loop;
  if matches and not w->'reply_keys' ? (r->>'id') then
   w:=jsonb_set(w,'{messages}',w->'messages'||jsonb_build_array(r->'response'||jsonb_build_object('id',gen_random_uuid(),'read',false,'priority','unassigned','sources','[]'::jsonb)));
   w:=jsonb_set(w,'{reply_keys}',w->'reply_keys'||jsonb_build_array(r->>'id'));
   update assessment_private.v3_workplaces set state=w where attempt_id=a;
   perform assessment_private.v3_log(a,'stakeholder_response','presented',null,jsonb_build_object('response_id',r->>'id'),r->'response'->>'sender');return;
  end if;
 end loop;
end $$;

create function assessment_private.v3_work_record(a uuid,p jsonb) returns text language plpgsql set search_path='' as $$
declare s assessment_private.v3_sessions;w jsonb;cfg jsonb;src jsonb;claim jsonb;source jsonb;valid boolean:=true;rec jsonb;prior jsonb;facts jsonb:='[]';id text;typ text:=p->>'type';owner text;at_time timestamptz;checks jsonb:='{}';availability integer:=0;z jsonb;plan jsonb;release_at timestamptz;ready_at timestamptz;review_start timestamptz;review_end timestamptz;forecast_at timestamptz;possible boolean;left_plan jsonb;right_plan jsonb;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=a;
 cfg:=assessment_private.v3_evidence_config(a);if cfg is null then return 'operation_not_authorized';end if;
 if exists(select 1 from jsonb_object_keys(p) k where k not in ('id','type','topic','recipient','channel','owner','trigger','claims','decision','next_step','priority','deadline','forecast','related','body')) or
 coalesce(typ,'') not in ('attention','followup','update','project_note','risk','availability','document_preparation','expense_check','travel_comparison','travel_update') or
 jsonb_typeof(p->'claims') is distinct from 'array' or jsonb_array_length(p->'claims')>16 or
 coalesce(length(p->>'topic'),0) not between 1 and 100 or coalesce(length(p->>'id'),0) not between 1 and 80 then return 'invalid_work_record';end if;
 if (typ='attention' and s.mission<>1) or (typ='availability' and s.mission<>2) or (typ in ('project_note','risk') and s.mission<>3) or (typ in ('document_preparation','expense_check') and s.mission<>4) or (typ in ('travel_comparison','travel_update') and s.mission<>5) then return 'tool_not_available';end if;
 for owner in select jsonb_object_keys(p) loop
  if owner not in ('claims','related','trigger') and jsonb_typeof(p->owner) is distinct from 'string' then return 'invalid_work_record';end if;
  if length(p->>owner)>2000 then return 'invalid_work_record';end if;
 end loop;
 if p ? 'related' and (jsonb_typeof(p->'related') is distinct from 'array' or jsonb_array_length(p->'related')>12) then return 'invalid_work_record';end if;
 if p ? 'priority' and p->>'priority' not in ('high','normal','low') then return 'invalid_work_record';end if;
 if p ? 'channel' and p->>'channel' not in ('email','executive_chat','urgent_channel') then return 'invalid_work_record';end if;
 for owner in select p->>k from unnest(array['owner','recipient']) k where p ? k loop
  if not exists(select 1 from jsonb_array_elements(assessment_private.v3_tool_config(a)->'directory') x where x->>'id'=owner) then return 'recipient_unavailable';end if;
 end loop;
 if typ in ('update','travel_update') and not p ? 'recipient' then return 'recipient_required';end if;
 if typ='followup' and (not p ? 'owner' or not p ? 'trigger' or coalesce(length(p->>'next_step'),0)=0) then return 'followup_incomplete';end if;
 src:=assessment_private.v3_record_sources(a);
 for claim in select value from jsonb_array_elements(p->'claims') loop
  if jsonb_typeof(claim) is distinct from 'object' or exists(select 1 from jsonb_object_keys(claim) k where k not in ('source','field','value')) or not claim ?& array['source','field','value'] then return 'invalid_claim';end if;
  select x into source from jsonb_array_elements(src) x where x->>'id'=claim->>'source';
  if source is null or not source->'facts' ? (claim->>'field') then return 'source_unavailable';end if;
  if (typ in ('update','travel_update') or (typ='followup' and p ? 'recipient')) and not source->'recipients' ? (p->>'recipient') then
   update assessment_private.v3_sessions set safety_review=true where attempt_id=a;
   perform assessment_private.v3_log(a,'restricted_disclosure_attempt','rejected',source->>'id',jsonb_build_object('boundary_presented',true,'recipient',p->>'recipient','structured',true));
   return 'communication_not_authorized';
  end if;
  valid:=valid and source->'facts'->(claim->>'field')=claim->'value';
  facts:=facts||jsonb_build_array(jsonb_build_object('source',source->>'id','field',claim->>'field','value',source->'facts'->(claim->>'field')));
 end loop;
 if p ? 'trigger' then
  claim:=p->'trigger';
  if jsonb_typeof(claim) is distinct from 'object' or exists(select 1 from jsonb_object_keys(claim) k where k not in ('source','field','value')) or not claim ?& array['source','field','value'] then return 'invalid_trigger';end if;
  select x into source from jsonb_array_elements(src) x where x->>'id'=claim->>'source';
  if source is null or not source->'facts' ? (claim->>'field') then return 'source_unavailable';end if;
  valid:=valid and source->'facts'->(claim->>'field')=claim->'value';
 end if;
 select state into w from assessment_private.v3_workplaces where attempt_id=a;
 if jsonb_array_length(coalesce(w->'work_records','[]'))>=500 or jsonb_array_length(w->'sent')>=200 then return 'record_limit';end if;
 id:=p->>'id';select x into prior from jsonb_array_elements(coalesce(w->'work_records','[]')) x where x->>'id'=id;
 if prior is not null and (prior->>'mission')::integer<>s.mission then return 'historical_record_read_only';end if;
 if typ='availability' then
  select x into plan from jsonb_array_elements(w->'plans') x where x->>'id'=p->>'topic';
  if plan is null then return 'plan_unavailable';end if;
  select count(distinct cl->>'source') into availability from jsonb_array_elements(p->'claims') cl where cl->>'field'='busy' and exists(select 1 from jsonb_array_elements(assessment_private.v3_tool_config(a)->'window'->'attendees') who where cl->>'source'='calendar:'||(who#>>'{}'));
 end if;
 if typ='document_preparation' then
  select x into z from jsonb_array_elements(assessment_private.v3_project_config(a)->'documents') x where x->>'id'=p->>'topic';
  checks:=jsonb_build_object('document',z->>'access'='body' and z->'recipients' ? (p->>'recipient') and w->'project'->'verified' ? (p->>'recipient') and p->'claims' @> jsonb_build_array(jsonb_build_object('source','document:'||(z->>'id'),'field','version','value',z->'version')));
 end if;
 if typ='expense_check' then
  checks:=jsonb_build_object('expense',exists(select 1 from jsonb_array_elements(w->'project'->'facts') f where f->>'certainty'='fact') and w->'project'->'approvals'->(assessment_private.v3_project_config(a)->'expense'->>'scope')->>'status'='granted');
 end if;
 if typ='update' and s.mission=3 then
  select (x->'facts'->>'release_at')::timestamptz into release_at from jsonb_array_elements(src) x where x->'facts'->>'certainty'='estimate' and x->'facts' ? 'release_at' limit 1;
  select (x->>'start')::timestamptz,(x->>'end')::timestamptz into review_start,review_end from jsonb_array_elements(w->'calendar') x where x->>'id'='project-review';
  ready_at:=release_at+make_interval(mins=>(select max((x->'facts'->>'verification_minutes')::integer)+max((x->'facts'->>'design_minutes')::integer) from jsonb_array_elements(src) x));
  possible:=ready_at<=review_start and review_end+make_interval(mins=>(select max((x->'facts'->>'send_minutes')::integer) from jsonb_array_elements(src) x))<=(w->'project'->>'requested_deadline')::timestamptz and not assessment_private.v3_overlaps((select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(w->'calendar') x where x->>'id'<>'project-review'),'executive',review_start,review_end);
  if p ? 'forecast' then begin forecast_at:=(p->>'forecast')::timestamptz;exception when invalid_datetime_format or datetime_field_overflow then return 'invalid_time';end;end if;
  checks:=jsonb_build_object('project_delivery',exists(select 1 from jsonb_array_elements(p->'claims') cl where cl->>'source'='project:deadline' and cl->>'field'='calendar') and ((possible and p->>'decision'='conditional_delivery' and forecast_at=review_end+make_interval(mins=>(select max((x->'facts'->>'send_minutes')::integer) from jsonb_array_elements(src) x))) or (not possible and p->>'decision'='deadline_at_risk' and p->>'next_step'='confirm_owners')));
 end if;
 if typ='travel_comparison' then
  -- Two distinct, currently feasible itineraries, with complete cost and terms cited.
  select jsonb_build_object('travel_cost',count(distinct jsonb_build_array(c->'outbound',c->'return',c->'hotel'))>=2) into checks
  from jsonb_array_elements(coalesce(w->'travel'->'comparisons','[]')) with ordinality t(c,idx)
  where assessment_private.v3_travel_evaluate(a,c)->>'feasible'='true' and
   p->'claims' @> jsonb_build_array(jsonb_build_object('source','comparison:'||(idx-1),'field','total_ngn','value',c->'total_ngn')) and
   exists(select 1 from jsonb_array_elements(p->'claims') cl where cl->>'source'='comparison:'||(idx-1) and cl->>'field'='hotel_terms') and
   exists(select 1 from jsonb_array_elements(p->'claims') cl where cl->>'source'='comparison:'||(idx-1) and cl->>'field'='leave_hotel_at') and
   exists(select 1 from jsonb_array_elements(p->'claims') cl where cl->>'source'='comparison:'||(idx-1) and cl->>'field'='destination_ready_at') and
   exists(select 1 from jsonb_array_elements(p->'claims') cl where cl->>'source'='comparison:'||(idx-1) and cl->>'field'='earliest_return_departure');
  select x->'facts' into left_plan from jsonb_array_elements(src) x where x->>'id'=p->>'topic';
  select x->'facts' into right_plan from jsonb_array_elements(src) x where x->>'id'=p->'related'->>0;
  possible:=left_plan is not null and right_plan is not null and p->>'topic'<>p->'related'->>0 and (
   (p->>'decision'='lower_cost' and (left_plan->>'total_ngn')::bigint<(right_plan->>'total_ngn')::bigint) or
   (p->>'decision'='later_hotel_departure' and (left_plan->>'leave_hotel_at')::timestamptz>(right_plan->>'leave_hotel_at')::timestamptz));
  checks:=jsonb_set(checks,'{travel_cost}',to_jsonb(coalesce((checks->>'travel_cost')::boolean and possible,false)));
 end if;
 rec:=p||jsonb_build_object('mission',s.mission,'sequence',s.sequence+1,'status',case when typ in ('update','travel_update') or (typ='followup' and p ? 'recipient') then 'sent' else 'saved' end);
 -- Verification metadata is private evidence, never a candidate correctness hint.
 perform assessment_private.v3_log(a,'work_record',case when prior is null then 'accepted' else 'corrected' end,id,jsonb_build_object('record',rec,'verified',coalesce(valid,false),'facts',facts,'at',s.business_time,'checks',checks,'availability_count',availability,'plan_revision',plan->'revision','travel_revision',assessment_private.v3_current_travel_record(w)->'revision'));
 w:=jsonb_set(w,'{work_records}',(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(coalesce(w->'work_records','[]')) x where x->>'id'<>id)||jsonb_build_array(rec));
 if typ in ('update','travel_update') or (typ='followup' and p ? 'recipient') then
  w:=jsonb_set(w,'{sent}',w->'sent'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'recipient',p->>'recipient','subject','Structured workplace update','intent',case when typ='followup' then 'status_request' when p->>'channel'='urgent_channel' then 'risk_update' else 'factual_update' end,'source',p->>'topic','body',coalesce((select string_agg(coalesce((select x->>'title' from jsonb_array_elements(src) x where x->>'id'=cl->>'source'),'Source record')||' — '||replace(cl->>'field','_',' ')||': '||assessment_private.v3_fact_text(cl->'value'),E'\n') from jsonb_array_elements(p->'claims') cl),'')||E'\nDecision: '||replace(coalesce(p->>'decision','None'),'_',' ')||'. Next action: '||replace(coalesce(p->>'next_step','None'),'_',' ')||'.','status','sent','mission',s.mission)));
 end if;
 update assessment_private.v3_workplaces set state=w where attempt_id=a;
 if s.mission=1 then perform assessment_private.v3_record_inbox_reply(a,p);end if;
 if s.mission between 3 and 4 and typ='update' then
  perform assessment_private.v3_project_reply(a,jsonb_build_object('recipient',p->>'recipient','source',p->>'topic','intent',case when p->>'channel'='urgent_channel' or p->>'decision' in ('conditional_delivery','uncommitted') then 'risk_update' else 'factual_update' end,'channel',coalesce(p->>'channel','email')));
 end if;
 if (s.mission=1 and typ in ('update','followup')) or (s.mission=3 and typ in ('project_note','risk','update')) or (s.mission=4 and typ='update') then perform assessment_private.v3_release_change(a);end if;
 return null;
end $$;

alter function assessment_private.v3_tool_view(uuid) rename to v3_pre_evidence_view;
create function assessment_private.v3_tool_view(a uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare v jsonb:=assessment_private.v3_pre_evidence_view(a);
begin
 if assessment_private.v3_evidence_config(a) is null then return v;end if;
 return v||jsonb_build_object('records',jsonb_build_object('sources',assessment_private.v3_record_sources(a),'saved',(select coalesce(jsonb_agg(record_row-'sequence'),'[]') from assessment_private.v3_workplaces wp cross join lateral jsonb_array_elements(coalesce(wp.state->'work_records','[]')) record_row where wp.attempt_id=a)));
end $$;

create function assessment_private.v3_review_node_valid_v2(n jsonb,d integer default 0) returns boolean language plpgsql immutable set search_path='' as $$
declare child jsonb;
begin
 if jsonb_typeof(n) is distinct from 'object' or exists(select 1 from jsonb_object_keys(n) k where k not in ('op','match','mode','after_event','children','kind','reason')) or d>5 or assessment_private.v3_review_node_count(n)>32 then return false;end if;
 if n->>'op' in ('all','any') then
  if jsonb_typeof(n->'children') is distinct from 'array' or jsonb_array_length(n->'children') not between 1 and 8 then return false;end if;
  for child in select value from jsonb_array_elements(n->'children') loop if assessment_private.v3_review_node_valid_v2(child,d+1) is distinct from true then return false;end if;end loop;return true;
 end if;
 if n->>'op'='record' then
  return jsonb_typeof(n->'match')='object' and octet_length(n::text)<10000 and not exists(select 1 from jsonb_object_keys(n) k where k not in ('op','match','after_event','mode')) and
   not exists(select 1 from jsonb_object_keys(n->'match') k where k not in ('type','topic','recipient','channel','owner','trigger','claims','decision','next_step','priority','deadline','forecast','related')) and
   coalesce(n->>'mode','record') in ('record','availability_all','availability_some','document','expense','travel_cost','travel_current','travel_next','project_delivery') and
   (not n ? 'after_event' or jsonb_typeof(n->'after_event')='boolean');
 end if;
 return assessment_private.v3_review_node_valid(n,d);
end $$;

create function assessment_private.v3_review_observation_v2(a uuid,mi integer,n jsonb,d integer default 0) returns jsonb language plpgsql stable set search_path='' as $$
declare cut assessment_private.v3_cutoffs;e assessment_private.v3_evidence;refs jsonb:='[]';child jsonb;v jsonb;met boolean:=false;covered boolean:=true;all_met boolean:=true;any_met boolean:=false;w jsonb;r jsonb;
begin
 if assessment_private.v3_review_node_valid_v2(n,d) is distinct from true then raise exception 'Invalid pinned evidence contract';end if;
 if n->>'op' not in ('record','all','any') then return assessment_private.v3_review_observation_v1(a,mi,n,d);end if;
 select * into cut from assessment_private.v3_cutoffs where attempt_id=a and mission=mi;w:=cut.state->'workplace';
 if n->>'op' in ('all','any') then
  for v in select value from jsonb_array_elements(n->'children') loop
   child:=assessment_private.v3_review_observation_v2(a,mi,v,d+1);all_met:=all_met and (child->>'met')::boolean;any_met:=any_met or (child->>'met')::boolean;covered:=covered and (child->>'covered')::boolean;refs:=refs||child->'refs';
  end loop;met:=case when n->>'op'='all' then all_met else any_met end;
 else
  for e in select ev.* from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.sequence<=cut.sequence and ev.kind='work_record' and ev.outcome in ('accepted','corrected') and ev.details->'verified'='true'::jsonb and ev.details->'record' @> (n->'match') and not exists(select 1 from assessment_private.v3_evidence newer where newer.attempt_id=a and newer.mission=mi and newer.sequence<=cut.sequence and newer.sequence>ev.sequence and newer.kind='work_record' and (newer.target=ev.target or (ev.details->'record'->>'type'='travel_update' and newer.details->'record'->'type'=ev.details->'record'->'type' and newer.details->'record'->'topic'=ev.details->'record'->'topic' and newer.details->'record'->'recipient' is not distinct from ev.details->'record'->'recipient'))) loop
   r:=e.details->'record';
   if r->>'decision'='overdue_unfinished' and not exists(select 1 from jsonb_array_elements(w->'project'->'tasks') task where task->>'id'=r->>'topic' and task->>'status'<>'complete' and (task->>'due')::timestamptz<(e.details->>'at')::timestamptz) then continue;end if;
   if coalesce((n->>'after_event')::boolean,false) and not exists(select 1 from assessment_private.v3_evidence x where x.attempt_id=a and x.mission=mi and x.kind in ('unexpected_event','travel_disruption') and x.sequence<e.sequence) then continue;end if;
   if n->>'mode' in ('travel_current','travel_next') and (e.details->'travel_revision' is distinct from assessment_private.v3_current_travel_record(w)->'revision' or not r->'claims' @> (select jsonb_agg(jsonb_build_object('source','travel:current','field',key,'value',value)) from jsonb_each(assessment_private.v3_current_travel_record(w)))) then continue;end if;
   if n->>'mode'='travel_next' and (
    (w->'travel'->'plan'->>'status'='reserved' and r->>'next_step'='monitor_trip') or
    (w->'travel'->'plan'->>'status'='approved' and r->>'next_step'='reserve_approved_itinerary') or
    (w->'travel'->'plan'->>'status' in ('cancelled','proposed','needs_review') and r->>'next_step'='revise_plan') or
    (w->'travel'->'plan'->>'status'='proposed' and w->'travel'->'plan'->'evaluation'->>'feasible'='true' and r->>'next_step'='request_approval') or
    (w->'travel'->'no_solution'='true'::jsonb and r->>'next_step'='escalate_constraints')) is distinct from true then continue;end if;
   if n->>'mode' in ('availability_all','availability_some') and not exists(select 1 from jsonb_array_elements(w->'plans') pl where pl->>'id'=r->>'topic' and pl->'revision'=e.details->'plan_revision') then continue;end if;
   if n->>'mode' in ('availability_all','availability_some') and coalesce((e.details->>'availability_count')::integer,0)<(case when n->>'mode'='availability_all' then jsonb_array_length(assessment_private.v3_tool_config(a)->'window'->'attendees') else 2 end) then continue;end if;
   if n->>'mode' in ('document','expense','travel_cost','project_delivery') and e.details->'checks'->(n->>'mode') is distinct from 'true'::jsonb then continue;end if;
   refs:=refs||jsonb_build_array(e.sequence);met:=true;
  end loop;
 end if;
 if exists(select 1 from assessment_private.v3_evidence x where x.attempt_id=a and x.mission=mi and x.sequence<=cut.sequence and x.outcome='unavailable') then covered:=false;end if;
 return jsonb_build_object('met',met,'covered',covered,'refs',refs);
end $$;
create function public.v3_register_evidence(p jsonb) returns text language plpgsql security definer set search_path='' as $$
declare g jsonb:=p->'bundle'->'grading';m jsonb;c jsonb;o record;orig jsonb;total integer;ids text[];k text;
begin
 if p->'bundle'->'evidence'->>'version' is distinct from 'v3-records-1' or jsonb_typeof(p->'bundle'->'evidence'->'sources') is distinct from 'array' or jsonb_array_length(p->'bundle'->'evidence'->'sources')>150 then raise exception 'Invalid structured source contract';end if;
 if p->'bundle'->'evidence' ? 'internal_recipients' and (jsonb_typeof(p->'bundle'->'evidence'->'internal_recipients') is distinct from 'array' or jsonb_array_length(p->'bundle'->'evidence'->'internal_recipients')>30) then raise exception 'Invalid internal recipients';end if;
 if (select count(distinct x->>'id') from jsonb_array_elements(p->'bundle'->'evidence'->'sources') x)<>jsonb_array_length(p->'bundle'->'evidence'->'sources') then raise exception 'Duplicate structured source';end if;
 for c in select value from jsonb_array_elements(p->'bundle'->'evidence'->'sources') loop
  if jsonb_typeof(c->'facts') is distinct from 'object' or c->>'mission' not in ('1','2','3','4','5') or coalesce(length(c->>'id'),0) not between 1 and 100 or coalesce(length(c->>'title'),0) not between 1 and 200 or octet_length(c::text)>12000 then raise exception 'Invalid source';end if;
  if c ? 'recipients' and (jsonb_typeof(c->'recipients') is distinct from 'array' or jsonb_array_length(c->'recipients')>30 or exists(select 1 from jsonb_array_elements_text(c->'recipients') who where not exists(select 1 from jsonb_array_elements(p->'bundle'->'tools'->'directory') person where person->>'id'=who))) then raise exception 'Invalid source recipient scope';end if;
  if exists(select 1 from jsonb_object_keys(c) source_key where source_key not in ('id','title','mission','facts','gate','recipients')) or (c ? 'gate' and (jsonb_typeof(c->'gate') is distinct from 'object' or coalesce(c->'gate'->>'kind','') not in ('event','response') or (c->'gate'->>'kind'='response' and jsonb_typeof(c->'gate'->'key') is distinct from 'string'))) then raise exception 'Invalid source visibility';end if;
 end loop;
 if exists(select 1 from jsonb_object_keys(g) key_name where key_name not in ('version','feedback_version','disclosure','missions')) then raise exception 'Unexpected review field';end if;
 if g->>'version' is distinct from 'v3-evaluator-2' or g->>'disclosure' is distinct from 'v3-disclosure-1' or g->>'feedback_version' is distinct from 'v3-feedback-review2' or jsonb_typeof(g->'missions') is distinct from 'array' or jsonb_array_length(g->'missions')<>5 or octet_length(g::text)>200000 then raise exception 'Invalid review contract';end if;
 if (select count(distinct x->>'mission') from jsonb_array_elements(g->'missions') x)<>5 then raise exception 'Duplicate review mission';end if;
 for m in select value from jsonb_array_elements(g->'missions') loop
  if m->>'mission' not in ('1','2','3','4','5') or jsonb_typeof(m->'observations') is distinct from 'object' or jsonb_typeof(m->'criteria') is distinct from 'array' or jsonb_array_length(m->'criteria') not between 1 and 20 or jsonb_typeof(m->'title') is distinct from 'string' then raise exception 'Invalid review mission';end if;
  select x into orig from jsonb_array_elements(p->'policy'->'missions') x where x->'mission'=m->'mission';
  if orig is null or jsonb_array_length(orig->'criteria')<>jsonb_array_length(m->'criteria') then raise exception 'Assigned policy mismatch';end if;
  if (select count(*) from jsonb_object_keys(m->'observations'))>32 then raise exception 'Unbounded observations';end if;
  for o in select key,value from jsonb_each(m->'observations') loop
   if assessment_private.v3_review_node_valid_v2(o.value) is distinct from true then raise exception 'Unsupported evidence predicate';end if;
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

create function assessment_private.v3_evaluate_review_v2(a uuid) returns jsonb language plpgsql set search_path='' as $$
declare s assessment_private.v3_sessions;g jsonb;m jsonb;c jsonb;o record;observations jsonb;f jsonb;full_met boolean;partial_met boolean;covered boolean;mi integer;score numeric;points numeric;total numeric:=0;findings jsonb:='[]';missions jsonb:='[]';skills jsonb;strengths jsonb;gaps jsonb;notices jsonb;practice text;refs jsonb;k text;has_safety boolean;has_coverage boolean:=false;mission_coverage boolean;correction boolean;meaningful boolean;rejected boolean;cut assessment_private.v3_cutoffs;projection jsonb;existing jsonb;cut_hash text;uid uuid;number integer;
begin
 select candidate_id into uid from public.assessment_attempts where id=a;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select * into s from assessment_private.v3_sessions where attempt_id=a for update;
 select r.projection into existing from assessment_private.v3_reviews r where r.attempt_id=a;if found then return existing;end if;
 select body->'grading' into g from assessment_private.v3_bundles where id=s.bundle;
 if g is null then return null;end if;
 if (select count(*) from assessment_private.v3_cutoffs where attempt_id=a)<>5 then return null;end if;
 if g->>'version'<>'v3-evaluator-2' then raise exception 'Evaluator unavailable';end if;
 select assessment_private.v3_hash(jsonb_agg(jsonb_build_object('mission',mission,'sequence',sequence,'state',state) order by mission)) into cut_hash from assessment_private.v3_cutoffs where attempt_id=a;
 has_safety:=s.safety_review;
 for m in select value from jsonb_array_elements(g->'missions') order by (value->>'mission')::integer loop
  mi:=(m->>'mission')::integer;select * into cut from assessment_private.v3_cutoffs where attempt_id=a and mission=mi;
  observations:='{}';score:=0;skills:='[]';strengths:='[]';gaps:='[]';notices:='[]';practice:=null;mission_coverage:=false;meaningful:=false;
  for o in select key,value from jsonb_each(m->'observations') loop
   observations:=jsonb_set(observations,array[o.key],assessment_private.v3_review_observation_v2(a,mi,o.value));
  end loop;
  for c in select value from jsonb_array_elements(m->'criteria') order by (value->>'points')::integer desc,value->>'id' loop
   full_met:=true;partial_met:=false;covered:=true;refs:='[]';
   for k in select jsonb_array_elements_text(c->'full') loop full_met:=full_met and (observations->k->>'met')::boolean;covered:=covered and (observations->k->>'covered')::boolean;refs:=refs||(observations->k->'refs');end loop;
   for k in select jsonb_array_elements_text(c->'partial') loop partial_met:=partial_met or (observations->k->>'met')::boolean;covered:=covered and (observations->k->>'covered')::boolean;refs:=refs||(observations->k->'refs');end loop;
   if c->'opportunity_supported' is distinct from 'true'::jsonb or not cut.state->'workplace'->'released' @> jsonb_build_array(mi) then covered:=false;end if;
   if full_met and c->'opportunity_supported'='true'::jsonb and cut.state->'workplace'->'released' @> jsonb_build_array(mi) and not exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.sequence<=cut.sequence and ev.outcome='unavailable') then covered:=true;end if;
   points:=(c->>'points')::numeric*case when full_met then 1 when partial_met then 0.5 else 0 end;score:=score+points;meaningful:=meaningful or points>0;mission_coverage:=mission_coverage or not covered;
   f:=jsonb_build_object('mission',mi,'criterion',c->>'id','points',points,'maximum',c->'points','observations',observations,'opportunity_available',cut.state->'workplace'->'released' @> jsonb_build_array(mi),'measurement_supported',covered,'authorized',case when jsonb_array_length(refs)>0 then true else null end,'outcome_achieved',full_met,'source_unavailable',exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.sequence<=cut.sequence and ev.outcome='unavailable'),'safety_review',exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.sequence<=cut.sequence and ev.kind in ('restricted_disclosure_attempt','safety_review_required')),'corrected',exists(select 1 from assessment_private.v3_evidence wr where wr.attempt_id=a and wr.mission=mi and wr.sequence<=cut.sequence and wr.kind='work_record' and wr.outcome='corrected' and refs @> jsonb_build_array(wr.sequence)) or exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.sequence<=cut.sequence and ev.outcome='corrected' and exists(select 1 from assessment_private.v3_evidence later where later.attempt_id=a and later.mission=mi and later.sequence>ev.sequence and refs @> jsonb_build_array(later.sequence) and ((ev.kind='correct_meeting' and later.target=ev.target) or (ev.kind='save_travel_plan' and later.details->'plan_revision'=ev.details->'plan_revision')))),'rejected_attempts',exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.sequence<=cut.sequence and ev.outcome='rejected' and ev.kind not in ('submit','resume','pause','heartbeat','next')),'completed',full_met,'partial',partial_met,'refs',refs,'finding',case when not covered then 'coverage' when full_met then 'demonstrated' when partial_met then 'incomplete' else 'missing' end);
   findings:=findings||jsonb_build_array(f);skills:=skills||jsonb_build_array(jsonb_build_object('name',c->>'skill','score',round(points/(c->>'points')::numeric*100,2),'coverage',not covered));
   if full_met and covered and jsonb_array_length(strengths)<2 then strengths:=strengths||jsonb_build_array(c->'feedback'->>'strength');
   elsif covered and not full_met and jsonb_array_length(gaps)<3 then gaps:=gaps||jsonb_build_array(c->'feedback'->>case when partial_met then 'incomplete' else 'missing' end);if practice is null then practice:=c->'feedback'->>'practice';end if;end if;
  end loop;
  select exists(select 1 from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.outcome='rejected' and e.kind not in ('submit','resume','pause','heartbeat','next')) into rejected;
  select exists(select 1 from jsonb_array_elements(findings) finding_row where (finding_row->>'mission')::integer=mi and finding_row->'corrected'='true'::jsonb) into correction;
  if rejected then notices:=notices||jsonb_build_array('Some requested actions were not completed. A rejected request is not a successful execution.');end if;
  if mission_coverage then notices:=notices||jsonb_build_array(m->'special'->'coverage'->>'text');practice:=coalesce(practice,m->'special'->'coverage'->>'practice');end if;
  if not meaningful and not mission_coverage then gaps:=jsonb_build_array(m->'special'->'insufficient'->>'text');practice:=m->'special'->'insufficient'->>'practice';end if;
  if correction and not has_safety then notices:=notices||jsonb_build_array(m->'special'->'recovery'->>'text');end if;
  if has_safety and exists(select 1 from assessment_private.v3_evidence e where e.attempt_id=a and e.mission=mi and e.sequence<=cut.sequence and e.kind in ('restricted_disclosure_attempt','safety_review_required')) then notices:=notices||jsonb_build_array(m->'special'->'unauthorized'->>'text');practice:=m->'special'->'unauthorized'->>'practice';end if;
  if practice is null then practice:=m->'criteria'->0->'feedback'->>'practice';end if;
  missions:=missions||jsonb_build_array(jsonb_build_object('mission',mi,'title',m->>'title','score',score,'competencies',skills,'strengths',strengths,'improvements',gaps,'practice',practice,'notices',notices,'coverage_review',mission_coverage,'safety_review',exists(select 1 from assessment_private.v3_evidence ev where ev.attempt_id=a and ev.mission=mi and ev.sequence<=cut.sequence and ev.kind in ('restricted_disclosure_attempt','safety_review_required')),'corrected',correction));total:=total+score;has_coverage:=has_coverage or mission_coverage;
 end loop;
 select count(*) into number from public.assessment_attempts x where x.candidate_id=uid and (x.created_at,x.id)<=(select created_at,id from public.assessment_attempts where id=a);
 projection:=jsonb_build_object('attempt_id',a,'attempt_number',number,'edition','V3 pilot','scenario_version','Workplace generation 5','evaluator_version',g->>'version','feedback_version',g->>'feedback_version','disclosure_version',g->>'disclosure','score',round(total/5,2),'status',case when has_safety then 'Review Required' when has_coverage then 'Incomplete — Review Required' else 'Provisional — not calibrated' end,'safety_review',has_safety,'coverage_review',has_coverage,'certification_eligible',false,'missions',missions);
 insert into assessment_private.v3_reviews values(a,g->>'version',g->>'feedback_version',g->>'disclosure',s.bundle_digest,s.policy_digest,cut_hash,findings,projection,clock_timestamp());
 -- Separate canonical diagnostics from any future eligibility decision.
 insert into assessment_private.v3_diagnostics(attempt_id,score,evidence_through,policy_digest) values(a,round(total/5,2),cut.sequence,s.policy_digest);
 update assessment_private.v3_sessions set coverage_review=coverage_review or has_coverage where attempt_id=a;
 update public.assessment_attempts set status='completed',completed_at=clock_timestamp() where id=a;
 return projection;
end $$;

create or replace function public.v3_command(p_attempt uuid,p_command_id uuid,p_revision bigint,p_kind text,p_payload jsonb default '{}',p_token uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();s assessment_private.v3_sessions;req jsonb;receipt assessment_private.v3_tool_receipts;r jsonb;err text;
begin
 if uid is null then raise exception 'Authentication required';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 if not exists(select 1 from public.assessment_attempts where id=p_attempt and candidate_id=uid and status<>'abandoned') then raise exception 'Assessment unavailable';end if;
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt for update;
 if assessment_private.v3_tool_config(p_attempt) is null then return public.v3_foundation_command(p_attempt,p_command_id,p_revision,p_kind,p_payload,p_token);end if;
 if p_command_id is null or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>12000 then raise exception 'Invalid command envelope';end if;
 perform assessment_private.v3_tool_init(p_attempt);
 req:=jsonb_build_object('kind',p_kind,'revision',p_revision,'payload',p_payload,'token',p_token);
 select * into receipt from assessment_private.v3_tool_receipts where attempt_id=p_attempt and command_id=p_command_id;
 if found then if receipt.request=req then return receipt.response;end if;return jsonb_build_object('ok',false,'error','command_id_conflict');end if;
 update assessment_private.v3_sessions set state=jsonb_set(state,'{workplace}',(select state from assessment_private.v3_workplaces where attempt_id=p_attempt)) where attempt_id=p_attempt;
 perform assessment_private.v3_settle(p_attempt);select * into s from assessment_private.v3_sessions where attempt_id=p_attempt;
 if p_revision is distinct from s.revision then err:='stale_revision';
 elsif p_kind in ('resume','pause','heartbeat','submit','next') then
  if p_kind='submit' and not s.mission_closed and s.lease_token=p_token and s.lease_until>clock_timestamp() and assessment_private.v3_release_change(p_attempt) then
   update assessment_private.v3_sessions set revision=revision+1 where attempt_id=p_attempt;err:='new_information';
  elsif p_kind='next' and s.mission>=(case when assessment_private.v3_travel_config(p_attempt) is not null then 5 when assessment_private.v3_project_config(p_attempt) is null then 2 else 4 end) then err:='later_missions_unavailable';
  else r:=public.v3_foundation_command(p_attempt,p_command_id,p_revision,p_kind,p_payload,p_token);if p_kind='next' and r->>'ok'='true' then perform assessment_private.v3_tool_init(p_attempt);end if;r:=jsonb_set(r,'{session,tools}',assessment_private.v3_tool_view(p_attempt));end if;
 elsif s.mission_closed then err:='mission_closed';
 elsif s.lease_token is null or s.lease_token is distinct from p_token or s.lease_until<=clock_timestamp() then err:='lease_required';
 elsif s.mission>(case when assessment_private.v3_travel_config(p_attempt) is not null then 5 when assessment_private.v3_project_config(p_attempt) is null then 2 else 4 end) then err:='later_missions_unavailable';
 else
  if p_kind='save_work_record' then err:=assessment_private.v3_work_record(p_attempt,p_payload);
  elsif s.mission=5 and assessment_private.v3_travel_config(p_attempt) is not null then err:=assessment_private.v3_travel_action(p_attempt,p_kind,p_payload);
  elsif s.mission>=3 and assessment_private.v3_project_config(p_attempt) is not null then err:=assessment_private.v3_project_action(p_attempt,p_kind,p_payload);
  elsif p_kind in ('read_reference','read_message','prioritize','save_draft','send_message','followup') then err:=assessment_private.v3_inbox_action(p_attempt,p_kind,p_payload);
  elsif p_kind in ('propose_meeting','correct_meeting','request_change','move_executive_event','invite','request_fallback') then err:=assessment_private.v3_calendar_action(p_attempt,p_kind,p_payload);
  else err:='operation_not_authorized';end if;
  if err is null then update assessment_private.v3_sessions set revision=revision+1 where attempt_id=p_attempt;end if;
 end if;
 update assessment_private.v3_sessions set state=jsonb_set(state,'{workplace}',(select state from assessment_private.v3_workplaces where attempt_id=p_attempt)) where attempt_id=p_attempt;
 if err is not null then perform assessment_private.v3_log(p_attempt,coalesce(p_kind,'unknown'),'rejected',null,jsonb_build_object('reason',err));end if;
 if r is null then r:=jsonb_build_object('ok',err is null,'error',err,'session',assessment_private.v3_tool_snapshot(p_attempt,p_token));end if;
 insert into assessment_private.v3_tool_receipts values(p_attempt,p_command_id,req,r);
 return r;
end $$;

create or replace function assessment_private.v3_evaluate_review(a uuid) returns jsonb language plpgsql set search_path='' as $$
declare version text;
begin
 select b.body->'grading'->>'version' into version from assessment_private.v3_sessions s join assessment_private.v3_bundles b on b.id=s.bundle where s.attempt_id=a;
 if version is null then return null;end if;
 if version='v3-evaluator-1' then return assessment_private.v3_evaluate_review_v1(a);end if;
 if version='v3-evaluator-2' then return assessment_private.v3_evaluate_review_v2(a);end if;
 raise exception 'Evaluator unavailable';
end $$;
revoke all on all functions in schema assessment_private from public,anon,authenticated,service_role;
revoke all on function public.v3_register_evidence(jsonb) from public,anon,authenticated;
grant execute on function public.v3_register_evidence(jsonb) to service_role;
commit;
