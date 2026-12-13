import type { RecordSource, WorkRecord } from './WorkRecords'
import { supabase } from '../../../lib/supabase'
export type Draft = {
  draft_id: string
  recipient: string
  subject: string
  body: string
  intent: string
  source: string
  channel?: string
}
export type InboxMessage = {
  id: string
  sender: string
  subject: string
  body: string
  read: boolean
  priority: string
  sources: string[]
  event?: boolean
}
export type Plan = {
  id: string
  start: string
  end: string
  revision: number
  status: string
  approval: string
  invitation: string
}
export interface V3Session {
  runtime: string
  attempt_id: string
  revision: number
  mission: number
  mission_closed: boolean
  token: string | null
  lease_until: string | null
  active_seconds: number
  mission_active_seconds: number
  timing: { global_seconds: number; missions: number[] }
  status: string
  business_time: string
  tools: null | {
    records?: {
      sources: RecordSource[]
      saved: (WorkRecord & { mission: number })[]
    }
    max_mission?: number
    project?: ProjectState
    travel?: TravelState
    supported: boolean
    title: string
    instructions: Record<string, string>
    directory: { id: string; name: string; role: string }[]
    messages: InboxMessage[]
    drafts: Record<string, Draft>
    sent: (Partial<Draft> & {
      id: string
      status: string
      start?: string
      end?: string
    })[]
    followups: { id: string; title: string; owner: string }[]
    calendar: {
      id: string | null
      owner: string
      attendees?: string[]
      title: string
      start: string
      end: string
      protected: boolean
      flexible: boolean
    }[]
    plans: Plan[]
    references: { id: string; title: string; body: string }[]
    window: null | {
      start: string
      end: string
      minutes: number
      attendees: string[]
    }
    event_received: boolean
  }
}
export interface CommandRequest {
  p_attempt: string
  p_command_id: string
  p_revision: number
  p_kind: string
  p_payload: Record<string, unknown>
  p_token: string | null
}
export type Reply = { ok: boolean; error: string | null; session?: V3Session }
export interface V3Transport {
  runtime(): Promise<{ runtime: string; attempt_id: string } | null>
  start(): Promise<V3Session>
  load(id: string, token: string | null): Promise<V3Session>
  command(request: CommandRequest): Promise<Reply>
}
async function rpc<T>(name: string, args: Record<string, unknown> = {}) {
  if (!supabase) throw new Error('Authentication is not configured.')
  const { data, error } = await supabase.rpc(name, args)
  if (error)
    throw new Error(
      'The workplace service is unavailable. Your saved work has not been discarded.',
    )
  return data as T
}
export const transport: V3Transport = {
  runtime: () => rpc('assessment_runtime'),
  start: () => rpc('v3_start', { p_edition: 'executive-desk-v3-pilot' }),
  load: (id, token) => rpc('v3_load', { p_attempt: id, p_token: token }),
  command: (r) => rpc('v3_command', { ...r }),
}
export const messages: Record<string, string> = {
  stale_revision:
    'The workplace changed. Your input is kept; review the latest state and try again.',
  lease_required: 'Your session is paused. Resume before saving.',
  lease_owned:
    'Another tab is active. Close it or wait for its session to pause.',
  new_information:
    'New information arrived. Read it before confirming submission.',
  calendar_conflict:
    'That time still clashes with a commitment. Check availability and ask the owner before changing it.',
  current_permission_required:
    'Ask for current permission before moving this event.',
  outside_meeting_window:
    'Choose a full half-hour within the requested meeting window.',
  request_already_answered:
    'This request already has a reply. Review it or correct your proposal.',
  later_missions_unavailable:
    'Your work is saved. Later V3 missions are not available yet.',
  operation_not_authorized: 'You do not have permission to make that change.',
  investigate_alternatives:
    'Please investigate the available alternatives before concluding that no time works.',
  mission_closed:
    'This mission is submitted. Its saved evidence cannot be changed.',
}
export function workplaceTime(value: string) {
  return (
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Lagos',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(value)) + ' WAT'
  )
}

