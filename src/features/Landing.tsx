import { beta } from '../lib/beta'
import { Link } from 'react-router-dom'
import {
  ArrowDown,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  FileText,
  Inbox,
  Layers3,
  MessageSquare,
} from 'lucide-react'
import { Brand } from '../components/Brand'
export function Landing() {
  return (
    <div className="landing">
      <header className="public-header">
        <Brand />
        <nav aria-label="Main navigation">
          <a href="#experience">The experience</a>
          <a href="#how-it-works">How it works</a>
          <Link to="/login">Sign in</Link>
          <Link className="button primary compact" to="/register">
            Take your seat <ArrowRight size={16} />
          </Link>
        </nav>
      </header>
      <main id="main-content">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">
              A WORKPLACE ASSESSMENT FOR VIRTUAL ASSISTANTS
            </p>
            <h1>
              Don’t just say
              <br />
              you’re ready.
              <br />
              <em>Show it.</em>
            </h1>
            <p className="hero-description">
              Step into the role. Navigate the unexpected.
              <br className="desktop-break" /> Prove your potential in a
              workplace that feels real.
            </p>
            <div className="actions">
              <Link className="button primary" to="/register">
                Start your journey <ArrowRight size={18} />
              </Link>
              <a className="text-link" href="#experience">
                Explore the experience <ArrowDown size={16} />
              </a>
            </div>
            <div className="hero-notes">
              <span>
                <Check size={15} />{' '}
                {beta ? (
                  'One attempt per verified account'
                ) : (
                  <>Two free assessment attempts</>
                )}
              </span>
              <span>
                <Check size={15} /> Go at your own pace
              </span>
            </div>
          </div>
          <div
            className="hero-art"
            aria-label="Illustration of the future simulation workspace"
          >
            <div className="desk-window">
              <div className="window-bar">
                <span>THE EXECUTIVE DESK</span>
                <span>Workspace preview</span>
              </div>
              <div className="illustrated-workspace">
                <div className="mini-nav">
                  <Layers3 />
                  <Inbox />
                  <CalendarDays />
                  <MessageSquare />
                  <FileText />
                </div>
                <div className="mini-content">
                  <div className="mini-greeting">Executive overview</div>
                  <div className="executive-note">
                    <span className="avatar">DO</span>
                    <div>
                      <strong>Daniel Okafor</strong>
                      <span>Your fictional executive</span>
                    </div>
                  </div>
                  <div className="mini-paper">
                    <p>WELCOME TO NORTHSTAR ADVISORY</p>
                    <h3>
                      Good work begins
                      <br />
                      with good judgement.
                    </h3>
                    <div className="paper-line" />
                    <div className="paper-line short" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
        <section id="experience" className="experience section-space">
          <div className="section-heading">
            <div>
              <h2>
                One workplace.
                <br />A fuller picture of your ability.
              </h2>
            </div>
            <p>
              Great virtual assistance is more than a checklist.
              <br />
              It’s making thoughtful decisions when the work gets real.
            </p>
          </div>
          <div className="feature-grid">
            <article>
              <h3>Step into the workplace</h3>
              <p>
                A continuous fictional company, one executive, and the everyday
                tools of the role. Build context as you go.
              </p>
            </article>
            <article>
              <h3>Show how you think</h3>
              <p>
                Five sequential missions designed around realistic decisions,
                competing priorities and controlled unexpected events.
              </p>
            </article>
            <article>
              <h3>Build meaningful evidence</h3>
              <p>
                {beta ? (
                  'Get a provisional review based on the decisions you make.'
                ) : (
                  <>
                    Your actions will form the basis of competency assessment,
                    with verifiable certificates only after passing.
                  </>
                )}
              </p>
              <p className="feature-status">
                {beta ? (
                  'Beta Assessment — Not a Certification'
                ) : (
                  <>Assessment and certificates are not yet available.</>
                )}
              </p>
            </article>
          </div>
        </section>
        <section id="how-it-works" className="how-section section-space">
          <div>
            <h2>
              From “I can”
              <br />
              to <em>“here’s how.”</em>
            </h2>
            <p>
              {beta ? (
                'Verify your email and start one 110-minute assessment. You can pause between tasks and return to saved work.'
              ) : (
                <>
                  Your first two full-assessment attempts are free. The
                  experience is self-paced, with a proposed 180-minute
                  cumulative active-time allowance.
                </>
              )}
            </p>
            <Link className="text-link" to="/workspace">
              Enter your workspace <ArrowRight size={17} />
            </Link>
          </div>
          <ol className="steps">
            <li>
              <span>01</span>
              <div>
                <h3>Take your seat</h3>
                <p>
                  Create an account and meet Daniel Okafor, your fictional
                  Managing Director.
                </p>
              </div>
            </li>
            <li>
              <span>02</span>
              <div>
                <h3>Navigate the work</h3>
                <p>
                  Move through five connected missions, making decisions and
                  taking action.
                </p>
              </div>
            </li>
            <li>
              <span>03</span>
              <div>
                <h3>Let your work speak</h3>
                <p>
                  {beta ? (
                    'Review your results and practical suggestions for improvement.'
                  ) : (
                    <>
                      Build evidence of your competencies. Assessment and review
                      arrive in a later phase.
                    </>
                  )}
                </p>
              </div>
            </li>
          </ol>
        </section>
        <section className="bottom-cta">
          <div>
            <h2>Get to know your workplace.</h2>
            <p>
              Create an account to meet your executive and explore the mission
              outlines.
            </p>
          </div>
          <Link className="button primary" to="/register">
            Create your account <ChevronRight size={18} />
          </Link>
        </section>
      </main>
      <footer className="public-footer">
        <Brand />
        <p>Think beyond the tool.</p>
        <span>Workplace simulation · In development</span>
      </footer>
    </div>
  )
}
