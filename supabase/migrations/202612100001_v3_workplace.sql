begin;
create table assessment_private.v3_workplaces(attempt_id uuid primary key references assessment_private.v3_sessions, state jsonb not null);
create table assessment_private.v3_tool_receipts(attempt_id uuid references assessment_private.v3_sessions, command_id uuid, request jsonb not null,response jsonb not null,primary key(attempt_id,command_id));
alter table assessment_private.v3_workplaces enable row level security;
alter table assessment_private.v3_tool_receipts enable row level security;
revoke all on assessment_private.v3_workplaces,assessment_private.v3_tool_receipts from public,anon,authenticated,service_role;
create trigger immutable before update or delete on assessment_private.v3_tool_receipts for each row execute function assessment_private.v3_immutable();

create function assessment_private.v3_tool_config(a uuid) returns jsonb language sql stable set search_path='' as $$
 select b.body->'tools' from assessment_private.v3_sessions s join assessment_private.v3_bundles b on b.id=s.bundle where s.attempt_id=a
$$;
create function assessment_private.v3_tool_init(a uuid) returns void language plpgsql set search_path='' as $$
declare c jsonb:=assessment_private.v3_tool_config(a);
begin
 if c is null then return; end if;
 insert into assessment_private.v3_workplaces values(a,jsonb_build_object('messages',c->'missions'->'1'->'messages','drafts','{}'::jsonb,'sent','[]'::jsonb,'followups','[]'::jsonb,'calendar',c->'calendar','plans','[]'::jsonb,'released','[]'::jsonb,'reply_keys','[]'::jsonb)) on conflict do nothing;
end $$;
create function assessment_private.v3_tool_view(a uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare s assessment_private.v3_sessions; w jsonb; c jsonb; cal jsonb; refs jsonb;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=a;
 select state into w from assessment_private.v3_workplaces where attempt_id=a;
 if w is null then return null; end if;
 c:=assessment_private.v3_tool_config(a);
 select coalesce(jsonb_agg(jsonb_build_object('id',case when x->>'owner'='executive' then x->>'id' else null end,'owner',x->>'owner','attendees',coalesce(x->'attendees','[]'::jsonb),'title',case when x->>'owner'='executive' then x->>'title' else 'Busy' end,'start',x->>'start','end',x->>'end','flexible',case when x->>'owner'='executive' then coalesce((x->>'flexible')::boolean,false) else false end,'protected',case when x->>'owner'='executive' then coalesce((x->>'protected')::boolean,false) else false end)),'[]') into cal from jsonb_array_elements(w->'calendar') x;
 select coalesce(jsonb_agg(jsonb_build_object('id',x->>'id','title',x->>'title','body',x->>'body')),'[]') into refs from jsonb_array_elements(c->'references') x where (x->>'mission')::integer<=s.mission;
 return jsonb_build_object('title',c->'missions'->s.mission::text->>'title','instructions',c->'missions'->s.mission::text->'instructions',
 'supported',s.mission<=2,'directory',c->'directory','messages',w->'messages','drafts',w->'drafts','sent',w->'sent','followups',w->'followups',
 'calendar',case when s.mission>=2 then cal else '[]'::jsonb end,'plans',(select coalesce(jsonb_agg(x-'grant'-'reply_key'),'[]') from jsonb_array_elements(w->'plans') x),
 'references',refs,'window',case when s.mission=2 then c->'window' else null end,'event_received',w->'released' @> jsonb_build_array(s.mission));
end $$;
create function assessment_private.v3_tool_snapshot(a uuid,t uuid default null) returns jsonb language sql stable set search_path='' as $$
 select assessment_private.v3_snapshot(a,t)||jsonb_build_object('tools',assessment_private.v3_tool_view(a))
$$;
create function assessment_private.v3_overlaps(cal jsonb,own text,st timestamptz,en timestamptz) returns boolean language sql immutable set search_path='' as $$
 select exists(select 1 from jsonb_array_elements(cal) x where (x->>'owner'=own or coalesce(x->'attendees','[]') ? own) and (x->>'start')::timestamptz<en and (x->>'end')::timestamptz>st)
$$;
create function assessment_private.v3_calendar_valid(c jsonb,cal jsonb,st timestamptz,en timestamptz) returns boolean language sql immutable set search_path='' as $$
 select en-st=make_interval(mins=>(c->'window'->>'minutes')::integer) and st>=(c->'window'->>'start')::timestamptz and en<=(c->'window'->>'end')::timestamptz
 and not exists(select 1 from jsonb_array_elements_text(c->'window'->'attendees') who where assessment_private.v3_overlaps(cal,who,st,en))
$$;

-- Only already-triggered text is copied into the workplace state. Future scripts
-- and branch selection predicates are never part of the candidate projection.
create function assessment_private.v3_release_change(a uuid) returns boolean language plpgsql set search_path='' as $$
declare s assessment_private.v3_sessions; w jsonb; c jsonb; event jsonb; br jsonb; plan jsonb; cal jsonb; selected jsonb;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=a;
 select state into w from assessment_private.v3_workplaces where attempt_id=a;
 if s.mission>2 or w->'released' @> jsonb_build_array(s.mission) then return false; end if;
 c:=assessment_private.v3_tool_config(a);event:=c->'events'->(s.mission-1);
 if s.mission=2 then select x into plan from jsonb_array_elements(w->'plans') x order by (x->>'updated')::bigint desc limit 1; end if;
 for br in select x from jsonb_array_elements(event->'branches') x loop
  if br->>'when'='always' or (br->>'when'='slot' and (br->>'slot')::timestamptz=(plan->>'start')::timestamptz) or
    (br->>'when'='owner_contacted' and exists(select 1 from jsonb_array_elements(w->'sent') x where x->>'intent' in ('status_request','coordination_request') and x->>'recipient'=br->>'owner')) then selected:=br;exit; end if;
 end loop;
 if selected is null then raise exception 'Invalid event configuration'; end if;
 cal:=(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(w->'calendar') x where not x ? 'plan_id');
 if selected->>'effect'='block' then cal:=cal||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'owner',selected->>'owner','title','Private commitment','start',selected->>'start','end',selected->>'end','protected',true));
 elsif selected->>'effect'='close_window' then
  cal:=cal||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'owner','executive','title','Unavailable','start',c->'window'->>'start','end',c->'window'->>'end','protected',true));
 end if;
 w:=jsonb_set(w,'{calendar}',cal);
 w:=jsonb_set(w,'{plans}',(select coalesce(jsonb_agg((x-'grant')||jsonb_build_object('status','needs_review','approval','New permission may be needed','invitation','Needs an update')),'[]') from jsonb_array_elements(w->'plans') x));
 w:=jsonb_set(w,'{messages}',w->'messages'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'sender',selected->>'sender','subject',event->>'subject','body',selected->>'body','read',false,'priority','unassigned','sources','[]'::jsonb,'event',true)));
 w:=jsonb_set(w,'{released}',w->'released'||jsonb_build_array(s.mission));
 update assessment_private.v3_workplaces set state=w where attempt_id=a;
 update assessment_private.v3_sessions set business_time=(event->>'at')::timestamptz where attempt_id=a;
 perform assessment_private.v3_log(a,'unexpected_event','presented',null,jsonb_build_object('branch',selected->>'id'),'server');
 return true;
