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
export interface Assessment {
  id: string
  status: string
  active_seconds: number
  revision: number
  token: string | null
  running: boolean
  submitted_at: string | null
  state: {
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
export async function command(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<Assessment | null> {
  if (!supabase) throw new Error('Authentication is not configured.')
  const { data, error } = await supabase.rpc('assessment_command', {
    p_command: action,
    p_payload: payload,
  })
  if (error)
    throw new Error(
      error.message.includes('function')
        ? 'Assessment service is unavailable. Apply the Phase 3 migration and retry.'
        : error.message,
    )
  return data as Assessment | null
}