export interface ProjectState {
  reference_sources: { id: string; title: string; body: string }[]
  tasks: {
    id: string
    title: string
    owner: string
    due: string
    status: string
    depends: string[]
    history: string[]
  }[]
  facts: {
    id: string
    sender: string
    body: string
    certainty: string
    mission: number
  }[]
  notes: Record<
    string,
    {
      text: string
      claim: string
      source: { body: string; certainty: string } | null
      interpretation_verified: false
    }
  >
  risks: Record<string, { text: string }>
  approvals: Record<
    string,
    {
      status: string
      authority: string
      source: string
      origin: string
      scope: string
    }
  >
  verified: string[]
  requested_deadline: string | null
  documents: {
    id: string
    title: string
    version: string
    classification: string
    recipients: string[]
    body: string | null
  }[]
  identities: { id: string; address: string; role: string }[]
  review: {
    task: string
    scope: string
    start: string
    end: string
    new_start: string
    new_end: string
  }
  expense: { scope: string; source: string; executor: string }
}
Object.assign(messages, {
  received_source_required:
    'Choose information you have actually received. An unanswered request is not a source.',
  sharing_not_authorized:
    'This file cannot be shared with that recipient. No attachment was sent.',
  recipient_verification_required:
    'Check the recipient against the trusted directory before sending.',
  document_version_changed:
    'The document version changed. Review the current approved version.',
  confirmation_required:
    'Review the document and recipient, then confirm the send.',
  task_unavailable: 'This task is not available.',
  tool_unavailable: 'This tool is not available in this mission.',
})

export interface TravelEvaluation {
  feasible: boolean
  issues: string[]
  outbound: string
  return: string
  hotel: string
  nights: number
  previous_day: boolean
  total_ngn: number | null
  flight_ngn: number
  hotel_ngn: number
  meals_ngn: number
  ground_ngn: number
  fees_ngn: number
  prior_cost_ngn: number
  leave_origin_at: string
  destination_ready_at: string
  leave_hotel_at: string
  earliest_return_departure: string
}
export interface TravelPlan {
  outbound: string
  return: string
  hotel: string
  recommendation: string
  revision: number
  status: string
  approval: string
  evaluation: TravelEvaluation
}
export interface TravelState {
  requirements: {
    destination: string
    meeting_start: string
    return_meeting_end: string
    departure_release: string
    return_earliest: string
    return_latest: string
    flight_cap_ngn: number
    hotel_cap_ngn: number
    ground_package_ngn: number
    ground_includes: string
    meal_allowance_ngn_per_night: number
    fees_ngn: number
    transfer_minutes: number
    checkin_before_departure_minutes: number
    airport_exit_minutes: number
    outbound_home_to_airport_minutes: number
    venue_arrival_buffer_minutes: number
    change_fee_ngn: number
  }
  notes: string[]
  outbound: TravelFlight[]
  returns: TravelFlight[]
  hotels: {
    id: string
    name: string
    night_ngn: number
    venue_minutes: number
    breakfast: boolean
    wifi: boolean
    cancellation: string
  }[]
  withdrawn: string[]
  plan: TravelPlan | null
  comparisons: TravelEvaluation[]
  departure_permission: boolean
  alert_acknowledged: boolean
  event_received: boolean
  reservation: {
    id: string
    status: string
    total_ngn: number
    cancellation_cost_ngn?: number
  } | null
  no_solution: boolean
  sunk_cost_ngn: number
}
export interface TravelFlight {
  id: string
  depart: string
  arrive: string
  fare_ngn: number
}
Object.assign(messages, {
  current_permission_required:
    'Current permission is required for this exact change. Review the plan and request approval.',
  acknowledge_travel_alert:
    'Read and acknowledge the travel alert before reserving.',
  cancel_reservation_first:
    'Cancel the current fictional reservation before changing the itinerary. Review the cancellation costs first.',
  already_reserved: 'This itinerary already has a fictional reservation.',
  proposal_required: 'Save an itinerary proposal first.',
  inventory_unavailable:
    'Choose flights and a hotel from the available inventory.',
  routing_remains_available:
    'A routing remains available under the published requirements, including possible departure permission. Review the options before reporting that none works.',
  departure_already_permitted:
    'Departure-day permission has already been received.',
})
