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
} from 'lucide-react'
import { brief, daniel, files, mail, missions, type DocumentName } from './mail'

const tools = [
  ['Inbox', Inbox],
  ['Files', Files],
  ['Notes', NotebookPen],
  ['Daniel', MessageCircle],
] as const
type Tool = (typeof tools)[number][0]
type Draft = { kind: 'Reply' | 'Forward' | 'Update'; to: string; text: string }
type State = {
  page: 'Welcome' | 'Brief' | 'Work' | 'Review' | 'End'
  read: number[]
  flags: number[]
  drafts: Record<string, Draft>
  sent: (Draft & { id: number })[]
  notes: string
  started: number
  elapsed: number
  arrived: boolean
}
const key = 'northstar-demo-1'
const initial: State = {
  page: 'Welcome',
  read: [],
  flags: [],
  drafts: {},
  sent: [],
  notes: '',
  started: 0,
  elapsed: 0,
  arrived: false,
}
function restore(): State {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null') ?? initial
  } catch {
    return initial
  }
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
export function Desk() {
  const [s, set] = useState(restore)
  const [tool, choose] = useState<Tool>('Inbox')
  const [id, select] = useState(0)
  const [reading, show] = useState(false)
  const [query, search] = useState('')
  const [filter, filterBy] = useState('All')
  const [doc, open] = useState<DocumentName>()
  const [modal, ask] = useState<'submit' | 'reset'>()
  const [now, tick] = useState(Date.now)
  const [storage, save] = useState('Saved in this tab')
  const [online, connect] = useState(navigator.onLine)
  const [notice, say] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const work = s.page === 'Work'
  const live = work || s.page === 'Review'
  const elapsed = s.elapsed + (s.started ? Math.max(0, now - s.started) : 0)
  const seconds = Math.floor(elapsed / 1000)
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
    try {
      sessionStorage.setItem(key, JSON.stringify(s))
      save('Saved in this tab')
    } catch {
      save('Storage unavailable · changes may be lost')
    }
  }, [s])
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
    if (!s.arrived && seconds >= 60 && work && !paused)
      set((old) => ({ ...old, arrived: true }))
  }, [seconds, work, paused, s.arrived])
  useEffect(() => {
    if (
      work &&
      tool === 'Inbox' &&
      !paused &&
      !s.read.includes(id) &&
      (reading || window.innerWidth >= 761)
    )
      set((old) => ({ ...old, read: [...old.read, id] }))
  }, [id, reading, work, tool, paused, s.read])
  useEffect(() => {
    heading.current?.focus()
    window.scrollTo(0, 0)
  }, [s.page, tool, reading, id, paused])
  function view(i: number) {
    choose('Inbox')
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
          draft(i)
          change({ sent: [...s.sent, { ...d, id: i }], arrived: true })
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
          aria-label="Message"
          placeholder="Write your message…"
          value={d.text}
          onChange={(e) => draft(i, { ...d, text: e.target.value })}
        />
        {d.kind === 'Forward' && (
          <small>
            Includes the original email{m.file ? ' and attachment' : ''}.
          </small>
        )}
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
      <blockquote>{brief}</blockquote>
      {updates.map((u, i) => (
        <p className="out" key={i}>
          <strong>You · sent</strong>
          {u.text}
        </p>
      ))}
      {composer(-1) ?? (
        <button
          className="outline"
          onClick={() => draft(-1, { kind: 'Update', to: daniel, text: '' })}
        >
          Write an update
        </button>
      )}
      <small>Simulated messages only. No live chat.</small>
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
            Mission 1 of 5 · The Busy Inbox
            <div>
              {missions.map((n) => (
                <i key={n} />
              ))}
            </div>
          </div>
        )}
        <span className="tag">Prototype</span>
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
              {String(Math.floor(seconds / 60)).padStart(2, '0')}:
              {String(seconds % 60).padStart(2, '0')}
            </button>
            {!paused &&
              (work ? next('Review', 'Review') : next('Work', 'Back to work'))}
          </>
        )}
      </header>
      <main>
        {!work || paused ? (
          <article className="sheet">
            <small>
              Northstar Advisory / {live ? 'Mission 1' : 'The Executive Desk'} ·
              Local prototype
            </small>
            <h1 tabIndex={-1} ref={heading}>
              {paused
                ? 'Paused'
                : {
                    Welcome: 'Welcome to Northstar Advisory',
                    Brief: 'The Busy Inbox',
                    Review: 'Review your work',
                    End: 'Practice submitted',
                    Work: '',
                  }[s.page]}
            </h1>
            {paused ? (
              <>
                <p>Practice time is stopped. Your work stays in this tab.</p>
                {next(s.page, 'Resume practice')}
              </>
            ) : s.page === 'Welcome' ? (
              <>
                <p>
                  You’re assisting Daniel Okafor, Managing Director. His week
                  unfolds across five missions. Today you’ll practise the first.
                </p>
                <ol>
                  {missions.map((n, i) => (
                    <li key={n}>
                      {n}
                      {i === 0 ? ' · Available here' : ''}
                    </li>
                  ))}
                </ol>
                <p>
                  Each V3 attempt allows 135 minutes across five missions.
                  Ordinary candidates have two attempts across editions. Here,
                  time is for practice only. Submitting ends the demo without
                  using an attempt.
                </p>
                <p>Pilot result — not a certification.</p>
                {next('Brief', 'Read the briefing')}
              </>
            ) : s.page === 'Brief' ? (
              <>
                <p>
                  Tuesday, 9 am · Daniel is in a meeting. Eight emails are
                  waiting.
                </p>
                <blockquote>
                  {brief}
                  <strong>Daniel Okafor</strong>
                </blockquote>
                <p>
                  Use Inbox to reply, forward or flag. Check Files for reference
                  material, keep private Notes and use Daniel to send your
                  update. Watch for new mail. Select Review when you’re ready.
                </p>
                <p>
                  This briefing is untimed. Starting opens a practice stopwatch
                  with no cutoff. Only fictional work is saved in this tab.
                </p>
                <div className="row">
                  {next('Welcome', 'Back')}
                  {next('Work', 'Start practice')}
                </div>
              </>
            ) : s.page === 'Review' ? (
              <>
                <p>
                  {s.read.length} opened · {s.flags.length} flagged ·{' '}
                  {s.sent.length} sent · {unread.length} unread
                </p>
                {drafts.length > 0 && (
                  <p role="alert">
                    {drafts.length} unsent draft(s) will stay unsent.
                  </p>
                )}
                {s.sent.length === 0 && <p>No messages sent.</p>}
                {s.sent.map((x, i) => (
                  <details key={i}>
                    <summary>
                      {x.kind} to {x.to}{' '}
                      {x.id >= 0 && '· ' + mail[x.id].subject}
                    </summary>
                    <p>{x.text}</p>
                  </details>
                ))}
                {s.flags.map((i) => (
                  <p key={i}>Flagged · {mail[i].subject}</p>
                ))}
                <p>
                  {storage}. Return to work to edit notes or drafts. Submission
                  locks this practice run.
                </p>
                <button className="primary" onClick={() => ask('submit')}>
                  Submit practice
                </button>
              </>
            ) : (
              <>
                <p>
                  Your local recap includes {s.sent.length} simulated messages,
                  including {updates.length} executive updates. No assessment
                  was recorded or graded.
                </p>
                <p>
                  Next in the full workplace: Everyone Is Busy. This prototype
                  ends here.
                </p>
                <strong>Pilot result — not a certification.</strong>
                <button className="outline" onClick={() => ask('reset')}>
                  Restart practice
                </button>
              </>
            )}
          </article>
        ) : (
          <>
            <div className="status" role="status">
              <span>
                {online ? '' : 'Offline · '}
                {storage}
              </span>
              {notice && <span>{notice}</span>}
              {s.arrived && !s.read.includes(8) && (
                <button onClick={() => view(8)}>
                  New mail · Friday room hold →
                </button>
              )}
            </div>
            <div className="panes">
              <nav aria-label="Workplace">
                {tools.map(([name, Icon]) => (
                  <button
                    key={name}
                    aria-current={tool === name ? 'page' : undefined}
                    onClick={() => {
                      choose(name)
                      show(false)
                      say('')
                    }}
                  >
                    <Icon />
                    {name}
                  </button>
                ))}
              </nav>
              {tool === 'Inbox' ? (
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
                        aria-current={i === id ? 'true' : undefined}
                        onClick={() => view(i)}
                      >
                        <Avatar name={mail[i].from} />
                        <span>
                          <span className="row">
                            <strong>{mail[i].from}</strong>
                            <small>{mail[i].time}</small>
                          </span>
                          {mail[i].subject}
                          <small>
                            {unread.includes(i) && '● Unread  '}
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
                        onClick={() =>
                          change({
                            flags: flagged
                              ? s.flags.filter((x) => x !== id)
                              : [...s.flags, id],
                          })
                        }
                      >
                        <Flag fill={flagged ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                    <div className="person">
                      <Avatar name={m.from} />
                      <div>
                        <strong>{m.from}</strong>
                        <small>{m.org} · To Daniel</small>
                      </div>
                      <small>{m.time}</small>
                    </div>
                    <p>{m.body}</p>
                    {m.file && (
                      <button className="outline" onClick={() => open(m.file)}>
                        <Paperclip />
                        {m.file}
                      </button>
                    )}
                    {s.sent
                      .filter((x) => x.id === id)
                      .map((x, i) => (
                        <p className="out" key={i}>
                          <strong>
                            {x.kind} sent to {x.to}
                          </strong>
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
              ) : (
                <article className="reader">
                  <h1 ref={heading} tabIndex={-1}>
                    {tool}
                  </h1>
                  {tool === 'Daniel'
                    ? executive
                    : tool === 'Notes'
                      ? notes
                      : Object.keys(files).map((n) => (
                          <button
                            className="outline"
                            key={n}
                            onClick={() => open(n as DocumentName)}
                          >
                            {n}
                          </button>
                        ))}
                </article>
              )}
              {tool === 'Inbox' && (
                <aside>
                  <h2>Executive desk</h2>
                  {executive}
                  {notes}
                </aside>
              )}
            </div>
          </>
        )}
      </main>
      {doc && (
        <Modal title={doc} close={() => open(undefined)}>
          <p>{files[doc]}</p>
        </Modal>
      )}
      {modal && (
        <Modal
          title={
            modal === 'submit' ? 'Finish this practice?' : 'Clear local work?'
          }
          close={() => ask(undefined)}
        >
          <p>
            {modal === 'submit'
              ? 'Only this simulation will end. Unsent drafts won’t be sent.'
              : 'Your local messages and notes will be cleared.'}
          </p>
          <div className="row">
            <button onClick={() => ask(undefined)}>Cancel</button>
            <button
              className="primary"
              onClick={() => {
                ask(undefined)
                if (modal === 'submit')
                  change({ page: 'End', started: 0, elapsed })
                else {
                  set(initial)
                  choose('Inbox')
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
