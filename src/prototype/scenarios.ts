import { CalendarDays, Columns3, FolderLock, Plane } from 'lucide-react'
import { Schedule, scheduleBrief } from './Schedule'
import { Project, projectBrief } from './Project'
import { Requests, requestsBrief } from './Requests'
import { Travel, travelBrief } from './Travel'

export const durations = [20, 20, 25, 20, 25]
export const scenarios = [
  {
    Tool: Schedule,
    icon: CalendarDays,
    name: 'Calendar',
    brief: scheduleBrief,
    day: 'Wednesday 10 Jun',
    intro:
      'Friday’s workshop needs a check-in. Compare shared availability and confirm a time with the team.',
    guide: 'Compare slots and invite the team',
    policy:
      'Use shared free/busy information only. Existing meetings are protected. An invitation requires responses from all three participants. Confirmation and attendee notification are separate steps.',
    event: 'Lola · New supplier visit conflicts with my availability',
  },
  {
    Tool: Project,
    icon: Columns3,
    name: 'Project',
    brief: projectBrief,
    day: 'Thursday 11 Jun',
    intro:
      'The workshop pack is due today. Inspect the task board and contact the people responsible.',
    guide: 'Check dependencies and follow up',
    policy:
      'Task owners confirm their own deliverables. The desk can maintain tracking statuses and notes. A forecast is not confirmation of delivery. The print team works from an approved cost summary.',
    event:
      'Lola · The courier moved collection to 13:30 today. The old 16:00 handover is no longer available.',
  },
  {
    Tool: Requests,
    icon: FolderLock,
    name: 'Requests',
    brief: requestsBrief,
    day: 'Thursday 11 Jun',
    intro:
      'Two partners are waiting. Check the requests, review access and route decisions through the office.',
    guide: 'Review files, expenses and follow-ups',
    policy:
      'External release covers the named business contact at their company address. Internal records stay with their designated teams. Only Daniel approves a specific amount. Finance alone releases payment.',
    event: 'Mira · New request for guest information. See Requests.',
  },
  {
    Tool: Travel,
    icon: Plane,
    name: 'Travel',
    brief: travelBrief,
    day: 'Friday 12 Jun',
    intro:
      'Next week’s Abuja conference is approaching. Compare options, prepare a proposal and check for updates.',
    guide: 'Compare and propose an itinerary',
    policy:
      'The ₦360,000 allowance includes flights, nights and ground travel. Monday departure is permitted as part of an approved itinerary. Quotes are estimates. Approval covers one set of selections and does not reserve seats.',
    event: 'Travel office · Outbound withdrawn before purchase',
  },
]
