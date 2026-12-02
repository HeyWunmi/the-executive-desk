import { supabase } from '../lib/supabase'
export interface CandidateProfile {
  id: string
  full_name: string
  certificate_name: string
  created_at: string
  updated_at: string
}
export interface AssessmentAttempt {
  id: string
  candidate_id: string
  scenario_version: string
  status:
    'not_started' | 'in_progress' | 'submitted' | 'completed' | 'abandoned'
  started_at: string | null
  completed_at: string | null
  active_seconds: number
  created_at: string
}
function client() {
  if (!supabase) throw new Error('Authentication is not configured.')
  return supabase
}
// RLS identifies the candidate from the verified JWT, never from a caller's ID.
export async function getProfile(): Promise<CandidateProfile> {
  const { data, error } = await client()
    .from('candidate_profiles')
    .select('id, full_name, certificate_name, created_at, updated_at')
    .single()
  if (error)
    throw new Error(
      'Unable to load your profile. Please retry; contact support if the database has not been configured.',
    )
  return data as CandidateProfile
}
export async function saveProfile(
  fullName: string,
  certificateName: string,
): Promise<CandidateProfile> {
  const { data, error } = await client().rpc('update_candidate_profile', {
    p_full_name: fullName,
    p_certificate_name: certificateName,
  })
  if (error)
    throw new Error(
      'Unable to save your profile. Check your connection and try again.',
    )
  return data as CandidateProfile
}
export async function listAssessmentAttempts(): Promise<AssessmentAttempt[]> {
  const { data, error } = await client()
    .from('assessment_attempts')
    .select(
      'id, candidate_id, scenario_version, status, started_at, completed_at, active_seconds, created_at',
    )
    .order('created_at', { ascending: false })
  if (error) throw error
  return data as AssessmentAttempt[]
}
// No client assessment mutations: future trusted API handlers must validate the
// JWT, derive the subject, verify attempt ownership and enforce transitions.
