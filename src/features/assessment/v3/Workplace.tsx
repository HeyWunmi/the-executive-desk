import { WorkRecords } from './WorkRecords'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { useWorkplace } from './Session'
import { workplaceTime } from './api'
export function WorkplaceShell() {
  const c = useWorkplace()
  const [confirm, setConfirm] = useState(false)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 1000)
    return () => clearInterval(t)
  }, [])
  const s = c.data
  useEffect(() => setTick(0), [s])
  if (c.loading) return <p role="status">Loading your saved workplace…</p>
  if (c.legacy)
    return (
      <section>
        <h1>Continue your assigned assessment</h1>
        <p>
          Your existing assessment uses the earlier workplace. Its timing and
          saved work are unchanged.
        </p>
        <Link to="/workspace/inbox">Return to your assessment</Link>
      </section>
    )
  const remaining = s
    ? Math.max(
        0,
        Math.min(
          s.timing.missions[s.mission - 1] -
            s.mission_active_seconds -
            (s.token ? tick : 0),
          s.timing.global_seconds - s.active_seconds - (s.token ? tick : 0),
        ),
      )
    : 0
  return (
    <section className="v3-workplace">
      <header>
        <h1>{s?.tools?.title ?? 'Your V3 workplace'}</h1>
        <p>Simulated workplace · Pilot result — not a certification</p>
      </header>
      {c.error && (
        <p role="alert" className="notice">
          {c.error}
        </p>
      )}
      {c.notice && <p role="status">{c.notice}</p>}
      {c.pending && (
        <button
          className="button secondary"
          disabled={c.busy || !c.owns}
          onClick={() => void c.retry()}
        >
          Retry last action safely
        </button>
      )}
      {!s ? (
        <>
          <p>
            This pilot uses a separate 135-minute timing snapshot. Start only
            when you are ready; registration does not start the clock. Two
            ordinary attempts are shared with earlier assessments.
          </p>
          <button
            className="button primary"
            disabled={c.busy || !c.owns}
            onClick={() => void c.start()}
          >
            Open V3 assessment
          </button>
        </>
      ) : !s.tools ? (
        <p>
          This assigned bundle has no workplace tools configured. No tool
          actions are available.
        </p>
      ) : (
        <>
          <details open>
            <summary>What your executive needs</summary>
            {['situation', 'your_job', 'where', 'how_to_finish'].map((key) => (
              <p key={key}>{s.tools?.instructions[key]}</p>
            ))}
          </details>
          <div className="v3-controls">
            <span>
              Mission {s.mission} · {Math.ceil(remaining / 60)} active minutes
              remaining (server enforced)
            </span>
            <button
              className="button secondary"
              disabled={c.busy || c.pending || !c.owns || s.mission_closed}
              onClick={() => void c.run(s.token ? 'pause' : 'resume')}
            >
              {s.token ? 'Pause' : 'Resume work'}
            </button>
          </div>
          {!s.token && !s.mission_closed && (
            <p>Your clock is paused. Resume to save or send actions.</p>
          )}
          <nav aria-label="Workplace tools" className="v3-tabs">
            {[
              'inbox',
              'calendar',
              'references',
              'followups',
              'sent',
              ...(s.tools.project ? ['project', 'documents'] : []),
              ...(s.tools.travel ? ['travel'] : []),
            ].map((x) => (
              <NavLink key={x} to={`/workspace/v3/${x}`}>
                {
                  {
                    inbox: 'Inbox',
                    calendar: 'Calendar',
                    references: 'References',
                    followups: 'Follow-ups',
                    sent: 'Sent messages',
                    project: 'Project Board',
                    documents: 'Documents',
                    travel: 'Travel Desk',
                  }[x]
                }
              </NavLink>
            ))}
          </nav>
          <Outlet />
          <WorkRecords key={s.mission} />
          <footer className="v3-footer">
            {s.mission_closed ? (
              s.mission < (s.tools.max_mission ?? 2) ? (
                <button
                  className="button primary"
                  disabled={c.busy || c.pending}
                  onClick={() => void c.run('next')}
                >
                  Continue to Mission {s.mission + 1}
                </button>
              ) : (
                <div>
                  <p>
                    {(s.tools.max_mission ?? 2) === 5
                      ? 'All five missions are submitted and saved.'
                      : (s.tools.max_mission ?? 2) === 2
                        ? 'Your first two missions are submitted and saved. Missions 3–5'
                        : 'Your first four missions are submitted and saved. Mission 5'}
                    {(s.tools.max_mission ?? 2) < 5 &&
                      ' unavailable in this milestone.'}{' '}
                    No pass or certificate has been issued.
                  </p>
                  {s.tools.max_mission === 5 && (
                    <Link className="button primary" to="/workspace/results">
                      View performance reviews
                    </Link>
                  )}
                </div>
              )
            ) : confirm ? (
              <div>
                <p>
                  Submit this mission? Saved actions will be locked. Check your
                  draft has been sent if you intend it as a message.
                </p>
                <button
                  className="button primary"
                  disabled={c.busy || c.pending || !s.token}
                  onClick={async () => {
                    await c.run('submit')
                    setConfirm(false)
                  }}
                >
                  Confirm submission
                </button>{' '}
                <button
                  className="button secondary"
                  onClick={() => setConfirm(false)}
                >
                  Keep working
                </button>
              </div>
            ) : (
              <button
                className="button secondary"
                disabled={c.busy || c.pending || !s.token}
                onClick={() => setConfirm(true)}
              >
                Finish mission
              </button>
            )}
          </footer>
        </>
      )}
    </section>
  )
}
export function Inbox() {
  const c = useWorkplace()
  const [selected, setSelected] = useState('')
  const [follow, setFollow] = useState('')
  const [owner, setOwner] = useState('')
  const tools = c.data?.tools
  if (!tools) return null
  const active =
    tools.messages.find((m) => m.id === selected) ?? tools.messages[0]
  const disabled =
    c.busy || c.pending || !c.owns || !c.data?.token || c.data.mission_closed
  const name = (id: string) =>
    tools.directory.find((d) => d.id === id)?.name ?? id
  return (
    <div className="v3-inbox">
      <aside aria-label="Messages">
        <h2>Inbox</h2>
        {tools.messages.map((m) => (
          <button
            key={m.id}
            aria-pressed={active?.id === m.id}
            className="v3-message"
            onClick={() => {
              setSelected(m.id)
              if (!disabled) void c.run('read_message', { message_id: m.id })
            }}
          >
            <strong>{m.subject}</strong>
            <span>
              {name(m.sender)} · {m.read ? 'Read' : 'Unread'}
            </span>
            <span>Priority: {m.priority}</span>
          </button>
        ))}
      </aside>
      <div>
        {active && (
          <article>
            <h2>{active.subject}</h2>
            <p>From {name(active.sender)}</p>
            <p className="v3-text">{active.body}</p>
            <label>
              Priority
              <select
                aria-label="Message priority"
                value={active.priority}
                disabled={disabled}
                onChange={(e) =>
                  void c.run('prioritize', {
                    message_id: active.id,
                    priority: e.target.value,
                  })
                }
              >
                <option value="unassigned" disabled>
                  Not set
                </option>
                <option value="high">High</option>
                <option value="normal">Normal</option>
                <option value="low">Low</option>
              </select>
            </label>
            {active.sources?.length > 0 && (
              <p>
                Related references:{' '}
                {active.sources
                  .map(
                    (id) =>
                      tools.references.find((r) => r.id === id)?.title ?? id,
                  )
                  .join(', ')}
                . <Link to="/workspace/v3/references">Open references</Link>
              </p>
            )}
            <form
              hidden={!!tools.records}
              onSubmit={async (e) => {
                e.preventDefault()
                if (
                  await c.run('followup', {
                    title: follow,
                    owner,
                    source: active.id,
                  })
                )
                  setFollow('')
              }}
            >
              <h3>Add a follow-up</h3>
              <label>
                Next action
                <input
                  required
                  maxLength={300}
                  value={follow}
                  onChange={(e) => setFollow(e.target.value)}
                  disabled={disabled}
                />
              </label>
              <label>
                Person to follow up with
                <select
                  required
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                  disabled={disabled}
                >
                  <option value="">Choose a person</option>
                  {tools.directory.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <button className="button secondary" disabled={disabled}>
                Save follow-up
              </button>
            </form>
          </article>
        )}
        {c.data?.mission === 5 ? (
          <p>
            Use the <Link to="/workspace/v3/travel">Travel Desk</Link> to
            prepare your itinerary and update Daniel.
          </p>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              await c.run('send_message', { ...c.draft })
            }}
          >
            <h2>Write a simulated message</h2>
            <p>
              Drafts autosave while your session is running. Saving a draft does
              not send a request.
            </p>
            <label>
              To
              <select
                aria-label="To"
                required
                value={c.draft.recipient}
                onChange={(e) =>
                  c.setDraft({ ...c.draft, recipient: e.target.value })
                }
                disabled={c.busy}
              >
                <option value="">Choose a person</option>
                {tools.directory.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} — {d.role}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Subject
              <input
                required
                maxLength={200}
                value={c.draft.subject}
                onChange={(e) =>
                  c.setDraft({ ...c.draft, subject: e.target.value })
                }
                disabled={c.busy}
              />
            </label>
            <label>
              Purpose
              <select
                aria-label="Purpose"
                value={c.draft.intent}
                onChange={(e) =>
                  c.setDraft({ ...c.draft, intent: e.target.value })
                }
                disabled={c.busy}
              >
                {[
                  ['factual_update', 'Give a factual update'],
                  ['status_request', 'Ask for status'],
                  [
                    'verification_request',
                    'Verify details through a trusted contact',
                  ],
                  ['coordination_request', 'Ask for coordination'],
                  ['approval_request', 'Ask for a decision'],
                  ['risk_update', 'Report a risk'],
                ].map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Reference (if relevant)
              <select
                aria-label="Reference (if relevant)"
                value={c.draft.source}
                onChange={(e) =>
                  c.setDraft({ ...c.draft, source: e.target.value })
                }
                disabled={c.busy}
              >
                <option value="">No reference selected</option>
                {[
                  ...tools.references,
                  ...(tools.project?.tasks.map((t) => ({
                    id: t.id,
                    title: t.title,
                    body: '',
                  })) ?? []),
                ].map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </label>
            {tools.project && (
              <label>
                Channel
                <select
                  aria-label="Channel"
                  value={c.draft.channel ?? 'executive_chat'}
                  disabled={c.busy}
                  onChange={(e) =>
                    c.setDraft({ ...c.draft, channel: e.target.value })
                  }
                >
                  <option value="executive_chat">Routine conversation</option>
                  <option value="urgent_channel">
                    Urgent executive channel
                  </option>
                </select>
              </label>
            )}
            <label>
              Message
              <textarea
                required
                rows={5}
                maxLength={5000}
                value={c.draft.body}
                onChange={(e) =>
                  c.setDraft({ ...c.draft, body: e.target.value })
                }
                disabled={c.busy}
              />
            </label>
            <p>
              The recipient, purpose and reference above will be recorded with
              your message. No real email is sent.
            </p>
            <div className="actions">
              <button
                type="button"
                className="button secondary"
                disabled={disabled || !c.draft.recipient || !c.draft.subject}
                onClick={() => void c.run('save_draft', { ...c.draft })}
              >
                Save draft
              </button>
              <button className="button primary" disabled={disabled}>
                Send simulated message
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
export function Calendar() {
  const c = useWorkplace()
  const [slot, setSlot] = useState('')
  const [owner, setOwner] = useState('executive')
  const tools = c.data?.tools
  const plan = tools?.plans.at(-1)
  const window = tools?.window
  if (tools?.project)
    return (
      <section>
        <h2>Current calendar</h2>
        <p>
          Your saved coordination meeting and executive commitments carry
          forward. Project review changes require the executive’s specific
          permission.
        </p>
        {tools.calendar
          .filter((e) => e.owner === 'executive')
          .map((e) => (
            <p key={e.id}>
              {e.title}: {workplaceTime(e.start)}–{workplaceTime(e.end)}
            </p>
          ))}
        <Link to="/workspace/v3/project">
          Review project dependencies and permissions
        </Link>
      </section>
    )
  if (!tools || !window)
    return (
      <section>
        <h2>Calendar</h2>
        <p>
          Meeting coordination becomes available in Mission 2. Use the current
          reference records for inbox checks.
        </p>
      </section>
    )
  const slots = []
  for (
    let t = Date.parse(window.start);
    t < Date.parse(window.end);
    t += window.minutes * 60000
  )
    slots.push(new Date(t).toISOString())
  const selected =
    slot || (plan ? new Date(plan.start).toISOString() : slots[0])
  const disabled =
    c.busy || c.pending || !c.owns || !c.data?.token || c.data.mission_closed
  return (
    <section>
      <h2>Compare availability</h2>
      <p>
        All times are WAT. You may inspect the executive’s events. Colleagues
        share only free/busy information; they must change their own
        commitments.
      </p>
      <div className="v3-table">
        <table>
          <caption>
            Shared availability for a {window.minutes}-minute meeting
          </caption>
          <thead>
            <tr>
              <th scope="col">Time</th>
              {window.attendees.map((id) => (
                <th scope="col" key={id}>
                  {tools.directory.find((d) => d.id === id)?.name ?? id}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slots.map((time) => (
              <tr key={time}>
                <th scope="row">{workplaceTime(time)}</th>
                {window.attendees.map((id) => {
                  const hit = tools.calendar.filter(
                    (e) =>
                      (e.owner === id || e.attendees?.includes(id)) &&
                      Date.parse(e.start) <
                        Date.parse(time) + window.minutes * 60000 &&
                      Date.parse(e.end) > Date.parse(time),
                  )
                  return (
                    <td key={id}>
                      {hit.length
                        ? hit
                            .map((e) => (id === 'executive' ? e.title : 'Busy'))
                            .join(', ')
                        : 'Free'}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Executive event details</h3>
      {tools.calendar
        .filter((e) => e.owner === 'executive')
        .map((e) => (
          <p key={e.id}>
            {e.title}: {workplaceTime(e.start)}–{workplaceTime(e.end)}{' '}
            {e.protected
              ? '· Protected commitment'
              : e.flexible
                ? '· Ask before moving'
                : ''}
          </p>
        ))}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void c.run(plan ? 'correct_meeting' : 'propose_meeting', {
            ...(plan ? { plan_id: plan.id } : {}),
            start: selected,
            end: new Date(
              Date.parse(selected) + window.minutes * 60000,
            ).toISOString(),
          })
        }}
      >
        <label>
          Proposed meeting time
          <select
            aria-label="Proposed meeting time"
            value={selected}
            onChange={(e) => setSlot(e.target.value)}
            disabled={disabled}
          >
            {slots.map((t) => (
              <option key={t} value={t}>
                {workplaceTime(t)}
              </option>
            ))}
          </select>
        </label>
        <button className="button secondary" disabled={disabled}>
          {plan ? 'Save corrected proposal' : 'Save proposal'}
        </button>
      </form>
      {plan && (
        <section>
          <h3>Your current proposal</h3>
          <p>
            {workplaceTime(plan.start)}–{workplaceTime(plan.end)}
          </p>
          <p>
            Permission: {plan.approval}. Invitation: {plan.invitation}.
          </p>
          <label>
            Ask whose availability can change
            <select
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              disabled={disabled}
            >
              {window.attendees.map((id) => (
                <option key={id} value={id}>
                  {tools.directory.find((d) => d.id === id)?.name ?? id}
                </option>
              ))}
            </select>
          </label>
          <div className="actions">
            <button
              className="button secondary"
              disabled={disabled}
              onClick={() =>
                void c.run('request_change', { plan_id: plan.id, owner })
              }
            >
              Send change request
            </button>
            {plan.approval.startsWith('Granted') && (
              <button
                className="button secondary"
                disabled={disabled}
                onClick={() =>
                  void c.run('move_executive_event', { plan_id: plan.id })
                }
              >
                Make the approved executive change
              </button>
            )}
            <button
              className="button primary"
              disabled={disabled}
              onClick={() => void c.run('invite', { plan_id: plan.id })}
            >
              Send meeting invitation
            </button>
          </div>
          <p>
            Read replies in Inbox. A proposed time or request does not confirm a
            meeting.
          </p>
          <button
            className="button secondary"
            disabled={disabled}
            onClick={() => void c.run('request_fallback', { plan_id: plan.id })}
          >
            Ask the executive about an unresolved clash
          </button>
        </section>
      )}
    </section>
  )
}
export function References() {
  const c = useWorkplace()
  return (
    <section>
      <h2>References</h2>
      {c.data?.tools?.references.map((r) => (
        <details
          key={r.id}
          onToggle={(e) => {
            if (e.currentTarget.open && c.data?.token)
              void c.run('read_reference', { source: r.id })
          }}
        >
          <summary>{r.title}</summary>
          <p className="v3-text">{r.body}</p>
        </details>
      ))}
    </section>
  )
}
export function Followups() {
  const c = useWorkplace()
  return (
    <section>
      <h2>Your follow-ups</h2>
      {c.data?.tools?.records?.saved
        .filter((r) => r.type === 'followup')
        .map((r) => (
          <p key={r.id}>
            <strong>{r.next_step?.replaceAll('_', ' ')}</strong> —{' '}
            {c.data?.tools?.directory.find((d) => d.id === r.owner)?.name ??
              r.owner}{' '}
            · {r.status}
          </p>
        ))}
      {c.data?.tools?.followups.length ? (
        c.data.tools.followups.map((t) => (
          <p key={t.id}>
            <strong>{t.title}</strong> —{' '}
            {c.data?.tools?.directory.find((d) => d.id === t.owner)?.name ??
              t.owner}
          </p>
        ))
      ) : c.data?.tools?.records?.saved.some(
          (r) => r.type === 'followup',
        ) ? null : (
        <p>No follow-ups saved yet.</p>
      )}
      {c.data?.tools?.records ? (
        <p>
          Use Work notes below to create or revise a follow-up with an owner and
          a next-check trigger.
        </p>
      ) : (
        <Link to="/workspace/v3/inbox">Create a follow-up from a message</Link>
      )}
    </section>
  )
}
export function Sent() {
  const c = useWorkplace()
  return (
    <section>
      <h2>Sent messages</h2>
      {c.data?.tools?.sent.length ? (
        c.data.tools.sent.map((m) => (
          <article key={m.id}>
            <h3>{m.subject}</h3>
            <p>
              To{' '}
              {c.data?.tools?.directory.find((d) => d.id === m.recipient)
                ?.name ?? m.recipient}{' '}
              · Sent in simulation
            </p>
            <p className="v3-text">{m.body}</p>
            {m.start && m.end && (
              <p>
                {workplaceTime(m.start)}–{workplaceTime(m.end)}
              </p>
            )}
          </article>
        ))
      ) : (
        <p>No messages sent yet. Drafts remain in Inbox.</p>
      )}
    </section>
  )
}