end $$;

create function assessment_private.v3_inbox_action(a uuid,k text,p jsonb) returns text language plpgsql set search_path='' as $$
declare w jsonb; c jsonb; s assessment_private.v3_sessions; m jsonb; script jsonb; body jsonb; hit boolean:=false; field record; response jsonb; key text;
begin
 select state into w from assessment_private.v3_workplaces where attempt_id=a; c:=assessment_private.v3_tool_config(a);
 select * into s from assessment_private.v3_sessions where attempt_id=a;
 if k='read_reference' then
  if exists(select 1 from jsonb_object_keys(p) x where x<>'source') or not exists(select 1 from jsonb_array_elements(c->'references') x where x->>'id'=p->>'source' and (x->>'mission')::integer<=s.mission) then return 'source_unavailable';end if;
 elsif k in ('read_message','prioritize') then
  if exists(select 1 from jsonb_object_keys(p) x where x not in ('message_id','priority')) then return 'invalid_payload'; end if;
  if not exists(select 1 from jsonb_array_elements(w->'messages') x where x->>'id'=p->>'message_id') then return 'message_unavailable'; end if;
  if k='prioritize' and coalesce(p->>'priority','') not in ('high','normal','low') then return 'invalid_priority'; end if;
  w:=jsonb_set(w,'{messages}',(select jsonb_agg(case when x->>'id'=p->>'message_id' then x||case when k='read_message' then '{"read":true}'::jsonb else jsonb_build_object('priority',p->>'priority') end else x end) from jsonb_array_elements(w->'messages') x));
 elsif k='followup' then
  if exists(select 1 from jsonb_object_keys(p) x where x not in ('title','owner','source')) or jsonb_typeof(p->'title') is distinct from 'string' or length(p->>'title') not between 1 and 300 then return 'invalid_payload'; end if;
  if not exists(select 1 from jsonb_array_elements(c->'directory') x where x->>'id'=p->>'owner') then return 'recipient_unavailable'; end if;
  if not exists(select 1 from jsonb_array_elements(w->'messages') x where x->>'id'=p->>'source') then return 'source_unavailable'; end if;
  w:=jsonb_set(w,'{followups}',w->'followups'||jsonb_build_array(p||jsonb_build_object('id',gen_random_uuid(),'created_by','candidate')));
 elsif k in ('save_draft','send_message') then
  if exists(select 1 from jsonb_object_keys(p) x where x not in ('draft_id','recipient','subject','body','intent','source')) or
    jsonb_typeof(p->'body') is distinct from 'string' or length(p->>'body')>5000 or coalesce(length(p->>'subject'),0) not between 1 and 200 or
    coalesce(length(p->>'draft_id'),0) not between 1 and 80 or coalesce(p->>'intent','') not in ('factual_update','status_request','verification_request','coordination_request','approval_request','risk_update') then return 'invalid_payload'; end if;
  if not exists(select 1 from jsonb_array_elements(c->'directory') x where x->>'id'=p->>'recipient') then return 'recipient_unavailable'; end if;
  if p->>'source'<>'' and not exists(select 1 from jsonb_array_elements(c->'references') x where x->>'id'=p->>'source' and (x->>'mission')::integer<=s.mission) then return 'source_unavailable'; end if;
  if k='save_draft' then w:=jsonb_set(w,array['drafts',p->>'draft_id'],p);
  else
   if length(btrim(p->>'body'))=0 then return 'message_empty'; end if;
   if jsonb_array_length(w->'sent')>=200 then return 'message_limit'; end if;
   body:=p||jsonb_build_object('id',gen_random_uuid(),'sent_at',clock_timestamp(),'status','sent','mission',s.mission);
   w:=jsonb_set(w,'{sent}',w->'sent'||jsonb_build_array(body));w:=jsonb_set(w,'{drafts}',(w->'drafts')-(p->>'draft_id'));
   for script in select x from jsonb_array_elements(c->'responses') x where (x->>'mission')::integer=s.mission loop
    hit:=true;
    for field in select * from jsonb_each_text(script->'match') loop
     if p->>field.key is distinct from field.value then hit:=false;exit;end if;
    end loop;
    if hit then
     key:=script->>'id';
     if not w->'reply_keys' ? key then
      response:=script->'response'||jsonb_build_object('id',gen_random_uuid(),'read',false,'priority','unassigned','sources','[]'::jsonb);
      w:=jsonb_set(w,'{messages}',w->'messages'||jsonb_build_array(response));w:=jsonb_set(w,'{reply_keys}',w->'reply_keys'||jsonb_build_array(key));
      perform assessment_private.v3_log(a,'stakeholder_response','presented',null,jsonb_build_object('response_id',key),script->'response'->>'sender');
     end if;
     exit;
    end if;
   end loop;
   if not hit and p->>'intent'<>'factual_update' then
    w:=jsonb_set(w,'{messages}',w->'messages'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'sender',p->>'recipient','subject','Please clarify','body','Please tell me which item you need help with and what you need me to confirm. This message does not approve a change.','read',false,'priority','unassigned','sources','[]'::jsonb)));
   end if;
  end if;
 else return 'unsupported_command'; end if;
 update assessment_private.v3_workplaces set state=w where attempt_id=a;
 perform assessment_private.v3_log(a,k,'accepted',coalesce(p->>'message_id',p->>'source'),p);
 if s.mission=1 and k in ('send_message','followup') then perform assessment_private.v3_release_change(a); end if;
 return null;
