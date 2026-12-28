import { intent } from './intent'
import { Field, Messages, type Props } from './practice'
export const scheduleBrief =
  'Please arrange a 30-minute workshop check-in with Amara, Lola and me. We need to meet before Friday. Check our diaries, request a time and let everyone know what changes.'
const days = ['Wednesday', 'Thursday']
const slots = ['09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00']
const people = ['Daniel', 'Amara', 'Lola']
const meetings: Record<string, [string, string, string]> = {
  'Wednesday 09:00': ['Partners’ roundtable', 'Partners', 'Boardroom'],
  'Wednesday 11:00': ['Client call', 'Daniel and client', 'Video'],
  'Wednesday 13:00': ['Budget review', 'Daniel and Tobi', 'Finance office'],
  'Wednesday 16:00': ['Weekly report', 'Daniel', 'Desk'],
  'Thursday 10:00': ['Client call', 'Daniel and client', 'Video'],
  'Thursday 13:00': ['Site visit', 'Daniel and operations', 'Harbour Studio'],
  'Thursday 14:00': ['Return journey', 'Daniel', 'Car'],
}
const busy = [
  Object.keys(meetings),
  ['Wednesday 10:00', 'Thursday 09:00', 'Thursday 14:00'],
  ['Wednesday 14:00', 'Thursday 11:00', 'Thursday 13:00'],
]
export function Schedule(props: Props) {
  const { state, patch } = props
  const f = state.fields
  const slot = f.slot || 'Wednesday 09:00'
  const day = f.day || days[0]
  const place = f.place || 'Video'
  const target = slot + ' · ' + place
  const moved = state.changed && f.block === slot
  const unavailable = (time: string, i: number) =>
    busy[i].includes(time) || (state.changed && f.block === time && i === 2)
  const confirmed = f.confirmed === slot
  const message = state.changed
    ? 'Lola · A supplier visit now clashes with ' +
      f.block +
      '. I can’t join at that time.'
    : 'Amara · Please include the meeting location in the invitation.'
  const participants = people.map(
    (name, i) => name + ' · ' + (unavailable(slot, i) ? 'Busy' : 'Free'),
  )
  const valid = !people.some((_, i) => unavailable(slot, i))
  return (
    <>
      <h1>Workshop check-in</h1>
      <p>30 minutes · Daniel, Amara and Lola · Lagos (WAT, UTC+1)</p>
      <div className="switches">
        {['Day', 'Week', 'Messages'].map((mode) => (
          <button
            key={mode}
            aria-pressed={(f.mode || 'Week') === mode}
            onClick={() => patch({ mode })}
          >
            {mode}
          </button>
        ))}
      </div>
      {f.mode === 'Messages' ? (
        <Messages
          {...props}
          people={['Amara', 'Lola']}
          answers={[
            'My free/busy view is up to date.',
            'Please use the latest invite for any change.',
          ]}
        >
          <blockquote>{message}</blockquote>
        </Messages>
      ) : (
        <>
          <small>
            Week of 8 June 2026 · Booking windows before Friday. Only the
            workshop invitation is editable.
          </small>
          {f.mode === 'Day' && (
            <Field
              label="Day"
              options={days}
              value={day}
              onChange={(day) => patch({ day, slot: day + ' 09:00' })}
            />
          )}
          <div className="week">
            {(f.mode === 'Day' ? [day] : days).map((d) => (
              <div key={d}>
                <strong>
                  {d} · {d === days[0] ? 10 : 11} Jun
                </strong>
                {slots.map((t) => {
                  const time = d + ' ' + t
                  return (
                    <button
                      key={t}
                      aria-pressed={slot === time}
                      onClick={() => patch({ slot: time, day: d })}
                    >
                      <b>{t}</b>
                      <span>
                        {meetings[time]?.[0] ??
                          (f.confirmed === time ? 'Workshop check-in' : 'Open')}
                        <small>
                          {unavailable(time, 1) || unavailable(time, 2)
                            ? 'Team conflict'
                            : ''}
                        </small>
                      </span>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
          <section className="paper">
            <h2>{slot} · 30 min</h2>
            {meetings[slot] && <p>{meetings[slot].join(' · ')} · Fixed</p>}
            <p>{participants.join(' / ')}</p>
            <Field
              label="Workshop location"
              value={place}
              options={['Video', 'Northstar meeting room']}
              onChange={(place) => patch({ place })}
            />
            <div className="switches">
              <button
                className="outline"
                onClick={() => {
                  intent('request', slot, place)
                  const outcome = valid
                    ? 'Accepted by all three attendees'
                    : 'Declined · ' +
                      participants.filter((x) => x.endsWith('Busy')).join(', ')
                  patch(
                    {
                      request: target,
                      response: outcome,
                      ...(valid && !state.changed ? { block: slot } : {}),
                    },
                    'Requested ' + target + ' · ' + outcome,
                    valid,
                  )
                }}
              >
                Request meeting
              </button>
              <button
                className="primary"
                onClickCapture={() => intent('confirm', slot, place)}
                disabled={!valid || f.request !== target || f.invite === target}
                onClick={() =>
                  patch(
                    { confirmed: slot, invite: target, notified: '' },
                    (f.invite
                      ? 'Rescheduled from ' + f.invite + ' to '
                      : 'Confirmed ') + target,
                  )
                }
              >
                Confirm invitation
              </button>
            </div>
            {f.request && (
              <p>
                Last request · {f.request} · {f.response}
                {f.block && f.request.startsWith(f.block + ' ')
                  ? ' · Lola later withdrew'
                  : ''}
              </p>
            )}
            {moved && <p>{message}</p>}
          </section>
          {f.invite && (
            <>
              <p>
                Calendar · {f.invite} {confirmed ? '· Selected' : ''}
              </p>
              <button
                className="outline"
                onClickCapture={() => intent('notify')}
                disabled={!!f.notified || f.confirmed === f.block}
                onClick={() =>
                  patch(
                    { notified: f.invite },
                    'Notified Daniel, Amara and Lola · ' + f.invite,
                  )
                }
              >
                {f.notified ? 'Attendees notified' : 'Notify attendees'}
              </button>
            </>
          )}
        </>
      )}
    </>
  )
}
