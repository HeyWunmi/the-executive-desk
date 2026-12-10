begin;
alter table assessment_private.v3_sessions add column mission_ms bigint not null default 0, add column total_ms bigint not null default 0;

create function assessment_private.v3_log(p_attempt uuid,p_kind text,p_outcome text,p_target text default null,p_details jsonb default '{}',p_actor text default 'candidate')
returns bigint language plpgsql set search_path='' as $$
declare s assessment_private.v3_sessions;
begin
 update assessment_private.v3_sessions set sequence=sequence+1 where attempt_id=p_attempt returning * into s;
 insert into assessment_private.v3_evidence(attempt_id,sequence,mission,actor,kind,outcome,target,details,state_revision,business_time)
 values(p_attempt,s.sequence,s.mission,p_actor,p_kind,p_outcome,p_target,p_details,s.revision,s.business_time);
 return s.sequence;
end $$;
create function assessment_private.v3_object(p_attempt uuid,p_target text) returns jsonb language sql stable set search_path='' as $$
 select case when state->'objects'->p_target->>'visibility'<>'private' and (state->'objects'->p_target->>'from_mission')::integer<=mission then state->'objects'->p_target end
 from assessment_private.v3_sessions where attempt_id=p_attempt
$$;
create function assessment_private.v3_snapshot(p_attempt uuid,p_token uuid default null) returns jsonb language plpgsql stable set search_path='' as $$
declare s assessment_private.v3_sessions; a public.assessment_attempts; objs jsonb; approvals jsonb; diagnostic numeric;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt;
 select * into a from public.assessment_attempts where id=p_attempt;
 select coalesce(jsonb_agg(jsonb_build_object('id',key,'kind',value->>'kind','title',
  case when value->>'kind'='calendar' and value->>'owner'<>'executive' then 'Busy' else value->>'title' end,
  'body',case when value->>'visibility'='visible' and not(value->>'kind'='calendar' and value->>'owner'<>'executive') then value->>'body' else null end,
  'note',value->>'candidate_note') order by key),'[]') into objs
 from jsonb_each(s.state->'objects') where value->>'visibility'<>'private' and (value->>'from_mission')::integer<=s.mission;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'target',target,'revision',proposal_revision,'scope',scope,'status',status,'expires_at',expires_at) order by created_at),'[]') into approvals
 from assessment_private.v3_approvals where attempt_id=p_attempt;
 select score into diagnostic from assessment_private.v3_diagnostics where attempt_id=p_attempt;
 return jsonb_build_object('runtime','v3-foundation-1','attempt_id',a.id,'attempt_number',a.attempt_number,'is_test',a.is_test,
  'status',a.status,'mission',s.mission,'mission_closed',s.mission_closed,'revision',s.revision,
  'active_seconds',a.active_seconds,'mission_active_seconds',s.mission_seconds,'timing',a.timing_policy,'business_time',s.business_time,
  'lease_until',s.lease_until,'token',case when s.lease_token=p_token and s.lease_until>clock_timestamp() then p_token end,
  'objects',objs,'approvals',approvals,'diagnostic_score',diagnostic,
  'pass_eligibility',case when s.safety_review or s.coverage_review then 'review_required' else 'provisional' end,
  'certification_eligible',false,'pilot_label','Pilot result — not a certification');
end $$;
create function assessment_private.v3_present(p_attempt uuid) returns void language plpgsql set search_path='' as $$
declare k text; s assessment_private.v3_sessions;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt;
 for k in select key from jsonb_each(s.state->'objects') where value->>'visibility'<>'private' and (value->>'from_mission')::integer<=s.mission loop
  if not exists(select 1 from assessment_private.v3_evidence where attempt_id=p_attempt and mission=s.mission and kind='record_available' and target=k) then
   perform assessment_private.v3_log(p_attempt,'record_available','presented',k,'{}','server');
  end if;
 end loop;