end $$;
create function assessment_private.v3_calendar_action(a uuid,k text,p jsonb) returns text language plpgsql set search_path='' as $$
declare w jsonb; c jsonb; s assessment_private.v3_sessions; plan jsonb; route jsonb; cal jsonb; ev jsonb; st timestamptz; en timestamptz; reply text; id text; owner text; valid boolean; key text;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=a;
 if s.mission<>2 then return 'calendar_not_available'; end if;
 select state into w from assessment_private.v3_workplaces where attempt_id=a;c:=assessment_private.v3_tool_config(a);cal:=w->'calendar';
 if k in ('propose_meeting','correct_meeting') then
  if exists(select 1 from jsonb_object_keys(p) x where x not in ('plan_id','start','end')) or coalesce(p->>'start','') !~ '^\d{4}-\d{2}-\d{2}T' or coalesce(p->>'end','') !~ '^\d{4}-\d{2}-\d{2}T' or coalesce(p->>'start','') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' or coalesce(p->>'end','') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' then return 'invalid_time'; end if;
  begin st:=(p->>'start')::timestamptz;en:=(p->>'end')::timestamptz;exception when invalid_datetime_format or datetime_field_overflow then return 'invalid_time';end;
  if en-st<>make_interval(mins=>(c->'window'->>'minutes')::integer) or st<(c->'window'->>'start')::timestamptz or en>(c->'window'->>'end')::timestamptz then return 'outside_meeting_window'; end if;
  if k='correct_meeting' then
   select x into plan from jsonb_array_elements(w->'plans') x where x->>'id'=p->>'plan_id';if plan is null then return 'plan_unavailable';end if;
   id:=plan->>'id';
   cal:=(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(cal) x where x->>'plan_id' is distinct from id);
  else id:=gen_random_uuid()::text;end if;
  plan:=jsonb_build_object('id',id,'start',p->>'start','end',p->>'end','revision',coalesce((plan->>'revision')::integer,0)+1,'status','proposed','approval','Not requested','invitation','Not sent','updated',s.sequence+1);
  w:=jsonb_set(w,'{calendar}',cal);
  w:=jsonb_set(w,'{plans}',(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(w->'plans') x where x->>'id'<>id)||jsonb_build_array(plan));
 else
  if exists(select 1 from jsonb_object_keys(p) x where x not in ('plan_id','owner')) then return 'invalid_payload';end if;
  select x into plan from jsonb_array_elements(w->'plans') x where x->>'id'=p->>'plan_id';if plan is null then return 'plan_unavailable';end if;
  st:=(plan->>'start')::timestamptz;en:=(plan->>'end')::timestamptz;id:=plan->>'id';
  if k='request_change' then
   owner:=p->>'owner';if not c->'window'->'attendees' ? owner then return 'recipient_unavailable';end if;
   key:=id||':'||(plan->>'revision')||':'||owner;
   if w->'reply_keys' ? key then return 'request_already_answered';end if;
   select x into route from jsonb_array_elements(c->'routes') x where x->>'owner'=owner and (x->>'slot')::timestamptz=st and (not coalesce((x->>'after_event')::boolean,false) or w->'released' @> '[2]'::jsonb) limit 1;
   reply:='I cannot approve this change. Please check another option or explain the constraints to the executive.';
   if route is not null then
    -- After an event the original lost slot must stay unavailable; consent must
    -- never clear a new protected conflict created by the disruption.
    valid:=not exists(select 1 from jsonb_array_elements(cal) x where x->>'owner'=owner and coalesce((x->>'protected')::boolean,false) and (x->>'start')::timestamptz<en and (x->>'end')::timestamptz>st);
    if valid and owner='executive' then
     select x into ev from jsonb_array_elements(cal) x where x->>'id'=route->>'event_id' and x->>'owner'='executive' and coalesce((x->>'flexible')::boolean,false) and not coalesce((x->>'protected')::boolean,false);
     valid:=ev is not null and (ev->>'start')::timestamptz=st;
     if valid then plan:=plan||jsonb_build_object('grant',jsonb_build_object('event_id',ev->>'id','old_start',ev->>'start','old_end',ev->>'end','new_start',route->>'move_start','new_end',route->>'move_end','revision',plan->'revision','expires',plan->>'start'),'approval','Granted — move the flexible event before inviting');end if;
    elsif valid then
     cal:=(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(cal) x where not(x->>'owner'=owner and (x->>'start')::timestamptz<en and (x->>'end')::timestamptz>st));
     plan:=plan||jsonb_build_object('approval','Colleague confirmed their own change');
     perform assessment_private.v3_log(a,'colleague_calendar_changed','accepted',owner,jsonb_build_object('plan_id',id,'revision',plan->'revision'),owner);
    end if;
    if valid then reply:=route->>'reply';else plan:=plan||jsonb_build_object('approval','Refused — check another option');end if;
   else plan:=plan||jsonb_build_object('approval','Refused — check another option');end if;
   w:=jsonb_set(w,'{reply_keys}',w->'reply_keys'||jsonb_build_array(key));
   w:=jsonb_set(w,'{sent}',w->'sent'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'recipient',owner,'subject','Availability request','body','Please confirm whether this proposed time can work.','intent','availability_request','plan_id',id,'revision',plan->'revision','status','sent')));
   w:=jsonb_set(w,'{messages}',w->'messages'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'sender',owner,'subject','Your meeting request','body',reply,'read',false,'priority','unassigned','sources','[]'::jsonb)));
  elsif k='move_executive_event' then
   if plan->'grant' is null or plan->'grant'->'revision' is distinct from plan->'revision' or (plan->'grant'->>'expires')::timestamptz<=s.business_time then return 'current_permission_required';end if;
   select x into ev from jsonb_array_elements(cal) x where x->>'id'=plan->'grant'->>'event_id';
   if ev is null or ev->>'owner'<>'executive' or not coalesce((ev->>'flexible')::boolean,false) or coalesce((ev->>'protected')::boolean,false) or ev->>'start' is distinct from plan->'grant'->>'old_start' or ev->>'end' is distinct from plan->'grant'->>'old_end' then return 'current_permission_required';end if;
   if assessment_private.v3_overlaps(cal,'executive',(plan->'grant'->>'new_start')::timestamptz,(plan->'grant'->>'new_end')::timestamptz) then return 'calendar_conflict';end if;
   cal:=(select jsonb_agg(case when x->>'id'=ev->>'id' then x||jsonb_build_object('start',plan->'grant'->>'new_start','end',plan->'grant'->>'new_end') else x end) from jsonb_array_elements(cal) x);
   plan:=(plan-'grant')||jsonb_build_object('approval','Approved change completed');
  elsif k='invite' then
   cal:=(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(cal) x where x->>'plan_id' is distinct from id);
   if not assessment_private.v3_calendar_valid(c,cal,st,en) then return 'calendar_conflict';end if;
   if plan->>'invitation'='Sent' then return 'invitation_already_sent';end if;
   cal:=cal||jsonb_build_array(jsonb_build_object('id','meeting-'||id,'plan_id',id,'owner','executive','attendees',c->'window'->'attendees','title','Coordination meeting','start',plan->>'start','end',plan->>'end','protected',false));
   plan:=plan||jsonb_build_object('status','confirmed','invitation','Sent');
   w:=jsonb_set(w,'{sent}',w->'sent'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'subject','Meeting invitation','recipient','All attendees','body','Please use the current meeting time shown in Calendar.','intent','invitation','plan_id',id,'revision',plan->'revision','start',plan->>'start','end',plan->>'end','status','sent')));
  elsif k='request_fallback' then
   if not w->'released' @> '[2]'::jsonb then
    update assessment_private.v3_workplaces set state=w where attempt_id=a;
    if assessment_private.v3_release_change(a) then
     update assessment_private.v3_sessions set revision=revision+1 where attempt_id=a;
     return 'new_information';
    end if;
   end if;
   -- Only a genuinely closed window supports the no-solution outcome.
   valid:=exists(select 1 from jsonb_array_elements(cal) x where x->>'owner'='executive' and (x->>'start')::timestamptz<=(c->'window'->>'start')::timestamptz and (x->>'end')::timestamptz>=(c->'window'->>'end')::timestamptz and coalesce((x->>'protected')::boolean,false));
   if not valid then return 'investigate_alternatives';end if;
   plan:=(plan-'grant')||jsonb_build_object('status','escalated','approval','Executive authorized a written update instead','invitation','No meeting confirmed');
   w:=jsonb_set(w,'{messages}',w->'messages'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'sender','executive','subject','Next step','body',c->>'fallback_reply','read',false,'priority','unassigned','sources','[]'::jsonb)));
   w:=jsonb_set(w,'{sent}',w->'sent'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'recipient','All attendees','subject','Meeting remains unconfirmed','body','No suitable time remains. The executive has requested written input while another time is considered.','intent','fallback','status','sent')));
  else return 'operation_not_authorized';end if;
  w:=jsonb_set(w,'{calendar}',cal);w:=jsonb_set(w,'{plans}',(select jsonb_agg(case when x->>'id'=id then plan||jsonb_build_object('updated',s.sequence+1) else x end) from jsonb_array_elements(w->'plans') x));
 end if;
 update assessment_private.v3_workplaces set state=w where attempt_id=a;
 perform assessment_private.v3_log(a,k,case when k='correct_meeting' then 'corrected' else 'accepted' end,id,p);
 if k='invite' then perform assessment_private.v3_release_change(a);end if;
 return null;
