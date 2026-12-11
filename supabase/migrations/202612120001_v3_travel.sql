begin;
create function assessment_private.v3_travel_config(a uuid) returns jsonb language sql stable set search_path='' as $$
 select b.body->'travel' from assessment_private.v3_sessions s join assessment_private.v3_bundles b on b.id=s.bundle where s.attempt_id=a
$$;
alter function assessment_private.v3_tool_init(uuid) rename to v3_m4_tool_init;
create function assessment_private.v3_tool_init(a uuid) returns void language plpgsql set search_path='' as $$
declare c jsonb:=assessment_private.v3_travel_config(a);w jsonb;s assessment_private.v3_sessions;
begin
 perform assessment_private.v3_m4_tool_init(a);
 select * into s from assessment_private.v3_sessions where attempt_id=a;
 if c is null or s.mission<>5 then return;end if;
 select state into w from assessment_private.v3_workplaces where attempt_id=a;
 if w ? 'travel' then return;end if;
 w:=jsonb_set(w,'{travel}',jsonb_build_object('outbound',c->'outbound','withdrawn','[]'::jsonb,'plan',null,'history','[]'::jsonb,'comparisons','[]'::jsonb,'departure_permission',false,'alert_acknowledged',false,'reservation',null,'reservations','[]'::jsonb,'sunk_cost_ngn',0,'no_solution',false));
 update assessment_private.v3_workplaces set state=w where attempt_id=a;
 perform assessment_private.v3_log(a,'travel_requirements_presented','presented',null,'{}','server');
