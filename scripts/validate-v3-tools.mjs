import Ajv from 'ajv'
import { readFileSync } from 'node:fs'
const schema = JSON.parse(
  readFileSync(
    new URL('../schemas/v3-tools.schema.json', import.meta.url),
    'utf8',
  ),
)
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema)
export function validateTools(registration) {
  const c = registration?.bundle?.tools
  if (!validate(c))
    throw new Error(
      'Workplace schema validation failed. No content was logged.',
    )
  const ids = new Set(c.directory.map((x) => x.id))
  if (ids.size !== c.directory.length || !ids.has('executive'))
    throw new Error('Invalid directory identifiers')
  const unique = (items) =>
    new Set(items.map((x) => x.id)).size === items.length
  if (
    !unique(c.calendar) ||
    !unique(c.responses) ||
    !unique(Object.values(c.missions).flatMap((m) => m.messages))
  )
    throw new Error('Duplicate runtime identifiers')
  if (
    new Set(c.window.attendees).size !== c.window.attendees.length ||
    !c.window.attendees.includes('executive')
  )
    throw new Error('Invalid attendee set')
  const refs = new Set(c.references.map((x) => x.id))
  if (refs.size !== c.references.length) throw new Error('Duplicate references')
  const date = (x) => {
    const n = Date.parse(x)
    if (!Number.isFinite(n) || !/(Z|[+-]\d\d:\d\d)$/.test(x))
      throw new Error('Explicit valid timezone required')
    return n
  }
  if (
    c.window.minutes !== 30 ||
    date(c.window.end) <= date(c.window.start) ||
    !c.window.attendees.every((x) => ids.has(x))
  )
    throw new Error('Invalid meeting window')
  for (const m of Object.values(c.missions))
    for (const x of m.messages)
      if (!ids.has(x.sender) || !x.sources.every((id) => refs.has(id)))
        throw new Error('Invalid message reference')
  for (const x of c.calendar)
    if (!ids.has(x.owner) || date(x.end) <= date(x.start))
      throw new Error('Invalid calendar interval')
  for (const x of c.routes) {
    if (
      !ids.has(x.owner) ||
      date(x.slot) < date(c.window.start) ||
      date(x.slot) >= date(c.window.end)
    )
      throw new Error('Invalid consent route')
    if (
      x.owner === 'executive' &&
      (!c.calendar.some(
        (e) =>
          e.id === x.event_id &&
          e.owner === 'executive' &&
          e.flexible &&
          !e.protected,
      ) ||
        date(x.move_end) <= date(x.move_start))
    )
      throw new Error('Invalid delegated change')
  }
  const responseKeys = new Set()
  const matches = []
  for (const x of c.responses) {
    const key = JSON.stringify([x.mission, x.match])
    if (
      responseKeys.has(key) ||
      ![1, 2].includes(x.mission) ||
      !ids.has(x.response.sender) ||
      !ids.has(x.match.recipient) ||
      (x.match.source && !refs.has(x.match.source))
    )
      throw new Error('Invalid or ambiguous response')
    if (
      matches.some(
        (y) =>
          y.mission === x.mission &&
          y.match.recipient === x.match.recipient &&
          y.match.intent === x.match.intent &&
          (!y.match.source ||
            !x.match.source ||
            y.match.source === x.match.source),
      )
    )
      throw new Error('Overlapping response predicates')
    matches.push(x)
    responseKeys.add(key)
  }
  for (const [i, e] of c.events.entries()) {
    date(e.at)
    if (
      !unique(e.branches) ||
      e.branches.filter((b) => b.when === 'always').length !== 1 ||
      e.branches.at(-1).when !== 'always'
    )
      throw new Error('Event fallback required')
    if (
      date(e.at) <= date(registration.bundle.anchors[i]) ||
      date(e.at) >= date(registration.bundle.anchors[i + 1])
    )
      throw new Error('Event chronology invalid')
    for (const b of e.branches) {
      if (
        !ids.has(b.sender) ||
        !['always', 'owner_contacted', 'slot'].includes(b.when) ||
        !['none', 'block', 'close_window'].includes(b.effect)
      )
        throw new Error('Unknown branch operation')
      if (b.when === 'slot') date(b.slot)
      if (b.when === 'owner_contacted' && !ids.has(b.owner))
        throw new Error('Invalid event actor')
      if (
        b.effect === 'block' &&
        (!ids.has(b.owner) || date(b.end) <= date(b.start))
      )
        throw new Error('Invalid disruption')
    }
  }
  return true
}
