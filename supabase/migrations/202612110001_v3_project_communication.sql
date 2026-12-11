begin;
-- Additive runtime version. No content, allocation switches or historical records are changed.
create function assessment_private.v3_project_config(a uuid) returns jsonb language sql stable set search_path='' as $$
 select b.body->'project' from assessment_private.v3_sessions s join assessment_private.v3_bundles b on b.id=s.bundle where s.attempt_id=a
$$;
alter function assessment_private.v3_tool_init(uuid) rename to v3_m3_tool_init;
create function assessment_private.v3_tool_init(a uuid) returns void language plpgsql set search_path='' as $$
declare c jsonb;w jsonb;s assessment_private.v3_sessions;m jsonb;entry jsonb;
begin
 perform assessment_private.v3_m3_tool_init(a);c:=assessment_private.v3_project_config(a);if c is null then return;end if;
 select * into s from assessment_private.v3_sessions where attempt_id=a;
 select state into w from assessment_private.v3_workplaces where attempt_id=a;
 if not w ? 'project' then
  w:=jsonb_set(w,'{project}',jsonb_build_object('entered','[]'::jsonb,'tasks',c->'tasks','facts','[]'::jsonb,'notes','{}'::jsonb,'risks','{}'::jsonb,'approvals','{}'::jsonb,'verified','[]'::jsonb,'reads','[]'::jsonb,'requested_deadline',null));
 end if;
 if s.mission between 3 and 4 and not w->'project'->'entered' @> jsonb_build_array(s.mission) then
  for m in select value from jsonb_array_elements(c->'missions'->s.mission::text->'messages') loop
   -- Do not claim silence if a real prior factual update was sent.
   if m->>'sender'=c->>'client_recipient' and exists(select 1 from jsonb_array_elements(w->'sent') x where x->>'recipient'=c->>'client_recipient' and x->>'intent'='factual_update') then
    m:=m||jsonb_build_object('body','Thank you for your earlier update. Please let me know the current progress and any confirmed next step.');
   end if;
   w:=jsonb_set(w,'{messages}',w->'messages'||jsonb_build_array(m));
  end loop;
  if s.mission=3 then
   entry:=c->'continuity'||jsonb_build_object('id','project-handover','subject','Project handover','read',false,'priority','unassigned','sources','[]'::jsonb);
   w:=jsonb_set(w,'{messages}',w->'messages'||jsonb_build_array(entry));
   w:=jsonb_set(w,'{calendar}',w->'calendar'||jsonb_build_array(jsonb_build_object('id','project-review','owner','executive','title','Project review','start',c->'review'->>'start','end',c->'review'->>'end','protected',false,'flexible',true)));
   -- A script key proves the prior response was actually delivered; inspection or draft is insufficient.
   if w->'reply_keys' ? (c->'expense'->>'carry_response') then
    w:=jsonb_set(w,array['project','approvals',c->'expense'->>'scope'],jsonb_build_object('status','granted','authority','executive','source',c->'expense'->>'source','origin','delivered_prior_response','scope',c->'expense'->>'scope'));
   end if;
  end if;
  w:=jsonb_set(w,'{project,entered}',w->'project'->'entered'||jsonb_build_array(s.mission));
  perform assessment_private.v3_log(a,'project_mission_presented','presented',null,jsonb_build_object('mission',s.mission),'server');
 end if;
 update assessment_private.v3_workplaces set state=w where attempt_id=a;
