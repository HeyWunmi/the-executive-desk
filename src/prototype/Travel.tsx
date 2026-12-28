import { intent } from './intent'
import { Field, Messages, type Props } from './practice'
export const travelBrief =
  'I’m presenting in Abuja next Tuesday at 11:30. Compare flights, accommodation and transfers. Send me an itinerary for approval, then keep me informed if anything changes.'
const outbound = [
  {
    code: 'Palm 12',
    day: 'Mon 15 Jun',
    start: '17:00',
    end: '18:15',
    price: 84000,
  },
  {
    code: 'Sunbird 20',
    day: 'Tue 16 Jun',
    start: '06:45',
    end: '08:00',
    price: 102000,
  },
  {
    code: 'Palm 26',
    day: 'Tue 16 Jun',
    start: '08:30',
    end: '09:45',
    price: 89000,
  },
]
const inbound = [
  {
    code: 'Sunbird 31',
    day: 'Wed 17 Jun',
    start: '15:00',
    end: '16:15',
    price: 85000,
  },
  {
    code: 'Palm 39',
    day: 'Wed 17 Jun',
    start: '18:30',
    end: '19:45',
    price: 97000,
  },
]
const hotels = [
  {
    name: 'Cedar Court',
    price: 64000,
    terms: '5 min walk · Free cancellation through 14 Jun',
  },
  {
    name: 'Arch House',
    price: 48000,
    terms: '20 min shuttle included · Non-refundable',
  },
]
const transfers = [
  { name: 'Dedicated car', price: 34000, minutes: 45 },
  { name: 'Shared van', price: 18000, minutes: 75 },
]
const money = (n: number) => '₦' + n.toLocaleString('en-US')
const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
export function trip(f: PracticeFields) {
  const out = outbound[Number(f.out || 0)],
    back = inbound[Number(f.back || 0)],
    hotel = hotels[Number(f.hotel || 0)],
    ride = transfers[Number(f.ride || 0)]
  const nights = out === outbound[0] ? 2 : 1
  const total =
    out.price + back.price + hotel.price * nights + ride.price + 12000
  const summary = [
    out.day + ' ' + out.code,
    back.day + ' ' + back.code,
    hotel.name + ' × ' + nights,
    ride.name,
    money(total),
  ].join(' · ')
  const arrival = 690 - mins(out.end) - 30 - ride.minutes
  const departure = mins(back.start) - 780 - ride.minutes - 90
  return { out, back, hotel, ride, nights, total, summary, arrival, departure }
}
type PracticeFields = Props['state']['fields']
export function Travel(props: Props) {
  const { state, patch } = props
  const f = state.fields
  const { out, back, hotel, ride, nights, total, summary, arrival, departure } =
    trip(f)
  const tab = f.tab || 'Itinerary'
  const ids = ['out', 'back', 'hotel', 'ride'].map((k) => Number(f[k] || 0))
  const cancelled = f.cancelled === out.code
  const current = f.plan === summary
  const status = cancelled ? 'Flight withdrawn' : current ? f.status : 'Draft'
  function select(key: string, i: number) {
    if ((f[key] || '0') !== String(i))
      patch({ [key]: String(i), status: 'Draft', plan: '' })
  }
  function flights(title: string, key: string, rows: typeof outbound) {
    return (
      <>
        <h2>{title}</h2>
        {rows.map((row, i) => (
          <button
            className="document"
            key={row.code}
            aria-pressed={Number(f[key] || 0) === i}
            disabled={row.code === f.cancelled}
            onClickCapture={() => intent('selection', key, i)}
            onClick={() => select(key, i)}
          >
            {row.code} · {money(row.price)}
            <small>
              {row.day} · {row.start}–{row.end} ·{' '}
              {row.code === f.cancelled ? 'Cancelled' : 'Direct · 75 min'}
            </small>
          </button>
        ))}
      </>
    )
  }
  return (
    <>
      <h1>Lagos to Abuja</h1>
      <p>15–17 June 2026 · WAT (UTC+1) throughout · Fictional options</p>
      <div className="switches">
        {['Itinerary', 'Flights', 'Stay & rides', 'Messages'].map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            onClick={() => patch({ tab: t })}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="row">
        <strong>{status}</strong>
        <strong>{money(total)} / ₦360,000</strong>
      </div>
      {tab === 'Flights' && (
        <>
          {flights('Outbound · LOS → ABV', 'out', outbound)}
          {flights('Return · ABV → LOS', 'back', inbound)}
          <small>Economy · Fees included · Changes before departure only</small>
        </>
      )}
      {tab === 'Stay & rides' && (
        <>
          <h2>Hotel · {nights} night(s)</h2>
          {hotels.map((h, i) => (
            <button
              key={h.name}
              className="document"
              aria-pressed={hotel === h}
              onClickCapture={() => intent('selection', 'hotel', i)}
              onClick={() => select('hotel', i)}
            >
              {h.name} · {money(h.price)} per night<small>{h.terms}</small>
            </button>
          ))}
          <h2>Airport transfers · Abuja</h2>
          {transfers.map((r, i) => (
            <button
              className="document"
              key={r.name}
              aria-pressed={ride === r}
              onClickCapture={() => intent('selection', 'ride', i)}
              onClick={() => select('ride', i)}
            >
              {r.name} · {money(r.price)} return
              <small>{r.minutes} min each way · Direct to hotel or venue</small>
            </button>
          ))}
        </>
      )}
      {tab === 'Messages' && (
        <Messages
          {...props}
          people={['Travel office', 'Conference host']}
          answers={[
            'Only flights still listed as available can be proposed.',
            'The speaker room opens at 11:00. The final session ends at 13:00 Wednesday.',
          ]}
        />
      )}
      {tab === 'Itinerary' && (
        <>
          <p>
            Tuesday presentation at Civic Hall, 11:30. Arrive 30 minutes early.
            Wednesday finish at 13:00. Allow 30 minutes to exit the airport and
            90 minutes to check in. Daniel prefers a short walk and flexible
            rates.
          </p>
          <section className="paper">
            <h2>Trip estimate</h2>
            <p>
              {out.day} · {out.code} · {out.start}–{out.end} ·{' '}
              {money(out.price)}
              <br />
              {back.day} · {back.code} · {back.start}–{back.end} ·{' '}
              {money(back.price)}
              <br />
              {hotel.name} · {nights} × {money(hotel.price)}
              <br />
              {ride.name} · {money(ride.price)}
              <br />
              Lagos local transport · ₦12,000
            </p>
            <small>
              Time before presentation after airport transfer ·{' '}
              {nights === 2 ? 'Previous evening arrival' : arrival + ' min'}
              <br />
              Time left after return transfer and check-in allowance ·{' '}
              {departure} min
            </small>
          </section>
          <Field
            label="Recommendation for Daniel"
            value={f['draft:trip']}
            onChange={(v) => patch({ 'draft:trip': v })}
          />
          <div className="switches">
            <button
              className="outline"
              onClick={() => (
                intent('compare', ...ids),
                patch({ compare: summary }, 'Saved comparison · ' + summary)
              )}
            >
              Save for comparison
            </button>
            <button
              className="primary"
              disabled={
                cancelled || !f['draft:trip']?.trim() || status === 'Approved'
              }
              onClick={() => {
                intent('propose', ...ids, f['draft:trip'])
                const decision = !state.changed
                  ? 'Withdrawn by airline'
                  : total > 360000 ||
                      departure < 0 ||
                      (nights === 1 && arrival < 30)
                    ? 'Daniel requested a revision'
                    : 'Approved'
                patch(
                  {
                    plan: summary,
                    status: decision,
                    'draft:trip': '',
                    ...(!state.changed ? { cancelled: out.code } : {}),
                  },
                  'Proposed · ' +
                    summary +
                    '\n' +
                    f['draft:trip'] +
                    '\n' +
                    decision,
                  true,
                )
              }}
            >
              Request trip approval
            </button>
          </div>
          {f.compare && <p>Saved option · {f.compare}</p>}
          <small>
            Daniel reviews the exact itinerary. Changing selections requires a
            new request. No bookings or payments.
          </small>
        </>
      )}
    </>
  )
}
