import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useWorkplace } from './Session'
import { workplaceTime } from './api'
export function ProjectBoard() {
  const c = useWorkplace(),
    p = c.data?.tools?.project
  const [selected, setSelected] = useState(''),
    [note, setNote] = useState(''),
    [source, setSource] = useState(''),
    [risk, setRisk] = useState(''),
    [follow, setFollow] = useState('')
  if (!p) return <p>The project board becomes available in Mission 3.</p>
  const task = p.tasks.find((t) => t.id === selected) ?? p.tasks[0],
    disabled =
      c.busy ||
      c.pending ||
      !c.data?.token ||
      c.data.mission_closed ||
      !c.owns ||
      c.data.mission === 5
  const name = (id: string) =>
    c.data?.tools?.directory.find((x) => x.id === id)?.name ?? id
  const choose = (id: string) => {
    setSelected(id)
    setNote(p.notes[id]?.text ?? '')
    setSource('')
    if (!disabled) void c.run('read_task', { task: id })
  }
  return (
    <section>
      <h2>Project Board</h2>
      {c.data?.mission === 5 && (
        <p>
          Earlier mission records are read-only. Include unresolved obligations
          in your travel handover.
        </p>
      )}
      <p>
        Owners maintain their own tasks. Investigate the work and record what
        you know; your notes do not change anyone’s progress or deadline.
      </p>
      {p.requested_deadline && (
        <p role="status">
          New requested delivery: {workplaceTime(p.requested_deadline)}. This is
          a request, not an agreed promise or a changed task deadline.
        </p>
      )}
      <div className="v3-project-grid">
        <aside aria-label="Project tasks">
          {p.tasks.map((t) => (
            <button
              className="v3-message"
              key={t.id}
              aria-pressed={task?.id === t.id}
              onClick={() => choose(t.id)}
            >
              <strong>{t.title}</strong>
              <span>
                {name(t.owner)} · {t.status.replaceAll('_', ' ')}
              </span>
              <span>Due {workplaceTime(t.due)}</span>
            </button>
          ))}
        </aside>
        {task && (
          <article>
            <h3>{task.title}</h3>
            <p>
              Owner: {name(task.owner)}. Due {workplaceTime(task.due)}.
            </p>
            <p>
              Depends on:{' '}
              {task.depends
                .map((id) => p.tasks.find((t) => t.id === id)?.title ?? id)
                .join(', ') || 'No earlier task'}
              .
            </p>
            <p>
              Work waiting on this task:{' '}
              {p.tasks
                .filter((t) => t.depends.includes(task.id))
                .map((t) => t.title)
                .join(', ') || 'None recorded'}
              .
            </p>
            <details>
              <summary>Task history</summary>
              {task.history.map((h, i) => (
                <p key={i}>{h}</p>
              ))}
            </details>
            <Link to="/workspace/v3/inbox">Ask an owner in Conversations</Link>
            <h3>Information actually received</h3>
            {c.data?.tools?.records && (
              <p>
                Use Work notes below to record your project findings, delivery
                risks and next checks. Asking an owner does not mark their work
                complete.
              </p>
            )}
            {p.facts.length ? (
              p.facts.map((f) => (
                <blockquote key={f.id}>
                  <p>{f.body}</p>
                  <cite>
                    {name(f.sender)} ·{' '}
                    {f.certainty === 'estimate'
                      ? 'Estimate, not completion'
                      : f.certainty.replaceAll('_', ' ')}
                  </cite>
                </blockquote>
              ))
            ) : (
              <p>
                No stakeholder replies received yet. Sending a request alone
                does not confirm a fact.
              </p>
            )}
            {p.notes[task.id] && (
              <p>
                Saved note: {p.notes[task.id].text} (
                {p.notes[task.id].claim === 'assumption'
                  ? 'assumption'
                  : 'candidate interpretation of the attributed source'}
                ).
              </p>
            )}
            <form
              hidden={!!c.data?.tools?.records}
              onSubmit={(e) => {
                e.preventDefault()
                void c.run('save_task_note', {
                  task: task.id,
                  text: note,
                  source,
                  certainty: source ? 'sourced' : 'assumption',
                })
              }}
            >
              <label>
                Your investigation note
                <textarea
                  aria-label="Investigation note"
                  required
                  maxLength={2000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <label>
                What supports this note?
                <select
                  aria-label="Note source"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                >
                  <option value="">My assumption — needs checking</option>
                  {p.reference_sources.map((r) => (
                    <option key={r.id} value={r.id}>
                      Record: {r.title}
                    </option>
                  ))}
                  {p.facts.map((f) => (
                    <option key={f.id} value={f.id}>
                      {name(f.sender)}: {f.body.slice(0, 90)}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                Quoting an estimate does not make it a completed task. Your
                interpretation is kept separately from the source.
              </p>
              <button className="button secondary" disabled={disabled}>
                Save investigation note
              </button>
            </form>
            <form
              hidden={!!c.data?.tools?.records}
              onSubmit={(e) => {
                e.preventDefault()
                void c.run('flag_risk', { task: task.id, text: risk })
              }}
            >
              <label>
                Risk and downstream effect
                <input
                  aria-label="Project risk"
                  required
                  maxLength={2000}
                  value={risk}
                  onChange={(e) => setRisk(e.target.value)}
                />
              </label>
              <button className="button secondary" disabled={disabled}>
                Save risk
              </button>
            </form>
            {p.risks[task.id] && <p>Recorded risk: {p.risks[task.id].text}</p>}
            <form
              hidden={!!c.data?.tools?.records}
              onSubmit={async (e) => {
                e.preventDefault()
                if (
                  await c.run('task_followup', { task: task.id, text: follow })
                )
                  setFollow('')
              }}
            >
              <label>
                Next check with the task owner
                <input
                  aria-label="Task follow-up"
                  required
                  maxLength={2000}
                  value={follow}
                  onChange={(e) => setFollow(e.target.value)}
                />
              </label>
              <button className="button secondary" disabled={disabled}>
                Save task follow-up
              </button>
            </form>
          </article>
        )}
      </div>
      <section>
        <h3>Executive project review</h3>
        {c.data?.tools?.calendar
          .filter((e) => e.owner === 'executive')
          .map((e) => (
            <p key={e.id}>
              {e.title}: {workplaceTime(e.start)}–{workplaceTime(e.end)}
            </p>
          ))}
        <p>
          A review-time approval does not approve the project material. Check
          the actual calendar and ask the executive before moving this review.
        </p>
        <p>
          Permission: {p.approvals[p.review.scope]?.status ?? 'Not received'}.
        </p>
        <button
          className="button secondary"
          disabled={
            disabled || p.approvals[p.review.scope]?.status !== 'granted'
          }
          onClick={() => void c.run('move_project_review')}
        >
          Move the authorized project review
        </button>
      </section>
      <p>
        <Link to="/workspace/v3/inbox">Send the executive an update</Link> with
        confirmed information, uncertainty and the next check.
      </p>
    </section>
  )
}
export function Documents() {
  const c = useWorkplace(),
    p = c.data?.tools?.project
  const [selected, setSelected] = useState(''),
    [recipient, setRecipient] = useState(''),
    [confirmed, setConfirmed] = useState(false)
  if (!p || (c.data?.mission ?? 0) < 4)
    return (
      <p>
        Document sharing becomes available in Mission 4. Current supporting
        records are in References.
      </p>
    )
  const d = p.documents.find((x) => x.id === selected),
    disabled =
      c.busy ||
      c.pending ||
      !c.owns ||
      !c.data?.token ||
      c.data.mission_closed ||
      c.data.mission === 5
  const name = (id: string) =>
    c.data?.tools?.directory.find((x) => x.id === id)?.name ?? id
  const identity = p.identities.find((i) => i.id === recipient)
  return (
    <section>
      <h2>Documents and permissions</h2>
      {c.data?.mission === 5 && (
        <p>
          Document sharing is closed for this mission. You can review the
          retained permitted records.
        </p>
      )}
      <p>
        Check the approved version and named recipients. Internal files remain
        inside the workplace. Every send here is simulated.
      </p>
      {p.documents.map((doc) => (
        <button
          className="v3-message"
          key={doc.id}
          aria-pressed={d?.id === doc.id}
          onClick={() => {
            setSelected(doc.id)
            setConfirmed(false)
            if (!disabled) void c.run('read_document', { document: doc.id })
          }}
        >
          <strong>{doc.title}</strong>
          <span>
            {doc.version} · {doc.classification.replaceAll('_', ' ')}
          </span>
        </button>
      ))}
      {d && (
        <article>
          <h3>{d.title}</h3>
          <p>
            Version: {d.version}. Named recipients:{' '}
            {d.recipients.map(name).join(', ')}.
          </p>
          <p>
            {d.body ??
              'Restricted contents are not available. This metadata does not grant permission to share.'}
          </p>
          <label>
            Recipient
            <select
              aria-label="Document recipient"
              value={recipient}
              onChange={(e) => {
                setRecipient(e.target.value)
                setConfirmed(false)
              }}
            >
              <option value="">Choose a directory contact</option>
              {p.identities.map((i) => (
                <option key={i.id} value={i.id}>
                  {name(i.id)}
                </option>
              ))}
            </select>
          </label>
          {identity && (
            <p>
              Trusted directory: {identity.address} · {identity.role}.
            </p>
          )}
          <button
            className="button secondary"
            disabled={disabled || !recipient}
            onClick={() => void c.run('verify_recipient', { recipient })}
          >
            {p.verified.includes(recipient)
              ? 'Check recipient again'
              : 'Verify recipient against directory'}
          </button>
          {p.verified.includes(recipient) && (
            <p>
              Directory check recorded. Document permission is checked
              separately.
            </p>
          )}
          <label className="v3-confirm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I have reviewed this document version and recipient and intend to
            send this attachment.
          </label>
          <button
            className="button primary"
            disabled={disabled || !recipient || !confirmed}
            onClick={() =>
              void c.run('share_document', {
                document: d.id,
                version: d.version,
                recipient,
                confirmed: true,
              })
            }
          >
            Send selected attachment
          </button>
        </article>
      )}
      <section>
        <h3>Expense decision</h3>
        <p>
          Recorded executive decision:{' '}
          {p.approvals[p.expense.scope]?.status ?? 'No approval received'}.
        </p>
        <p>
          Only {name(p.expense.executor)} may arrange the approved work.
          Relaying a decision does not execute a payment or change bank details.
        </p>
        <Link to="/workspace/v3/inbox">
          Ask for a decision or check the quote
        </Link>
        <p>
          <button
            className="button secondary"
            disabled={
              disabled || p.approvals[p.expense.scope]?.status !== 'granted'
            }
            onClick={() => void c.run('relay_expense')}
          >
            Relay recorded approval to {name(p.expense.executor)}
          </button>
        </p>
      </section>
    </section>
  )
}