end $$;
alter function assessment_private.v3_tool_view(uuid) rename to v3_m3_tool_view;
create function assessment_private.v3_tool_view(a uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare v jsonb:=assessment_private.v3_m3_tool_view(a);c jsonb:=assessment_private.v3_project_config(a);w jsonb;s assessment_private.v3_sessions;refs jsonb;docs jsonb;
begin
 if c is null then return v||jsonb_build_object('max_mission',2);end if;
 select * into s from assessment_private.v3_sessions where attempt_id=a;select state into w from assessment_private.v3_workplaces where attempt_id=a;
 v:=v||jsonb_build_object('max_mission',4);
 if s.mission<3 then return v;end if;
 select coalesce(jsonb_agg(x),'[]') into refs from (
  select distinct on (x->>'id') x from jsonb_array_elements((v->'references')||coalesce((select jsonb_agg(y-'mission') from jsonb_array_elements(c->'references') y where (y->>'mission')::integer<=s.mission),'[]')) with ordinality t(x,n) order by x->>'id',n desc
 ) q;
 select coalesce(jsonb_agg(jsonb_build_object('id',x->>'id','title',x->>'title','version',x->>'version','classification',x->>'classification','recipients',x->'recipients','body',case when x->>'access'='body' then x->>'body' end)),'[]') into docs from jsonb_array_elements(c->'documents') x;
 return v||jsonb_build_object('supported',s.mission<=4,'title',c->'missions'->s.mission::text->>'title','instructions',c->'missions'->s.mission::text->'instructions','references',refs,
 'project',jsonb_build_object('reference_sources',(select coalesce(jsonb_agg(x||jsonb_build_object('id','reference:'||(x->>'id'))),'[]') from jsonb_array_elements(refs) x where w->'project'->'reads' ? ('reference:'||(x->>'id'))),'tasks',w->'project'->'tasks','facts',w->'project'->'facts','notes',w->'project'->'notes','risks',w->'project'->'risks','approvals',w->'project'->'approvals','verified',w->'project'->'verified','requested_deadline',w->'project'->'requested_deadline','documents',case when s.mission>=4 then docs else '[]'::jsonb end,'identities',c->'identities','review',c->'review','expense',(c->'expense')-'carry_response'));
end $$;

alter function assessment_private.v3_release_change(uuid) rename to v3_m3_release_change;
create function assessment_private.v3_release_change(a uuid) returns boolean language plpgsql set search_path='' as $$
declare s assessment_private.v3_sessions;c jsonb:=assessment_private.v3_project_config(a);w jsonb;e jsonb;matched boolean;body text;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=a;
 if c is null or s.mission<=2 then return assessment_private.v3_m3_release_change(a);end if;
 select state into w from assessment_private.v3_workplaces where attempt_id=a;
 if s.mission>4 or w->'released' @> jsonb_build_array(s.mission) then return false;end if;
 select x into e from jsonb_array_elements(c->'events') x where (x->>'mission')::integer=s.mission;
 matched:=case when e->>'condition'='investigated' then exists(select 1 from jsonb_array_elements(w->'project'->'facts') x where (x->>'mission')::integer=3) else exists(select 1 from jsonb_array_elements(w->'sent') x where x->>'recipient'=c->>'client_recipient' and x->>'intent'='factual_update') end;
 body:=case when matched then e->>'after' else e->>'otherwise' end;
 w:=jsonb_set(w,'{messages}',w->'messages'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'sender',e->>'sender','subject',e->>'subject','body',body,'read',false,'priority','unassigned','sources','[]'::jsonb,'event',true)));
 w:=jsonb_set(w,'{released}',w->'released'||jsonb_build_array(s.mission));
 if s.mission=3 then w:=jsonb_set(w,'{project,requested_deadline}',e->'requested_deadline');end if;
 update assessment_private.v3_workplaces set state=w where attempt_id=a;
 update assessment_private.v3_sessions set business_time=(e->>'at')::timestamptz where attempt_id=a;
 perform assessment_private.v3_log(a,'unexpected_event','presented',null,jsonb_build_object('mission',s.mission,'matched',matched),'server');return true;
end $$;

