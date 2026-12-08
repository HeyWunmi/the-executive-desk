import { useState } from 'react'
import { Link } from 'react-router-dom'
export function Orientation() {
  const [read, setRead] = useState(false),
    [task, setTask] = useState(false),
    [time, setTime] = useState('09:00'),
    [saved, setSaved] = useState(false),
    [review, setReview] = useState(false),
    [done, setDone] = useState(false)
  return (
    <section className="narrow orientation">
      <p className="eyebrow">PRACTICE · ABOUT 2 MINUTES</p>
      <h1>Get comfortable at your desk.</h1>
      <p>
        This practice has no timer, no score and does not use either assessment
        attempt. Nothing here is sent or saved to your assessment.
      </p>
      <section>
        <h2>1. Try the inbox</h2>
        <p>
          Example: a colleague asks you to arrange a short welcome call. In the
          assessment, open an email to read it, choose its priority, and reply
          or forward when needed. Your draft message saves automatically.
        </p>
        <button className="button secondary" onClick={() => setRead(true)}>
          Open practice email
        </button>
        {read && (
          <div className="practice-message">
            <strong>From: Alex · Welcome call</strong>
            <p>
              “Please arrange a welcome call tomorrow. Check when everyone is
              free before choosing a time.”
            </p>
            <p>
              You decide what deserves attention. The controls do not tell you
              the correct priority.
            </p>
          </div>
        )}
      </section>
      <section>
        <h2>2. Make a follow-up task</h2>
        <p>
          A task helps you remember the next step. In the inbox, use “Follow-up
          task” below the email. Do not mark work complete until you have done
          it.
        </p>
        <button
          className="button secondary"
          disabled={task}
          onClick={() => setTask(true)}
        >
          Create practice task: check availability
        </button>
        {task && (
          <p role="status">
            Practice task added. In a mission, saved tasks appear in the Tasks
            folder.
          </p>
        )}
      </section>
      <section>
        <h2>3. Try the workplace board</h2>
        <p>
          The board holds meetings, documents and work decisions. Read the
          item’s instructions, make your changes and use its Save button. For
          decisions, choose what happens next, who is responsible and how to
          contact them. Recording a decision does not send an email.
        </p>
        <label>
          Practice meeting time (UTC)
          <input
            type="time"
            value={time}
            onChange={(e) => {
              setTime(e.target.value)
              setSaved(false)
            }}
          />
        </label>
        <button className="button secondary" onClick={() => setSaved(true)}>
          Save practice meeting
        </button>
        {saved && (
          <p role="status">
            Practice meeting saved at {time} UTC. No real meeting was created.
          </p>
        )}
      </section>
      <section>
        <h2>4. Review and submit</h2>
        <p>
          Each real mission has its own time allowance. New requests can arrive
          while you work. Save your changes and review them before submitting.
          Submission locks that mission; it cannot be edited afterwards.
        </p>
        <label className="guide-check">
          <input
            type="checkbox"
            checked={review}
            onChange={(e) => setReview(e.target.checked)}
          />
          I have reviewed my practice work.
        </label>
        <button
          className="button secondary"
          disabled={!review || !read || !task || !saved || done}
          onClick={() => setDone(true)}
        >
          Finish practice
        </button>
        {done && (
          <p role="status">
            Practice finished. No attempt was used. You are ready to open the
            assessment.
          </p>
        )}
      </section>
      <section>
        <h2>Before you begin</h2>
        <p>
          This is a fictional workplace: no real email is sent. You have two
          free full-assessment attempts, each covering five missions with up to
          180 active minutes. Use Pause when you need a break. A brief lost
          connection does not start a new attempt.
        </p>
        <p>
          Pilot results are not certifications. Objective saved actions are
          assessed; writing style and broader professional competence are not
          certified. No paid AI service is used.
        </p>
        <Link className="button primary" to="/workspace/inbox">
          Open assessment
        </Link>
      </section>
    </section>
  )
}