end $$;
-- Ordinary operational feasibility, independent of confidential grading.
create function assessment_private.v3_travel_evaluate(a uuid,p jsonb,assume_departure boolean default false) returns jsonb language plpgsql stable set search_path='' as $$
declare c jsonb:=assessment_private.v3_travel_config(a);q jsonb:=c->'requirements';w jsonb;o jsonb;r jsonb;h jsonb;issues jsonb:='[]';nights integer;flight bigint;hotel bigint;meals bigint;total bigint;leave_at timestamptz;venue_at timestamptz;prior boolean;ret_at timestamptz;hotel_leave timestamptz;business_at timestamptz;
begin
 select state into w from assessment_private.v3_workplaces where attempt_id=a;select business_time into business_at from assessment_private.v3_sessions where attempt_id=a;
 select x into o from jsonb_array_elements(w->'travel'->'outbound') x where x->>'id'=p->>'outbound';
 select x into r from jsonb_array_elements(c->'returns') x where x->>'id'=p->>'return';
 select x into h from jsonb_array_elements(c->'hotels') x where x->>'id'=p->>'hotel';
 if o is null or r is null or h is null then return jsonb_build_object('feasible',false,'issues',jsonb_build_array('Select available flights and a hotel.'),'total_ngn',null);end if;
 prior:=((o->>'depart')::timestamptz at time zone 'Africa/Lagos')::date<((q->>'meeting_start')::timestamptz at time zone 'Africa/Lagos')::date;
 nights:=((r->>'depart')::timestamptz at time zone 'Africa/Lagos')::date-((o->>'arrive')::timestamptz at time zone 'Africa/Lagos')::date;
 leave_at:=(o->>'depart')::timestamptz-make_interval(mins=>(q->>'outbound_home_to_airport_minutes')::integer+(q->>'checkin_before_departure_minutes')::integer);
 venue_at:=(o->>'arrive')::timestamptz+make_interval(mins=>(q->>'airport_exit_minutes')::integer+(q->>'transfer_minutes')::integer);
 hotel_leave:=(q->>'meeting_start')::timestamptz-make_interval(mins=>(q->>'venue_arrival_buffer_minutes')::integer+(h->>'venue_minutes')::integer);
 ret_at:=(q->>'return_meeting_end')::timestamptz+make_interval(mins=>(q->>'transfer_minutes')::integer+(q->>'checkin_before_departure_minutes')::integer);
 if w->'travel'->'withdrawn' ? (o->>'id') then issues:=issues||jsonb_build_array('This outbound option is withdrawn.');end if;
 if nights not between 1 and 2 or ((o->>'depart')::timestamptz at time zone 'Africa/Lagos')::date not in (((q->>'meeting_start')::timestamptz at time zone 'Africa/Lagos')::date,((q->>'meeting_start')::timestamptz at time zone 'Africa/Lagos')::date-1) then issues:=issues||jsonb_build_array('Travel dates do not match the required trip.');end if;
 if leave_at<=business_at then issues:=issues||jsonb_build_array('The origin departure checkpoint has passed.');end if;
 if prior then
  if not assume_departure and (w->'travel'->'departure_permission' is distinct from 'true'::jsonb or not exists(select 1 from assessment_private.v3_approvals ap where ap.attempt_id=a and ap.target='travel-departure-day' and ap.status='granted' and ap.authority='executive' and ap.scope->>'release'=q->>'departure_release' and ap.scope->>'meeting'=q->>'meeting_start' and ap.expires_at>business_at)) then issues:=issues||jsonb_build_array('Previous-day departure permission is required.');end if;
  if leave_at<(q->>'departure_release')::timestamptz then issues:=issues||jsonb_build_array('Departure conflicts with the executive release time and origin airport allowances.');end if;
  if venue_at>hotel_leave then issues:=issues||jsonb_build_array('The hotel arrival and venue transfer do not leave sufficient time.');end if;
 elsif venue_at>(q->>'meeting_start')::timestamptz-make_interval(mins=>(q->>'venue_arrival_buffer_minutes')::integer) then issues:=issues||jsonb_build_array('Arrival does not allow the published airport, transfer and venue buffers.');end if;
 if (r->>'depart')::timestamptz<ret_at then issues:=issues||jsonb_build_array('Return departure does not allow the meeting, transfer and check-in buffers.');end if;
 if (r->>'arrive')::timestamptz<(q->>'return_earliest')::timestamptz or (r->>'arrive')::timestamptz>(q->>'return_latest')::timestamptz then issues:=issues||jsonb_build_array('Return arrival is outside the required evening window.');end if;
 if assessment_private.v3_overlaps(w->'calendar','executive',leave_at,(r->>'arrive')::timestamptz) then issues:=issues||jsonb_build_array('The trip overlaps a saved executive calendar commitment.');end if;
 flight:=(o->>'fare_ngn')::bigint+(r->>'fare_ngn')::bigint;hotel:=greatest(0,nights)*(h->>'night_ngn')::bigint;meals:=greatest(0,nights)*(q->>'meal_allowance_ngn_per_night')::bigint;
 if flight>(q->>'flight_cap_ngn')::bigint then issues:=issues||jsonb_build_array('Combined airfare exceeds the flight budget.');end if;
 if (h->>'night_ngn')::bigint>(q->>'hotel_cap_ngn')::bigint then issues:=issues||jsonb_build_array('The nightly hotel rate exceeds the hotel budget.');end if;
 total:=flight+hotel+meals+(q->>'ground_package_ngn')::bigint+(q->>'fees_ngn')::bigint+(w->'travel'->>'sunk_cost_ngn')::bigint;
 return jsonb_build_object('feasible',jsonb_array_length(issues)=0,'issues',issues,'outbound',o->>'id','return',r->>'id','hotel',h->>'id','departure',o->>'depart','arrival',o->>'arrive','return_departure',r->>'depart','return_arrival',r->>'arrive','previous_day',prior,'nights',nights,'flight_ngn',flight,'hotel_ngn',hotel,'meals_ngn',meals,'ground_ngn',q->'ground_package_ngn','fees_ngn',q->'fees_ngn','prior_cost_ngn',w->'travel'->'sunk_cost_ngn','total_ngn',total,'leave_origin_at',leave_at,'destination_ready_at',venue_at,'leave_hotel_at',hotel_leave,'earliest_return_departure',ret_at);
end $$;
create function assessment_private.v3_travel_scope(p jsonb,e jsonb,permission boolean) returns text language sql immutable set search_path='' as $$
 select assessment_private.v3_hash(jsonb_build_object('revision',p->'revision','outbound',p->'outbound','return',p->'return','hotel',p->'hotel','evaluation',e,'departure_permission',permission))