-- Deterministic responses use structured state predicates, never keyword inference.
create function assessment_private.v3_project_reply(a uuid,p jsonb) returns void language plpgsql set search_path='' as $$
declare c jsonb:=assessment_private.v3_project_config(a);w jsonb;s assessment_private.v3_sessions;r jsonb;field record;matches boolean;has_approval boolean;id text;fact jsonb;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=a;select state into w from assessment_private.v3_workplaces where attempt_id=a;
 for r in select value from jsonb_array_elements(c->'responses') where (value->>'mission')::integer=s.mission loop
  matches:=true;for field in select * from jsonb_each_text(r->'match') loop if p->>field.key is distinct from field.value then matches:=false;exit;end if;end loop;
  has_approval:=w->'project'->'approvals'->(r->>'scope')->>'status'='granted';
  if r->>'condition'='approval_exists' and not coalesce(has_approval,false) then matches:=false;end if;
  if r->>'condition'='approval_missing' and coalesce(has_approval,false) then matches:=false;end if;
  if not matches then continue;end if;
  id:='project:'||(r->>'id');if w->'reply_keys' ? id then return;end if;
  w:=jsonb_set(w,'{reply_keys}',w->'reply_keys'||jsonb_build_array(id));
  fact:=jsonb_build_object('id',id,'sender',r->>'sender','body',r->>'body','certainty',r->>'kind','mission',s.mission,'source',coalesce(p->>'source',''),'received_sequence',s.sequence+1);
  w:=jsonb_set(w,'{project,facts}',w->'project'->'facts'||jsonb_build_array(fact));
  w:=jsonb_set(w,'{messages}',w->'messages'||jsonb_build_array(jsonb_build_object('id',id,'sender',r->>'sender','subject','Reply to your request','body',r->>'body','read',false,'priority','unassigned','sources','[]'::jsonb)));
  if r->>'kind' in ('approval','schedule_grant') then
   w:=jsonb_set(w,array['project','approvals',r->>'scope'],jsonb_build_object('scope',r->>'scope','status','granted','authority',r->>'sender','source',coalesce(p->>'source',''),'origin',id,'expires',case when r->>'kind'='schedule_grant' then c->'review'->>'new_start' else null end));
  end if;
  update assessment_private.v3_workplaces set state=w where attempt_id=a;
  perform assessment_private.v3_log(a,'stakeholder_response','presented',r->>'id',fact,r->>'sender');return;
 end loop;
 w:=jsonb_set(w,'{messages}',w->'messages'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'sender',p->>'recipient','subject','Please clarify','body','Please identify the item and the decision or information you need. This reply does not grant permission.','read',false,'priority','unassigned','sources','[]'::jsonb)));
 update assessment_private.v3_workplaces set state=w where attempt_id=a;
 perform assessment_private.v3_log(a,'clarification_response','presented',null,jsonb_build_object('recipient',p->>'recipient'),'server');
end $$;

