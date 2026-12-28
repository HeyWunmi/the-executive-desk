import { beta, betaLabel } from '../lib/beta'
import { intent, reports } from './intent'
import {
  Activity,
  empty,
  transition,
  type Practice,
  type Props,
} from './practice'
import { scenarios, durations } from './scenarios'
import './missions.css'
import { Calendar } from './Calendar'
import { CalendarDays } from 'lucide-react'
import { Notes } from './Notes'
import {
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  Inbox,
  NotebookPen,
  Files,
  MessageCircle,
  Search,
  Flag,
  Paperclip,
  Reply,
  Forward,
  ArrowLeft,
  X,
  Pause,
  Play,
  ChevronRight,
  PanelRightClose,
  FileText,
  CheckCheck,
} from 'lucide-react'
import { brief, daniel, files, mail, missions, type DocumentName } from './mail'

const inboxTools = [
  ['Inbox', Inbox],
  ['Calendar', CalendarDays],
  ['Files', Files],
  ['Notes', NotebookPen],
  ['Daniel', MessageCircle],
] as const

type Draft = {
  topic?: string
  kind: 'Reply' | 'Forward' | 'Update'
  to: string
  text: string
}
type State = {
  page: 'Welcome' | 'Brief' | 'Work' | 'Review' | 'End'
  viewed?: DocumentName[]
  handover?: string
  practice: Practice
  read: number[]
  flags: number[]
  drafts: Record<string, Draft>
  sent: (Draft & { id: number; time?: string })[]
  notes: string
  started: number
  elapsed: number
  eventTime?: string
  arrived: boolean
}
const key = 'northstar-five-practice-1'
const initial: State = {
  page: 'Welcome',
  practice: empty,
  read: [],
  flags: [],
  drafts: {},
  sent: [],
  notes: '',
  started: 0,
  elapsed: 0,
  arrived: false,
}
export type Tour = { index: number; runs: Record<number, State> }
function restore(): Tour {
  try {
    const tour = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (tour?.runs?.[tour.index]) return tour
  } catch {
    /* Storage is optional. */
  }
  return { index: 0, runs: { 0: initial } }
}
function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="avatar" data-tone={name[0]}>
      {name
        .split(' ')
        .map((n) => n[0])
        .join('')}
    </span>
  )
}
function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    const trigger = document.activeElement
    el.showModal()
    return () => {
      el.close()
      if (trigger instanceof HTMLElement) trigger.focus()
    }
  }, [])
  return (
    <dialog aria-label={title} ref={ref} onCancel={close}>
      <div className="row">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export type Connection = {
  initial: Tour | undefined
  status: string
  sync: (tour: Tour) => void
}
export function Desk({ connection }: { connection?: Connection } = {}) {
  const [tour, update] = useState(() =>
    connection
      ? (connection.initial ?? { index: 0, runs: { 0: initial } })
      : restore(),
  )
  const [storage, save] = useState('Saved in this tab')
  useEffect(() => {
    if (connection) {
      connection.sync(tour)
      return
    }
    try {
      sessionStorage.setItem(key, JSON.stringify(tour))
      save('Saved in this tab')
    } catch {
      save('Storage unavailable · changes may be lost')
    }
  }, [tour, connection])
  const index = tour.index
  function go(target: number, reset = false) {
    update((old) => {
      const runs = { ...old.runs }
      const current = runs[old.index]
      if (current.started)
        runs[old.index] = {
          ...current,
          started: 0,
          elapsed: current.elapsed + Date.now() - current.started,
        }
      if (reset || !runs[target]) {
        const handover = missions
          .slice(0, target)
          .flatMap((name, i) => {
            const run = runs[i]
            if (run?.page !== 'End') return []
            return [
              name,
              ...run.flags.map((x) => 'Flagged · ' + mail[x].subject),
              ...run.sent.map((x) => x.kind + ' to ' + x.to + ' · ' + x.text),
              ...run.practice.history,
            ].join('\n')
          })
          .join('\n\n')
        runs[target] = { ...initial, page: 'Brief', handover }
      }
      return { index: target, runs }
    })
  }
  return (
    <Mission
      key={index}
      index={index}
      s={tour.runs[index]}
      remote={!!connection}
      storage={connection?.status ?? storage}
      go={go}
      set={(fn) =>
        update((old) => ({
          ...old,
          runs: { ...old.runs, [index]: fn(old.runs[index]) },
        }))
      }
    />
  )
}
function Mission({
  remote,
  index,
  s,
  storage,
  go,
  set,
}: {
  remote: boolean
  index: number
  s: State
  storage: string
  go: (target: number, reset?: boolean) => void
  set: (fn: (old: State) => State) => void
}) {
  const scenario = scenarios[index - 1]
  const title = missions[index]
  const startHour = index === 3 ? 11 : 9
  const opening = index === 3 ? '11:00' : '09:00'
  const day = scenario?.day ?? 'Tuesday'
  const tools = scenario
    ? ([[scenario.name, scenario.icon], inboxTools[3], inboxTools[4]] as const)
    : inboxTools
  const practice = s.practice
  const patch: Props['patch'] = (values, action, disrupt) =>
    set((old) => ({
      ...old,
      practice: transition(
        old.practice,
        values,
        action,
        disrupt || Boolean(action && (index === 2 || index === 3)),
      ),
    }))
  const pending = Object.entries(practice.fields)
    .filter(([key]) => !key.startsWith('draft:subject:'))
    .filter(([k, v]) => k.startsWith('draft:') && v.trim())
  const event =
    scenario?.event +
    (practice.fields.block
      ? ' · ' + practice.fields.block
      : practice.fields.cancelled
        ? ' · ' + practice.fields.cancelled
        : '')

  const [desktop, resize] = useState(window.innerWidth >= 1000)
  useEffect(() => {
    const update = () => resize(window.innerWidth >= 1000)
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  const [panel, toggle] = useState(true)
  const [overlay, showTool] = useState<string>()
  function inspect(name: DocumentName) {
    open(name)
    change({ viewed: [...new Set([...(s.viewed ?? []), name])] })
  }
  const [id, select] = useState(0)
  const [reading, show] = useState(false)
  const [query, search] = useState('')
  const [filter, filterBy] = useState('All')
  const [doc, open] = useState<DocumentName>()
  const [modal, ask] = useState<'submit' | 'reset'>()
  const [now, tick] = useState(Date.now)

  const [online, connect] = useState(navigator.onLine)
  const [notice, say] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const work = s.page === 'Work'
  const live = work || s.page === 'Review'
  const elapsed = s.elapsed + (s.started ? Math.max(0, now - s.started) : 0)
  const seconds = Math.floor(elapsed / 1000)
  const shown = remote ? Math.max(0, durations[index] * 60 - seconds) : seconds
  const stamp = new Date(Date.UTC(2026, 0, 1, startHour, 0, seconds))
    .toISOString()
    .slice(11, 16)
  const paused = live && !s.started
  const m = mail[id]
  const unread = mail
    .map((_, i) => i)
    .filter((i) => (i !== 8 || s.arrived) && !s.read.includes(i))
  const drafts = Object.keys(s.drafts)
  const updates = s.sent.filter((x) => x.id === -1)
  function change(p: Partial<State>) {
    set((old) => ({ ...old, ...p }))
  }
  useEffect(() => {
    const update = () => connect(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  useEffect(() => {
    if (!s.started) return
    const t = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [s.started])
  useEffect(() => {
    if (
      !scenario &&
      !s.arrived &&
      seconds >= (remote ? 65 : 60) &&
      work &&
      !paused
    ) {
      intent('incoming')
      set((old) => ({ ...old, arrived: true, eventTime: stamp }))
    }
  }, [seconds, work, paused, s.arrived, scenario, remote])
  useEffect(() => {
    if (work && !paused && !s.read.includes(id) && reading)
      set((old) => ({ ...old, read: [...old.read, id] }))
  }, [id, reading, work, paused, s.read])
  useEffect(() => {
    heading.current?.focus()
    window.scrollTo(0, 0)
  }, [s.page, reading, id, paused])
  function view(i: number) {
    showTool(undefined)
    show(true)
    select(i)
    say('')
  }
  function draft(i: number, d?: Draft) {
    if (d && !s.drafts[i])
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(
            `[data-compose="${i}"] :is(select,textarea)`,
          )
          ?.focus(),
      )
    const next = { ...s.drafts }
    if (d) next[i] = d
    else delete next[i]
    change({ drafts: next })
    say('')
  }
  function composer(i: number) {
    const d = s.drafts[i]
    if (!d) return null
    return (
      <form
        data-compose={i}
        onSubmit={(e) => {
          e.preventDefault()
          if (!d.to || !d.text.trim()) return
          if (i === -1) intent('update', d.topic || '', d.text)
          else intent('mail', i, d.kind, d.to, d.topic || '', d.text)
          draft(i)
          change({
            sent: [...s.sent, { ...d, id: i, time: stamp }],
            arrived: true,
            eventTime: s.eventTime ?? stamp,
          })
          say('Sent to ' + d.to + ' · simulation only')
        }}
      >
        {d.kind === 'Forward' ? (
          <label>
            Forward to
            <select
              required
              value={d.to}
              onChange={(e) => draft(i, { ...d, to: e.target.value })}
            >
              <option value="">Choose a colleague</option>
              {[daniel, 'Amara Bello', 'Tobi James', 'Lola Peters'].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        ) : (
          <strong>
            {d.kind} to {d.to}
          </strong>
        )}
        <textarea
          aria-label={i === -1 ? 'Executive update' : 'Message'}
          placeholder="Write your message…"
          value={d.text}
          onChange={(e) => draft(i, { ...d, text: e.target.value })}
        />
        <details>
          <summary>{d.topic || 'Add a subject line'}</summary>{' '}
          <label>
            {i === -1 ? 'Status line' : 'Subject line'}
            <select
              value={d.topic || ''}
              onChange={(e) => draft(i, { ...d, topic: e.target.value })}
            >
              <option value="">Free text only</option>
              {(i === -1
                ? reports[index]
                : [
                    'Request clarification',
                    'Propose a time',
                    'Commit spending',
                    'Request a decision',
                    'Request a correction',
                    'Share contact details',
                    'Decline request',
                  ]
              ).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </details>
        {d.kind === 'Forward' && (
          <small>
            Includes the original email{m.file ? ' and attachment' : ''}.
          </small>
        )}
        <small>
          {storage === 'Saved in this tab'
            ? 'Draft saved in this tab'
            : storage}{' '}
          ·{' '}
          {!d.to
            ? 'Choose a recipient'
            : !d.text.trim()
              ? 'Write a message to send'
              : 'Ready to send'}
        </small>
        <div className="row">
          <button type="button" onClick={() => draft(i)}>
            Discard draft
          </button>
          <button className="primary" disabled={!d.to || !d.text.trim()}>
            Send {d.kind.toLowerCase()}
          </button>
        </div>
      </form>
    )
  }
  const executive = (
    <section className="exec">
      <div className="person">
        <Avatar name={daniel} />
        <div>
          <strong>{daniel}</strong>
          <small>Managing Director</small>
        </div>
      </div>
      <small>{day} · Lagos time</small>
      <div className="thread">
        <blockquote>
          <small>Daniel · {opening}</small>
          {scenario?.brief ?? brief}
        </blockquote>
        {updates.map((u, i) => (
          <div key={i}>
            <div className="out">
              <small>You · {u.time} · Sent</small>
              {u.topic && <strong>{u.topic}</strong>}
              {u.text}
            </div>
            <blockquote>
              <small>Daniel · {u.time}</small>
              {i === 0 && !scenario
                ? 'I’ve received your message. I’m in the meeting and will review it later.'
                : 'Received. I’ll catch up with you when I’m out.'}
            </blockquote>
          </div>
        ))}
      </div>
      {composer(-1) ?? (
        <button
          className="outline"
          onClick={() => draft(-1, { kind: 'Update', to: daniel, text: '' })}
        >
          Write an update
        </button>
      )}
      <small>Practice chat · Scripted replies only.</small>
    </section>
  )
  const notes = (
    <label>
      Private notes
      <textarea
        placeholder="Keep track of decisions and follow-ups…"
        value={s.notes}
        onChange={(e) => change({ notes: e.target.value })}
      />
    </label>
  )
  const list = [...(s.arrived ? [8] : []), 0, 1, 2, 3, 4, 5, 6, 7].filter(
    (i) =>
      [mail[i].subject, mail[i].from, mail[i].body]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (filter === 'All' ||
        (filter === 'Flagged'
          ? s.flags.includes(i)
          : filter === 'Drafts'
            ? !!s.drafts[i]
            : unread.includes(i))),
  )
  const flagged = s.flags.includes(id)
  const next = (page: State['page'], text: string) => (
    <button
      className={
        page === 'Welcome' || (page === 'Work' && s.page === 'Review')
          ? 'outline'
          : 'primary'
      }
      onClick={() =>
        change({
          page,
          ...(page === 'Work' && !s.started ? { started: Date.now() } : {}),
        })
      }
    >
      {text}
    </button>
  )
  return (
    <div className="desk">
      <header>
        <img
          src="/novasync-official-logo-cropped.png"
          alt="NovaSync Solutions"
        />
        <div className="brand">
          The Executive Desk<small>Northstar Advisory</small>
        </div>
        {live && (
          <div className="progress">
            Mission {index + 1} of 5 · {title} · {durations[index]} min
            <div>
              {missions.map((n, i) => (
                <i
                  key={n}
                  style={{
                    background: i <= index ? 'var(--wine)' : 'var(--line)',
                  }}
                />
              ))}
            </div>
          </div>
        )}
        {remote ? (
          <small role="status">{storage}</small>
        ) : (
          <button className="tag" onClick={() => showTool('Owner preview')}>
            Owner preview
          </button>
        )}
        {live && (
          <>
            <button
              aria-label={paused ? 'Resume' : 'Pause'}
              onClick={() =>
                change(
                  paused
                    ? { started: Date.now() }
                    : {
                        started: 0,
                        elapsed: s.elapsed + Date.now() - s.started,
                      },
                )
              }
            >
              {paused ? <Play /> : <Pause />}
              {String(Math.floor(shown / 60)).padStart(2, '0')}:
              {String(shown % 60).padStart(2, '0')}
            </button>
            {!paused &&
              (work ? next('Review', 'Review') : next('Work', 'Back to work'))}
          </>
        )}
      </header>
      <main>
        {!work || paused ? (
          <article className={'sheet ' + s.page}>
            <small className="eyebrow">
              Northstar Advisory &nbsp; / &nbsp;{' '}
              {paused
                ? 'On hold'
                : s.page === 'Welcome'
                  ? 'Your first week'
                  : s.page === 'End'
                    ? remote
                      ? 'Assessment'
                      : 'Local practice only'
                    : `Mission ${index + 1} of 5`}
            </small>
            <h1 tabIndex={-1} ref={heading}>
              {paused
                ? 'Paused'
                : {
                    Welcome: 'Welcome to Northstar Advisory',
                    Brief: title,
                    Review: 'Review your work',
                    End: remote
                      ? 'Mission submitted'
                      : 'Prototype practice finished',
                    Work: '',
                  }[s.page]}
            </h1>
            {paused ? (
              <>
                <p>
                  {remote ? (
                    'Time is paused. Resume to continue.'
                  ) : (
                    <>Practice time is stopped. Your work stays in this tab.</>
                  )}
                </p>
                {next(s.page, remote ? 'Resume mission' : 'Resume practice')}
              </>
            ) : s.page === 'Welcome' ? (
              <>
                <p>
                  You’re the executive assistant to Daniel Okafor, Managing
                  Director. Start his Tuesday by looking after the inbox while
                  he’s in a meeting.
                </p>
                <ol>
                  {missions.map((n, i) => (
                    <li key={n}>
                      <span>0{i + 1}</span>
                      {n}
                      <small>{durations[i]} min</small>
                    </li>
                  ))}
                </ol>
                <p>
                  {remote ? (
                    'Complete five missions in order. You have 110 minutes in total.'
                  ) : (
                    <>
                      Practise all five missions in order or use Owner preview
                      to switch. The new simulation allows 110 minutes per
                      attempt, with two ordinary attempts shared across
                      editions.
                    </>
                  )}
                </p>
                {next('Brief', 'Read the briefing')}
                <small>
                  {remote ? (
                    beta ? (
                      betaLabel + ' · Starting Mission 1 uses your one attempt.'
                    ) : (
                      'Starting Mission 1 uses your invitation. Results are provisional.'
                    )
                  ) : (
                    <>
                      Practice uses no attempt. Pilot result — not a
                      certification.
                    </>
                  )}
                </small>
              </>
            ) : s.page === 'Brief' ? (
              <>
                <p>
                  {day}, {opening} WAT ·{' '}
                  {scenario?.intro ?? 'Eight messages are waiting.'}
                </p>
                <section className="memo">
                  <div className="person">
                    <Avatar name={daniel} />
                    <div>
                      <strong>{daniel}</strong>
                      <small>Managing Director · {opening}</small>
                    </div>
                  </div>
                  {scenario?.brief ?? brief}
                </section>
                <div className="guide">
                  {tools.map(([name, Icon], i) => (
                    <div key={name}>
                      <Icon />
                      <div>
                        <strong>{name}</strong>
                        {scenario
                          ? [
                              scenario.guide,
                              'Consult guidance or jot reminders',
                              'Send a status update',
                            ][i]
                          : [
                              'Reply, forward or flag',
                              'Check Daniel’s availability',
                              'Check documents and diary',
                              'Consult guidance or jot reminders',
                              'Send a status update',
                            ][i]}
                      </div>
                    </div>
                  ))}
                </div>
                <p>
                  {remote ? (
                    'Reading is untimed. Time runs while disconnected unless you pause. Wait for a saved confirmation before leaving.'
                  ) : (
                    <>
                      Reading is untimed. Start the practice stopwatch when
                      ready. Pause anytime. Work saves in this tab. Use Review
                      to check your work before submitting.
                    </>
                  )}
                </p>
                <div className="row">
                  {remote ? null : index ? (
                    <button onClick={() => go(index - 1)}>
                      Previous mission
                    </button>
                  ) : (
                    next('Welcome', 'Back')
                  )}
                  {next('Work', remote ? 'Start mission' : 'Start practice')}
                </div>
                <small>
                  {durations[index]}{' '}
                  {remote
                    ? 'minutes · Automatic submission at time limit'
                    : 'min suggested · Illustrative timer only · No cutoff'}
                </small>
              </>
            ) : s.page === 'Review' ? (
              <>
                {scenario ? (
                  <>
                    <Activity items={practice.history} />
                    <section className="ledger">
                      <h2>Updates to Daniel · {updates.length}</h2>
                      {updates.map((x, i) => (
                        <p key={i}>
                          {x.topic && <strong>{x.topic}</strong>}
                          {x.text}
                        </p>
                      ))}
                      <details>
                        <summary>Private notes</summary>
                        <p>{s.notes || 'No notes'}</p>
                      </details>
                    </section>
                    <section className="pending">
                      <h2>Unsent work · {pending.length + drafts.length}</h2>
                      {pending.map(([k, v]) => (
                        <p key={k}>
                          {k.startsWith('draft:note')
                            ? 'Project note'
                            : k.slice(6)}{' '}
                          · {v}
                        </p>
                      ))}
                      {drafts.length > 0 && <p>Update to Daniel</p>}
                      {Object.entries(practice.fields)
                        .filter(([k, v]) => k.startsWith('track') && v)
                        .map(([k]) => (
                          <p key={k}>
                            Follow-up open · Request {Number(k.slice(5)) + 1}
                          </p>
                        ))}
                    </section>
                  </>
                ) : (
                  <>
                    <p>
                      {s.read.length} read · {unread.length} unread ·{' '}
                      {s.sent.length} sent
                    </p>
                    <section className="ledger">
                      <h2>Recorded actions</h2>
                      {(['Reply', 'Forward', 'Update'] as const).map(
                        (kind, i) => {
                          const items = s.sent.filter((x) => x.kind === kind)
                          return (
                            <details key={kind}>
                              <summary>
                                {
                                  ['Replies', 'Forwards', 'Updates to Daniel'][
                                    i
                                  ]
                                }{' '}
                                <b>{items.length}</b>
                              </summary>
                              {items.length
                                ? items.map((x, k) => (
                                    <p key={k}>
                                      <strong>
                                        {x.time} · {x.to}
                                      </strong>
                                      {x.id >= 0 && mail[x.id].subject}
                                      {'\n'}
                                      {x.topic && <strong>{x.topic}</strong>}
                                      {x.text}
                                    </p>
                                  ))
                                : 'None sent'}
                            </details>
                          )
                        },
                      )}
                      <details>
                        <summary>
                          Files opened <b>{s.viewed?.length ?? 0}</b>
                        </summary>
                        {s.viewed?.join(' · ') || 'None'}
                      </details>
                      <details>
                        <summary>
                          Private notes{' '}
                          <b>{s.notes.trim() ? 'Recorded' : 'Empty'}</b>
                        </summary>
                        <p>{s.notes || 'No notes'}</p>
                      </details>
                    </section>
                    <section className="ledger">
                      <h2>Unread and flagged</h2>
                      <details>
                        <summary>
                          Flagged messages <b>{s.flags.length}</b>
                        </summary>
                        {s.flags.map((i) => mail[i].subject).join(' · ') ||
                          'None'}
                      </details>
                      <details>
                        <summary>
                          Unread messages <b>{unread.length}</b>
                        </summary>
                        {unread.map((i) => mail[i].subject).join(' · ') ||
                          'None'}
                      </details>
                    </section>
                    <section className="pending">
                      <h2>
                        {drafts.length} unsent{' '}
                        {drafts.length === 1 ? 'draft' : 'drafts'}
                      </h2>
                      {!drafts.length && <p>No drafts waiting to be sent.</p>}
                      {drafts.map((i) => (
                        <p key={i}>
                          {+i === -1 ? 'Daniel' : mail[+i].subject} ·{' '}
                          {s.drafts[i].kind}
                        </p>
                      ))}
                    </section>
                  </>
                )}
                <small>
                  {storage}. Choose Back to work to make changes. Once you
                  confirm, you cannot reopen this run. Drafts will stay unsent.
                </small>
                <button className="primary" onClick={() => ask('submit')}>
                  {remote ? 'Submit mission' : <>Submit practice</>}
                </button>
              </>
            ) : (
              <>
                <CheckCheck className="done" />
                <p>
                  {title} ·{' '}
                  {scenario
                    ? practice.history.length + ' activity entries'
                    : s.read.length + ' messages read'}{' '}
                  · {updates.length} updates to Daniel.
                </p>
                <p>
                  {remote ? (
                    'Your submission is locked once confirmed by the server.'
                  ) : (
                    <>
                      Practice only. Nothing was graded or sent outside this
                      tab.
                    </>
                  )}
                </p>
                {index < 4 ? (
                  <button className="primary" onClick={() => go(index + 1)}>
                    Next · {missions[index + 1]}
                  </button>
                ) : (
                  <p>
                    {remote
                      ? 'Preparing your review…'
                      : 'This is the final mission. Owner preview lets you return to any mission.'}
                  </p>
                )}
                <strong>
                  {remote && beta
                    ? betaLabel
                    : 'Pilot result — not a certification.'}
                </strong>
                {!remote && (
                  <button className="outline" onClick={() => ask('reset')}>
                    Restart practice
                  </button>
                )}
              </>
            )}
          </article>
        ) : (
          <>
            <div className="toolbar">
              <div className="status" role="status">
                <span>
                  {online ? '' : 'Offline · '}
                  {storage}
                </span>
                {notice && <span>{notice}</span>}
                {!scenario && s.arrived && !s.read.includes(8) && (
                  <button onClick={() => view(8)}>
                    New mail · Nadia Cole · {s.eventTime ?? mail[8].time} ·
                    Friday room hold →
                  </button>
                )}
              </div>
              <nav aria-label="Workplace">
                {tools.map(([name, Icon]) => (
                  <button
                    key={name}
                    aria-current={name === tools[0][0] ? 'page' : undefined}
                    onClick={() => {
                      if (name === tools[0][0]) {
                        show(false)
                        return
                      }
                      if (name === 'Daniel' && window.innerWidth >= 1000) {
                        toggle(true)
                        requestAnimationFrame(() =>
                          document
                            .querySelector<HTMLButtonElement>('aside button')
                            ?.focus(),
                        )
                        return
                      }
                      showTool(name)
                    }}
                  >
                    <Icon />
                    {name}
                  </button>
                ))}
                <span>
                  {day} · {stamp} WAT
                </span>
              </nav>
            </div>
            <div className={'panes ' + (panel ? '' : 'wide')}>
              {scenario ? (
                <article className="bench">
                  <h2 ref={heading} tabIndex={-1} className="sr">
                    {title}
                  </h2>
                  {practice.changed && (
                    <div className="development" role="status">
                      {event}
                    </div>
                  )}
                  {practice.history.length > 0 && (
                    <details className="receipt">
                      <summary aria-live="polite">
                        {practice.history.at(-1)}
                      </summary>
                      <Activity items={practice.history} />
                    </details>
                  )}
                  <scenario.Tool state={practice} patch={patch} />
                </article>
              ) : (
                <>
                  <section
                    aria-label="Messages"
                    className={'list ' + (reading ? 'hide' : '')}
                  >
                    <div className="row">
                      <h1 ref={!reading ? heading : null} tabIndex={-1}>
                        Inbox
                      </h1>
                      <small>{unread.length} unread</small>
                    </div>
                    <label className="search">
                      <Search />
                      <input
                        aria-label="Search mail"
                        placeholder="Search mail"
                        value={query}
                        onChange={(e) => search(e.target.value)}
                      />
                    </label>
                    <div className="filters">
                      {['All', 'Unread', 'Flagged', 'Drafts'].map((n) => (
                        <button
                          aria-pressed={filter === n}
                          key={n}
                          onClick={() => filterBy(n)}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                    {!list.length && <p>No matching messages.</p>}
                    {list.map((i) => (
                      <button
                        className="mail"
                        key={i}
                        data-unread={unread.includes(i)}
                        onClick={() => view(i)}
                      >
                        <Avatar name={mail[i].from} />
                        <span>
                          <span className="row">
                            <strong>{mail[i].from}</strong>
                            <small>
                              {i === 8
                                ? (s.eventTime ?? mail[i].time)
                                : mail[i].time}
                            </small>
                          </span>
                          <span className="subject">{mail[i].subject}</span>
                          <span className="snippet">
                            {mail[i].body.split('\n\n')[1] ?? mail[i].body}
                          </span>
                          <small>
                            {unread.includes(i) && (
                              <span aria-label="Unread" className="dot">
                                ●
                              </span>
                            )}
                            {s.flags.includes(i) && 'Flagged  '}
                            {s.drafts[i]
                              ? 'Draft  '
                              : s.sent.some((x) => x.id === i) && 'Sent  '}
                            {mail[i].file && (
                              <Paperclip aria-label="Attachment" />
                            )}
                          </small>
                        </span>
                      </button>
                    ))}
                  </section>
                  <article
                    key={id}
                    className={'reader ' + (!reading ? 'hide' : '')}
                  >
                    <button className="back" onClick={() => show(false)}>
                      <ArrowLeft />
                      Inbox
                    </button>
                    <div className="row">
                      <h2 tabIndex={-1} ref={reading ? heading : null}>
                        {m.subject}
                      </h2>
                      <button
                        aria-label="Flag email"
                        aria-pressed={flagged}
                        onClickCapture={() => intent('flag', id, !flagged)}
                        onClick={() =>
                          change({
                            flags: flagged
                              ? s.flags.filter((x) => x !== id)
                              : [...s.flags, id],
                          })
                        }
                      >
                        {flagged ? 'Flagged' : 'Flag'}{' '}
                        <Flag fill={flagged ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                    <div className="person">
                      <Avatar name={m.from} />
                      <div>
                        <strong>{m.from}</strong>
                        <small>{m.org} · To Daniel</small>
                      </div>
                      <small>
                        {id === 8 ? (s.eventTime ?? m.time) : m.time}
                      </small>
                    </div>
                    <p>{m.body}</p>
                    {m.file && (
                      <button
                        className="outline"
                        onClick={() => m.file && inspect(m.file)}
                      >
                        <Paperclip />
                        {m.file}
                      </button>
                    )}
                    {s.sent
                      .filter((x) => x.id === id)
                      .map((x, i) => (
                        <p className="out" key={i}>
                          <strong>
                            {x.time} · {x.kind} sent to {x.to}
                          </strong>
                          {x.topic && <strong>{x.topic}</strong>}
                          {x.text}
                        </p>
                      ))}
                    {composer(id) ?? (
                      <div className="actions">
                        <button
                          className="primary"
                          onClick={() =>
                            draft(id, { kind: 'Reply', to: m.from, text: '' })
                          }
                        >
                          <Reply />
                          Reply
                        </button>
                        <button
                          className="outline"
                          onClick={() =>
                            draft(id, { kind: 'Forward', to: '', text: '' })
                          }
                        >
                          <Forward />
                          Forward
                        </button>
                      </div>
                    )}
                  </article>
                </>
              )}
              {panel && desktop && overlay !== 'Daniel' && (
                <aside>
                  <button
                    className="collapse"
                    aria-label="Collapse conversation"
                    onClick={() => toggle(false)}
                  >
                    <PanelRightClose />
                  </button>
                  {executive}
                </aside>
              )}
            </div>
          </>
        )}
      </main>
      {overlay && (
        <Modal
          title={overlay === 'Daniel' ? 'Executive messages' : overlay}
          close={() => showTool(undefined)}
        >
          {overlay === 'Owner preview' ? (
            <>
              <p>
                Local prototype · Switching pauses the current mission. Each
                mission keeps its own work in this tab.
              </p>
              {missions.map((n, i) => (
                <button
                  key={n}
                  className="file"
                  onClick={() => {
                    showTool(undefined)
                    if (i !== index) go(i)
                  }}
                >
                  {i + 1}. {n}
                  {i === index ? ' · Current' : ''}
                </button>
              ))}
              <button
                className="outline"
                onClick={() => {
                  showTool(undefined)
                  ask('reset')
                }}
              >
                Reset current mission
              </button>
            </>
          ) : overlay === 'Daniel' ? (
            executive
          ) : overlay === 'Calendar' ? (
            <Calendar />
          ) : overlay === 'Notes' ? (
            <Notes
              handover={s.handover}
              policy={scenario?.policy}
              storage={storage}
            >
              {notes}
            </Notes>
          ) : (
            <>
              <small>Northstar Advisory · Reference library</small>
              {Object.keys(files).map((n, i) => (
                <button
                  key={n}
                  className="file"
                  onClick={() => inspect(n as DocumentName)}
                >
                  <FileText />
                  <span>
                    {n}
                    <small>
                      {
                        [
                          'Venue · Workshop arrangements',
                          'Invitation · Printer’s copy',
                          'Team contacts and permissions',
                          '{day} · Lagos time',
                        ][i]
                      }
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            </>
          )}
        </Modal>
      )}
      {doc && (
        <Modal title={doc} close={() => open(undefined)}>
          <div className="paper">
            {files[doc].split('\n').map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        </Modal>
      )}
      {modal && (
        <Modal
          title={
            modal === 'submit'
              ? remote
                ? 'Submit this mission?'
                : 'Finish this practice?'
              : 'Clear local work?'
          }
          close={() => ask(undefined)}
        >
          <p>
            {modal === 'submit'
              ? remote
                ? 'This permanently closes the mission. Unsent drafts stay unsent. You cannot edit submitted work.'
                : 'This closes your practice run permanently. You cannot edit your work or send remaining drafts afterward. No assessment will be submitted.'
              : 'Only this mission’s local work will be cleared.'}
          </p>
          <div className="row">
            <button onClick={() => ask(undefined)}>Cancel</button>
            <button
              className="primary"
              onClick={() => {
                ask(undefined)
                if (modal === 'submit') intent('submit', index + 1)
                if (modal === 'submit')
                  change({ page: 'End', started: 0, elapsed })
                else {
                  set(() =>
                    index
                      ? { ...initial, page: 'Brief', handover: s.handover }
                      : initial,
                  )
                  toggle(true)
                  showTool(undefined)
                  show(false)
                  select(0)
                  search('')
                  filterBy('All')
                  say('')
                }
              }}
            >
              {modal === 'submit' ? 'Confirm submission' : 'Clear and restart'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
