import { useState } from 'react'
const steps = [
  [
    'Read Daniel’s instructions and the inbox. Decide what needs attention.',
    'Use Priority on each email you review. Reply or forward when needed.',
    'Create follow-up tasks from the related email and record your workplace decisions.',
  ],
  [
    'Read the meeting requests and check everyone’s availability.',
    'Use the workplace board to save meeting times and record who will handle each decision.',
    'Use the inbox to tell the people affected about your plan.',
  ],
  [
    'Read the requests and check what you are allowed to share or approve.',
    'On the workplace board, record your next step, the person responsible and how to contact them.',
    'Use Reply or Forward in the inbox to send your message.',
  ],
  [
    'Read the updates and work out which tasks depend on other work.',
    'Use the workplace board to update the document reference and record completed work.',
    'Use the inbox to explain unresolved problems and create follow-up tasks.',
  ],
  [
    'Read the latest requests and decide how they affect the whole plan.',
    'Update meetings, documents, task progress and decisions on the workplace board.',
    'Use the inbox to give Daniel an update and follow up with other people.',
  ],
]
export function MissionGuide({
  mission,
  briefing,
}: {
  mission: number
  briefing: string
}) {
  const [checked, setChecked] = useState<number[]>([])
  return (
    <section className="mission-guide" aria-label="Mission instructions">
      <h2>Your brief</h2>
      {briefing
        .split('\n')
        .filter(Boolean)
        .map((line, i) => (
          <p key={i}>
            {line.includes(': ') ? (
              <>
                <strong>{line.split(': ')[0]}:</strong>{' '}
                {line.slice(line.indexOf(': ') + 2)}
              </>
            ) : (
              line
            )}
          </p>
        ))}
      <h3>Where to do the work</h3>
      <p className="small">
        Tick these reminders as you go. Ticks are personal reminders, not saved
        assessment evidence or proof that a decision is correct.
      </p>
      {(steps[mission - 1] ?? steps[0]).map((step, i) => (
        <label className="guide-check" key={step}>
          <input
            type="checkbox"
            checked={checked.includes(i)}
            onChange={(e) =>
              setChecked((old) =>
                e.target.checked ? [...old, i] : old.filter((x) => x !== i),
              )
            }
          />
          <span>{step}</span>
        </label>
      ))}
      <p>
        <strong>To finish:</strong> check for new messages, save your changes,
        then use “Submit Mission {mission}” at the bottom. You can continue
        after submitting or after time runs out.
      </p>
    </section>
  )
}
