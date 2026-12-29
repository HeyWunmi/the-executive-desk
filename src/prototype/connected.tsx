import { beta, betaLabel } from '../lib/beta'
import { createRoot } from 'react-dom/client'
import { supabase } from '../lib/supabase'
import { Desk, type Tour } from './Desk'
import { durations } from './scenarios'
import './desk.css'

type View = {
  phase: 'ready' | 'active' | 'paused' | 'finished'
  mission: number
  revision: number
  draft?: Tour
  seconds: number
  results?: {
    score: number
    mission: number
    safety: boolean
    feedback?: string[]
    strengths?: string[]
    improvements?: string[]
  }[]
}
const root = createRoot(document.getElementById('root')!)
const login = () => location.replace('/login?next=/workspace/northstar')
class SessionNotice extends Error {}
function stop(reason?: unknown) {
  root.render(
    <main role="alert">
      <h1>Assessment unavailable</h1>
      <p>
        {reason instanceof SessionNotice
          ? reason.message
          : 'We could not restore your session. Close other assessment tabs and reload your saved work.'}
      </p>
      <a href="/workspace">Back to dashboard</a>{' '}
      <button onClick={() => location.reload()}>Reload saved work</button>
    </main>,
  )
}
async function connect() {
  if (
    !supabase ||
    (!beta && import.meta.env.VITE_NORTHSTAR !== 'staging') ||
    import.meta.env.VITE_SUPABASE_URL !==
      'https://rmrxjlmwjtlxaqvdsdjb.supabase.co'
  )
    return stop()
  const client = supabase
  const actor = (await client.auth.getSession()).data.session?.user.id
  if (!actor) return login()
  client.auth.onAuthStateChange((_, s) => {
    if (s?.user.id !== actor) login()
  })
  let dirty = 0
  window.onbeforeunload = (e) => {
    if (dirty) {
      e.preventDefault()
      e.returnValue = true
    }
  }
  async function send(body: object): Promise<View> {
    const request = crypto.randomUUID()
    for (;;) {
      const session = (await client.auth.getSession()).data.session
      if (!session || session.user.id !== actor) throw Error()
      const r = await fetch('/api/northstar', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + session.access_token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...body, request }),
        signal: AbortSignal.timeout(15000),
      }).catch(() => null)
      if (r?.status === 429) {
        render('Saving paused by request limit. Keep this tab open.')
        await new Promise((r) => setTimeout(r, 60000))
        continue
      }
      if (!r || r.status >= 500) {
        render('Connection interrupted · retrying. Keep this tab open.')
        await new Promise((r) => setTimeout(r, 2000))
        continue
      }
      if (r.status === 423)
        throw new SessionNotice(
          'The beta is closed. You can sign in, but assessments are unavailable until it opens.',
        )
      if (r.status === 401) {
        await client.auth.signOut({ scope: 'local' })
        login()
        throw new SessionNotice('Please sign in again.')
      }
      if (r.status === 403)
        throw new SessionNotice(
          'Check your email for a confirmation link before signing in again.',
        )
      if (!r.ok) throw Error()
      return r.json()
    }
  }
  let initial: Tour | undefined, last: Tour | undefined
  let loaded = false,
    failed = false
  function render(status: string) {
    if (!loaded && !failed)
      root.render(
        <main role="status">
          {status} <a href="/workspace">Dashboard</a>
        </main>,
      )
    if (loaded && !failed)
      root.render(<Desk connection={{ initial, sync, status }} />)
  }
  let view = await send({ op: 'load' })
  if (view.results) {
    const rows = view.results
    root.render(
      <main className="desk">
        <article className="sheet">
          {beta && <strong>{betaLabel}</strong>}
          <h1>
            Provisional review · {rows.reduce((n, x) => n + x.score, 0) / 5}%
          </h1>
          <p>
            Human review required. This is not a certification or a pass
            decision.
          </p>
          {rows.some((x) => x.safety) && (
            <strong>Safety review required</strong>
          )}
          {rows.map((r) => (
            <section key={r.mission}>
              <h2>
                Mission {r.mission} · {r.score}%
              </h2>
              {r.strengths && (
                <>
                  <h3>Strengths</h3>
                  {r.strengths.length ? (
                    r.strengths.map((f) => <p key={f}>{f}</p>)
                  ) : (
                    <p>
                      There was not enough evidence to identify a strength for
                      this mission.
                    </p>
                  )}
                </>
              )}
              {r.improvements && (
                <>
                  <h3>Areas for improvement</h3>
                  {r.improvements.length ? (
                    r.improvements.map((f) => <p key={f}>{f}</p>)
                  ) : (
                    <p>No additional practice points were recorded.</p>
                  )}
                </>
              )}
              {r.feedback?.map((f, i) => (
                <p key={i}>{f}</p>
              ))}
            </section>
          ))}
          <a href="/workspace">Dashboard</a>
        </article>
      </main>,
    )
    return
  }
  initial = view.draft
  if (initial) {
    const i = initial.index,
      s = initial.runs[i]
    if (view.phase === 'ready') {
      s.page = 'End'
      s.started = 0
    } else {
      s.started = view.phase === 'paused' ? 0 : Date.now()
      s.elapsed = (durations[i] * 60 - view.seconds) * 1000
    }
  }
  last = initial
  const pending: { type: string }[] = []
  window.addEventListener('northstar-command', (e) =>
    pending.push((e as CustomEvent).detail),
  )
  let chain = Promise.resolve()
  let timer = 0
  let latestDraft: Tour | undefined
  function clock() {
    clearTimeout(timer)
    if (view.phase === 'active')
      timer = window.setTimeout(
        () => {
          chain.then(() => location.reload())
        },
        view.seconds * 1000 + 200,
      )
  }
  function sync(tour: Tour) {
    if (last === tour || failed) return
    const previous = last?.runs[tour.index]
    last = tour
    const s = tour.runs[tour.index]
    if (s.page === 'Welcome' || s.page === 'Brief') return
    const op =
      s.page === 'End'
        ? 'submit'
        : !s.started
          ? 'pause'
          : !previous?.started
            ? 'start'
            : 'save'
    const commands = pending.splice(0).filter((c) => c.type !== 'submit')
    const typing = op === 'save' && !commands.length
    latestDraft = typing ? tour : undefined
    dirty++
    render('Saving…')
    chain = chain
      .then(async () => {
        if (failed) return
        if (typing) {
          if (latestDraft !== tour) {
            dirty--
            return
          }
          await new Promise((r) => setTimeout(r, 80))
          if (latestDraft !== tour) {
            dirty--
            return
          }
        }
        const revision = view.revision
        const next = await send({
          op,
          revision,
          mission: tour.index + 1,
          draft: tour,
          commands,
        })
        dirty--
        if (
          next.revision !== revision + 1 ||
          next.phase !==
            (op === 'submit'
              ? tour.index === 4
                ? 'finished'
                : 'ready'
              : op === 'pause'
                ? 'paused'
                : 'active')
        ) {
          failed = true
          dirty = 0
          location.reload()
          return
        }
        view = next
        clock()
        if (next.results) {
          location.reload()
          return
        }
        if (!dirty) render('Saved on server')
      })
      .catch((error) => {
        dirty = 0
        failed = true
        clearTimeout(timer)
        stop(error)
      })
  }
  loaded = true
  clock()
  render('Connected')
}
root.render(<p role="status">Restoring your assessment…</p>)
void connect().catch(stop)
