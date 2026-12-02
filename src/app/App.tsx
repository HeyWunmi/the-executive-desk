import { useEffect } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import { Landing } from '../features/Landing'
import { AuthPage } from '../features/auth/AuthPage'
import {
  Dashboard,
  MissionPlaceholder,
  Onboarding,
  Profile,
  ToolPlaceholder,
  Workspace,
} from '../features/workspace/Workspace'
function RouteEffects() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
    const title =
      document.querySelector('h1')?.textContent ?? 'The Executive Desk'
    document.title = `${title} | The Executive Desk`
    const main = document.querySelector<HTMLElement>('#main-content')
    if (main) {
      main.tabIndex = -1
      main.focus({ preventScroll: true })
    }
  }, [pathname])
  return null
}
export function App() {
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route
          path="/register"
          element={<AuthPage key="register" register />}
        />
        <Route path="/login" element={<AuthPage key="login" />} />
        <Route path="/workspace" element={<Workspace />}>
          <Route index element={<Dashboard />} />
          <Route path="onboarding" element={<Onboarding />} />
          {['inbox', 'calendar', 'chat', 'tasks', 'documents'].map((tool) => (
            <Route
              key={tool}
              path={tool}
              element={<ToolPlaceholder tool={tool} />}
            />
          ))}
          <Route path="profile" element={<Profile />} />
          <Route path="missions/:missionId" element={<MissionPlaceholder />} />
        </Route>
        <Route
          path="*"
          element={
            <main id="main-content" className="standalone">
              <p className="eyebrow">404 · PAGE NOT FOUND</p>
              <h1>This desk is unoccupied.</h1>
              <p>The page you’re looking for doesn’t exist.</p>
              <Link className="button primary" to="/">
                Back to home
              </Link>
            </main>
          }
        />
      </Routes>
      <RouteEffects />
    </>
  )
}
