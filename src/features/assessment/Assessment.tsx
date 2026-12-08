import { MissionGuide } from './MissionGuide'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Workboard } from './Workboard'
import { ResultView } from './Results'
import { Countdown } from './Countdown'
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
  const [workEdits, setWorkEdits] = useState<string[]>([])
  const onWorkDirty = useCallback((id: string, unsaved: boolean) => {
    setWorkEdits((old) =>
      unsaved
        ? old.includes(id)
          ? old
          : [...old, id]
        : old.filter((x) => x !== id),
    )
  }, [])
  const [ownsTab, setOwnsTab] = useState(!navigator.locks)
  const current = useRef<Snapshot | null>(null),
    inFlight = useRef(false),
    lastInput = useRef(Date.now()),
    dirty = useRef(false),
    autoSaveFailed = useRef(false)
  const accept = useCallback((next: Snapshot | null) => {
    current.current = next
    setData(next)
  }, [])
  const run = useCallback(
    async (action: string, extra: Record<string, unknown> = {}) => {
      if (inFlight.current || (!ownsTab && action !== 'load')) return false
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
                ? 'Mission submitted.'
                : action === 'pause'
                  ? 'Paused. Saved changes are safe.'
                  : 'Saved to your assessment.',
          )
        return !expired
      } catch (e) {
        setNotice(action === 'draft' ? 'Draft changes are not saved.' : '')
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
    [accept, execute, ownsTab],
  )
  useEffect(() => {
    if (ownsTab) void run('load')
  }, [run, ownsTab])
  useEffect(() => {
    if (!navigator.locks) return
    let release: () => void = () => {}
    let acquired = false
    const controller = new AbortController()
    const waiting = window.setTimeout(() => {
      if (!acquired) {
        setLoading(false)
        setError(
          'Another tab is editing this assessment. Close its assessment page to continue here.',
        )
      }
    }, 300)
    void navigator.locks
      .request(
        'executive-desk-assessment-tab',
        { signal: controller.signal },
        async () => {
          if (controller.signal.aborted) return
          acquired = true
          clearTimeout(waiting)
          setError('')
          setOwnsTab(true)
          await new Promise<void>((resolve) => {
            release = resolve
          })
        },
      )
      .catch((e) => {
        if (e.name !== 'AbortError')
          setError('Tab coordination unavailable. Close this page and retry.')
      })
    return () => {
      clearTimeout(waiting)
      controller.abort()
      release()
    }
  }, [])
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
    const navigate = (e: MouseEvent) => {
      if (
        dirty.current &&
        (e.target as Element)?.closest('a[href]') &&
        !window.confirm(
          'Your draft has unsaved changes. Leave and discard them?',
        )
      ) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', guard)
    document.addEventListener('click', navigate, true)
    const timer = window.setInterval(() => {
      if (
        ownsTab &&
        current.current?.token &&
        current.current.status === 'in_progress'
      ) {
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
      document.removeEventListener('click', navigate, true)
    }
  }, [run, ownsTab])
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
  const editable =
    ownsTab && !!data?.token && data.status === 'in_progress' && !busy
  async function save(action: string) {
    if (await run(action, { message_id: selected, body, recipient, mode })) {
      autoSaveFailed.current = false
      dirty.current = false
      if (action === 'send') setBody('')
    }
  }
  useEffect(() => {
    if (!editable || !dirty.current || autoSaveFailed.current || !selected)
      return
    const timer = window.setTimeout(() => {
      void run('draft', { message_id: selected, body, recipient, mode }).then(
        (ok) => {
          if (ok) dirty.current = false
          else autoSaveFailed.current = true
        },
      )
    }, 1500)
    return () => clearTimeout(timer)
  }, [body, recipient, mode, selected, editable, run])
  if (loading) return <p role="status">Loading your assessment…</p>
  return (
    <section className="assessment">
      <h1>
        {data?.result
          ? 'Your assessment results'
          : data
            ? `Mission ${data.mission ?? 1}: ${data.state.title}`
            : 'Your workplace assessment'}
      </h1>
      {error && (
        <div role="alert" className="notice">
          {error}{' '}
          <button
            onClick={() => {
              if (!ownsTab) window.location.reload()
              else void run('load')
            }}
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
          <h2>Ready for your first mission?</h2>
          <p>
            <Link to="/workspace/orientation" className="text-link">
              Try the untimed practice desk first
            </Link>
          </p>
          <p>
            Work as Daniel Okafor’s assistant. Read a simulated inbox,
            communicate decisions and create follow-ups. Nothing sends real
            email.
          </p>
          <p>
            Each attempt covers five sequential missions. A retake uses a
            different scenario set. The server assigns your set once. The
            cumulative allowance is 180 active minutes across five missions,
            with configurable mission allocations of 35, 30, 45, 35 and 35
            minutes. Submit each mission to unlock the next. Results follow all
            five missions; no certificate is issued.
          </p>
          <button
            className="button primary"
            disabled={busy || !ownsTab}
            onClick={() => void run('start')}
          >
            Begin assessment
          </button>
        </div>
      ) : (
        <>
          <div className="assessment-toolbar">
            <strong>
              Attempt {data.attempt_number ?? 'test'} ·{' '}
              {data.attempts_remaining ?? 'test'} remaining after this attempt
            </strong>
            {data.is_test && (
              <strong>AUTHORIZED TEST · Not eligible for certification</strong>
            )}
            {data.status === 'in_progress' && (
              <Countdown
                snapshot={data}
                onExpired={() => void run('heartbeat')}
              />
            )}
            <span>
              {data.status === 'submitted'
                ? 'Mission submitted'
                : data.token
                  ? 'Session active'
                  : 'Session paused / another tab active'}
            </span>
            {data.status === 'in_progress' &&
              (data.token ? (
                <button
                  disabled={busy || !ownsTab}
                  onClick={() => void run('pause')}
                >
                  Pause session
                </button>
              ) : (
                <button
                  disabled={busy || !ownsTab}
                  onClick={() => {
                    lastInput.current = Date.now()
                    void run('resume')
                  }}
                >
                  Resume session
                </button>
              ))}
          </div>
          {data.status === 'in_progress' && (
            <details className="timing-help">
              <summary>Taking a break or losing connection</summary>
              <p>
                Use Pause for a break. The session also pauses after 2 minutes
                without activity or when the page is hidden, checked every 20
                seconds. A closed tab or lost connection can count up to 60 more
                seconds. Your saved work stays here; resume in one assessment
                tab. Save changes before leaving.
              </p>
            </details>
          )}
          <details
            open={data.status === 'in_progress'}
            className="mission-instructions"
          >
            <summary>Mission brief and checklist</summary>
            <MissionGuide
              key={`guide-${data.id}-${data.mission}`}
              mission={data.mission ?? 1}
              briefing={data.state.briefing}
            />
          </details>
          {data.status === 'submitted' && (
            <div className="notice">
              Your work is saved and read-only.{' '}
              {data.mission === 5
                ? 'All five missions are submitted.'
                : 'Continue to the next mission.'}{' '}
              Objective evidence is evaluated after all five missions. No
              certificate is issued.
            </div>
          )}
          {data.result && <ResultView result={data.result} />}
          {data.state.workboard && (
            <Workboard
              key={`${data.id}-${data.mission}`}
              onDirty={onWorkDirty}
              collapsed={data.status === 'submitted'}
              items={data.state.workboard}
              contacts={data.state.contacts}
              editable={editable}
              run={run}
            />
          )}
          {data.status === 'submitted' && (data.mission ?? 1) < 5 && (
            <button
              className="button primary"
              disabled={busy || !ownsTab}
              onClick={() => {
                setConfirm(false)
                setSelected('')
                setBody('')
                dirty.current = false
                void run('next')
              }}
            >
              Continue to Mission {(data.mission ?? 1) + 1}
            </button>
          )}
          {data.attempt_status === 'submitted' && !data.result && (
            <p role="alert">
              Scoring requires investigation. Your evidence is saved. Retakes
              unlock after scoring resolves; contact support.
            </p>
          )}
          {data.attempt_status === 'completed' &&
            (data.is_test || data.result?.decision !== 'pass') &&
            (data.is_test || (data.attempts_remaining ?? 0) > 0) && (
              <button
                disabled={busy || !ownsTab}
                onClick={() => {
                  setSelected('')
                  setBody('')
                  dirty.current = false
                  setConfirm(false)
                  void run('retake')
                }}
              >
                {data.is_test
                  ? 'Begin another test attempt'
                  : 'Begin second free attempt'}
              </button>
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
                            autoSaveFailed.current = false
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
                            autoSaveFailed.current = false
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
                            autoSaveFailed.current = false
                          }}
                          required
                        />
                      </label>
                      <p className="small">
                        Draft text saves automatically after 1.5 seconds of
                        inactivity while connected and active. Save draft
                        retries a failed save. Only fictional directory
                        recipients are supported.
                      </p>
                      <button
                        type="button"
                        disabled={!editable}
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
              <h2>Submit Mission {data.mission ?? 1}</h2>
              <p>
                Review your sent messages and follow-ups. Submission is final
                for this mission. The next mission unlocks after submission.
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
                disabled={
                  !editable || !confirm || dirty.current || workEdits.length > 0
                }
                onClick={() => void run('submit')}
              >
                Submit for evaluation
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
