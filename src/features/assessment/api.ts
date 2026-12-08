import { supabase } from '../../lib/supabase'
export interface Message {
  id: string
  sender: string
  to: string
  subject: string
  body: string
  time: string
  read: boolean
  flagged: boolean
  priority: string
}
export interface Correspondence {
  id: string
  message_id: string
  subject: string
  mode: string
  recipient: string
  body: string
  saved_at: string
}
export interface WorkItem {
  id: string
  kind: 'meeting' | 'case' | 'task' | 'document'
  title: string
  description: string
  options: string[]
  start_at?: string
  end_at?: string
  owner?: string
  channel?: string
  decision?: string
  reference?: string
  done?: boolean
  dependencies?: string[]
}
export interface Result {
  is_test?: boolean
  test_only?: boolean
  safety_review_required?: boolean
  safety_review_missions?: number[]
  score: number
  decision: 'pass' | 'fail' | 'provisional'
  missions: { mission: number; score: number }[]
  competencies: { skill: string; score: number }[]
  feedback: {
    skill: string
    summary: string
    evidence_ids: string[]
    review_missions?: number[]
  }[]
  policy_version: string
  certification_eligible: false
}
export interface Assessment {
  mission?: number
  attempt_status?: string
  terminal_missions?: number
  attempt_number?: number
  attempts_remaining?: number | null
  result?: Result | null
  is_test: boolean
  mission_active_seconds: number
  mission_limit_seconds: number
  global_limit_seconds: number
  server_now: string
  lease_until: string | null
  deadline: string | null
  remaining_seconds: number
  id: string
  status: string
  active_seconds: number
  revision: number
  token: string | null
  running: boolean
  submitted_at: string | null
  state: {
    workboard?: WorkItem[]
    title: string
    briefing: string
    contacts: string[]
    messages: Message[]
    drafts: Correspondence[]
    sent: Correspondence[]
    tasks: { id: string; message_id: string; title: string; done: boolean }[]
    events_released: number
  }
}
export async function preserveLease(
  storageKey: string,
  payload: Record<string, unknown>,
  invoke: (payload: Record<string, unknown>) => Promise<Assessment | null>,
): Promise<Assessment | null> {
  let saved: string | null = null
  try {
    if (navigator.locks) saved = sessionStorage.getItem(storageKey)
  } catch {
    /* storage unavailable */
  }
  const data = await invoke({
    ...payload,
    token: payload.token ?? saved ?? undefined,
  })
  try {
    if (navigator.locks) {
      if (data?.token) sessionStorage.setItem(storageKey, data.token)
      else sessionStorage.removeItem(storageKey)
    }
  } catch {
    /* server remains authoritative */
  }
  return data
}
export async function command(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<Assessment | null> {
  if (!supabase) throw new Error('Authentication is not configured.')
  const client = supabase
  const { data: auth } = await client.auth.getSession()
  return preserveLease(
    `assessment-lease:${auth.session?.user.id ?? 'anonymous'}`,
    payload,
    async (request) => {
      const { data, error } = await client.rpc('suite_command', {
        p_command: action,
        p_payload: request,
      })
      if (error)
        throw new Error(
          error.message.includes('function')
            ? 'Assessment service is unavailable. Apply the Phase 3 migration and retry.'
            : error.message,
        )
      return data as Assessment | null
    },
  )
}

export async function results(): Promise<
  {
    id: string
    attempt_number: number | null
    is_test: boolean
    status: string
    result: Result | null
  }[]
> {
  if (!supabase) throw new Error('Authentication is not configured.')
  const { data, error } = await supabase.rpc('assessment_results')
  if (error) throw new Error('Unable to load assessment results.')
  return data
}
