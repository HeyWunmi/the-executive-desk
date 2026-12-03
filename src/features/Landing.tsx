import { Link } from 'react-router-dom'
import {
  ArrowDown,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  Command,
  FileText,
  Inbox,
  Layers3,
  MessageSquare,
  ShieldCheck,
  Sparkles,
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
              <span className="tiny-line" /> BUILT FOR THE NEXT GENERATION OF
              VIRTUAL ASSISTANTS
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
                <Check size={15} /> First assessment free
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
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <span className="art-label">
              <span /> YOUR NEXT CHAPTER STARTS HERE
            </span>
            <div className="desk-window">
              <div className="window-bar">
                <div>
                  <i />
                  <i />
                  <i />
                </div>
                <span>THE EXECUTIVE DESK</span>
                <Command size={13} />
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
                  <div className="mini-greeting">
                    A little focus.
                    <br />
                    <strong>A lasting impact.</strong>
                  </div>
                  <div className="executive-note">
                    <span className="avatar">DO</span>
                    <div>
                      <strong>Daniel Okafor</strong>
                      <span>Your fictional executive</span>
                    </div>
                    <span className="note-dot" />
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
                    <div className="paper-footer">
                      <span>YOUR WORKPLACE, REIMAGINED</span>
                      <ArrowRight size={16} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="floating-note">
              <span className="sparkle-box">
                <Sparkles size={20} />
              </span>
              <div>
                <strong>Real-world thinking.</strong>
                <span>Room to show your potential.</span>
              </div>
            </div>
            <span className="art-caption">
              ILLUSTRATIVE WORKSPACE · PHASE 1 PREVIEW
            </span>
          </div>
        </section>
        <div className="principles">
          <span>MORE THAN WHAT YOU KNOW.</span>
          <strong>How you prioritise.</strong>
          <span className="champagne-dot">✦</span>
          <strong>How you communicate.</strong>
          <span className="champagne-dot">✦</span>
          <strong>How you adapt.</strong>
        </div>
        <section id="experience" className="experience section-space">
          <div className="section-heading">
            <div>
              <p className="eyebrow">REAL WORK. REAL POSSIBILITIES.</p>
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
              <span className="feature-icon">
                <Layers3 />
              </span>
              <h3>Step into the workplace</h3>
              <p>
                A continuous fictional company, one executive, and the everyday
                tools of the role. Build context as you go.
              </p>
              <span className="small">EMAIL · CALENDAR · CHAT · DOCUMENTS</span>
            </article>
            <article>
              <span className="feature-icon">
                <Command />
              </span>
              <h3>Show how you think</h3>
              <p>
                Five sequential missions designed around realistic decisions,
                competing priorities and controlled unexpected events.
              </p>
              <span className="small">DECISIONS, NOT MULTIPLE CHOICE</span>
            </article>
            <article>
              <span className="feature-icon">
                <ShieldCheck />
              </span>
              <h3>Build meaningful evidence</h3>
              <p>
                Your actions will form the basis of competency assessment, with
                verifiable certificates only after passing.
              </p>
              <span className="small">
                ASSESSMENT & CERTIFICATES COMING LATER
              </span>
            </article>
          </div>
        </section>
        <section id="how-it-works" className="how-section section-space">
          <div>
            <p className="eyebrow">A CLEAR PATH FORWARD</p>
            <h2>
              From “I can”
              <br />
              to <em>“here’s how.”</em>
            </h2>
            <p>
              Your first assessment will be free. The experience is self-paced,
              with a proposed 180-minute cumulative active-time allowance.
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
                  Build evidence of your competencies. Assessment and review
                  arrive in a later phase.
                </p>
              </div>
            </li>
          </ol>
        </section>
        <section className="bottom-cta">
          <div>
            <p className="eyebrow">YOUR POTENTIAL DESERVES A WORKPLACE.</p>
            <h2>Pull up a chair.</h2>
            <p>The next step in your virtual assistant journey starts here.</p>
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