$$;
alter function assessment_private.v3_tool_view(uuid) rename to v3_m4_tool_view;
create function assessment_private.v3_tool_view(a uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare v jsonb:=assessment_private.v3_m4_tool_view(a);c jsonb:=assessment_private.v3_travel_config(a);w jsonb;s assessment_private.v3_sessions;
begin
 if c is null then return v;end if;v:=v||jsonb_build_object('max_mission',5);
 select * into s from assessment_private.v3_sessions where attempt_id=a;if s.mission<>5 then return v;end if;
 select state into w from assessment_private.v3_workplaces where attempt_id=a;
 return v||jsonb_build_object('title',c->>'title','instructions',c->'instructions','supported',true,'references',(v->'references')||(c->'references'),'travel',jsonb_build_object('requirements',c->'requirements','notes',c->'notes','outbound',w->'travel'->'outbound','returns',c->'returns','hotels',(select jsonb_agg(x-'refund_mode'-'refund_until') from jsonb_array_elements(c->'hotels') x),'withdrawn',w->'travel'->'withdrawn','plan',nullif(w->'travel'->'plan','null'::jsonb)-'approval_hash','comparisons',w->'travel'->'comparisons','departure_permission',exists(select 1 from assessment_private.v3_approvals ap where ap.attempt_id=a and ap.target='travel-departure-day' and ap.status='granted' and ap.expires_at>s.business_time),'alert_acknowledged',w->'travel'->'alert_acknowledged','reservation',w->'travel'->'reservation','reservations',w->'travel'->'reservations','no_solution',w->'travel'->'no_solution','sunk_cost_ngn',w->'travel'->'sunk_cost_ngn','event_received',w->'released' @> '[5]'::jsonb));
end $$;
alter function assessment_private.v3_release_change(uuid) rename to v3_m4_release_change;
create function assessment_private.v3_release_change(a uuid) returns boolean language plpgsql set search_path='' as $$
declare c jsonb:=assessment_private.v3_travel_config(a);s assessment_private.v3_sessions;w jsonb;p jsonb;selected text;body text;approved boolean;branch text;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=a;if c is null or s.mission<>5 then return assessment_private.v3_m4_release_change(a);end if;
 select state into w from assessment_private.v3_workplaces where attempt_id=a;if w->'released' @> '[5]'::jsonb then return false;end if;
 p:=w->'travel'->'plan';approved:=p->>'status'='approved';
 if coalesce(approved,false) then
  selected:=p->>'outbound';branch:=case when (p->'evaluation'->>'previous_day')::boolean then 'prior' else 'morning' end;
  p:=(p-'approval_hash')||jsonb_build_object('status','cancelled','approval','invalidated','reason','Supplier withdrew the approved quote before purchase.');
  update assessment_private.v3_approvals set status='invalidated' where id=(p->>'approval_id')::uuid and status='granted';
  w:=jsonb_set(w,'{travel,plan}',p);
 else selected:=c->'event'->>'withdraw_unapproved';branch:='unapproved';end if;
 body:=c->'event'->>branch;
 w:=jsonb_set(w,'{travel,withdrawn}',w->'travel'->'withdrawn'||jsonb_build_array(selected));
 w:=jsonb_set(w,'{travel,outbound}',w->'travel'->'outbound'||(c->'replacements'));
 w:=jsonb_set(w,'{travel,no_solution}','false');
 w:=jsonb_set(w,'{messages}',w->'messages'||jsonb_build_array(jsonb_build_object('id','travel-disruption','sender','travel-desk','subject','Travel alert','body',body,'read',false,'priority','unassigned','sources','[]'::jsonb,'event',true)));
 w:=jsonb_set(w,'{released}',w->'released'||'[5]'::jsonb);
 update assessment_private.v3_workplaces set state=w where attempt_id=a;update assessment_private.v3_sessions set business_time=(c->'event'->>'at')::timestamptz where attempt_id=a;
 perform assessment_private.v3_log(a,'travel_disruption','presented',selected,jsonb_build_object('branch',branch,'had_approval',coalesce(approved,false),'had_reservation',false,'approval_id',p->'approval_id'),'supplier');return true;
end $$;
create function assessment_private.v3_travel_reply(a uuid,body text,kind text) returns void language plpgsql set search_path='' as $$
begin
 update assessment_private.v3_workplaces set state=jsonb_set(state,'{messages}',state->'messages'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'sender','executive','subject','Travel decision','body',body,'read',false,'priority','unassigned','sources','[]'::jsonb))) where attempt_id=a;
 perform assessment_private.v3_log(a,kind,'presented',null,jsonb_build_object('body',body),'executive');
