import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { transport, messages } from './api'
import type { V3Transport, V3Session, CommandRequest, Draft } from './api'
const actionNotices: Record<string, string> = {
  save_travel_plan: 'Itinerary proposal saved. This is not a reservation.',
  request_travel_approval:
    'Travel decision received. Review approval status and any new alert.',
  reserve_travel:
    'Fictional reservation confirmed. No real booking or payment was made.',
  cancel_travel:
    'Fictional reservation cancelled. Retained costs are included in future estimates.',
  travel_update: 'Travel update sent to Daniel in the simulation.',
  share_document: 'Approved attachment sent in the simulation.',
  relay_expense: 'Recorded approval relayed to finance. No payment was made.',
  save_task_note: 'Investigation note saved with its source or assumption.',
  flag_risk: 'Project risk saved.',
  task_followup: 'Owner follow-up saved.',
  move_project_review: 'Authorized project review move saved.',
  verify_recipient: 'Trusted directory lookup recorded.',
}
const empty: Draft = {
  draft_id: 'compose',
  recipient: '',
  subject: '',
  body: '',
  intent: 'factual_update',
  source: '',
}
function stored<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
function put(key: string, value: unknown) {
  try {
    if (value === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* The server remains authoritative. */
  }
}
async function bounded<T>(work: Promise<T>) {
  let timer: ReturnType<typeof setTimeout>
  try {
    return await Promise.race([
      work,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(
                'The request is taking longer than expected. Retry the same action to check whether it was saved.',
              ),
            ),
          12000,
        )
      }),
    ])
  } finally {
    clearTimeout(timer!)
  }
}
interface Context {
  data: V3Session | null
  loading: boolean
  busy: boolean
  owns: boolean
  error: string
  notice: string
  legacy: boolean
  pending: boolean
  draft: Draft
  setDraft: (d: Draft) => void
  run: (kind: string, payload?: Record<string, unknown>) => Promise<boolean>
  start: () => Promise<void>
  retry: () => Promise<void>
}
const SessionContext = createContext<Context | null>(null)
export function SessionProvider({
  children,
  api = transport,
  identity,
}: {
  children: ReactNode
  api?: V3Transport
  identity?: string
}) {
  const auth = useAuth()
  const user = identity ?? auth.session?.user.id ?? 'unconfigured'
  const key = `v3-workplace:${user}`
  const [data, setData] = useState<V3Session | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [legacy, setLegacy] = useState(false),
    [owns, setOwns] = useState(!navigator.locks),
    [pending, setPending] = useState(false)
  const [draft, setDraftState] = useState<Draft>(() =>
    stored(`${key}:draft`, empty),
  )
  const current = useRef<V3Session | null>(null),
    flight = useRef(false),
    owned = useRef(!navigator.locks),
    pendingRequest = useRef<CommandRequest | null>(
      stored(`${key}:pending`, null),
    ),
    draftRef = useRef(draft),
    saved = useRef(''),
    mounted = useRef(true)
  const accept = useCallback(
    (next: V3Session) => {
      if (!mounted.current) return
      current.current = next
      setData(next)
      put(`${key}:token`, next.token)
      const server = next.tools?.drafts.compose
      if (server) saved.current = JSON.stringify(server)
    },
    [key],
  )
  const setDraft = useCallback(
    (next: Draft) => {
      draftRef.current = next
      setDraftState(next)
      put(`${key}:draft`, next)
    },
    [key],
  )
  const send = useCallback(
    async (request: CommandRequest) => {
      if (flight.current || !owned.current) return false
      flight.current = true
      setBusy(true)
      setError('')
      pendingRequest.current = request
      put(`${key}:pending`, request)
      setPending(true)
      try {
        const r = await bounded(api.command(request))
        pendingRequest.current = null
        put(`${key}:pending`, null)
        setPending(false)
        if (r.session) accept(r.session)
        if (!r.ok) {
          setError(
            messages[r.error ?? ''] ??
              'This action was not saved. Check the details and try again.',
          )
          if (r.error === 'stale_revision') {
            accept(
              await bounded(
                api.load(request.p_attempt, current.current?.token ?? null),
              ),
            )
          }
          return false
        }
        if (request.p_kind === 'save_draft')
          saved.current = JSON.stringify(request.p_payload)
        if (
          request.p_kind === 'send_message' &&
          JSON.stringify(draftRef.current) === JSON.stringify(request.p_payload)
        )
          setDraft({ ...empty })
        setNotice(
          actionNotices[request.p_kind] ??
            (request.p_kind === 'send_message'
              ? 'Message sent in the simulation.'
              : request.p_kind === 'submit'
                ? 'Mission submitted.'
                : request.p_kind === 'pause'
                  ? 'Paused. Saved work is safe.'
                  : request.p_kind === 'heartbeat'
                    ? ''
                    : 'Saved.'),
        )
        return true
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : 'Connection interrupted. Retry to check the saved result.',
        )
        return false
      } finally {
        flight.current = false
        setBusy(false)
      }
    },
    [accept, api, key, setDraft],
  )
  const run = useCallback(
    async (kind: string, payload: Record<string, unknown> = {}) => {
      let s = current.current
      if (!s || pendingRequest.current || flight.current || !owned.current)
        return false
      if (
        kind === 'submit' &&
        s.mission !== 5 &&
        draftRef.current.body &&
        JSON.stringify(draftRef.current) !== saved.current
      ) {
        if (!draftRef.current.recipient || !draftRef.current.subject) {
          setError(
            'Finish the recipient and subject of your draft before submitting, so it can be saved.',
          )
          return false
        }
        if (
          !(await send({
            p_attempt: s.attempt_id,
            p_command_id: crypto.randomUUID(),
            p_revision: s.revision,
            p_kind: 'save_draft',
            p_payload: { ...draftRef.current },
            p_token: s.token,
          }))
        )
          return false
        s = current.current!
      }
      return send({
        p_attempt: s.attempt_id,
        p_command_id: crypto.randomUUID(),
        p_revision: s.revision,
        p_kind: kind,
        p_payload: payload,
        p_token: s.token,
      })
    },
    [send],
  )
  const retry = useCallback(async () => {
    const r = pendingRequest.current
    if (r) {
      await send(r)
      if (!pendingRequest.current && current.current) {
        try {
          accept(await bounded(api.load(r.p_attempt, current.current.token)))
        } catch {
          setError(
            'Could not refresh the latest state. Your action receipt is retained.',
          )
        }
      }
    }
  }, [accept, api, send])
  const start = useCallback(async () => {
    if (flight.current || !owned.current) return
    flight.current = true
    setBusy(true)
    setError('')
    try {
      const s = await bounded(api.start())
      if (s.runtime !== 'v3-foundation-1') {
        setLegacy(true)
        return
      }
      accept(s)
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'The V3 pilot is not configured.',
      )
    } finally {
      flight.current = false
      setBusy(false)
    }
  }, [accept, api])
  useEffect(() => {
    mounted.current = true
    let release = () => {}
    const controller = new AbortController()
    const init = async () => {
      try {
        const runtime = await api.runtime()
        if (runtime && runtime.runtime !== 'v3-foundation-1') {
          setLegacy(true)
          return
        }
        if (runtime) {
          const token = navigator.locks
            ? stored<string | null>(`${key}:token`, null)
            : null
          const s = await bounded(api.load(runtime.attempt_id, token))
          accept(s)
          if (!stored(`${key}:draft`, null) && s.tools?.drafts.compose)
            setDraft(s.tools.drafts.compose)
        }
        setPending(Boolean(pendingRequest.current))
      } catch {
        setError(
          'Could not load the workplace. Refresh to retry; local unsaved text is retained.',
        )
      } finally {
        setLoading(false)
      }
    }
    const waiting = setTimeout(() => {
      if (!owned.current) {
        setLoading(false)
        setError(
          'Another tab is using this workplace. Close it to continue here.',
        )
      }
    }, 1000)
    if (navigator.locks) {
      void navigator.locks
        .request(
          `executive-v3:${user}`,
          { signal: controller.signal },
          async (lock) => {
            if (!lock) {
              setLoading(false)
              setError(
                'Another tab is using this workplace. Close it, then refresh here.',
              )
              return
            }
            if (controller.signal.aborted) return
            owned.current = true
            setOwns(true)
            setError('')
            await init()
            if (controller.signal.aborted) return
            await new Promise<void>((r) => {
              release = r
            })
          },
        )
        .catch(() => {})
    } else {
      owned.current = true
      setOwns(true)
      void init()
    }
    return () => {
      clearTimeout(waiting)
      mounted.current = false
      owned.current = false
      controller.abort()
      release()
    }
  }, [accept, api, key, setDraft, user])
  useEffect(() => {
    if (
      !data?.token ||
      data.mission === 5 ||
      data.mission_closed ||
      busy ||
      pending ||
      !owns ||
      JSON.stringify(draft) === saved.current ||
      !draft.recipient ||
      !draft.subject
    )
      return
    const timer = setTimeout(() => {
      void run('save_draft', { ...draft })
    }, 1000)
    return () => clearTimeout(timer)
  }, [busy, data, draft, owns, pending, run])
  useEffect(() => {
    const timer = setInterval(() => {
      if (
        current.current?.token &&
        !current.current.mission_closed &&
        !flight.current &&
        !pendingRequest.current
      )
        void run('heartbeat')
    }, 20000)
    const guard = (e: BeforeUnloadEvent) => {
      if (
        pendingRequest.current ||
        (draftRef.current.body &&
          JSON.stringify(draftRef.current) !== saved.current)
      ) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', guard)
    return () => {
      clearInterval(timer)
      window.removeEventListener('beforeunload', guard)
    }
  }, [run])
  return (
    <SessionContext.Provider
      value={{
        data,
        loading,
        busy,
        owns,
        error,
        notice,
        legacy,
        pending,
        draft,
        setDraft,
        run,
        start,
        retry,
      }}
    >
      {children}
    </SessionContext.Provider>
  )
}
export function useWorkplace() {
  const c = useContext(SessionContext)
  if (!c) throw new Error('Workplace provider required')
  return c
}