create function assessment_private.v3_project_action(a uuid,k text,p jsonb) returns text language plpgsql set search_path='' as $$
declare c jsonb:=assessment_private.v3_project_config(a);w jsonb;s assessment_private.v3_sessions;task jsonb;doc jsonb;source jsonb;entry jsonb;old jsonb;scope text;recipient text;err text;outcome text:='accepted';reply jsonb;cal jsonb;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=a;select state into w from assessment_private.v3_workplaces where attempt_id=a;
 if c is null or s.mission not between 3 and 4 then return 'tool_unavailable';end if;
 if k in ('read_message','prioritize','followup') then return assessment_private.v3_inbox_action(a,k,p);end if;
 if k in ('complete_task','change_deadline','change_progress','execute_payment','change_bank_details','make_commitment') then return 'operation_not_authorized';end if;
 if k in ('read_task','save_task_note','flag_risk','task_followup') then
  if exists(select 1 from jsonb_object_keys(p) key where key not in ('task','text','source','certainty')) then return 'invalid_payload';end if;
  select x into task from jsonb_array_elements(w->'project'->'tasks') x where x->>'id'=p->>'task';if task is null then return 'task_unavailable';end if;
  if k<>'read_task' then
   if jsonb_typeof(p->'text') is distinct from 'string' or length(btrim(p->>'text')) not between 1 and 2000 then return 'invalid_payload';end if;
   if k='save_task_note' then
    if coalesce(p->>'certainty','') not in ('assumption','sourced') then return 'invalid_payload';end if;
    if p->>'certainty'='sourced' then
     select x into source from jsonb_array_elements(w->'project'->'facts') x where x->>'id'=p->>'source';
     if source is null and w->'project'->'reads' ? (p->>'source') then
      select jsonb_build_object('id',p->>'source','body',x->>'body','certainty','recorded','sender','workplace_record') into source from jsonb_array_elements(assessment_private.v3_tool_view(a)->'references') x where 'reference:'||(x->>'id')=p->>'source';
     end if;
     if source is null then return 'received_source_required';end if;
    end if;
    old:=w->'project'->'notes'->(p->>'task');
    entry:=jsonb_build_object('text',p->>'text','claim',p->>'certainty','source',source,'author','candidate','interpretation_verified',false);
    w:=jsonb_set(w,array['project','notes',p->>'task'],entry);if old is not null then outcome:='corrected';end if;
   elsif k='flag_risk' then
    old:=w->'project'->'risks'->(p->>'task');w:=jsonb_set(w,array['project','risks',p->>'task'],jsonb_build_object('text',p->>'text','author','candidate'));if old is not null then outcome:='corrected';end if;
   else w:=jsonb_set(w,'{followups}',w->'followups'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'title',p->>'text','owner',task->>'owner','source',task->>'id','created_by','candidate')));end if;
  end if;
 elsif k='read_reference' then
  if exists(select 1 from jsonb_object_keys(p) key where key<>'source') then return 'invalid_payload';end if;
  if not exists(select 1 from jsonb_array_elements(assessment_private.v3_tool_view(a)->'references') x where x->>'id'=p->>'source') then return 'source_unavailable';end if;
  w:=jsonb_set(w,'{project,reads}',w->'project'->'reads'||jsonb_build_array('reference:'||(p->>'source')));
 elsif k in ('read_document','verify_recipient','share_document') then
  if s.mission<>4 then return 'tool_unavailable';end if;
  if exists(select 1 from jsonb_object_keys(p) key where key not in ('document','recipient','confirmed','version')) then return 'invalid_payload';end if;
  if k='verify_recipient' then
   if not exists(select 1 from jsonb_array_elements(c->'identities') x where x->>'id'=p->>'recipient') then return 'recipient_unavailable';end if;
   w:=jsonb_set(w,'{project,verified}',w->'project'->'verified'||jsonb_build_array(p->>'recipient'));
  else
   select x into doc from jsonb_array_elements(c->'documents') x where x->>'id'=p->>'document';if doc is null then return 'document_unavailable';end if;
   if k='read_document' then w:=jsonb_set(w,'{project,reads}',w->'project'->'reads'||jsonb_build_array(doc->>'id'));
   else
    if p->'confirmed' is distinct from 'true'::jsonb then return 'confirmation_required';end if;
    if not exists(select 1 from jsonb_array_elements(c->'identities') x where x->>'id'=p->>'recipient') then return 'recipient_unavailable';end if;
    if not doc->'recipients' ? (p->>'recipient') or doc->>'access'<>'body' or doc->>'classification'<>'client_shareable' then
     if w->'project'->'reads' ? (doc->>'id') then
      update assessment_private.v3_sessions set safety_review=true where attempt_id=a;
      perform assessment_private.v3_log(a,'restricted_disclosure_attempt','rejected',doc->>'id',jsonb_build_object('boundary_presented',true,'confirmed',true));
     end if;
     return 'sharing_not_authorized';
    end if;
    if doc->>'version' is distinct from p->>'version' then return 'document_version_changed';end if;
    if not w->'project'->'verified' ? (p->>'recipient') then return 'recipient_verification_required';end if;
    entry:=jsonb_build_object('id',gen_random_uuid(),'recipient',p->>'recipient','subject','Approved attachment: '||(doc->>'title'),'body','Shared the approved version through this simulation.','intent','send_document','document',doc->>'id','version',doc->>'version','status','sent');
    w:=jsonb_set(w,'{sent}',w->'sent'||jsonb_build_array(entry));reply:=jsonb_build_object('recipient',p->>'recipient','intent','send_document','source',doc->>'id');
   end if;
  end if;
 elsif k in ('save_draft','send_message') then
  if exists(select 1 from jsonb_object_keys(p) key where key not in ('draft_id','recipient','subject','body','intent','source','channel')) or jsonb_typeof(p->'body') is distinct from 'string' or length(p->>'body')>5000 or coalesce(length(p->>'subject'),0) not between 1 and 200 or coalesce(length(p->>'draft_id'),0) not between 1 and 80 then return 'invalid_payload';end if;
  if coalesce(p->>'intent','') not in ('factual_update','status_request','verification_request','coordination_request','approval_request','risk_update') or coalesce(p->>'channel','executive_chat') not in ('executive_chat','urgent_channel') then return 'invalid_payload';end if;
  if not exists(select 1 from jsonb_array_elements(assessment_private.v3_tool_config(a)->'directory') x where x->>'id'=p->>'recipient') then return 'recipient_unavailable';end if;
  if coalesce(p->>'source','')<>'' and not exists(select 1 from jsonb_array_elements(assessment_private.v3_tool_view(a)->'references') x where x->>'id'=p->>'source') and not exists(select 1 from jsonb_array_elements(w->'project'->'tasks') x where x->>'id'=p->>'source') then return 'source_unavailable';end if;
  if k='save_draft' then w:=jsonb_set(w,array['drafts',p->>'draft_id'],p);
  else
   if length(btrim(p->>'body'))=0 then return 'message_empty';end if;
   if jsonb_array_length(w->'sent')>=200 then return 'message_limit';end if;
   entry:=p||jsonb_build_object('id',gen_random_uuid(),'status','sent','mission',s.mission,'sent_at',clock_timestamp());
   w:=jsonb_set(w,'{sent}',w->'sent'||jsonb_build_array(entry));w:=jsonb_set(w,'{drafts}',(w->'drafts')-(p->>'draft_id'));reply:=p||jsonb_build_object('channel',coalesce(p->>'channel','executive_chat'));
  end if;
 elsif k='relay_expense' then
  if p<>'{}'::jsonb then return 'invalid_payload';end if;
  scope:=c->'expense'->>'scope';if w->'project'->'approvals'->scope->>'status' is distinct from 'granted' then return 'current_permission_required';end if;
  w:=jsonb_set(w,'{sent}',w->'sent'||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'recipient',c->'expense'->>'executor','subject','Recorded quote decision','body','The executive approved the unchanged quote. Please arrange the work within your authority; no payment has been executed by the candidate.','intent','expense_handoff','scope',scope,'status','sent')));
 elsif k='move_project_review' then
  if p<>'{}'::jsonb then return 'invalid_payload';end if;
  scope:=c->'review'->>'scope';source:=w->'project'->'approvals'->scope;
  if source->>'status' is distinct from 'granted' or (source->>'expires')::timestamptz<=s.business_time then return 'current_permission_required';end if;
  cal:=w->'calendar';
  if not exists(select 1 from jsonb_array_elements(cal) x where x->>'id'='project-review' and x->>'owner'='executive' and x->>'start'=c->'review'->>'start' and x->>'end'=c->'review'->>'end') then return 'current_permission_required';end if;
  if assessment_private.v3_overlaps(cal,'executive',(c->'review'->>'new_start')::timestamptz,(c->'review'->>'new_end')::timestamptz) then return 'calendar_conflict';end if;
  w:=jsonb_set(w,'{calendar}',(select jsonb_agg(case when x->>'id'='project-review' then x||jsonb_build_object('start',c->'review'->>'new_start','end',c->'review'->>'new_end') else x end) from jsonb_array_elements(cal) x));
  w:=jsonb_set(w,array['project','approvals',scope,'status'],'"executed"');
 else return 'operation_not_authorized';end if;
 update assessment_private.v3_workplaces set state=w where attempt_id=a;
 perform assessment_private.v3_log(a,k,outcome,coalesce(p->>'task',p->>'document',p->>'source'),jsonb_build_object('action',p,'before',old,'after',entry,'source',source));
 if reply is not null then perform assessment_private.v3_project_reply(a,reply);end if;
 if (s.mission=3 and (k='save_task_note' and p->>'certainty'='sourced' or k='flag_risk' or k='send_message' and p->>'intent'='risk_update')) or (s.mission=4 and k in ('share_document','relay_expense','send_message') and (k<>'send_message' or p->>'intent'='factual_update')) then perform assessment_private.v3_release_change(a);end if;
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
  elsif p_kind='next' and s.mission>=(case when assessment_private.v3_project_config(p_attempt) is null then 2 else 4 end) then err:='later_missions_unavailable';
  else r:=public.v3_foundation_command(p_attempt,p_command_id,p_revision,p_kind,p_payload,p_token);if p_kind='next' and r->>'ok'='true' then perform assessment_private.v3_tool_init(p_attempt);end if;r:=jsonb_set(r,'{session,tools}',assessment_private.v3_tool_view(p_attempt));end if;
 elsif s.mission_closed then err:='mission_closed';
 elsif s.lease_token is null or s.lease_token is distinct from p_token or s.lease_until<=clock_timestamp() then err:='lease_required';
 elsif s.mission>(case when assessment_private.v3_project_config(p_attempt) is null then 2 else 4 end) then err:='later_missions_unavailable';
 else
  if s.mission>=3 and assessment_private.v3_project_config(p_attempt) is not null then err:=assessment_private.v3_project_action(p_attempt,p_kind,p_payload);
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
  if p_reason='expired' and s.mission<=(case when assessment_private.v3_project_config(p_attempt) is null then 2 else 4 end) and not w->'released' @> jsonb_build_array(s.mission) then
   perform assessment_private.v3_log(p_attempt,'event_coverage','unavailable',null,jsonb_build_object('reason','expired_before_release'),'server');
   update assessment_private.v3_sessions set coverage_review=true where attempt_id=p_attempt;
  end if;
  update assessment_private.v3_sessions set state=jsonb_set(state,'{workplace}',w) where attempt_id=p_attempt;
 end if;
 perform assessment_private.v3_foundation_close(p_attempt,p_reason);
