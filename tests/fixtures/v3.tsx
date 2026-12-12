import { V3Reviews } from '../../src/features/assessment/v3/Reviews'
import { TravelDesk } from '../../src/features/assessment/v3/Travel'
import {
  ProjectBoard,
  Documents,
} from '../../src/features/assessment/v3/Project'
// Development-only test entry. Excluded from the production application graph.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { SessionProvider } from '../../src/features/assessment/v3/Session'
import {
  WorkplaceShell,
  Inbox,
  Calendar,
  References,
  Followups,
  Sent,
} from '../../src/features/assessment/v3/Workplace'
import type { V3Transport } from '../../src/features/assessment/v3/api'
import '../../src/styles.css'
const endpoint = new URLSearchParams(location.search).get('bridge') ?? ''
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(endpoint))
  throw new Error('Loopback test bridge required')
async function rpc(method: string, args: unknown[] = []) {
  const r = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method, args }),
  })
  if (!r.ok) throw new Error('Test connection unavailable')
  return r.json()
}
const reviews = () => rpc('reviews')
const api: V3Transport = {
  runtime: () => rpc('runtime'),
  start: () => rpc('start'),
  load: (id, token) => rpc('load', [id, token]),
  command: (request) => rpc('command', [request]),
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MemoryRouter initialEntries={['/workspace/v3/inbox']}>
      <SessionProvider api={api} identity="synthetic-browser">
        <Routes>
          <Route
            path="/workspace/results"
            element={
              <main>
                <h1>Your performance reviews</h1>
                <V3Reviews load={reviews} />
              </main>
            }
          />
          <Route path="/workspace/v3" element={<WorkplaceShell />}>
            <Route path="inbox" element={<Inbox />} />
            <Route path="calendar" element={<Calendar />} />
            <Route path="references" element={<References />} />
            <Route path="followups" element={<Followups />} />
            <Route path="sent" element={<Sent />} />
            <Route path="project" element={<ProjectBoard />} />
            <Route path="documents" element={<Documents />} />
            <Route path="travel" element={<TravelDesk />} />
          </Route>
        </Routes>
      </SessionProvider>
    </MemoryRouter>
  </StrictMode>,
)
