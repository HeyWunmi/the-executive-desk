import { Orientation } from '../../src/features/assessment/Orientation'
// Test-only entry, never included in Vite's production index.html build.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { Workspace } from '../../src/features/workspace/Workspace'
import { Assessment } from '../../src/features/assessment/Assessment'
import '../../src/styles.css'
import { preserveLease } from '../../src/features/assessment/api'
async function execute(action: string, payload: Record<string, unknown> = {}) {
  return preserveLease('test-fixture-lease', payload, async (payload) => {
    const r = await fetch('/__assessment_test_rpc', {
      method: 'POST',
      body: JSON.stringify({ action, payload }),
    })
    const data = await r.json()
    if (!r.ok) throw new Error(data.error)
    return data
  })
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<Workspace />}>
          <Route index element={<Assessment execute={execute} />} />
          <Route path="workspace/orientation" element={<Orientation />} />
          <Route
            path="workspace/inbox"
            element={<Assessment execute={execute} />}
          />
        </Route>
      </Routes>
    </MemoryRouter>
  </StrictMode>,
)
