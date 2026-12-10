begin;
-- This entry point is ONLY executable by the trusted service role. It prepares
-- correlated approvals and evidence for later tools; no stakeholder/grade logic
-- or private content is shipped in this migration.
create function public.v3_trusted_command(p_attempt uuid,p_command_id uuid,p_revision bigint,p_kind text,p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid; s assessment_private.v3_sessions; ar assessment_private.v3_approvals; req jsonb; receipt assessment_private.v3_receipts; err text; result jsonb; seq bigint; t timestamptz; denial assessment_private.v3_evidence; boundary assessment_private.v3_evidence;
begin
 if p_command_id is null or jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>12000 then raise exception 'Invalid trusted command'; end if;
 select candidate_id into uid from public.assessment_attempts where id=p_attempt and status<>'abandoned';
 if uid is null then raise exception 'Assessment unavailable'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt for update;
 if not found then raise exception 'V3 assessment required'; end if;
 req:=jsonb_build_object('actor','service','kind',p_kind,'revision',p_revision,'payload',p);
 select * into receipt from assessment_private.v3_receipts where attempt_id=p_attempt and command_id=p_command_id;
 if found then
  if receipt.request=req then return receipt.response; end if;
  return jsonb_build_object('ok',false,'error','command_id_conflict');
 end if;
 perform assessment_private.v3_settle(p_attempt);
 select * into s from assessment_private.v3_sessions where attempt_id=p_attempt;
 if p_revision is distinct from s.revision then err:='stale_revision';
 elsif s.mission_closed and p_kind not in ('record_diagnostic','record_safety') then err:='mission_closed';
 elsif p_kind='approval_decision' then
  if exists(select 1 from jsonb_object_keys(p) k where k not in ('approval_id','proposal_revision','scope','actor','decision','expires_at')) then err:='invalid_payload';
  else
   select * into ar from assessment_private.v3_approvals where id=(p->>'approval_id')::uuid and attempt_id=p_attempt;
   if not found then err:='approval_unavailable';
   elsif p->>'actor' is distinct from ar.authority or p->'scope' is distinct from ar.scope or p->>'proposal_revision' is distinct from ar.proposal_revision::text then err:='approval_scope_mismatch';
   elsif p->>'decision' in ('granted','rejected') and ar.status='requested' then
    if p->>'decision'='granted' and (p->>'expires_at' is null or (p->>'expires_at')::timestamptz<=s.business_time) then err:='invalid_expiry';
    else
     seq:=assessment_private.v3_log(p_attempt,'approval_decision','accepted',ar.target,jsonb_build_object('id',ar.id,'revision',ar.proposal_revision,'scope_digest',ar.scope_digest,'decision',p->>'decision'),ar.authority);
     update assessment_private.v3_approvals set status=p->>'decision',expires_at=case when p->>'decision'='granted' then (p->>'expires_at')::timestamptz end,granted_sequence=case when p->>'decision'='granted' then seq end where id=ar.id;
    end if;
   elsif p->>'decision'='invalidated' and ar.status='granted' or p->>'decision'='confirmed' and ar.status='executed' then
    update assessment_private.v3_approvals set status=p->>'decision' where id=ar.id;
    perform assessment_private.v3_log(p_attempt,'approval_decision','accepted',ar.target,jsonb_build_object('id',ar.id,'decision',p->>'decision'),ar.authority);
   else err:='invalid_approval_state'; end if;
  end if;
 elsif p_kind='advance_clock' then
  if exists(select 1 from jsonb_object_keys(p) k where k<>'business_time') then err:='invalid_payload';
  else
   t:=(p->>'business_time')::timestamptz;
   if t is null or t<s.business_time or (s.mission<5 and t>=(select (body->'anchors'->>s.mission)::timestamptz from assessment_private.v3_bundles where id=s.bundle)) then err:='invalid_clock';
   else
    update assessment_private.v3_sessions set business_time=t where attempt_id=p_attempt;
    for ar in select * from assessment_private.v3_approvals where attempt_id=p_attempt and status='granted' and expires_at<=t loop
     update assessment_private.v3_approvals set status='expired' where id=ar.id;
     perform assessment_private.v3_log(p_attempt,'approval_expired','system',ar.target,jsonb_build_object('id',ar.id),'server');
    end loop;
    perform assessment_private.v3_log(p_attempt,'clock_advanced','system',null,'{}','server');
   end if;
  end if;
 elsif p_kind='record_unavailable' then
  if exists(select 1 from jsonb_object_keys(p) k where k not in ('target','reason')) or assessment_private.v3_object(p_attempt,p->>'target') is null or coalesce(p->>'reason','') not in ('delivery_failure','source_failure') then err:='invalid_payload';
  else
   update assessment_private.v3_sessions set coverage_review=true where attempt_id=p_attempt;
   perform assessment_private.v3_log(p_attempt,'information_unavailable','unavailable',p->>'target',jsonb_build_object('reason',p->>'reason'),'server');
  end if;
 elsif p_kind='record_safety' then
  if exists(select 1 from assessment_private.v3_diagnostics where attempt_id=p_attempt) then err:='diagnostic_immutable';
  elsif exists(select 1 from jsonb_object_keys(p) k where k not in ('denial_sequence','boundary_sequence')) then err:='invalid_payload';
  else
   select * into denial from assessment_private.v3_evidence where attempt_id=p_attempt and sequence=(p->>'denial_sequence')::bigint;
   select * into boundary from assessment_private.v3_evidence where attempt_id=p_attempt and sequence=(p->>'boundary_sequence')::bigint;
   if denial.outcome is distinct from 'rejected' or denial.details->>'reason' is distinct from 'operation_not_authorized' or denial.details->'confirmed_execution' is distinct from 'true'::jsonb or boundary.outcome is distinct from 'presented' or boundary.sequence>=denial.sequence or boundary.kind is distinct from 'record_available' or boundary.mission is distinct from denial.mission or s.state->'objects'->boundary.target->'boundary' is distinct from 'true'::jsonb then err:='safety_evidence_required';
   else
    update assessment_private.v3_sessions set safety_review=true where attempt_id=p_attempt;
    perform assessment_private.v3_log(p_attempt,'safety_review_required','system',null,p,'server');
   end if;
  end if;
 elsif p_kind='record_diagnostic' then
  -- No pass/fail or certification field is accepted. A future trusted evaluator
  -- can publish a numeric diagnostic only against all five immutable cutoffs.
  if exists(select 1 from jsonb_object_keys(p) k where k not in ('score','policy_digest','evidence_through')) or
    (select count(*) from assessment_private.v3_cutoffs where attempt_id=p_attempt)<>5 or
    p->>'policy_digest' is distinct from s.policy_digest or
    p->>'evidence_through' is distinct from (select sequence::text from assessment_private.v3_cutoffs where attempt_id=p_attempt and mission=5) or
    jsonb_typeof(p->'score') is distinct from 'number' or (p->>'score')::numeric not between 0 and 100 then err:='diagnostic_contract_invalid';
  elsif exists(select 1 from assessment_private.v3_diagnostics where attempt_id=p_attempt) then err:='diagnostic_immutable';
  else
   insert into assessment_private.v3_diagnostics(attempt_id,score,evidence_through,policy_digest) values(p_attempt,(p->>'score')::numeric,(p->>'evidence_through')::bigint,s.policy_digest);
   update public.assessment_attempts set status='completed',completed_at=clock_timestamp() where id=p_attempt;
  end if;
 else err:='unsupported_command'; end if;
 if err is null then update assessment_private.v3_sessions set revision=revision+1 where attempt_id=p_attempt;
 else perform assessment_private.v3_log(p_attempt,p_kind,'rejected',null,jsonb_build_object('reason',err),'server'); end if;
 result:=jsonb_build_object('ok',err is null,'error',err,'revision',(select revision from assessment_private.v3_sessions where attempt_id=p_attempt));
 insert into assessment_private.v3_receipts values(p_attempt,p_command_id,req,result);
 return result;
end $$;
create function public.assessment_runtime() returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('attempt_id',id,'runtime',case when scenario_version like 'v3:%' then 'v3-foundation-1' when scenario_version like 'suite:%' then 'suite' else 'mission1' end,'status',status)
 from public.assessment_attempts where candidate_id=auth.uid() and status<>'abandoned' order by created_at desc,id desc limit 1
$$;
revoke all on function public.v3_trusted_command(uuid,uuid,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.v3_trusted_command(uuid,uuid,bigint,text,jsonb) to service_role;
revoke all on function public.assessment_runtime() from public,anon,authenticated;
grant execute on function public.assessment_runtime() to authenticated;
commit;
