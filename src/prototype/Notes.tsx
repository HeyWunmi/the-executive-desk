import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { daniel } from './mail'

const library = [
  {
    title: 'How I like to receive updates',
    author: daniel,
    date: 'Monday',
    body: 'I read messages between meetings, often on my phone. A short summary helps me see what has changed. If you need a decision from me, include when you need it. Keep longer background material in the original thread.',
  },
  {
    title: 'Calendar and travel time',
    author: daniel,
    date: 'Last Friday',
    body: 'My diary uses Lagos time (WAT). An open slot means I’m available for a proposal. It isn’t a confirmed meeting. Leave space between off-site appointments for travel. Check with me before moving a client commitment.',
  },
  {
    title: 'Speaking on behalf of Northstar',
    author: 'Amara Bello',
    date: 'Last Thursday',
    body: 'Our shared mailbox represents the office. Sign with your own name and role when writing for Daniel. We use the original email thread for client correspondence so colleagues can follow the history when covering the desk.',
  },
  {
    title: 'Spending and approvals',
    author: 'Tobi James',
    date: 'Last Wednesday',
    body: 'Finance keeps quotes and receipts on file. Only Daniel can approve spending. An approval covers the agreed amount and purpose. We keep a written record of any change to the terms alongside the original approval.',
  },
  {
    title: 'Sharing office information',
    author: 'Lola Peters',
    date: 'Last Monday',
    body: 'The team directory and internal working files are for Northstar staff. Our public office details can be shared with visitors. For documents that include personal information, the record owner manages consent and access.',
  },
]

export function Notes({
  storage,
  policy,
  handover,
  children,
}: {
  storage: string
  policy?: string
  handover?: string
  children: ReactNode
}) {
  const [personal, setPersonal] = useState(false)
  return (
    <div className="notebook">
      <div role="group" aria-label="Note collections">
        <button aria-pressed={!personal} onClick={() => setPersonal(false)}>
          Workplace Notes
        </button>
        <button aria-pressed={personal} onClick={() => setPersonal(true)}>
          My Notes
        </button>
      </div>
      <section hidden={personal} aria-label="Workplace references">
        <small>Northstar Advisory · Read-only</small>
        {policy && (
          <details name="northstar-library">
            <summary>
              <span>
                Today’s desk instructions<small>Daniel Okafor · Today</small>
              </span>
              <ChevronDown aria-hidden="true" />
            </summary>
            <p>{policy}</p>
          </details>
        )}
        {handover && (
          <details name="northstar-library">
            <summary>
              <span>
                Earlier handovers
                <small>Your submitted activity · Read-only</small>
              </span>
              <ChevronDown aria-hidden="true" />
            </summary>
            <p>{handover}</p>
          </details>
        )}
        {library.map((note) => (
          <details key={note.title} name="northstar-library">
            <summary>
              <span>
                {note.title}
                <small>
                  {note.author} · {note.date}
                </small>
              </span>
              <ChevronDown aria-hidden="true" />
            </summary>
            <p>{note.body}</p>
          </details>
        ))}
      </section>
      {personal && (
        <section aria-label="Personal reminders">
          {children}
          <small role="status">{storage} · Only visible to you</small>
        </section>
      )}
    </div>
  )
}
