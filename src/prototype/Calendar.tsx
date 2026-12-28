import { ChevronDown } from 'lucide-react'
import { tuesday } from './diary'
import { daniel } from './mail'

function minutes(time: string) {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

export function Calendar() {
  return (
    <section className="agenda" aria-label="Tuesday schedule">
      <div className="row">
        <strong>{daniel} · Tuesday</strong>
        <small>Read-only</small>
      </div>
      <small>Lagos, Nigeria · WAT (UTC+1)</small>
      <p>
        Open times are for proposals only. Leave travel time between sites and
        check with Daniel before moving client commitments.
      </p>
      <ol>
        {tuesday.map((slot) => {
          const range = (
            <span>
              {slot.start}–{slot.end}
            </span>
          )
          return (
            <li key={slot.start}>
              {'title' in slot ? (
                <details name="appointments">
                  <summary>
                    {range}
                    <strong>{slot.title}</strong>
                    <ChevronDown aria-hidden="true" />
                  </summary>
                  <div>
                    <strong>
                      {slot.status} · {minutes(slot.end) - minutes(slot.start)}{' '}
                      min
                    </strong>
                    {slot.location}
                  </div>
                </details>
              ) : (
                <div>{range}Available</div>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