end $$;
create function assessment_private.v3_close(p_attempt uuid,p_reason text) returns void language plpgsql set search_path='' as $$
declare s assessment_private.v3_sessions;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt;
 if s.mission_closed then return; end if;
 -- This records submitted work, not correctness or an absence-based safety bonus.
 perform assessment_private.v3_log(p_attempt,'mission_closed','system',null,jsonb_build_object('reason',p_reason),'server');
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt;
 insert into assessment_private.v3_cutoffs values(p_attempt,s.mission,s.sequence,s.state,s.mission_seconds,p_reason,clock_timestamp());
 update assessment_private.v3_sessions set mission_closed=true,lease_token=null,lease_until=null,accounted_at=null,revision=revision+1 where attempt_id=p_attempt;
 if s.mission=5 then update public.assessment_attempts set status='submitted' where id=p_attempt; end if;
end $$;
create function assessment_private.v3_expire_approvals(p_attempt uuid) returns void language plpgsql set search_path='' as $$
declare ar assessment_private.v3_approvals;
begin
 for ar in select a.* from assessment_private.v3_approvals a join assessment_private.v3_sessions s on s.attempt_id=a.attempt_id where a.attempt_id=p_attempt and a.status='granted' and a.expires_at<=s.business_time loop
  update assessment_private.v3_approvals set status='expired' where id=ar.id;
  perform assessment_private.v3_log(p_attempt,'approval_expired','system',ar.target,jsonb_build_object('id',ar.id),'server');
 end loop;
end $$;
create function assessment_private.v3_settle(p_attempt uuid) returns void language plpgsql set search_path='' as $$
declare s assessment_private.v3_sessions; a public.assessment_attempts; t timestamptz:=clock_timestamp(); delta bigint; lim integer;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt;
 select * into a from public.assessment_attempts where id=p_attempt;
 lim:=(a.timing_policy->'missions'->>(s.mission-1))::integer;
 if s.accounted_at is not null and s.lease_until is not null and not s.mission_closed then
  delta:=greatest(0,floor(extract(epoch from least(t,s.lease_until)-s.accounted_at)*1000)::bigint);
  delta:=least(delta,greatest(0,lim*1000-s.mission_ms),greatest(0,8100000-s.total_ms));
  update assessment_private.v3_sessions set mission_ms=mission_ms+delta,total_ms=total_ms+delta,
    mission_seconds=(mission_ms+delta)/1000,accounted_at=accounted_at+delta*interval '1 millisecond'
    where attempt_id=p_attempt returning * into s;
  update public.assessment_attempts set active_seconds=s.total_ms/1000 where id=p_attempt;
 end if;
 if not s.mission_closed then perform assessment_private.v3_expire_approvals(p_attempt); end if;
 if s.mission_ms>=lim*1000 or s.total_ms>=8100000 then perform assessment_private.v3_close(p_attempt,'expired'); end if;
end $$;

create function public.v3_start(p_edition text) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); a public.assessment_attempts; b assessment_private.v3_bundles; pol assessment_private.v3_policies; tester boolean; prior text[]; timing jsonb;
begin
 if uid is null then raise exception 'Authentication required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select * into a from public.assessment_attempts where candidate_id=uid and status in ('in_progress','submitted') order by created_at desc limit 1;
 if found then
  if a.scenario_version not like 'v3:%' then return jsonb_build_object('runtime',case when a.scenario_version like 'suite:%' then 'suite' else 'mission1' end,'attempt_id',a.id,'resume_required',true); end if;
  perform assessment_private.v3_settle(a.id); perform assessment_private.v3_present(a.id);
  return assessment_private.v3_snapshot(a.id);
 end if;
 select coalesce((select o.tester from assessment_private.operators o where o.user_id=uid),false) into tester;
 if not tester then
  if (select count(*) from public.assessment_attempts where candidate_id=uid and not is_test)>=2 then raise exception 'Both assessment attempts have been used'; end if;
  if exists(select 1 from public.assessment_attempts prior_a left join assessment_private.v3_legacy_families m on m.scenario_version=prior_a.scenario_version where prior_a.candidate_id=uid and not prior_a.is_test and prior_a.scenario_version not like 'v3:%' and m.family is null) then raise exception 'Legacy family mapping required'; end if;
 end if;
 select coalesce(array_agg(coalesce(prior_b.family,m.family)),'{}') into prior from public.assessment_attempts prior_a
 left join assessment_private.v3_sessions prior_s on prior_s.attempt_id=prior_a.id left join assessment_private.v3_bundles prior_b on prior_b.id=prior_s.bundle
 left join assessment_private.v3_legacy_families m on m.scenario_version=prior_a.scenario_version where prior_a.candidate_id=uid and not prior_a.is_test;
 select b0.* into b from assessment_private.v3_bundles b0 join assessment_private.v3_availability av on av.bundle=b0.id
 where b0.edition=p_edition and av.enabled and (tester or not av.test_only) and (tester or not(b0.family=any(prior))) order by random() limit 1;
 if not found then raise exception 'No eligible distinct family available'; end if;
 select * into pol from assessment_private.v3_policies where id=b.policy;
 select e.timing into timing from assessment_private.v3_editions e where e.id=b.edition;
 insert into public.assessment_attempts(candidate_id,scenario_version,status,started_at,is_test,timing_policy)
 values(uid,'v3:'||b.id,'in_progress',clock_timestamp(),tester,timing) returning * into a;
 insert into assessment_private.v3_sessions(attempt_id,bundle,bundle_digest,policy,policy_digest,state,business_time)
 values(a.id,b.id,b.digest,pol.id,pol.digest,jsonb_build_object('objects',b.body->'objects'),(b.body->'anchors'->>0)::timestamptz);
 perform assessment_private.v3_log(a.id,'attempt_started','system',null,'{}','server');
 perform assessment_private.v3_present(a.id);
 return assessment_private.v3_snapshot(a.id);
