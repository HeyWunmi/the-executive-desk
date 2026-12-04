// Test-only entry, never included in Vite's production index.html build.
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { Workspace } from '../../src/features/workspace/Workspace'
import { Assessment } from '../../src/features/assessment/Assessment'
import '../../src/styles.css'
async function execute(action: string, payload: Record<string, unknown> = {}) {
  const r = await fetch('/__assessment_test_rpc', {
    method: 'POST',
    body: JSON.stringify({ action, payload }),
  })
  const data = await r.json()
  if (!r.ok) throw new Error(data.error)
  return data
}
createRoot(document.getElementById('root')!).render(
  <MemoryRouter>
    <Routes>
      <Route path="/" element={<Workspace />}>
        <Route index element={<Assessment execute={execute} />} />
      </Route>
    </Routes>
  </MemoryRouter>,
)
