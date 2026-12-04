import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { command, type Assessment as Snapshot } from './api'
export function Assessment({
  tasksOnly = false,
  execute = command,
}: {
  tasksOnly?: boolean
  execute?: typeof command
}) {
  const [data, setData] = useState<Snapshot | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('')
  const [selected, setSelected] = useState(''),
    [folder, setFolder] = useState('inbox'),
    [body, setBody] = useState(''),
    [recipient, setRecipient] = useState(''),
    [mode, setMode] = useState('reply'),
    [task, setTask] = useState(''),
    [confirm, setConfirm] = useState(false)
  const current = useRef<Snapshot | null>(null),
    inFlight = useRef(false),
    lastInput = useRef(Date.now()),
    dirty = useRef(false)
  const accept = useCallback((next: Snapshot | null) => {
    current.current = next
    setData(next)
  }, [])
  const run = useCallback(
    async (action: string, extra: Record<string, unknown> = {}) => {
      if (inFlight.current) return false
      inFlight.current = true
      setBusy(true)
      setError('')
      try {
        const next = await execute(action, {
          token: current.current?.token,
          revision: current.current?.revision,
          ...extra,
        })
        const expired =
          current.current?.status === 'in_progress' &&
          next?.status === 'submitted' &&
          action !== 'submit'
        accept(next)
        if (!['load', 'heartbeat'].includes(action))
          setNotice(
            expired
              ? 'The time allowance has ended. Previously saved work was submitted; no further changes were applied.'
              : action === 'submit'
                ? 'Submitted for review.'
                : action === 'pause'
                  ? 'Paused. Saved changes are safe.'
                  : 'Saved to your assessment.',
          )
        return true
      } catch (e) {
        if (
          e instanceof Error &&
          /Session paused or expired/.test(e.message) &&
          current.current
        )
          accept({ ...current.current, token: null, running: false })
        setError(
          e instanceof Error
            ? e.message
            : 'Unable to save. Check your connection.',
        )
        return false
      } finally {
        inFlight.current = false
        setBusy(false)
        setLoading(false)
      }
    },
    [accept, execute],
  )
  useEffect(() => {
    void run('load')
  }, [run])
  useEffect(() => {
    const input = () => {
      lastInput.current = Date.now()
    }
    const guard = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('keydown', input)
    window.addEventListener('pointerdown', input)
    window.addEventListener('beforeunload', guard)
    const timer = window.setInterval(() => {
      if (current.current?.token && current.current.status === 'in_progress') {
        void run(
          document.hidden || Date.now() - lastInput.current > 120000
            ? 'pause'
            : 'heartbeat',
        )
      }
    }, 20000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('keydown', input)
      window.removeEventListener('pointerdown', input)
      window.removeEventListener('beforeunload', guard)
    }
  }, [run])
  const message = data?.state.messages.find((m) => m.id === selected)
  function open(id: string) {
    if (
      dirty.current &&
      !window.confirm(
        'Discard your unsaved message edits? Save the draft first to keep them.',
      )
    )
      return
    setSelected(id)
    const draft = data?.state.drafts.find((d) => d.message_id === id)
    setBody(draft?.body ?? '')
    setRecipient(
      draft?.recipient ??
        data?.state.messages.find((m) => m.id === id)?.sender ??
        '',
    )
    setMode(draft?.mode ?? 'reply')
    dirty.current = false
    if (data?.token) void run('read', { message_id: id, value: true })
  }
  const editable = !!data?.token && data.status === 'in_progress' && !busy
  async function save(action: string) {
    if (await run(action, { message_id: selected, body, recipient, mode })) {
      dirty.current = false
      if (action === 'send') setBody('')
    }
  }
  if (loading) return <p role="status">Loading your assessment…</p>
  return (
    <section className="assessment">
      <h1>Find your priorities</h1>
      {error && (
        <div role="alert" className="notice">
          {error}{' '}
          <button
            onClick={() => void run('load')}
            disabled={busy || dirty.current}
          >
            Reload saved state
          </button>
        </div>
      )}
      <p role="status" aria-live="polite">
        {notice}
      </p>
      {!data ? (
        <div className="welcome-card">
          <h2>Your first assessment</h2>
          <p>
            Work as Daniel Okafor’s assistant. Triage a simulated inbox,
            communicate decisions and create follow-ups. Nothing sends real
            email.
          </p>
          <p>
            Your first attempt is free. The server assigns a scenario once. The
            cumulative allowance is 180 active minutes; only Mission 1 is
            available. Submitting sends your work for review, not certification.
          </p>
          <button
            className="button primary"
            disabled={busy}
            onClick={() => void run('start')}
          >
            Begin Mission 1
          </button>
        </div>
      ) : (
        <>
          <div className="assessment-toolbar">
            <strong>{data.state.title}</strong>
            <span>
              Active time: {Math.floor(data.active_seconds / 60)}m{' '}
              {data.active_seconds % 60}s / 180m
            </span>
            <span>
              {data.status === 'submitted'
                ? 'Submitted · awaiting review'
                : data.token
                  ? 'Session active'
                  : 'Session paused / another tab active'}
            </span>
            {data.status === 'in_progress' &&
              (data.token ? (
                <button disabled={busy} onClick={() => void run('pause')}>
                  Pause session
                </button>
              ) : (
                <button
                  disabled={busy}
                  onClick={() => {
                    lastInput.current = Date.now()
                    void run('resume')
                  }}
                >
                  Resume session
                </button>
              ))}
          </div>
          <p className="small">
            Time is measured on the server. Pauses follow 2 minutes without
            keyboard/click activity or a hidden page, checked every 20 seconds.
            A lost connection or closed tab can count up to 60 additional
            seconds. Save drafts before leaving. Another tab must wait for the
            session lease to expire.
          </p>
          <details open className="executive-instructions">
            <summary>Daniel’s instructions · scripted briefing</summary>
            <p>{data.state.briefing}</p>
            <p>
              Prioritize the inbox, send Daniel your recommendation, and record
              follow-ups. New messages may arrive as you work.
            </p>
          </details>
          {data.status === 'submitted' && (
            <div className="notice">
              Your work is saved and read-only. A reviewer must assess judgment
              and communication. Missions 2–5 are not yet available. No
              certificate or competency score has been awarded.
            </div>
          )}
          <div className="assessment-toolbar" aria-label="Mailbox folders">
            {['inbox', 'drafts', 'sent', 'tasks'].map((f) => (
              <button
                key={f}
                aria-pressed={(tasksOnly ? 'tasks' : folder) === f}
                onClick={() => setFolder(f)}
                disabled={tasksOnly && f !== 'tasks'}
              >
                {f[0].toUpperCase() + f.slice(1)} (
                {f === 'inbox'
                  ? data.state.messages.length
                  : data.state[f as 'drafts' | 'sent' | 'tasks'].length}
                )
              </button>
            ))}
            {tasksOnly && <Link to="/workspace/inbox">Open inbox</Link>}
          </div>
          {tasksOnly || folder === 'tasks' ? (
            <div>
              <h2>Follow-up tasks</h2>
              {data.state.tasks.length === 0 ? (
                <p>No tasks created. Create one from an inbox message.</p>
              ) : (
                data.state.tasks.map((t) => (
                  <div className="task-row" key={t.id}>
                    <span>
                      {t.title} · {t.done ? 'Done' : 'Open'}
                    </span>
                    <button
                      disabled={!editable || t.done}
                      onClick={() => void run('task_done', { task_id: t.id })}
                    >
                      Mark done
                    </button>
                  </div>
                ))
              )}
            </div>
          ) : folder === 'sent' ? (
            <div>
              <h2>Simulated sent mail</h2>
              {!data.state.sent.length && <p>No messages sent.</p>}
              {data.state.sent.map((m) => (
                <article className="mail-detail" key={m.id}>
                  <h3>{m.subject}</h3>
                  <p>
                    {m.mode} to {m.recipient} ·{' '}
                    {new Date(m.saved_at).toLocaleString()}
                  </p>
                  <p className="mail-body">{m.body}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="inbox-layout">
              <div className="message-list" aria-label="Messages">
                {data.state.messages
                  .filter(
                    (m) =>
                      folder !== 'drafts' ||
                      data.state.drafts.some((d) => d.message_id === m.id),
                  )
                  .map((m) => (
                    <button
                      className={selected === m.id ? 'selected' : ''}
                      key={m.id}
                      onClick={() => open(m.id)}
                    >
                      <span>{m.sender}</span>
                      <strong>{m.subject}</strong>
                      <small>
                        {m.read ? 'Read' : 'Unread'} · {m.priority}
                        {m.flagged ? ' · Flagged' : ''}
                        {m.id.startsWith('event-') ? ' · Workplace update' : ''}
                      </small>
                    </button>
                  ))}
                {folder === 'drafts' && !data.state.drafts.length && (
                  <p>No saved drafts.</p>
                )}
              </div>
              <div>
                {!message ? (
                  <p>Select a message to read it.</p>
                ) : (
                  <article className="mail-detail">
                    <h2>{message.subject}</h2>
                    <p>
                      From: {message.sender}
                      <br />
                      To: {message.to}
                      <br />
                      Scenario time: {new Date(message.time).toUTCString()}
                    </p>
                    <p className="mail-body">{message.body}</p>
                    <div className="assessment-toolbar">
                      <button
                        disabled={!editable}
                        onClick={() =>
                          void run('read', {
                            message_id: selected,
                            value: !message.read,
                          })
                        }
                      >
                        Mark {message.read ? 'unread' : 'read'}
                      </button>
                      <button
                        disabled={!editable}
                        onClick={() =>
                          void run('flag', {
                            message_id: selected,
                            value: !message.flagged,
                          })
                        }
                      >
                        {message.flagged ? 'Remove flag' : 'Flag for follow-up'}
                      </button>
                      <label>
                        Priority{' '}
                        <select
                          aria-label="Priority"
                          value={message.priority}
                          disabled={!editable}
                          onChange={(e) =>
                            void run('priority', {
                              message_id: selected,
                              value: e.target.value,
                            })
                          }
                        >
                          {['unassigned', 'high', 'normal', 'low'].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        void save('send')
                      }}
                    >
                      <h3>Compose simulated message</h3>
                      <label>
                        Action
                        <select
                          aria-label="Action"
                          value={mode}
                          disabled={!editable}
                          onChange={(e) => {
                            setMode(e.target.value)
                            dirty.current = true
                          }}
                        >
                          <option value="reply">Reply</option>
                          <option value="forward">Forward</option>
                        </select>
                      </label>
                      <label>
                        Recipient
                        <select
                          aria-label="Recipient"
                          value={recipient}
                          disabled={!editable}
                          onChange={(e) => {
                            setRecipient(e.target.value)
                            dirty.current = true
                          }}
                        >
                          {data.state.contacts.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Message
                        <textarea
                          aria-label="Message"
                          rows={7}
                          maxLength={10000}
                          value={body}
                          disabled={!editable}
                          onChange={(e) => {
                            setBody(e.target.value)
                            dirty.current = true
                          }}
                          required
                        />
                      </label>
                      <p className="small">
                        Draft edits are unsaved until you choose Save draft.
                        Only fictional directory recipients are supported.
                      </p>
                      <button
                        type="button"
                        disabled={!editable || !body.trim()}
                        onClick={() => void save('draft')}
                      >
                        Save draft
                      </button>{' '}
                      <button
                        className="button primary"
                        disabled={!editable || !body.trim()}
                      >
                        Send simulated message
                      </button>
                    </form>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        void run('task', {
                          message_id: selected,
                          title: task,
                        }).then((ok) => {
                          if (ok) setTask('')
                        })
                      }}
                    >
                      <label>
                        Follow-up task
                        <input
                          maxLength={300}
                          value={task}
                          disabled={!editable}
                          onChange={(e) => setTask(e.target.value)}
                          required
                        />
                      </label>
                      <button disabled={!editable || !task.trim()}>
                        Create task
                      </button>
                    </form>
                  </article>
                )}
              </div>
            </div>
          )}
          {data.status === 'in_progress' && (
            <div className="submission-panel">
              <h2>Submit Mission 1</h2>
              <p>
                Review your sent messages and follow-ups. Submission is final
                for this initial attempt. Later missions remain locked.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={confirm}
                  onChange={(e) => setConfirm(e.target.checked)}
                />{' '}
                I have reviewed my work and saved any draft edits.
              </label>
              <button
                className="button primary"
                disabled={!editable || !confirm || dirty.current}
                onClick={() => void run('submit')}
              >
                Submit for review
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