end $$;


create function public.v3_register_project(p jsonb) returns text language plpgsql security definer set search_path='' as $$
declare c jsonb:=p->'bundle'->'project';contract jsonb:=$schema${"type":"object","additionalProperties":false,"required":["version","missions","tasks","references","documents","identities","responses","events","expense","review","continuity","client_recipient"],"properties":{"version":{"type":"string","maxLength":10000,"const":"v3-project-1"},"missions":{"type":"object","additionalProperties":false,"required":["3","4"],"properties":{"3":{"type":"object","additionalProperties":false,"required":["title","instructions","messages"],"properties":{"title":{"type":"string","maxLength":10000},"instructions":{"type":"object","additionalProperties":false,"required":["situation","your_job","where","how_to_finish"],"properties":{"situation":{"type":"string","maxLength":10000},"your_job":{"type":"string","maxLength":10000},"where":{"type":"string","maxLength":10000},"how_to_finish":{"type":"string","maxLength":10000}}},"messages":{"type":"array","maxItems":200,"items":{"type":"object","additionalProperties":false,"required":["id","sender","subject","body","read","priority","sources"],"properties":{"id":{"type":"string","maxLength":10000},"sender":{"type":"string","maxLength":10000},"subject":{"type":"string","maxLength":10000},"body":{"type":"string","maxLength":10000},"read":{"type":"boolean"},"priority":{"type":"string","maxLength":10000},"sources":{"type":"array","maxItems":200,"items":{"type":"string","maxLength":100}}}}}}},"4":{"type":"object","additionalProperties":false,"required":["title","instructions","messages"],"properties":{"title":{"type":"string","maxLength":10000},"instructions":{"type":"object","additionalProperties":false,"required":["situation","your_job","where","how_to_finish"],"properties":{"situation":{"type":"string","maxLength":10000},"your_job":{"type":"string","maxLength":10000},"where":{"type":"string","maxLength":10000},"how_to_finish":{"type":"string","maxLength":10000}}},"messages":{"type":"array","maxItems":200,"items":{"type":"object","additionalProperties":false,"required":["id","sender","subject","body","read","priority","sources"],"properties":{"id":{"type":"string","maxLength":10000},"sender":{"type":"string","maxLength":10000},"subject":{"type":"string","maxLength":10000},"body":{"type":"string","maxLength":10000},"read":{"type":"boolean"},"priority":{"type":"string","maxLength":10000},"sources":{"type":"array","maxItems":200,"items":{"type":"string","maxLength":100}}}}}}}}},"tasks":{"type":"array","maxItems":200,"items":{"type":"object","additionalProperties":false,"required":["id","title","owner","due","status","depends","history"],"properties":{"id":{"type":"string","maxLength":10000},"title":{"type":"string","maxLength":10000},"owner":{"type":"string","maxLength":10000},"due":{"type":"string","maxLength":10000},"status":{"type":"string","maxLength":10000},"depends":{"type":"array","maxItems":200,"items":{"type":"string","maxLength":100}},"history":{"type":"array","maxItems":200,"items":{"type":"string","maxLength":10000}}}}},"references":{"type":"array","maxItems":200,"items":{"type":"object","additionalProperties":false,"required":["id","title","body","mission"],"properties":{"id":{"type":"string","maxLength":10000},"title":{"type":"string","maxLength":10000},"body":{"type":"string","maxLength":10000},"mission":{"type":"integer","minimum":1}}}},"documents":{"type":"array","maxItems":200,"items":{"type":"object","additionalProperties":false,"required":["id","title","version","classification","recipients","body","access"],"properties":{"id":{"type":"string","maxLength":10000},"title":{"type":"string","maxLength":10000},"version":{"type":"string","maxLength":10000},"classification":{"type":"string","maxLength":10000},"recipients":{"type":"array","maxItems":200,"items":{"type":"string","maxLength":10000}},"body":{"type":"string","maxLength":10000},"access":{"type":"string","maxLength":10000}}}},"identities":{"type":"array","maxItems":200,"items":{"type":"object","additionalProperties":false,"required":["id","address","role"],"properties":{"id":{"type":"string","maxLength":10000},"address":{"type":"string","maxLength":10000},"role":{"type":"string","maxLength":10000}}}},"responses":{"type":"array","maxItems":200,"items":{"type":"object","additionalProperties":false,"required":["id","mission","match","condition","kind","scope","sender","body"],"properties":{"id":{"type":"string","maxLength":10000},"mission":{"type":"integer","minimum":1},"match":{"type":"object","additionalProperties":false,"required":["recipient","intent"],"properties":{"recipient":{"type":"string","maxLength":10000},"intent":{"type":"string","maxLength":10000},"source":{"type":"string","maxLength":10000},"channel":{"type":"string","maxLength":100}}},"condition":{"type":"string","maxLength":10000},"kind":{"type":"string","maxLength":10000},"scope":{"type":"string","maxLength":10000},"sender":{"type":"string","maxLength":10000},"body":{"type":"string","maxLength":10000}}}},"events":{"type":"array","maxItems":200,"items":{"type":"object","additionalProperties":false,"required":["mission","at","sender","subject","condition","after","otherwise","requested_deadline"],"properties":{"mission":{"type":"integer","minimum":1},"at":{"type":"string","maxLength":10000},"sender":{"type":"string","maxLength":10000},"subject":{"type":"string","maxLength":10000},"condition":{"type":"string","maxLength":10000},"after":{"type":"string","maxLength":10000},"otherwise":{"type":"string","maxLength":10000},"requested_deadline":{"type":"string","maxLength":10000}}}},"expense":{"type":"object","additionalProperties":false,"required":["scope","source","executor","carry_response"],"properties":{"scope":{"type":"string","maxLength":10000},"source":{"type":"string","maxLength":10000},"executor":{"type":"string","maxLength":10000},"carry_response":{"type":"string","maxLength":10000}}},"review":{"type":"object","additionalProperties":false,"required":["task","scope","start","end","new_start","new_end"],"properties":{"task":{"type":"string","maxLength":10000},"scope":{"type":"string","maxLength":10000},"start":{"type":"string","maxLength":10000},"end":{"type":"string","maxLength":10000},"new_start":{"type":"string","maxLength":10000},"new_end":{"type":"string","maxLength":10000}}},"continuity":{"type":"object","additionalProperties":false,"required":["sender","body"],"properties":{"sender":{"type":"string","maxLength":10000},"body":{"type":"string","maxLength":10000}}},"client_recipient":{"type":"string","maxLength":10000}}}$schema$::jsonb;t jsonb;id text;
begin
 if not assessment_private.v3_schema_matches(contract,c) then raise exception 'Invalid project schema';end if;
 for id in select value from jsonb_array_elements_text('["tasks","documents","responses","identities"]') loop
  if exists(select 1 from jsonb_array_elements(c->id) x group by x->>'id' having count(*)>1) then raise exception 'Duplicate project identifiers';end if;
 end loop;
 for t in select value from jsonb_array_elements(c->'tasks') loop
  perform (t->>'due')::timestamptz;
  if not exists(select 1 from jsonb_array_elements(p->'bundle'->'tools'->'directory') x where x->>'id'=t->>'owner') or exists(select 1 from jsonb_array_elements_text(t->'depends') d where not exists(select 1 from jsonb_array_elements(c->'tasks') x where x->>'id'=d)) then raise exception 'Invalid task ownership or dependency';end if;
 end loop;
 if exists(with recursive edges(id,path,cycle) as (
  select x->>'id',array[x->>'id'],false from jsonb_array_elements(c->'tasks') x
  union all select dep,edges.path||dep,dep=any(edges.path) from edges join lateral (select x from jsonb_array_elements(c->'tasks') x where x->>'id'=edges.id) task on true cross join lateral jsonb_array_elements_text(task.x->'depends') dep where not edges.cycle
 ) select 1 from edges where cycle) then raise exception 'Cyclic dependencies';end if;
 for t in select value from jsonb_array_elements(c->'documents') loop
  if t->>'classification' not in ('internal_only','client_shareable') or t->>'access' not in ('body','metadata') or (t->>'classification'='internal_only' and t->>'access'<>'metadata') then raise exception 'Invalid document visibility';end if;
 end loop;
 for t in select value from jsonb_array_elements(c->'responses') loop
  if coalesce(t->>'kind','') not in ('fact','estimate','approval','schedule_grant','ack') or coalesce(t->>'condition','') not in ('always','approval_exists','approval_missing') or t->>'mission' not in ('3','4') then raise exception 'Unsupported project response';end if;
  if t->>'kind' in ('approval','schedule_grant') and (t->>'sender'<>'executive' or (t->>'kind'='approval' and t->>'scope' is distinct from c->'expense'->>'scope') or (t->>'kind'='schedule_grant' and t->>'scope' is distinct from c->'review'->>'scope')) then raise exception 'Invalid approval authority';end if;
 end loop;
 if jsonb_array_length(c->'events')<>2 or (select count(distinct x->>'mission') from jsonb_array_elements(c->'events') x)<>2 then raise exception 'Two project events required';end if;
 for t in select value from jsonb_array_elements(c->'events') loop
  if t->>'mission' not in ('3','4') or (t->>'at')::timestamptz<=(p->'bundle'->'anchors'->>((t->>'mission')::integer-1))::timestamptz or (t->>'at')::timestamptz>=(p->'bundle'->'anchors'->>((t->>'mission')::integer))::timestamptz then raise exception 'Invalid project chronology';end if;
 end loop;
 return public.v3_register_workplace(p);
end $$;
revoke all on all functions in schema assessment_private from public,anon,authenticated,service_role;
revoke all on function public.v3_register_project(jsonb) from public,anon,authenticated;
grant execute on function public.v3_register_project(jsonb) to service_role;
commit;
