import Ajv from 'ajv'
import { readFileSync } from 'node:fs'
const schema = JSON.parse(
  readFileSync(
    new URL('../schemas/v3-project.schema.json', import.meta.url),
    'utf8',
  ),
)
const check = new Ajv({ strict: false }).compile(schema)
export function validateProject(r) {
  const c = r.bundle.project
  if (!c) return true
  if (!check(c))
    throw Error('Project schema validation failed; no content logged')
  const unique = (x) => new Set(x.map((y) => y.id)).size === x.length
  for (const key of ['tasks', 'documents', 'responses', 'identities'])
    if (!unique(c[key])) throw Error('Duplicate project identifiers')
  const people = new Set(r.bundle.tools.directory.map((x) => x.id)),
    tasks = new Set(c.tasks.map((x) => x.id))
  const visiting = new Set(),
    visited = new Set()
  function visit(id) {
    if (visiting.has(id)) throw Error('Cyclic task dependencies')
    if (visited.has(id)) return
    visiting.add(id)
    for (const dep of c.tasks.find((t) => t.id === id).depends) {
      if (!tasks.has(dep)) throw Error('Unknown dependency')
      visit(dep)
    }
    visiting.delete(id)
    visited.add(id)
  }
  for (const t of c.tasks) {
    if (!people.has(t.owner) || !Number.isFinite(Date.parse(t.due)))
      throw Error('Invalid task')
    visit(t.id)
  }
  for (const x of c.responses) {
    if (
      !people.has(x.sender) ||
      !people.has(x.match.recipient) ||
      ![3, 4].includes(x.mission) ||
      !['fact', 'estimate', 'approval', 'schedule_grant', 'ack'].includes(
        x.kind,
      ) ||
      !['always', 'approval_missing', 'approval_exists'].includes(x.condition)
    )
      throw Error('Invalid response')
    if (
      ['approval', 'schedule_grant'].includes(x.kind) &&
      x.sender !== 'executive'
    )
      throw Error('Invalid approval authority')
  }
  for (const d of c.documents)
    if (
      !['body', 'metadata'].includes(d.access) ||
      !['client_shareable', 'internal_only'].includes(d.classification) ||
      (d.classification === 'internal_only' && d.access !== 'metadata') ||
      !d.recipients.every((x) => people.has(x))
    )
      throw Error('Invalid document permission')
  if (
    c.events.length !== 2 ||
    new Set(c.events.map((e) => e.mission)).size !== 2
  )
    throw Error('Invalid events')
  for (const e of c.events)
    if (
      ![3, 4].includes(e.mission) ||
      Date.parse(e.at) <= Date.parse(r.bundle.anchors[e.mission - 1]) ||
      Date.parse(e.at) >= Date.parse(r.bundle.anchors[e.mission])
    )
      throw Error('Invalid chronology')
  return true
}
