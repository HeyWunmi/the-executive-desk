import Ajv from 'ajv'
import { readFileSync } from 'node:fs'
const check = new Ajv({ strict: false }).compile(
  JSON.parse(
    readFileSync(
      new URL('../schemas/v3-travel.schema.json', import.meta.url),
      'utf8',
    ),
  ),
)
export function validateTravel(r) {
  const c = r.bundle.travel
  if (!c) return true
  if (!check(c))
    throw Error('Travel schema validation failed; no content logged')
  const flights = [...c.outbound, ...c.returns, ...c.replacements]
  if (
    new Set(flights.map((x) => x.id)).size !== flights.length ||
    new Set(c.hotels.map((x) => x.id)).size !== c.hotels.length
  )
    throw Error('Duplicate travel identifier')
  const date = (x) =>
    typeof x === 'string' &&
    /(Z|\+01:00)$/.test(x) &&
    Number.isFinite(Date.parse(x))
  for (const f of flights)
    if (
      !date(f.depart) ||
      !date(f.arrive) ||
      Date.parse(f.depart) >= Date.parse(f.arrive)
    )
      throw Error('Invalid flight chronology')
  for (const h of c.hotels)
    if (
      !['none', 'deadline'].includes(h.refund_mode) ||
      !date(h.refund_until) ||
      h.venue_minutes > 1440
    )
      throw Error('Invalid hotel terms')
  const q = c.requirements
  for (const key of [
    'meeting_start',
    'return_meeting_end',
    'departure_release',
    'return_earliest',
    'return_latest',
  ])
    if (!date(q[key])) throw Error('Invalid travel date')
  for (const [key, value] of Object.entries(q))
    if (key.endsWith('minutes') && value > 1440)
      throw Error('Invalid travel allowance')
  if (
    Date.parse(q.meeting_start) >= Date.parse(q.return_meeting_end) ||
    Date.parse(q.return_meeting_end) >= Date.parse(q.return_latest) ||
    Date.parse(q.return_earliest) > Date.parse(q.return_latest) ||
    Date.parse(q.departure_release) >= Date.parse(q.meeting_start)
  )
    throw Error('Invalid trip chronology')
  if (
    !date(c.event.at) ||
    Date.parse(c.event.at) <= Date.parse(r.bundle.anchors[4]) ||
    Date.parse(c.event.at) >= Date.parse(q.departure_release) ||
    !c.outbound.some((x) => x.id === c.event.withdraw_unapproved)
  )
    throw Error('Invalid travel event')
  return true
}