end $$;
create function public.v3_load(p_attempt uuid,p_token uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null then raise exception 'Authentication required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 if not exists(select 1 from public.assessment_attempts a join assessment_private.v3_sessions s on s.attempt_id=a.id where a.id=p_attempt and a.candidate_id=uid and a.status<>'abandoned') then raise exception 'Assessment unavailable'; end if;
 perform 1 from assessment_private.v3_sessions where attempt_id=p_attempt for update;
 perform assessment_private.v3_settle(p_attempt);
 return assessment_private.v3_snapshot(p_attempt,p_token);
end $$;

-- Small typed action helpers return a safe rejection code; the dispatcher commits
-- the rejection + receipt instead of raising and rolling away the audit record.
create function assessment_private.v3_work(p_attempt uuid,p_kind text,p jsonb) returns text language plpgsql set search_path='' as $$
declare o jsonb; s assessment_private.v3_sessions; id uuid; ar assessment_private.v3_approvals;
begin
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt;
 o:=assessment_private.v3_object(p_attempt,p->>'target');
 if o is null then return 'target_unavailable'; end if;
 if p_kind='read_record' then
  if exists(select 1 from jsonb_object_keys(p) k where k<>'target') then return 'invalid_payload'; end if;
  perform assessment_private.v3_log(p_attempt,p_kind,'accepted',p->>'target');
 elsif p_kind='save_note' then
  if exists(select 1 from jsonb_object_keys(p) k where k not in ('target','note','source')) or jsonb_typeof(p->'note') is distinct from 'string' or length(p->>'note') not between 1 and 2000 then return 'invalid_payload'; end if;
  if assessment_private.v3_object(p_attempt,p->>'source') is null then return 'source_unavailable'; end if;
  -- Notes are attributed candidate assertions, NEVER owner-verified task completion.
  update assessment_private.v3_sessions set state=jsonb_set(state,array['objects',p->>'target','candidate_note'],p->'note') where attempt_id=p_attempt;
  perform assessment_private.v3_log(p_attempt,p_kind,case when o ? 'candidate_note' then 'corrected' else 'accepted' end,p->>'target',jsonb_build_object('before',o->'candidate_note','after',p->'note','source',p->>'source','verified',false));
 elsif p_kind='propose' then
  if exists(select 1 from jsonb_object_keys(p) k where k not in ('target','scope')) or jsonb_typeof(p->'scope') is distinct from 'object' or p->'scope'='{}'::jsonb or octet_length((p->'scope')::text)>4000 then return 'invalid_payload'; end if;
  insert into assessment_private.v3_approvals(attempt_id,mission,target,scope,scope_digest,authority,status)
  values(p_attempt,s.mission,p->>'target',p->'scope',assessment_private.v3_hash(p->'scope'),o->>'authority','proposed') returning v3_approvals.id into id;
  perform assessment_private.v3_log(p_attempt,p_kind,'accepted',p->>'target',jsonb_build_object('approval_id',id,'scope',p->'scope'));
 else return 'unsupported_command'; end if;
 return null;
end $$;
create function assessment_private.v3_approval_action(p_attempt uuid,p_kind text,p jsonb) returns text language plpgsql set search_path='' as $$
declare ar assessment_private.v3_approvals; s assessment_private.v3_sessions; o jsonb;
begin
 if coalesce(p->>'approval_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return 'invalid_payload'; end if;
 select * into ar from assessment_private.v3_approvals where id=(p->>'approval_id')::uuid and attempt_id=p_attempt;
 if not found then return 'approval_unavailable'; end if;
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt;
 if p_kind='revise_proposal' then
  if exists(select 1 from jsonb_object_keys(p) k where k not in ('approval_id','scope')) or jsonb_typeof(p->'scope') is distinct from 'object' or p->'scope'='{}'::jsonb or octet_length((p->'scope')::text)>4000 then return 'invalid_payload'; end if;
  if ar.status in ('executed','confirmed') then return 'already_executed'; end if;
  perform assessment_private.v3_log(p_attempt,'approval_invalidated','corrected',ar.target,jsonb_build_object('approval_id',ar.id,'old_scope',ar.scope,'old_revision',ar.proposal_revision));
  update assessment_private.v3_approvals set scope=p->'scope',scope_digest=assessment_private.v3_hash(p->'scope'),proposal_revision=proposal_revision+1,status='proposed',expires_at=null,granted_sequence=null where id=ar.id;
 elsif p_kind='request_approval' then
  if exists(select 1 from jsonb_object_keys(p) k where k<>'approval_id') then return 'invalid_payload'; end if;
  if ar.status<>'proposed' then return 'invalid_approval_state'; end if;
  update assessment_private.v3_approvals set status='requested' where id=ar.id;
 elsif p_kind='execute_approval' then
  if exists(select 1 from jsonb_object_keys(p) k where k not in ('approval_id','proposal_revision','scope','confirmed')) then return 'invalid_payload'; end if;
  if p->'confirmed' is distinct from 'true'::jsonb then return 'confirmation_required'; end if;
  if ar.status<>'granted' or ar.expires_at<=s.business_time or ar.granted_sequence is null or ar.granted_sequence>s.sequence then return 'approval_not_current'; end if;
  if p->>'proposal_revision' is distinct from ar.proposal_revision::text or p->'scope' is distinct from ar.scope then return 'approval_scope_mismatch'; end if;
  o:=assessment_private.v3_object(p_attempt,ar.target);
  -- Foundation supports only a safe attributed decision record. Real calendar,
  -- financial, document-share and booking operations require future typed handlers.
  if o is null or o->>'kind'<>'record' or o->>'owner'<>'executive' or ar.scope->>'operation'<>'record_decision' or
     jsonb_typeof(ar.scope->'note') is distinct from 'string' or length(ar.scope->>'note') not between 1 and 2000 or
     exists(select 1 from jsonb_object_keys(ar.scope) k where k not in ('operation','note')) then return 'operation_not_authorized'; end if;
  update assessment_private.v3_sessions set state=jsonb_set(state,array['objects',ar.target,'candidate_note'],ar.scope->'note') where attempt_id=p_attempt;
  update assessment_private.v3_approvals set status='executed' where id=ar.id;
 else return 'unsupported_command'; end if;
 perform assessment_private.v3_log(p_attempt,p_kind,'accepted',ar.target,jsonb_build_object('approval_id',ar.id,'proposal_revision',ar.proposal_revision,'scope_digest',ar.scope_digest));
 return null;
end $$;
create function public.v3_command(p_attempt uuid,p_command_id uuid,p_revision bigint,p_kind text,p_payload jsonb default '{}',p_token uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); s assessment_private.v3_sessions; req jsonb; receipt assessment_private.v3_receipts; err text; result jsonb; token uuid:=p_token; anchors jsonb; lim integer;
begin
 if uid is null then raise exception 'Authentication required'; end if;
 if p_command_id is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>12000 or p_kind is null or length(p_kind)>60 then raise exception 'Invalid command envelope'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 if not exists(select 1 from public.assessment_attempts where id=p_attempt and candidate_id=uid and status<>'abandoned') then raise exception 'Assessment unavailable'; end if;
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt for update;
 if not found then raise exception 'Use the assigned legacy runtime'; end if;
 req:=jsonb_build_object('kind',p_kind,'revision',p_revision,'payload',p_payload,'token',p_token);
 select * into receipt from assessment_private.v3_receipts where attempt_id=p_attempt and command_id=p_command_id;
 if found then
  if receipt.request=req then return receipt.response; end if;
  perform assessment_private.v3_log(p_attempt,'command_reuse','rejected',null,'{}');
  return jsonb_build_object('ok',false,'error','command_id_conflict');
 end if;
 perform assessment_private.v3_settle(p_attempt);
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt;
 if p_revision is distinct from s.revision then err:='stale_revision';
 elsif s.mission_closed and p_kind<>'next' then err:='mission_closed';
 elsif p_kind in ('resume','pause','heartbeat','submit','next') and p_payload<>'{}'::jsonb then err:='invalid_payload';
 elsif p_kind='resume' then
  if s.lease_until>clock_timestamp() and s.lease_token is distinct from p_token then err:='lease_owned';
  else
   token:=gen_random_uuid();
   select (timing_policy->'missions'->>(s.mission-1))::integer into lim from public.assessment_attempts where id=p_attempt;
   update assessment_private.v3_sessions set lease_token=token,accounted_at=clock_timestamp(),lease_until=clock_timestamp()+least(60000,lim*1000-s.mission_ms,8100000-s.total_ms)*interval '1 millisecond' where attempt_id=p_attempt;
  end if;
 elsif p_kind='next' then
  if not s.mission_closed or s.mission>=5 then err:='progression_blocked';
  else
   select body->'anchors' into anchors from assessment_private.v3_bundles where id=s.bundle;
   update assessment_private.v3_sessions set mission=mission+1,mission_closed=false,mission_seconds=0,mission_ms=0,business_time=(anchors->>s.mission)::timestamptz where attempt_id=p_attempt;
   perform assessment_private.v3_present(p_attempt);
   -- No active lease between missions; explicit resume is required.
   perform assessment_private.v3_settle(p_attempt);
  end if;
 elsif s.lease_token is null or s.lease_token is distinct from p_token or s.lease_until<=clock_timestamp() then err:='lease_required';
 elsif p_kind='pause' then
  update assessment_private.v3_sessions set lease_token=null,lease_until=null,accounted_at=null where attempt_id=p_attempt;
 elsif p_kind='heartbeat' then
  select (timing_policy->'missions'->>(s.mission-1))::integer into lim from public.assessment_attempts where id=p_attempt;
  update assessment_private.v3_sessions set lease_until=clock_timestamp()+least(60000,lim*1000-s.mission_ms,8100000-s.total_ms)*interval '1 millisecond' where attempt_id=p_attempt;
 elsif p_kind='submit' then perform assessment_private.v3_close(p_attempt,'submitted');
 elsif p_kind in ('read_record','save_note','propose') then err:=assessment_private.v3_work(p_attempt,p_kind,p_payload);
 elsif p_kind in ('revise_proposal','request_approval','execute_approval') then err:=assessment_private.v3_approval_action(p_attempt,p_kind,p_payload);
 else err:='unsupported_command'; end if;
 if err is not null then
  perform assessment_private.v3_log(p_attempt,p_kind,'rejected',null,jsonb_build_object('reason',err,'command_id',p_command_id,'confirmed_execution',p_kind='execute_approval' and p_payload->'confirmed'='true'::jsonb));
 else
  if p_kind<>'heartbeat' then update assessment_private.v3_sessions set revision=revision+1 where attempt_id=p_attempt; end if;
  if p_kind in ('resume','pause','heartbeat','next') then perform assessment_private.v3_log(p_attempt,p_kind,'system',null,'{}','server'); end if;
 end if;
 result:=jsonb_build_object('ok',err is null,'error',err,'session',assessment_private.v3_snapshot(p_attempt,token));
 insert into assessment_private.v3_receipts values(p_attempt,p_command_id,req,result);
 return result;
end $$;
revoke all on all functions in schema assessment_private from public,anon,authenticated,service_role;
revoke all on function public.v3_start(text),public.v3_load(uuid,uuid),public.v3_command(uuid,uuid,bigint,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.v3_start(text),public.v3_load(uuid,uuid),public.v3_command(uuid,uuid,bigint,text,jsonb,uuid) to authenticated;
commit;
