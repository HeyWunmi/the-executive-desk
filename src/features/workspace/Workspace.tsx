import { useState } from 'react'
import { Link, NavLink, Outlet, useParams } from 'react-router-dom'
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  FileText,
  Inbox,
  LayoutDashboard,
  ListChecks,
  Menu,
  MessageSquare,
  UserRound,
  X,
} from 'lucide-react'
import { Brand } from '../../components/Brand'
import { missions } from './missions'
const navigation = [
  ['Dashboard', '', LayoutDashboard],
  ['Inbox', '/inbox', Inbox],
  ['Calendar', '/calendar', CalendarDays],
  ['Executive Chat', '/chat', MessageSquare],
  ['Tasks', '/tasks', ListChecks],
  ['Documents', '/documents', FileText],
  ['Profile', '/profile', UserRound],
] as const
export function Workspace() {
  const [open, setOpen] = useState(false)
  return (
    <div className="workspace">
      <button
        className="mobile-menu"
        aria-expanded={open}
        aria-controls="workspace-navigation"
        onClick={() => setOpen(!open)}
      >
        {open ? <X size={19} /> : <Menu size={19} />} Workspace menu
      </button>
      <aside className={`sidebar ${open ? 'is-open' : ''}`}>
        <Brand />
        <div className="sidebar-label">YOUR WORKPLACE</div>
        <nav id="workspace-navigation" aria-label="Workspace">
          {navigation.map(([label, path, Icon]) => (
            <NavLink
              end={path === ''}
              to={`/workspace${path}`}
              key={label}
              onClick={() => setOpen(false)}
            >
              <Icon size={19} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className="avatar">DO</span>
          <div>
            <strong>Daniel Okafor</strong>
            <span>Managing Director · fictional</span>
          </div>
        </div>
      </aside>
      <div className="workspace-body">
        <header className="workspace-header">
          <span>
            Northstar Advisory <span className="header-divider">/</span>{' '}
            Candidate workspace
          </span>
        </header>
        <div className="preview-notice">
          Missions and workplace tools are not yet available. You can explore
          the orientation and mission outlines. No assessment attempt is
          recorded.
        </div>
        <main id="main-content" className="workspace-main">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
export function Dashboard() {
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Your dashboard</h1>
          <p>Get oriented, then review the five mission outlines.</p>
        </div>
        <span className="outline-tag">First assessment free</span>
      </div>
      <section className="welcome-card">
        <div>
          <h2>Your desk is waiting.</h2>
          <p>
            Meet Daniel Okafor and learn about your role at Northstar Advisory.
          </p>
          <Link to="/workspace/onboarding" className="button primary">
            Meet your executive <ArrowRight size={18} />
          </Link>
        </div>
      </section>
      <div className="stats-grid">
        <div className="stat">
          <span>Mission progress</span>
          <strong>Not started</strong>
          <progress max="5" value="0" aria-label="No missions completed" />
          <small>No completed missions</small>
        </div>
        <div className="stat">
          <span>Active-time allowance</span>
          <strong>
            180 <small>minutes proposed</small>
          </strong>
          <small>Self-paced · Timer not yet available</small>
        </div>
        <div className="stat">
          <span>Competency evidence</span>
          <strong>Nothing submitted yet</strong>
          <small>Your workplace actions will build your evidence.</small>
        </div>
      </div>
      <div className="section-heading">
        <div>
          <h2>Your five missions</h2>
        </div>
        <span className="muted small">Complete in sequence when available</span>
      </div>
      <div className="mission-grid">
        {missions.map((mission) => (
          <article className="mission-card" key={mission.id}>
            <div className="mission-top">
              <span className="mission-number">0{mission.id}</span>
              <span className="small muted">Not yet available</span>
            </div>
            <p className="eyebrow">{mission.category}</p>
            <h3>{mission.title}</h3>
            <p>{mission.description}</p>
            <Link
              to={`/workspace/missions/${mission.id}`}
              className="text-link"
            >
              View mission outline <ChevronRight size={16} />
            </Link>
          </article>
        ))}
      </div>
    </>
  )
}
export function Onboarding() {
  return (
    <div className="narrow">
      <h1>Meet your executive.</h1>
      <p className="lead">
        Welcome to Northstar Advisory, a fictional consulting company where
        clear thinking and thoughtful follow-through matter.
      </p>
      <section className="executive-card">
        <div className="executive-avatar" aria-hidden="true">
          DO<span>FICTIONAL EXECUTIVE</span>
        </div>
        <div>
          <p className="eyebrow">YOUR MANAGING DIRECTOR</p>
          <h2>Daniel Okafor</h2>
          <p>
            Daniel leads a growing consulting team. As his virtual assistant,
            you’ll help him stay focused, keep commitments on track and
            communicate with care.
          </p>
          <p>
            Across five sequential missions, you’ll work within the same
            workplace and respond to controlled changes in priorities.
          </p>
        </div>
      </section>
      <section className="panel">
        <h2>What to expect</h2>
        <ul className="expectations">
          <li>
            <Check /> Workplace decisions and actions, rather than quiz
            questions.
          </li>
          <li>
            <Check /> A self-paced experience with a proposed 180-minute
            cumulative active-time limit.
          </li>
          <li>
            <Check /> Evidence-based assessment. Certificates will be available
            only after passing, in a later phase.
          </li>
        </ul>
        <p className="notice">
          This orientation introduces the workplace. Missions, timers,
          unexpected events and AI conversations are not yet available.
        </p>
        <div className="actions">
          <Link className="button primary" to="/workspace/missions/1">
            View first mission outline <ArrowRight size={17} />
          </Link>
          <Link className="text-link" to="/workspace">
            Back to dashboard
          </Link>
        </div>
      </section>
    </div>
  )
}
const toolDetails: Record<
  string,
  { title: string; description: string; icon: typeof Inbox }
> = {
  inbox: {
    title: 'Inbox',
    description:
      'Executive correspondence will appear here when missions become available. There are no messages to review yet.',
    icon: Inbox,
  },
  calendar: {
    title: 'Calendar',
    description:
      'Meetings and scheduling decisions will live here. No events have been created.',
    icon: CalendarDays,
  },
  chat: {
    title: 'Executive Chat',
    description:
      'Daniel’s conversational interactions and voice briefings are planned for a later phase. AI is not connected.',
    icon: MessageSquare,
  },
  tasks: {
    title: 'Tasks',
    description:
      'Your mission tasks and follow-ups will appear here. There are no assigned tasks yet.',
    icon: ListChecks,
  },
  documents: {
    title: 'Documents',
    description:
      'Workplace briefs and supporting documents will appear here. No documents are available yet.',
    icon: FileText,
  },
}
export function ToolPlaceholder({ tool }: { tool: string }) {
  const { title, description, icon: Icon } = toolDetails[tool]
  return (
    <>
      <h1>{title}</h1>
      <div className="empty-state">
        <span className="empty-icon">
          <Icon size={32} />
        </span>
        <h2>{title} is not yet available</h2>
        <p>{description}</p>
        <Link to="/workspace" className="button secondary">
          Back to dashboard <ArrowRight size={17} />
        </Link>
      </div>
    </>
  )
}
export function MissionPlaceholder() {
  const { missionId } = useParams()
  const mission = missions.find((item) => item.id === missionId)
  if (!mission)
    return (
      <>
        <h1>Mission not found</h1>
        <Link className="text-link" to="/workspace">
          Return to dashboard
        </Link>
      </>
    )
  return (
    <div className="narrow">
      <p className="eyebrow">
        MISSION 0{mission.id} · {mission.category}
      </p>
      <h1>{mission.title}</h1>
      <p className="lead">{mission.description}</p>
      <section className="empty-state">
        <h2>This mission is not available yet.</h2>
        <p>
          This is an outline for a future mission. There is no task to submit,
          score to earn or timer running. Missions will unlock sequentially once
          assessment functionality is implemented.
        </p>
        <Link className="button primary" to="/workspace">
          Return to dashboard
        </Link>
      </section>
    </div>
  )
}
