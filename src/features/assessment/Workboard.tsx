import { useEffect, useState } from 'react'
import type { WorkItem } from './api'
const choices: Record<string, string> = {
  hold: 'Put on hold',
  escalate: 'Ask for a decision',
  retain: 'Keep as planned',
  coordinate: 'Arrange next steps',
  approve: 'Approve',
  cancel: 'Cancel',
  correct: 'Correct the record',
  secure_portal: 'Secure portal',
  executive_briefing: 'Brief the executive',
  internal_chat: 'Internal chat',
  email: 'Email',
}
type Run = (
  action: string,
  payload: Record<string, unknown>,
) => Promise<boolean>
function WorkItemEditor({
  item,
  contacts,
  editable,
  run,
  onDirty,
}: {
  item: WorkItem
  contacts: string[]
  editable: boolean
  run: Run
  onDirty: (id: string, dirty: boolean) => void
}) {
  const [start, setStart] = useState(item.start_at?.slice(0, 16) ?? ''),
    [end, setEnd] = useState(item.end_at?.slice(0, 16) ?? ''),
    [reference, setReference] = useState(item.reference ?? ''),
    [decision, setDecision] = useState(item.decision ?? ''),
    [owner, setOwner] = useState(item.owner ?? ''),
    [channel, setChannel] = useState(item.channel ?? 'email'),
    [edits, setEdits] = useState<string[]>([])
  const dirty = edits.length > 0
  function mark(kind: string) {
    setEdits((old) => [...new Set([...old, kind])])
  }
  useEffect(() => {
    onDirty(item.id, dirty)
    return () => onDirty(item.id, false)
  }, [item.id, dirty, onDirty])
  useEffect(() => {
    if (!dirty) return
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    const navigate = (e: MouseEvent) => {
      if ((e.target as Element).closest('a')) {
        e.preventDefault()
        e.stopPropagation()
        window.alert('Save your work item edits before leaving.')
      }
    }
    window.addEventListener('beforeunload', guard)
    document.addEventListener('click', navigate, true)
    return () => {
      window.removeEventListener('beforeunload', guard)
      document.removeEventListener('click', navigate, true)
    }
  }, [dirty])
  async function save(action: string, payload: Record<string, unknown>) {
    if (await run(action, { object_id: item.id, ...payload }))
      setEdits((old) => old.filter((kind) => kind !== action))
  }
  return (
    <article className="work-item">
      <h3>{item.title}</h3>
      <p>{item.description}</p>
      {item.dependencies?.length ? (
        <p>Do these tasks first: {item.dependencies.join(', ')}</p>
      ) : null}
      {item.kind === 'meeting' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save('schedule', {
              start_at: start + ':00Z',
              end_at: end + ':00Z',
            })
          }}
        >
          <label>
            Start (scenario UTC)
            <input
              type="datetime-local"
              value={start}
              disabled={!editable}
              required
              onChange={(e) => {
                setStart(e.target.value)
                mark('schedule')
              }}
            />
          </label>
          <label>
            End (scenario UTC)
            <input
              type="datetime-local"
              value={end}
              disabled={!editable}
              required
              onChange={(e) => {
                setEnd(e.target.value)
                mark('schedule')
              }}
            />
          </label>
          <button disabled={!editable}>Save meeting</button>
        </form>
      )}
      {item.kind === 'document' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save('document', { reference })
          }}
        >
          <label>
            Document reference
            <input
              value={reference}
              maxLength={200}
              disabled={!editable}
              required
              onChange={(e) => {
                setReference(e.target.value)
                mark('document')
              }}
            />
          </label>
          <button disabled={!editable}>Save corrected reference</button>
        </form>
      )}
      {item.kind === 'task' && (
        <p>
          {item.done ? 'Completed' : 'Open'}{' '}
          <button
            disabled={!editable || item.done}
            onClick={() => void save('work_done', {})}
          >
            Complete work item
          </button>
        </p>
      )}
      <details className="decision-form">
        <summary>Record a next step or ask someone to decide</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save('decision', { decision, owner, channel })
          }}
        >
          <label>
            What happens next?
            <select
              value={decision}
              disabled={!editable}
              required
              onChange={(e) => {
                setDecision(e.target.value)
                mark('decision')
              }}
            >
              <option value="">Choose a next step</option>
              {item.options.map((x) => (
                <option key={x} value={x}>
                  {choices[x] ?? x.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <label>
            Who is responsible?
            <select
              value={owner}
              disabled={!editable}
              required
              onChange={(e) => {
                setOwner(e.target.value)
                mark('decision')
              }}
            >
              <option value="">Choose a person</option>
              {contacts.map((x) => (
                <option key={x} value={x}>
                  {choices[x] ?? x.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <label>
            How will you contact them?
            <select
              value={channel}
              disabled={!editable}
              onChange={(e) => {
                setChannel(e.target.value)
                mark('decision')
              }}
            >
              {[
                'email',
                'secure_portal',
                'executive_briefing',
                'internal_chat',
              ].map((x) => (
                <option key={x} value={x}>
                  {choices[x] ?? x.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <button disabled={!editable}>Record decision</button>
        </form>
      </details>
      {dirty && (
        <p role="status">
          Unsaved work item edits. Save before leaving this page.
        </p>
      )}
    </article>
  )
}
export function Workboard({
  items,
  contacts,
  editable,
  run,
  onDirty,
  collapsed = false,
}: {
  collapsed?: boolean
  items: WorkItem[]
  contacts: string[]
  editable: boolean
  run: Run
  onDirty: (id: string, dirty: boolean) => void
}) {
  return (
    <details className="executive-instructions" open={!collapsed}>
      <summary>
        Workplace board · calendar, decisions, documents and operations
      </summary>
      <p>
        Read each item before making changes. Save meeting times and document
        edits separately from decisions. Recording a decision does not send a
        message; use the inbox when you need to reply.
      </p>
      {items.map((item) => (
        <WorkItemEditor
          key={item.id}
          item={item}
          contacts={contacts}
          editable={editable}
          run={run}
          onDirty={onDirty}
        />
      ))}
    </details>
  )
}