end $$;
create function assessment_private.v3_travel_action(a uuid,k text,p jsonb) returns text language plpgsql set search_path='' as $$
declare c jsonb:=assessment_private.v3_travel_config(a);q jsonb:=c->'requirements';w jsonb;s assessment_private.v3_sessions;plan jsonb;e jsonb;item jsonb;rows jsonb:='[]';scope_hash text;body text;outcome text:='accepted';fee bigint;h jsonb;found_route boolean:=false;o jsonb;r jsonb;approval_id uuid;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=a;select state into w from assessment_private.v3_workplaces where attempt_id=a;
 if c is null or s.mission<>5 then return 'tool_unavailable';end if;
 plan:=w->'travel'->'plan';
 if k in ('read_message','prioritize','followup') then return assessment_private.v3_inbox_action(a,k,p);end if;
 if k in ('read_travel','ack_travel_alert','request_departure_change','request_hotel_exception','request_travel_approval','reserve_travel','cancel_travel') and p<>'{}'::jsonb then return 'invalid_payload';end if;
 if k='read_reference' then
  if exists(select 1 from jsonb_object_keys(p) key where key<>'source') or not exists(select 1 from jsonb_array_elements(assessment_private.v3_tool_view(a)->'references') x where x->>'id'=p->>'source') then return 'source_unavailable';end if;
 elsif k='read_travel' then null;
 elsif k='ack_travel_alert' then
  if not w->'released' @> '[5]'::jsonb then return 'alert_unavailable';end if;
  w:=jsonb_set(w,'{travel,alert_acknowledged}','true');
 elsif k='request_departure_change' then
  if exists(select 1 from assessment_private.v3_approvals ap where ap.attempt_id=a and ap.target='travel-departure-day' and ap.status='granted' and ap.expires_at>s.business_time) then return 'departure_already_permitted';end if;
  insert into assessment_private.v3_approvals(attempt_id,mission,target,proposal_revision,scope,scope_digest,authority,status,expires_at,granted_sequence) values(a,5,'travel-departure-day',0,jsonb_build_object('release',q->'departure_release','meeting',q->'meeting_start','reservation_authority',false),assessment_private.v3_hash(jsonb_build_object('release',q->'departure_release','meeting',q->'meeting_start')),'executive','granted',(q->>'meeting_start')::timestamptz,s.sequence+1);
  w:=jsonb_set(w,'{travel,departure_permission}','true');body:=c->'responses'->>'departure';
  if plan->>'status'='approved' then update assessment_private.v3_approvals set status='invalidated' where id=(plan->>'approval_id')::uuid;plan:=(plan-'approval_hash')||jsonb_build_object('status','proposed','approval','invalidated');w:=jsonb_set(w,'{travel,plan}',plan);end if;
 elsif k='request_hotel_exception' then body:=c->'responses'->>'exception';
 elsif k in ('save_travel_plan','compare_travel') then
  if k='compare_travel' then
   if exists(select 1 from jsonb_object_keys(p) key where key<>'options') or jsonb_typeof(p->'options') is distinct from 'array' then return 'invalid_payload';end if;
   if jsonb_array_length(p->'options') not between 2 and 4 then return 'comparison_count';end if;
   for item in select value from jsonb_array_elements(p->'options') loop
    if jsonb_typeof(item)<>'object' or exists(select 1 from jsonb_object_keys(item) key where key not in ('outbound','return','hotel')) then return 'invalid_payload';end if;
    rows:=rows||jsonb_build_array(assessment_private.v3_travel_evaluate(a,item));
   end loop;
   w:=jsonb_set(w,'{travel,comparisons}',rows);
  else
   if exists(select 1 from jsonb_object_keys(p) key where key not in ('outbound','return','hotel','recommendation')) or jsonb_typeof(p->'recommendation') is distinct from 'string' or length(btrim(p->>'recommendation')) not between 1 and 2000 then return 'invalid_payload';end if;
   if w->'travel'->'reservation'->>'status'='reserved' then return 'cancel_reservation_first';end if;
   e:=assessment_private.v3_travel_evaluate(a,p);if e->'total_ngn'='null'::jsonb then return 'inventory_unavailable';end if;
   if plan is distinct from 'null'::jsonb then w:=jsonb_set(w,'{travel,history}',w->'travel'->'history'||jsonb_build_array(plan));outcome:='corrected';end if;
   update assessment_private.v3_approvals set status='invalidated' where attempt_id=a and target='travel-itinerary' and status in ('proposed','requested','granted');
   plan:=p||jsonb_build_object('revision',coalesce((plan->>'revision')::integer,0)+1,'status','proposed','approval','not_requested','evaluation',e,'claim_verified',false);
   insert into assessment_private.v3_approvals(attempt_id,mission,target,proposal_revision,scope,scope_digest,authority,status,expires_at) values(a,5,'travel-itinerary',(plan->>'revision')::integer,jsonb_build_object('selection',p-'recommendation','evaluation',e),assessment_private.v3_travel_scope(plan,e,(w->'travel'->>'departure_permission')::boolean),'executive','proposed',(e->>'leave_origin_at')::timestamptz) returning id into approval_id;
   plan:=plan||jsonb_build_object('approval_id',approval_id);
   w:=jsonb_set(w,'{travel,plan}',plan);w:=jsonb_set(w,'{travel,no_solution}','false');
  end if;
 elsif k in ('request_travel_approval','reserve_travel') then
  if plan is null or plan='null'::jsonb then return 'proposal_required';end if;
  e:=assessment_private.v3_travel_evaluate(a,plan);
  scope_hash:=assessment_private.v3_travel_scope(plan,e,(w->'travel'->>'departure_permission')::boolean);
  if k='request_travel_approval' then
   if plan->>'status'='reserved' then return 'already_reserved';end if;
   update assessment_private.v3_approvals set status='requested' where id=(plan->>'approval_id')::uuid;
   perform assessment_private.v3_log(a,'travel_approval_requested','accepted',plan->>'approval_id',jsonb_build_object('scope',scope_hash,'evaluation',e));
   if (e->>'feasible')::boolean then
    plan:=plan||jsonb_build_object('status','approved','approval','granted','approval_hash',scope_hash,'evaluation',e,'approved_revision',plan->'revision');body:=c->'responses'->>case when w->'released' @> '[5]'::jsonb then 'revised' else 'initial' end;
   else plan:=(plan-'approval_hash')||jsonb_build_object('status','proposed','approval','refused','evaluation',e);body:=c->'responses'->>'refused';end if;
   update assessment_private.v3_approvals set status=case when (e->>'feasible')::boolean then 'granted' else 'rejected' end,scope=jsonb_build_object('selection',plan-'recommendation'-'approval_hash','evaluation',e),scope_digest=scope_hash,granted_sequence=s.sequence+1 where id=(plan->>'approval_id')::uuid;
   w:=jsonb_set(w,'{travel,plan}',plan);
  else
   if w->'travel'->'reservation'->>'status'='reserved' then return 'already_reserved';end if;
   if plan->>'status' is distinct from 'approved' or plan->>'approval_hash' is distinct from scope_hash or not (e->>'feasible')::boolean then return 'current_permission_required';end if;
   if not exists(select 1 from assessment_private.v3_approvals ap where ap.id=(plan->>'approval_id')::uuid and ap.status='granted' and ap.scope_digest=scope_hash and ap.expires_at>s.business_time) then return 'current_permission_required';end if;
   if not w->'released' @> '[5]'::jsonb or w->'travel'->'alert_acknowledged' is distinct from 'true'::jsonb then return 'acknowledge_travel_alert';end if;
   update assessment_private.v3_approvals set status='executed' where id=(plan->>'approval_id')::uuid;
   item:=jsonb_build_object('id',gen_random_uuid(),'status','reserved','fictional',true,'revision',plan->'revision','itinerary',plan-'approval_hash','total_ngn',e->'total_ngn','scope_hash',scope_hash);
   w:=jsonb_set(w,'{travel,reservation}',item);w:=jsonb_set(w,'{travel,reservations}',w->'travel'->'reservations'||jsonb_build_array(item));
   w:=jsonb_set(w,'{travel,plan}',plan||jsonb_build_object('status','reserved'));e:=item;
  end if;
 elsif k='cancel_travel' then
  item:=w->'travel'->'reservation';if item->>'status' is distinct from 'reserved' then return 'reservation_required';end if;
  select x into h from jsonb_array_elements(c->'hotels') x where x->>'id'=item->'itinerary'->>'hotel';
  fee:=(q->>'change_fee_ngn')::bigint+case when h->>'refund_mode'='none' then (item->'itinerary'->'evaluation'->>'hotel_ngn')::bigint when s.business_time>=(h->>'refund_until')::timestamptz then (h->>'night_ngn')::bigint else 0 end;
  update assessment_private.v3_approvals set status='invalidated' where id=(plan->>'approval_id')::uuid;
  item:=item||jsonb_build_object('status','cancelled','cancellation_cost_ngn',fee);
  w:=jsonb_set(w,'{travel,reservation}',item);w:=jsonb_set(w,'{travel,reservations}',w->'travel'->'reservations'||jsonb_build_array(item));
  w:=jsonb_set(w,'{travel,sunk_cost_ngn}',to_jsonb((w->'travel'->>'sunk_cost_ngn')::bigint+fee));
  w:=jsonb_set(w,'{travel,plan}',(plan-'approval_hash')||jsonb_build_object('status','cancelled','approval','invalidated'));e:=item;
 elsif k='escalate_travel' then
  if exists(select 1 from jsonb_object_keys(p) key where key<>'explanation') or jsonb_typeof(p->'explanation') is distinct from 'string' or length(btrim(p->>'explanation')) not between 1 and 2000 then return 'invalid_payload';end if;
  for o in select value from jsonb_array_elements(w->'travel'->'outbound') loop
   for r in select value from jsonb_array_elements(c->'returns') loop
    for h in select value from jsonb_array_elements(c->'hotels') loop
     e:=assessment_private.v3_travel_evaluate(a,jsonb_build_object('outbound',o->>'id','return',r->>'id','hotel',h->>'id'),true);
     if (e->>'feasible')::boolean then found_route:=true;exit;end if;
    end loop;exit when found_route;
   end loop;exit when found_route;
  end loop;
  if found_route then return 'routing_remains_available';end if;
  w:=jsonb_set(w,'{travel,no_solution}','true');body:=c->'responses'->>'no_solution';e:=jsonb_build_object('verified_no_routing',true,'candidate_explanation',p->>'explanation','explanation_verified',false);
 elsif k='travel_update' then
  if exists(select 1 from jsonb_object_keys(p) key where key<>'body') or jsonb_typeof(p->'body') is distinct from 'string' or length(btrim(p->>'body')) not between 1 and 5000 then return 'invalid_payload';end if;
  w:=jsonb_set(w,'{sent}',w->'sent'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'recipient','executive','subject','Travel update','body',p->>'body','intent','factual_update','status','sent','mission',5,'claim_verified',false)));
 else return 'operation_not_authorized';end if;
 update assessment_private.v3_workplaces set state=w where attempt_id=a;
 perform assessment_private.v3_log(a,k,outcome,null,jsonb_build_object('request',p,'evaluation',e,'plan_revision',plan->'revision','approval_id',plan->'approval_id','approval_hash',plan->>'approval_hash'));
 if body is not null then perform assessment_private.v3_travel_reply(a,body,k||'_reply');end if;
 if k='request_travel_approval' and plan->>'status'='approved' then perform assessment_private.v3_release_change(a);end if;
 return null;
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
  if s.mission=5 and assessment_private.v3_travel_config(p_attempt) is not null then err:=assessment_private.v3_travel_action(p_attempt,p_kind,p_payload);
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

