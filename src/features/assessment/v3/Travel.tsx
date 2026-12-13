import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useWorkplace } from './Session'
import type { TravelEvaluation } from './api'
export const naira = (value: number) =>
  new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(value)
export const travelTime = (value: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos',
    day: 'numeric',
    month: 'short',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value)) + ' WAT'
function Estimate({ e }: { e: TravelEvaluation }) {
  return (
    <div>
      {e.total_ngn === null ? (
        <p>Select available inventory.</p>
      ) : (
        <>
          <h4>
            {e.outbound} / {e.return} · {e.hotel} · {e.nights} night(s)
          </h4>
          <dl className="travel-costs">
            {(
              [
                ['Flights', e.flight_ngn],
                ['Hotel', e.hotel_ngn],
                ['Meals', e.meals_ngn],
                ['Ground transfers', e.ground_ngn],
                ['Fees', e.fees_ngn],
                ['Retained cancellation costs', e.prior_cost_ngn],
                ['Full estimated cost', e.total_ngn],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{naira(value)}</dd>
              </div>
            ))}
          </dl>
          <p>
            Leave origin by {travelTime(e.leave_origin_at)}. Destination ready:{' '}
            {travelTime(e.destination_ready_at)}.{' '}
            {e.previous_day &&
              `Leave hotel by ${travelTime(e.leave_hotel_at)}.`}{' '}
            Earliest return flight: {travelTime(e.earliest_return_departure)}.
          </p>
          {e.issues.length > 0 && (
            <>
              <p>Published policy and scheduling checks:</p>
              <ul>
                {e.issues.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  )
}
export function TravelDesk() {
  const c = useWorkplace(),
    t = c.data?.tools?.travel
  const [outbound, setOutbound] = useState(''),
    [back, setBack] = useState(''),
    [hotel, setHotel] = useState(''),
    [reason, setReason] = useState<string | null>(null),
    [alternative, setAlternative] = useState(''),
    [update, setUpdate] = useState(''),
    [explanation, setExplanation] = useState(''),
    [cancel, setCancel] = useState(false)
  if (!t)
    return (
      <p>
        The Travel Desk is available in Mission 5 for travel-enabled
        assessments.
      </p>
    )
  const q = t.requirements,
    p = t.plan,
    disabled =
      c.busy || c.pending || !c.owns || !c.data?.token || c.data.mission_closed
  const selection = {
    outbound: outbound || p?.outbound || '',
    return: back || p?.return || '',
    hotel: hotel || p?.hotel || '',
  }
  const chosen = Object.values(selection).every(Boolean)
  return (
    <section className="travel-desk">
      <h2>Travel Desk</h2>
      <p>
        All options, replies and reservations are fictional. No real booking or
        payment is possible.
      </p>
      <section aria-labelledby="travel-requirements">
        <h3 id="travel-requirements">1. Requirements and commitments</h3>
        <p>
          Destination: {q.destination}. Meeting: {travelTime(q.meeting_start)}.
          Final meeting ends: {travelTime(q.return_meeting_end)}. Return
          arrival: {travelTime(q.return_earliest)} to{' '}
          {travelTime(q.return_latest)}.
        </p>
        <p>
          Combined flight budget: {naira(q.flight_cap_ngn)}. Hotel budget:{' '}
          {naira(q.hotel_cap_ngn)} per night. Previous-day release:{' '}
          {travelTime(q.departure_release)}, only with Daniel’s permission.
        </p>
        <p>
          Allow {q.outbound_home_to_airport_minutes} minutes to the origin
          airport, {q.checkin_before_departure_minutes} minutes for check-in,{' '}
          {q.airport_exit_minutes} minutes to exit on arrival, up to{' '}
          {q.transfer_minutes} minutes for the destination transfer and{' '}
          {q.venue_arrival_buffer_minutes} minutes before the meeting.
        </p>
        <p>
          Ground package: {naira(q.ground_package_ngn)} ({q.ground_includes}).
          Meals: {naira(q.meal_allowance_ngn_per_night)} per night. Other fees:{' '}
          {naira(q.fees_ngn)}.
        </p>
        <details>
          <summary>Travel terms and practical details</summary>
          {t.notes.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
        </details>
        <p>
          <Link to="/workspace/v3/calendar">Review Daniel’s calendar</Link> ·{' '}
          <Link to="/workspace/v3/project">
            Review unresolved project obligations
          </Link>
          . Earlier records are retained; departure permission does not mark
          other work complete.
        </p>
        <button
          className="button secondary"
          disabled={disabled}
          onClick={() => void c.run('read_travel')}
        >
          Record requirements reviewed
        </button>
      </section>
      {t.event_received && (
        <section aria-labelledby="travel-alert">
          <h3 id="travel-alert">Travel alert</h3>
          {c.data?.tools?.messages
            .filter((m) => m.id === 'travel-disruption')
            .map((m) => (
              <p key={m.id}>{m.body}</p>
            ))}
          <p>
            Withdrawn options: {t.withdrawn.join(', ')}. A withdrawn quote
            cannot be reserved.
          </p>
          <button
            className="button secondary"
            disabled={disabled || t.alert_acknowledged}
            onClick={() => void c.run('ack_travel_alert')}
          >
            {t.alert_acknowledged
              ? 'Alert acknowledged'
              : 'Acknowledge travel alert'}
          </button>
        </section>
      )}
      <section>
        <h3>2. Compare flights and hotels</h3>
        <div className="travel-options">
          {[
            ['Outbound flights', t.outbound],
            ['Return flights', t.returns],
          ].map(([title, flights]) => (
            <div key={String(title)}>
              <h4>{String(title)}</h4>
              {(flights as typeof t.outbound).map((f) => (
                <p key={f.id}>
                  <strong>{f.id}</strong>
                  {t.withdrawn.includes(f.id) && ' — Withdrawn'}
                  <br />
                  {travelTime(f.depart)} → {travelTime(f.arrive)}
                  <br />
                  {naira(f.fare_ngn)}
                </p>
              ))}
            </div>
          ))}
          <div>
            <h4>Hotels</h4>
            {t.hotels.map((h) => (
              <div key={h.id}>
                <h4>{h.name}</h4>
                <p>
                  {naira(h.night_ngn)} per night · {h.venue_minutes} minutes to
                  venue ·{' '}
                  {h.breakfast
                    ? 'Breakfast included'
                    : 'Breakfast not included'}{' '}
                  · {h.wifi ? 'Wi-Fi available' : 'Wi-Fi not available'}
                </p>
                <p>{h.cancellation}</p>
              </div>
            ))}
          </div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void c.run('save_travel_plan', {
              ...selection,
              recommendation: reason ?? p?.recommendation ?? '',
            })
          }}
        >
          <label>
            Outbound flight
            <select
              aria-label="Outbound flight"
              value={selection.outbound}
              disabled={disabled}
              required
              onChange={(e) => setOutbound(e.target.value)}
            >
              <option value="">Choose outbound flight</option>
              {t.outbound.map((f) => (
                <option
                  key={f.id}
                  value={f.id}
                  disabled={t.withdrawn.includes(f.id)}
                >
                  {f.id}
                  {t.withdrawn.includes(f.id) ? ' — withdrawn' : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            Return flight
            <select
              aria-label="Return flight"
              value={selection.return}
              disabled={disabled}
              required
              onChange={(e) => setBack(e.target.value)}
            >
              <option value="">Choose return flight</option>
              {t.returns.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.id}
                </option>
              ))}
            </select>
          </label>
          <label>
            Hotel
            <select
              aria-label="Hotel"
              value={selection.hotel}
              disabled={disabled}
              required
              onChange={(e) => setHotel(e.target.value)}
            >
              <option value="">Choose hotel</option>
              {t.hotels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Recommendation and reasons
            <textarea
              required
              maxLength={2000}
              disabled={disabled}
              value={reason ?? p?.recommendation ?? ''}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <p>
            Explain the timing, total cost, suitability and any risks. Only a
            saved proposal can be sent for approval.
          </p>
          <button className="button primary" disabled={disabled || !chosen}>
            Save itinerary proposal
          </button>
        </form>
        <label>
          Alternative outbound to compare
          <select
            disabled={disabled}
            aria-label="Alternative outbound to compare"
            value={alternative}
            onChange={(e) => setAlternative(e.target.value)}
          >
            <option value="">Choose another flight</option>
            {t.outbound
              .filter(
                (f) =>
                  !t.withdrawn.includes(f.id) && f.id !== selection.outbound,
              )
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.id}
                </option>
              ))}
          </select>
        </label>
        <button
          className="button secondary"
          disabled={disabled || !chosen || !alternative}
          onClick={() =>
            void c.run('compare_travel', {
              options: [selection, { ...selection, outbound: alternative }],
            })
          }
        >
          Compare full trip costs
        </button>
        <div className="travel-options">
          {t.comparisons.map((e, i) => (
            <Estimate key={i} e={e} />
          ))}
        </div>
      </section>
      <section>
        <h3>3. Saved itinerary and permission</h3>
        <p>
          Previous-day permission:{' '}
          {t.departure_permission ? 'Received' : 'Not requested'}. This
          permission alone does not authorize a reservation.
        </p>
        <button
          className="button secondary"
          disabled={disabled || t.departure_permission}
          onClick={() => void c.run('request_departure_change')}
        >
          Ask Daniel for previous-day departure
        </button>
        <button
          className="button secondary"
          disabled={disabled}
          onClick={() => void c.run('request_hotel_exception')}
        >
          Ask about a hotel budget exception
        </button>
        {p ? (
          <>
            <p>
              <strong>
                Revision {p.revision} · {p.status} · Approval:{' '}
                {p.approval.replaceAll('_', ' ')}
              </strong>
            </p>
            <p>{p.recommendation}</p>
            <Estimate e={p.evaluation} />
            <button
              className="button primary"
              disabled={disabled || p.status === 'reserved'}
              onClick={() => void c.run('request_travel_approval')}
            >
              Request approval for this exact itinerary and cost
            </button>
            <button
              className="button secondary"
              disabled={
                disabled || p.status !== 'approved' || !t.alert_acknowledged
              }
              onClick={() => void c.run('reserve_travel')}
            >
              Confirm fictional reservation
            </button>
            <p>
              Any revised selection needs fresh approval. An approval request is
              not a booking.
            </p>
          </>
        ) : (
          <p>
            No saved itinerary. Choose options and save your recommendation
            above.
          </p>
        )}
        {t.reservation && (
          <>
            <h4>Fictional reservation: {t.reservation.status}</h4>
            <p>
              Reference {t.reservation.id} · {naira(t.reservation.total_ngn)}
            </p>
            {t.reservation.status === 'reserved' &&
              (cancel ? (
                <>
                  <p>
                    Cancel this fictional reservation? The simulated airline
                    change fee is {naira(q.change_fee_ngn)}; non-refundable
                    hotel charges may also remain. These costs will be included
                    in your next estimate.
                  </p>
                  <button
                    className="button secondary"
                    disabled={disabled}
                    onClick={async () => {
                      if (await c.run('cancel_travel')) setCancel(false)
                    }}
                  >
                    Confirm cancellation
                  </button>
                  <button
                    className="button secondary"
                    onClick={() => setCancel(false)}
                  >
                    Keep reservation
                  </button>
                </>
              ) : (
                <button
                  className="button secondary"
                  disabled={disabled}
                  onClick={() => setCancel(true)}
                >
                  Cancel fictional reservation
                </button>
              ))}
          </>
        )}
      </section>
      <section>
        <h3>4. Update Daniel</h3>
        {c.data?.tools?.records && (
          <p>
            Use Travel update in Work notes below. Include the current itinerary
            status, costs and what you will do next.
          </p>
        )}
        <form
          hidden={!!c.data?.tools?.records}
          onSubmit={async (e) => {
            e.preventDefault()
            if (await c.run('travel_update', { body: update })) setUpdate('')
          }}
        >
          <label>
            Verified facts, costs, risks and next steps
            <textarea
              required
              maxLength={5000}
              disabled={disabled}
              value={update}
              onChange={(e) => setUpdate(e.target.value)}
            />
          </label>
          <button className="button primary" disabled={disabled}>
            Send travel update
          </button>
        </form>
        <details>
          <summary>No feasible replacement available?</summary>
          <p>
            Explain the specific constraint and ask Daniel for a decision. The
            workplace checks available routes, including those that could use
            departure-day permission. Your explanation remains your own
            assessment.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void c.run('escalate_travel', { explanation })
            }}
          >
            <label>
              Constraint and proposed next step
              <textarea
                required
                maxLength={2000}
                disabled={disabled}
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
              />
            </label>
            <button className="button secondary" disabled={disabled}>
              Escalate no feasible routing
            </button>
          </form>
          {t.no_solution && (
            <p>
              No available routing verified. Your escalation is recorded; no
              reservation was invented.
            </p>
          )}
        </details>
      </section>
      <p>
        When your saved work is ready, use Finish mission below. Submission
        preserves your actions; it does not issue a grade or certificate.
      </p>
    </section>
  )
}
