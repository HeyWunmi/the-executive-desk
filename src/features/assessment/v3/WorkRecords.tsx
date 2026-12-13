import { useState } from 'react'
import { useWorkplace } from './Session'
export type RecordSource = {
  id: string
  title: string
  facts: Record<string, unknown>
  recipients?: string[]
}
export type WorkRecord = {
  id: string
  type: string
  topic: string
  claims: { source: string; field: string; value: unknown }[]
  recipient?: string
  owner?: string
  next_step?: string
  decision?: string
  channel?: string
  priority?: string
  trigger?: { source: string; field: string; value: unknown }
  status?: string
  forecast?: string
  related?: string[]
}
const labels: Record<string, string> = {
  followup: 'Follow-up',
  update: 'Factual update',
  attention: 'Priority plan',
  project_note: 'Project status note',
  risk: 'Project risk',
  availability: 'Availability check',
  document_preparation: 'Prepare an attachment',
  expense_check: 'Check a quote approval',
  travel_comparison: 'Compare trip options',
  travel_update: 'Travel update',
}
const label = (s: string) =>
  labels[s] ?? s.replaceAll('_', ' ').replaceAll('-', ' ')
function display(v: unknown): string {
  if (v === null) return 'Not recorded'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (Array.isArray(v)) return v.map(display).join('; ')
  if (typeof v === 'object')
    return Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => `${label(k)}: ${display(x)}`)
      .join('; ')
  return String(v)
}
export function WorkRecords() {
  const c = useWorkplace(),
    s = c.data,
    data = s?.tools?.records
  const [record, setRecord] = useState<WorkRecord>({
    id: crypto.randomUUID(),
    type: 'followup',
    topic: '',
    claims: [],
  })
  const [source, setSource] = useState(''),
    [preview, setPreview] = useState(false)
  if (!s || !data) return null
  const types = [
    'followup',
    'update',
    ...(s.mission === 1
      ? ['attention']
      : s.mission === 2
        ? ['availability']
        : s.mission === 3
          ? ['project_note', 'risk']
          : s.mission === 4
            ? ['document_preparation', 'expense_check']
            : ['travel_comparison', 'travel_update']),
  ]
  const sends =
    ['update', 'travel_update'].includes(record.type) ||
    (record.type === 'followup' && !!record.recipient)
  const selected = data.sources.find((x) => x.id === source)
  const disabled =
    c.busy || !!c.pending || !c.owns || !s.token || s.mission_closed
  const update = (key: string, value: string) => {
    setPreview(false)
    setRecord({ ...record, [key]: value })
  }
  return (
    <details className="v3-work-records">
      <summary>Work notes, follow-ups and factual updates</summary>
      <p>
        Use this section for source-backed decisions, follow-ups and factual
        updates. Use Inbox messages to ask questions and receive replies. Choose
        the records that support your decision. Preview what you will save or
        send. A saved note does not change a colleague’s work or grant approval.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          setPreview(true)
        }}
      >
        <label>
          What are you preparing?
          <select
            value={record.type}
            onChange={(e) => update('type', e.target.value)}
          >
            {types.map((x) => (
              <option key={x} value={x}>
                {label(x)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Which item is this about?
          <select
            required
            value={record.topic}
            onChange={(e) => update('topic', e.target.value)}
          >
            <option value="">Choose an item</option>
            {[
              ...data.sources
                .filter((x) =>
                  record.type === 'availability'
                    ? false
                    : record.type === 'travel_comparison'
                      ? x.id.startsWith('comparison:')
                      : record.type === 'document_preparation'
                        ? x.id.startsWith('document:')
                        : true,
                )
                .map((x) => ({
                  id: x.id.replace(/^(board|document):/, ''),
                  title: x.title,
                })),
              ...(record.type === 'availability'
                ? (s.tools?.plans ?? [])
                : []
              ).map((x) => ({
                id: x.id,
                title: `Meeting ${x.start}`,
              })),
            ].map((x, i) => (
              <option key={`${x.id}-${i}`} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>Supporting information</legend>
          <label>
            Source
            <select
              aria-label="Supporting source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="">Choose a source to inspect</option>
              {data.sources.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
          {selected?.recipients && (
            <p>
              May be sent to:{' '}
              {selected.recipients
                .map(
                  (id) =>
                    s.tools?.directory.find((p) => p.id === id)?.name ?? id,
                )
                .join(', ')}
              .
            </p>
          )}
          {selected && (
            <dl>
              {Object.entries(selected.facts).map(([key, value]) => (
                <div key={key}>
                  <dt>{label(key)}</dt>
                  <dd>{display(value)}</dd>
                  <dd>
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => {
                        setPreview(false)
                        setRecord({
                          ...record,
                          claims: [
                            ...record.claims.filter(
                              (x) =>
                                x.source !== selected.id || x.field !== key,
                            ),
                            { source: selected.id, field: key, value },
                          ],
                        })
                      }}
                    >
                      Include {label(key)}
                    </button>
                    {record.type === 'followup' && (
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => {
                          setPreview(false)
                          setRecord({
                            ...record,
                            trigger: { source: selected.id, field: key, value },
                          })
                        }}
                      >
                        Use as next-check trigger
                      </button>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <ul>
            {record.claims.map((x, i) => (
              <li key={`${x.source}:${x.field}`}>
                {data.sources.find((z) => z.id === x.source)?.title} —{' '}
                {label(x.field)}: {display(x.value)}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setPreview(false)
                    setRecord({
                      ...record,
                      claims: record.claims.filter((_, j) => i !== j),
                    })
                  }}
                >
                  Remove {label(x.field)}
                </button>
              </li>
            ))}
          </ul>
        </fieldset>
        {[
          'update',
          'travel_update',
          'followup',
          'document_preparation',
        ].includes(record.type) && (
          <label>
            Recipient
            {record.type === 'followup' ? ' (leave blank to save only)' : ''}
            <select
              aria-label="Record recipient"
              required={[
                'update',
                'travel_update',
                'document_preparation',
              ].includes(record.type)}
              value={record.recipient ?? ''}
              onChange={(e) => {
                setPreview(false)
                const next = { ...record }
                if (e.target.value) next.recipient = e.target.value
                else delete next.recipient
                setRecord(next)
              }}
            >
              <option value="">Not sending</option>
              {s.tools?.directory.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {record.type === 'followup' && (
          <>
            <label>
              Responsible owner
              <select
                required
                value={record.owner ?? ''}
                onChange={(e) => update('owner', e.target.value)}
              >
                <option value="">Choose owner</option>
                {s.tools?.directory.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <p>
              Next check:{' '}
              {record.trigger
                ? `${label(record.trigger.field)} — ${display(record.trigger.value)}`
                : 'Choose a dated or response-based trigger above.'}
            </p>
          </>
        )}
        <label>
          Decision
          <select
            value={record.decision ?? ''}
            onChange={(e) => update('decision', e.target.value)}
          >
            <option value="">No decision recorded</option>
            {[
              'verify_source',
              'defer',
              'review_pending',
              'overdue_unfinished',
              'dependency_risk',
              'unresolved',
              'estimate_not_complete',
              'uncommitted',
              'conditional_delivery',
              'deadline_at_risk',
              'lower_cost',
              'later_hotel_departure',
              'request_review',
              'ready',
              'complete',
              'confirmed_delivery',
            ].map((x) => (
              <option key={x} value={x}>
                {label(x)}
              </option>
            ))}
          </select>
        </label>
        {s.mission === 3 && record.type === 'update' && (
          <label>
            Conditional delivery estimate (WAT)
            <input
              type="datetime-local"
              onChange={(e) => update('forecast', e.target.value + ':00+01:00')}
            />
          </label>
        )}
        {record.type === 'travel_comparison' && (
          <label>
            Compare against
            <select
              value={record.related?.[0] ?? ''}
              onChange={(e) => {
                setPreview(false)
                setRecord({ ...record, related: [e.target.value] })
              }}
            >
              <option value="">Choose another calculated itinerary</option>
              {data.sources
                .filter((x) => x.id.startsWith('comparison:'))
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label>
          Next action
          <select
            value={record.next_step ?? ''}
            onChange={(e) => update('next_step', e.target.value)}
          >
            <option value="">Choose next action</option>
            {[
              'contact_owner',
              'request_review',
              'verify_source',
              'check_availability',
              'retain_existing',
              'hold_draft',
              'confirm_owners',
              'update_client',
              'request_approval',
              'reserve_approved_itinerary',
              'revise_plan',
              'monitor_trip',
              'escalate_constraints',
              'send_final',
              'wait',
            ].map((x) => (
              <option key={x} value={x}>
                {label(x)}
              </option>
            ))}
          </select>
        </label>
        {record.type === 'attention' && (
          <label>
            Priority
            <select
              value={record.priority ?? 'normal'}
              onChange={(e) => update('priority', e.target.value)}
            >
              {['high', 'normal', 'low'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        )}
        {['update', 'travel_update'].includes(record.type) && (
          <label>
            Channel
            <select
              value={record.channel ?? 'email'}
              onChange={(e) => update('channel', e.target.value)}
            >
              {['email', 'executive_chat', 'urgent_channel'].map((x) => (
                <option key={x} value={x}>
                  {label(x)}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="button secondary" disabled={disabled}>
          Preview record
        </button>
        {preview && (
          <section aria-label="Record preview">
            <h3>{sends ? 'Message to be sent' : 'Record to be saved'}</h3>
            <p>
              {label(record.type)} ·{' '}
              {data.sources.find((x) => x.id === record.topic)?.title ??
                record.topic}
            </p>
            <ul>
              {record.claims.map((x) => (
                <li key={`${x.source}:${x.field}`}>
                  {data.sources.find((z) => z.id === x.source)?.title} —{' '}
                  {label(x.field)}: {display(x.value)}
                </li>
              ))}
            </ul>
            <p>
              Decision: {label(record.decision ?? 'None')}. Next action:{' '}
              {label(record.next_step ?? 'None')}.
            </p>
            {record.recipient && (
              <p>
                Recipient:{' '}
                {
                  s.tools?.directory.find((x) => x.id === record.recipient)
                    ?.name
                }{' '}
                · {label(record.channel ?? 'email')}
              </p>
            )}
            <button
              type="button"
              className="button primary"
              disabled={disabled}
              onClick={() =>
                void c.run(
                  'save_work_record',
                  Object.fromEntries(
                    Object.entries(record).filter(
                      ([key]) =>
                        !['mission', 'sequence', 'status'].includes(key),
                    ),
                  ),
                )
              }
            >
              {sends ? 'Send this update' : 'Save this record'}
            </button>
          </section>
        )}
      </form>
      <h3>Saved work</h3>
      {data.saved
        .filter((x) => x.mission === s.mission)
        .map((x) => (
          <p key={x.id}>
            {label(x.type)} — {x.status}{' '}
            <button
              type="button"
              onClick={() => {
                const { mission: _mission, status: _status, ...saved } = x
                setRecord(saved)
                setPreview(false)
              }}
            >
              Revise record
            </button>
          </p>
        ))}
      <button
        type="button"
        className="button secondary"
        onClick={() => {
          setRecord({
            id: crypto.randomUUID(),
            type: types[0],
            topic: '',
            claims: [],
          })
          setPreview(false)
        }}
      >
        Prepare another record
      </button>
    </details>
  )
}