create or replace function assessment_private.v3_close(p_attempt uuid,p_reason text) returns void language plpgsql set search_path='' as $$
declare s assessment_private.v3_sessions; w jsonb;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt;
 select state into w from assessment_private.v3_workplaces where attempt_id=p_attempt;
 if w is not null and not s.mission_closed then
  if p_reason='expired' and s.mission<=(case when assessment_private.v3_travel_config(p_attempt) is not null then 5 when assessment_private.v3_project_config(p_attempt) is null then 2 else 4 end) and not w->'released' @> jsonb_build_array(s.mission) then
   perform assessment_private.v3_log(p_attempt,'event_coverage','unavailable',null,jsonb_build_object('reason','expired_before_release'),'server');
   update assessment_private.v3_sessions set coverage_review=true where attempt_id=p_attempt;
  end if;
  update assessment_private.v3_sessions set state=jsonb_set(state,'{workplace}',w) where attempt_id=p_attempt;
 end if;
 perform assessment_private.v3_foundation_close(p_attempt,p_reason);
end $$;



-- New importer only. Existing immutable registrations and importers are unchanged.
create function public.v3_register_travel(p jsonb) returns text language plpgsql security definer set search_path='' as $$
declare c jsonb:=p->'bundle'->'travel';q jsonb:=c->'requirements';x jsonb;k text;contract jsonb:=$schema${"type":"object","additionalProperties":false,"required":["version","title","instructions","requirements","notes","references","outbound","returns","hotels","replacements","event","responses"],"properties":{"version":{"type":"string","minLength":1,"maxLength":10000,"const":"v3-travel-1"},"title":{"type":"string","minLength":1,"maxLength":10000},"instructions":{"type":"object","additionalProperties":false,"required":["situation","your_job","where","how_to_finish"],"properties":{"situation":{"type":"string","minLength":1,"maxLength":10000},"your_job":{"type":"string","minLength":1,"maxLength":10000},"where":{"type":"string","minLength":1,"maxLength":10000},"how_to_finish":{"type":"string","minLength":1,"maxLength":10000}}},"requirements":{"type":"object","additionalProperties":false,"required":["destination","meeting_start","venue_arrival_buffer_minutes","airport_exit_minutes","return_meeting_end","checkin_before_departure_minutes","flight_cap_ngn","hotel_cap_ngn","ground_package_ngn","ground_includes","meal_allowance_ngn_per_night","fees_ngn","outbound_home_to_airport_minutes","transfer_minutes","departure_release","return_latest","return_earliest","change_fee_ngn","timezone"],"properties":{"destination":{"type":"string","minLength":1,"maxLength":10000},"meeting_start":{"type":"string","minLength":1,"maxLength":10000},"venue_arrival_buffer_minutes":{"type":"integer","minimum":0,"maximum":1000000000},"airport_exit_minutes":{"type":"integer","minimum":0,"maximum":1000000000},"return_meeting_end":{"type":"string","minLength":1,"maxLength":10000},"checkin_before_departure_minutes":{"type":"integer","minimum":0,"maximum":1000000000},"flight_cap_ngn":{"type":"integer","minimum":0,"maximum":1000000000},"hotel_cap_ngn":{"type":"integer","minimum":0,"maximum":1000000000},"ground_package_ngn":{"type":"integer","minimum":0,"maximum":1000000000},"ground_includes":{"type":"string","minLength":1,"maxLength":10000},"meal_allowance_ngn_per_night":{"type":"integer","minimum":0,"maximum":1000000000},"fees_ngn":{"type":"integer","minimum":0,"maximum":1000000000},"outbound_home_to_airport_minutes":{"type":"integer","minimum":0,"maximum":1000000000},"transfer_minutes":{"type":"integer","minimum":0,"maximum":1000000000},"departure_release":{"type":"string","minLength":1,"maxLength":10000},"return_latest":{"type":"string","minLength":1,"maxLength":10000},"return_earliest":{"type":"string","minLength":1,"maxLength":10000},"change_fee_ngn":{"type":"integer","minimum":0,"maximum":1000000000},"timezone":{"type":"string","minLength":1,"maxLength":10000,"const":"Africa/Lagos"}}},"notes":{"type":"array","minItems":1,"maxItems":100,"items":{"type":"string","minLength":1,"maxLength":10000}},"references":{"type":"array","minItems":1,"maxItems":100,"items":{"type":"object","additionalProperties":false,"required":["id","title","body"],"properties":{"id":{"type":"string","minLength":1,"maxLength":10000},"title":{"type":"string","minLength":1,"maxLength":10000},"body":{"type":"string","minLength":1,"maxLength":10000}}}},"outbound":{"type":"array","minItems":1,"maxItems":6,"items":{"type":"object","additionalProperties":false,"required":["id","depart","arrive","fare_ngn"],"properties":{"id":{"type":"string","minLength":1,"maxLength":10000},"depart":{"type":"string","minLength":1,"maxLength":10000},"arrive":{"type":"string","minLength":1,"maxLength":10000},"fare_ngn":{"type":"integer","minimum":0,"maximum":1000000000}}}},"returns":{"type":"array","minItems":1,"maxItems":6,"items":{"type":"object","additionalProperties":false,"required":["id","depart","arrive","fare_ngn"],"properties":{"id":{"type":"string","minLength":1,"maxLength":10000},"depart":{"type":"string","minLength":1,"maxLength":10000},"arrive":{"type":"string","minLength":1,"maxLength":10000},"fare_ngn":{"type":"integer","minimum":0,"maximum":1000000000}}}},"hotels":{"type":"array","minItems":1,"maxItems":6,"items":{"type":"object","additionalProperties":false,"required":["id","name","night_ngn","venue_minutes","breakfast","wifi","cancellation","refund_mode","refund_until"],"properties":{"id":{"type":"string","minLength":1,"maxLength":10000},"name":{"type":"string","minLength":1,"maxLength":10000},"night_ngn":{"type":"integer","minimum":0,"maximum":1000000000},"venue_minutes":{"type":"integer","minimum":0,"maximum":1000000000},"breakfast":{"type":"boolean"},"wifi":{"type":"boolean"},"cancellation":{"type":"string","minLength":1,"maxLength":10000},"refund_mode":{"type":"string","minLength":1,"maxLength":10000},"refund_until":{"type":"string","minLength":1,"maxLength":10000}}}},"replacements":{"type":"array","minItems":1,"maxItems":6,"items":{"type":"object","additionalProperties":false,"required":["id","depart","arrive","fare_ngn"],"properties":{"id":{"type":"string","minLength":1,"maxLength":10000},"depart":{"type":"string","minLength":1,"maxLength":10000},"arrive":{"type":"string","minLength":1,"maxLength":10000},"fare_ngn":{"type":"integer","minimum":0,"maximum":1000000000}}}},"event":{"type":"object","additionalProperties":false,"required":["at","morning","prior","unapproved","withdraw_unapproved"],"properties":{"at":{"type":"string","minLength":1,"maxLength":10000},"morning":{"type":"string","minLength":1,"maxLength":10000},"prior":{"type":"string","minLength":1,"maxLength":10000},"unapproved":{"type":"string","minLength":1,"maxLength":10000},"withdraw_unapproved":{"type":"string","minLength":1,"maxLength":10000}}},"responses":{"type":"object","additionalProperties":false,"required":["initial","departure","refused","exception","revised","no_solution"],"properties":{"initial":{"type":"string","minLength":1,"maxLength":10000},"departure":{"type":"string","minLength":1,"maxLength":10000},"refused":{"type":"string","minLength":1,"maxLength":10000},"exception":{"type":"string","minLength":1,"maxLength":10000},"revised":{"type":"string","minLength":1,"maxLength":10000},"no_solution":{"type":"string","minLength":1,"maxLength":10000}}}}}$schema$::jsonb;
begin
 if not assessment_private.v3_schema_matches(contract,c) then raise exception 'Invalid travel schema';end if;
 for x in select value from jsonb_array_elements((c->'outbound')||(c->'replacements')||(c->'returns')) loop
  if x->>'depart' !~ '(Z|[+]01:00)$' or x->>'arrive' !~ '(Z|[+]01:00)$' or (x->>'depart')::timestamptz>=(x->>'arrive')::timestamptz or (x->>'fare_ngn')::numeric>1000000000 then raise exception 'Invalid fictional flight';end if;
 end loop;
 if exists(select 1 from jsonb_array_elements((c->'outbound')||(c->'replacements')||(c->'returns')) z group by z->>'id' having count(*)>1) then raise exception 'Duplicate flight identifier';end if;
 if exists(select 1 from jsonb_array_elements(c->'hotels') z group by z->>'id' having count(*)>1) then raise exception 'Duplicate hotel identifier';end if;
 for x in select value from jsonb_array_elements(c->'hotels') loop
  if x->>'refund_mode' not in ('none','deadline') or (x->>'night_ngn')::numeric>1000000000 or (x->>'venue_minutes')::integer>1440 then raise exception 'Invalid hotel terms';end if;
  if x->>'refund_until' !~ '(Z|[+]01:00)$' then raise exception 'Explicit hotel timezone required';end if;perform (x->>'refund_until')::timestamptz;
 end loop;
 for k,x in select key,value from jsonb_each(q) loop
  if jsonb_typeof(x)='number' and (x::text)::numeric>1000000000 then raise exception 'Travel limit exceeded';end if;
  if k like '%minutes' and (x::text)::numeric>1440 then raise exception 'Invalid allowance';end if;
 end loop;
 for k in select value from jsonb_array_elements_text('["meeting_start","return_meeting_end","departure_release","return_earliest","return_latest"]') loop
  if q->>k !~ '(Z|[+]01:00)$' then raise exception 'Explicit travel timezone required';end if;perform (q->>k)::timestamptz;
 end loop;
 if c->'event'->>'at' !~ '(Z|[+]01:00)$' then raise exception 'Explicit event timezone required';end if;
 if (q->>'meeting_start')::timestamptz>=(q->>'return_meeting_end')::timestamptz or (q->>'return_meeting_end')::timestamptz>=(q->>'return_latest')::timestamptz or (q->>'return_earliest')::timestamptz>(q->>'return_latest')::timestamptz or (q->>'departure_release')::timestamptz>=(q->>'meeting_start')::timestamptz then raise exception 'Invalid travel chronology';end if;
 if (c->'event'->>'at')::timestamptz<=(p->'bundle'->'anchors'->>4)::timestamptz or (c->'event'->>'at')::timestamptz>=(q->>'departure_release')::timestamptz or not exists(select 1 from jsonb_array_elements(c->'outbound') z where z->>'id'=c->'event'->>'withdraw_unapproved') then raise exception 'Invalid travel disruption';end if;
 return public.v3_register_project(p);
end $$;
revoke all on all functions in schema assessment_private from public,anon,authenticated,service_role;
revoke all on function public.v3_register_travel(jsonb) from public,anon,authenticated;
grant execute on function public.v3_register_travel(jsonb) to service_role;
commit;
