begin;

create table public.candidate_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 100),
  certificate_name text not null default '' check (char_length(certificate_name) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidate_profiles(id) on delete cascade,
  scenario_version text not null check (char_length(btrim(scenario_version)) between 1 and 100),
  status text not null default 'not_started' check (status in ('not_started','in_progress','submitted','completed','abandoned')),
  started_at timestamptz,
  completed_at timestamptz,
  active_seconds integer not null default 0 check (active_seconds >= 0),
  created_at timestamptz not null default now(),
  check (completed_at is null or (started_at is not null and completed_at >= started_at)),
  check ((status = 'completed') = (completed_at is not null)),
  check (status not in ('in_progress','submitted','completed') or started_at is not null)
);
create index assessment_attempts_candidate_created_idx on public.assessment_attempts(candidate_id, created_at desc);
create table public.assessment_action_events (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.assessment_attempts(id) on delete cascade,
  event_type text not null check (char_length(btrim(event_type)) between 1 and 100),
  event_payload jsonb not null default '{}'::jsonb check (jsonb_typeof(event_payload) = 'object'),
  created_at timestamptz not null default now()
);
create index assessment_action_events_attempt_created_idx on public.assessment_action_events(attempt_id, created_at);

alter table public.candidate_profiles enable row level security;
alter table public.assessment_attempts enable row level security;
alter table public.assessment_action_events enable row level security;

-- Reset Supabase default grants: anonymous users have no table access.
revoke all on public.candidate_profiles, public.assessment_attempts, public.assessment_action_events from public, anon, authenticated;
grant select on public.candidate_profiles, public.assessment_attempts, public.assessment_action_events to authenticated;
grant update(full_name, certificate_name) on public.candidate_profiles to authenticated;
grant all on public.candidate_profiles, public.assessment_attempts, public.assessment_action_events to service_role;

create policy profiles_read_own on public.candidate_profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.candidate_profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy attempts_read_own on public.assessment_attempts for select to authenticated using (candidate_id = (select auth.uid()));
create policy events_read_own on public.assessment_action_events for select to authenticated using (
  exists (select 1 from public.assessment_attempts a where a.id = attempt_id and a.candidate_id = (select auth.uid()))
);
-- No candidate INSERT/UPDATE/DELETE policies for attempts or events. No client
-- can create attempts, fabricate event evidence or change authoritative time/status.

create function public.set_profile_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end;
$$;
create trigger profiles_updated_at before update on public.candidate_profiles for each row execute function public.set_profile_updated_at();

create function public.create_candidate_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.candidate_profiles(id, full_name, certificate_name)
  values (new.id, left(btrim(coalesce(new.raw_user_meta_data->>'full_name','')),100), left(btrim(coalesce(new.raw_user_meta_data->>'full_name','')),100));
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.create_candidate_profile();
-- Backfill existing accounts without overwriting any future profile edits.
insert into public.candidate_profiles(id, full_name, certificate_name)
select id, left(btrim(coalesce(raw_user_meta_data->>'full_name','')),100), left(btrim(coalesce(raw_user_meta_data->>'full_name','')),100) from auth.users
on conflict (id) do nothing;

-- Invoker privileges + RLS + column grants remain in force. No candidate ID input.
create function public.update_candidate_profile(p_full_name text, p_certificate_name text)
returns public.candidate_profiles language plpgsql security invoker set search_path = '' as $$
declare result public.candidate_profiles;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_full_name is null or p_certificate_name is null or char_length(btrim(p_full_name)) not between 1 and 100 or char_length(btrim(p_certificate_name)) not between 1 and 100 then
    raise exception 'Names must be between 1 and 100 characters';
  end if;
  update public.candidate_profiles set full_name = btrim(p_full_name), certificate_name = btrim(p_certificate_name)
  where id = auth.uid() returning * into result;
  if not found then raise exception 'Profile not found'; end if;
  return result;
end;
$$;
revoke all on function public.create_candidate_profile(), public.set_profile_updated_at(), public.update_candidate_profile(text,text) from public, anon, authenticated;
grant execute on function public.update_candidate_profile(text,text) to authenticated;
commit;