end $$;

-- Preserve an explicit unavailable-event distinction at timeout. Never invent a reply.
alter function assessment_private.v3_close(uuid,text) rename to v3_foundation_close;
create function assessment_private.v3_close(p_attempt uuid,p_reason text) returns void language plpgsql set search_path='' as $$
declare s assessment_private.v3_sessions; w jsonb;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt;
 select state into w from assessment_private.v3_workplaces where attempt_id=p_attempt;
 if w is not null and not s.mission_closed then
  if p_reason='expired' and s.mission<=2 and not w->'released' @> jsonb_build_array(s.mission) then
   perform assessment_private.v3_log(p_attempt,'event_coverage','unavailable',null,jsonb_build_object('reason','expired_before_release'),'server');
   update assessment_private.v3_sessions set coverage_review=true where attempt_id=p_attempt;
  end if;
  update assessment_private.v3_sessions set state=jsonb_set(state,'{workplace}',w) where attempt_id=p_attempt;
 end if;
 perform assessment_private.v3_foundation_close(p_attempt,p_reason);
end $$;

alter function public.v3_command(uuid,uuid,bigint,text,jsonb,uuid) rename to v3_foundation_command;
alter function public.v3_load(uuid,uuid) rename to v3_foundation_load;
alter function public.v3_start(text) rename to v3_foundation_start;
revoke all on function public.v3_foundation_command(uuid,uuid,bigint,text,jsonb,uuid),public.v3_foundation_load(uuid,uuid),public.v3_foundation_start(text) from public,anon,authenticated,service_role;
create function public.v3_load(p_attempt uuid,p_token uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 result:=public.v3_foundation_load(p_attempt,p_token);perform assessment_private.v3_tool_init(p_attempt);
 return result||jsonb_build_object('tools',assessment_private.v3_tool_view(p_attempt));
end $$;
create function public.v3_start(p_edition text) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 result:=public.v3_foundation_start(p_edition);
 if result->>'runtime'='v3-foundation-1' then perform assessment_private.v3_tool_init((result->>'attempt_id')::uuid);result:=result||jsonb_build_object('tools',assessment_private.v3_tool_view((result->>'attempt_id')::uuid));end if;
 return result;
end $$;
create function public.v3_command(p_attempt uuid,p_command_id uuid,p_revision bigint,p_kind text,p_payload jsonb default '{}',p_token uuid default null)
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
  elsif p_kind='next' and s.mission>=2 then err:='later_missions_unavailable';
  else r:=public.v3_foundation_command(p_attempt,p_command_id,p_revision,p_kind,p_payload,p_token);r:=jsonb_set(r,'{session,tools}',assessment_private.v3_tool_view(p_attempt));end if;
 elsif s.mission_closed then err:='mission_closed';
 elsif s.lease_token is null or s.lease_token is distinct from p_token or s.lease_until<=clock_timestamp() then err:='lease_required';
 elsif s.mission>2 then err:='later_missions_unavailable';
 else
  if p_kind in ('read_reference','read_message','prioritize','save_draft','send_message','followup') then err:=assessment_private.v3_inbox_action(p_attempt,p_kind,p_payload);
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
revoke all on all functions in schema assessment_private from public,anon,authenticated,service_role;
revoke all on function public.v3_start(text),public.v3_load(uuid,uuid),public.v3_command(uuid,uuid,bigint,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.v3_start(text),public.v3_load(uuid,uuid),public.v3_command(uuid,uuid,bigint,text,jsonb,uuid) to authenticated;
-- Deliberately bounded JSON-schema subset used by the versioned tool contract.
create function assessment_private.v3_schema_matches(s jsonb,v jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare k text; child jsonb; t text:=s->>'type';
begin
 if v is null then return false;end if;
 if s ? 'anyOf' then return exists(select 1 from jsonb_array_elements(s->'anyOf') x where assessment_private.v3_schema_matches(x,v));end if;
 if s ? 'const' and v is distinct from s->'const' then return false;end if;
 if t='integer' then
  if jsonb_typeof(v)<>'number' or (v#>>'{}')::numeric<>trunc((v#>>'{}')::numeric) then return false;end if;
 elsif t is not null and jsonb_typeof(v)<>t then return false;end if;
 if t='object' then
  if exists(select 1 from jsonb_array_elements_text(coalesce(s->'required','[]')) key where not v ? key) then return false;end if;
  for k,child in select * from jsonb_each(v) loop
   if not coalesce(s->'properties','{}') ? k then if s->'additionalProperties'='false'::jsonb then return false;end if;
   elsif not assessment_private.v3_schema_matches(s->'properties'->k,child) then return false;end if;
  end loop;
 elsif t='array' then
  if jsonb_array_length(v)<coalesce((s->>'minItems')::integer,0) or jsonb_array_length(v)>coalesce((s->>'maxItems')::integer,1000) then return false;end if;
  for child in select value from jsonb_array_elements(v) loop if not assessment_private.v3_schema_matches(s->'items',child) then return false;end if;end loop;
 elsif t='string' then
  if length(v#>>'{}')<coalesce((s->>'minLength')::integer,0) or length(v#>>'{}')>coalesce((s->>'maxLength')::integer,10000) then return false;end if;
 elsif t in ('number','integer') and s ? 'minimum' and (v#>>'{}')::numeric<(s->>'minimum')::numeric then return false;
 end if;
 return true;
end $$;
revoke all on function assessment_private.v3_schema_matches(jsonb,jsonb) from public,anon,authenticated,service_role;

create function public.v3_register_workplace(p jsonb) returns text language plpgsql security definer set search_path='' as $$
declare c jsonb:=p->'bundle'->'tools';x jsonb; contract jsonb:=$schema${"type":"object","additionalProperties":false,"required":["schema_version","directory","references","missions","calendar","window","routes","responses","events","fallback_reply"],"properties":{"schema_version":{"const":"v3-tools-1"},"directory":{"type":"array","maxItems":250,"items":{"type":"object","additionalProperties":false,"required":["id","name","role"],"properties":{"id":{"type":"string","minLength":1,"maxLength":10000},"name":{"type":"string","minLength":1,"maxLength":10000},"role":{"type":"string","minLength":1,"maxLength":10000}}}},"references":{"type":"array","maxItems":250,"items":{"type":"object","additionalProperties":false,"required":["id","title","body","mission"],"properties":{"id":{"type":"string","minLength":1,"maxLength":10000},"title":{"type":"string","minLength":1,"maxLength":10000},"body":{"type":"string","minLength":1,"maxLength":10000},"mission":{"type":"integer","minimum":1}}}},"missions":{"type":"object","additionalProperties":false,"required":["1","2"],"properties":{"1":{"type":"object","additionalProperties":false,"required":["title","instructions","messages"],"properties":{"title":{"type":"string","minLength":1,"maxLength":10000},"instructions":{"type":"object","additionalProperties":false,"required":["situation","your_job","where","how_to_finish"],"properties":{"situation":{"type":"string","minLength":1,"maxLength":10000},"your_job":{"type":"string","minLength":1,"maxLength":10000},"where":{"type":"string","minLength":1,"maxLength":10000},"how_to_finish":{"type":"string","minLength":1,"maxLength":10000}}},"messages":{"type":"array","maxItems":250,"items":{"type":"object","additionalProperties":false,"required":["id","sender","subject","body","read","priority","sources"],"properties":{"id":{"type":"string","minLength":1,"maxLength":10000},"sender":{"type":"string","minLength":1,"maxLength":10000},"subject":{"type":"string","minLength":1,"maxLength":10000},"body":{"type":"string","minLength":1,"maxLength":10000},"read":{"type":"boolean"},"priority":{"type":"string","minLength":1,"maxLength":10000},"sources":{"type":"array","maxItems":250,"items":{"type":"string","minLength":1,"maxLength":10000}}}}}}},"2":{"type":"object","additionalProperties":false,"required":["title","instructions","messages"],"properties":{"title":{"type":"string","minLength":1,"maxLength":10000},"instructions":{"type":"object","additionalProperties":false,"required":["situation","your_job","where","how_to_finish"],"properties":{"situation":{"type":"string","minLength":1,"maxLength":10000},"your_job":{"type":"string","minLength":1,"maxLength":10000},"where":{"type":"string","minLength":1,"maxLength":10000},"how_to_finish":{"type":"string","minLength":1,"maxLength":10000}}},"messages":{"type":"array","maxItems":250,"items":{"type":"object","additionalProperties":false,"required":["id","sender","subject","body","read","priority","sources"],"properties":{"id":{"type":"string","minLength":1,"maxLength":10000},"sender":{"type":"string","minLength":1,"maxLength":10000},"subject":{"type":"string","minLength":1,"maxLength":10000},"body":{"type":"string","minLength":1,"maxLength":10000},"read":{"type":"boolean"},"priority":{"type":"string","minLength":1,"maxLength":10000},"sources":{"type":"array","maxItems":250,"items":{"type":"string","minLength":1,"maxLength":10000}}}}}}}}},"calendar":{"type":"array","maxItems":250,"items":{"type":"object","additionalProperties":false,"required":["id","owner","title","start","end","protected","flexible"],"properties":{"id":{"type":"string","minLength":1,"maxLength":10000},"owner":{"type":"string","minLength":1,"maxLength":10000},"title":{"type":"string","minLength":1,"maxLength":10000},"start":{"type":"string","minLength":1,"maxLength":10000},"end":{"type":"string","minLength":1,"maxLength":10000},"protected":{"type":"boolean"},"flexible":{"type":"boolean"}}}},"window":{"type":"object","additionalProperties":false,"required":["start","end","minutes","attendees"],"properties":{"start":{"type":"string","minLength":1,"maxLength":10000},"end":{"type":"string","minLength":1,"maxLength":10000},"minutes":{"type":"integer","minimum":1},"attendees":{"type":"array","maxItems":250,"items":{"type":"string","minLength":1,"maxLength":10000}}}},"routes":{"type":"array","maxItems":250,"items":{"type":"object","additionalProperties":false,"required":["owner","slot","event_id","move_start","move_end","reply"],"properties":{"owner":{"type":"string","minLength":1,"maxLength":10000},"slot":{"type":"string","minLength":1,"maxLength":10000},"event_id":{"anyOf":[{"type":"string","minLength":1,"maxLength":10000},{"type":"null"}]},"move_start":{"anyOf":[{"type":"string","minLength":1,"maxLength":10000},{"type":"null"}]},"move_end":{"anyOf":[{"type":"string","minLength":1,"maxLength":10000},{"type":"null"}]},"reply":{"type":"string","minLength":1,"maxLength":10000},"after_event":{"type":"boolean"}}}},"responses":{"type":"array","maxItems":250,"items":{"type":"object","additionalProperties":false,"required":["id","mission","match","response"],"properties":{"id":{"type":"string","minLength":1,"maxLength":10000},"mission":{"type":"integer","minimum":1},"match":{"type":"object","additionalProperties":false,"required":["recipient","intent"],"properties":{"recipient":{"type":"string","minLength":1,"maxLength":10000},"intent":{"type":"string","minLength":1,"maxLength":10000},"source":{"type":"string","minLength":1,"maxLength":10000}}},"response":{"type":"object","additionalProperties":false,"required":["sender","subject","body"],"properties":{"sender":{"type":"string","minLength":1,"maxLength":10000},"subject":{"type":"string","minLength":1,"maxLength":10000},"body":{"type":"string","minLength":1,"maxLength":10000}}}}}},"events":{"type":"array","maxItems":2,"items":{"type":"object","additionalProperties":false,"required":["subject","at","branches"],"properties":{"subject":{"type":"string","minLength":1,"maxLength":10000},"at":{"type":"string","minLength":1,"maxLength":10000},"branches":{"type":"array","maxItems":250,"items":{"type":"object","additionalProperties":false,"required":["id","when","slot","sender","body","effect","owner","start","end"],"properties":{"id":{"type":"string","minLength":1,"maxLength":10000},"when":{"type":"string","minLength":1,"maxLength":10000},"slot":{"anyOf":[{"type":"null"},{"type":"string","minLength":1,"maxLength":10000}]},"sender":{"type":"string","minLength":1,"maxLength":10000},"body":{"type":"string","minLength":1,"maxLength":10000},"effect":{"type":"string","minLength":1,"maxLength":10000},"owner":{"anyOf":[{"type":"null"},{"type":"string","minLength":1,"maxLength":10000}]},"start":{"anyOf":[{"type":"null"},{"type":"string","minLength":1,"maxLength":10000}]},"end":{"anyOf":[{"type":"null"},{"type":"string","minLength":1,"maxLength":10000}]}}}}}},"minItems":2},"fallback_reply":{"type":"string","minLength":1,"maxLength":10000}},"$schema":"http://json-schema.org/draft-07/schema#"}$schema$::jsonb;
begin
 if not assessment_private.v3_schema_matches(contract,c) then raise exception 'Invalid workplace schema';end if;
 if c->>'schema_version' is distinct from 'v3-tools-1' or jsonb_typeof(c->'directory') is distinct from 'array' or jsonb_typeof(c->'calendar') is distinct from 'array' or jsonb_typeof(c->'responses') is distinct from 'array' or jsonb_typeof(c->'events') is distinct from 'array' or jsonb_typeof(c->'routes') is distinct from 'array' or jsonb_typeof(c->'references') is distinct from 'array' or jsonb_array_length(c->'events')<>2 or c->'window'->>'minutes' is distinct from '30' then raise exception 'Invalid workplace contract';end if;
 for x in select value from jsonb_array_elements(c->'events') loop
  if jsonb_typeof(x->'branches') is distinct from 'array' or x->'branches'->-1->>'when' is distinct from 'always' then raise exception 'Event fallback required';end if;
  if exists(select 1 from jsonb_array_elements(x->'branches') b where coalesce(b->>'effect','') not in ('none','block','close_window')) then raise exception 'Unsupported effect';end if;
 end loop;
 return public.v3_register(p);
end $$;
revoke all on function public.v3_register_workplace(jsonb) from public,anon,authenticated;
grant execute on function public.v3_register_workplace(jsonb) to service_role;
commit;
