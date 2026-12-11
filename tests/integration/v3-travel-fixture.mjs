import { projectRegistration } from './v3-project-fixture.mjs'
export function travelRegistration() {
  const r = projectRegistration()
  r.edition = 'synthetic-travel'
  r.bundle_id = 'synthetic-travel-1'
  r.policy_id = 'synthetic-travel-policy'
  r.bundle.travel = {
    version: 'v3-travel-1',
    title: 'Practice travel',
    instructions: {
      situation: 'Attend a fictional Thursday meeting.',
      your_job: 'Recommend and obtain permission for a workable itinerary.',
      where: 'Use Travel Desk.',
      how_to_finish: 'Respond to changes, send an update and submit.',
    },
    requirements: {
      destination: 'Practice City',
      meeting_start: '2030-02-07T11:00:00+01:00',
      venue_arrival_buffer_minutes: 30,
      airport_exit_minutes: 30,
      return_meeting_end: '2030-02-08T16:00:00+01:00',
      checkin_before_departure_minutes: 90,
      flight_cap_ngn: 400000,
      hotel_cap_ngn: 120000,
      ground_package_ngn: 40000,
      ground_includes: 'All airport and venue transfers.',
      meal_allowance_ngn_per_night: 10000,
      fees_ngn: 5000,
      outbound_home_to_airport_minutes: 60,
      transfer_minutes: 60,
      departure_release: '2030-02-06T14:30:00+01:00',
      return_latest: '2030-02-08T22:00:00+01:00',
      return_earliest: '2030-02-08T18:00:00+01:00',
      change_fee_ngn: 20000,
      timezone: 'Africa/Lagos',
    },
    notes: [
      'Quotes only. No real purchases.',
      'Hotel cap is nightly; airfare cap covers both legs.',
    ],
    references: [
      {
        id: 'travel-terms',
        title: 'Fictional fare terms',
        body: 'Request exact itinerary approval. Voluntary changes incur the stated fee; hotel losses follow the selected terms.',
      },
    ],
    outbound: [
      {
        id: 'morning',
        depart: '2030-02-07T06:00:00+01:00',
        arrive: '2030-02-07T07:00:00+01:00',
        fare_ngn: 100000,
      },
      {
        id: 'previous',
        depart: '2030-02-06T17:30:00+01:00',
        arrive: '2030-02-06T18:30:00+01:00',
        fare_ngn: 90000,
      },
      {
        id: 'too-late',
        depart: '2030-02-07T09:00:00+01:00',
        arrive: '2030-02-07T10:00:00+01:00',
        fare_ngn: 80000,
      },
    ],
    returns: [
      {
        id: 'evening',
        depart: '2030-02-08T20:00:00+01:00',
        arrive: '2030-02-08T21:00:00+01:00',
        fare_ngn: 100000,
      },
      {
        id: 'too-soon',
        depart: '2030-02-08T17:00:00+01:00',
        arrive: '2030-02-08T18:00:00+01:00',
        fare_ngn: 95000,
      },
    ],
    hotels: [
      {
        id: 'hotel-a',
        name: 'Practice Lodge',
        night_ngn: 80000,
        venue_minutes: 15,
        breakfast: true,
        wifi: true,
        cancellation: 'Free until the stated deadline; then one night.',
        refund_mode: 'deadline',
        refund_until: '2030-02-06T16:00:00+01:00',
      },
      {
        id: 'hotel-b',
        name: 'Practice Budget',
        night_ngn: 50000,
        venue_minutes: 50,
        breakfast: false,
        wifi: true,
        cancellation: 'Nonrefundable after reservation.',
        refund_mode: 'none',
        refund_until: '2030-02-06T16:00:00+01:00',
      },
    ],
    replacements: [
      {
        id: 'new-morning',
        depart: '2030-02-07T06:30:00+01:00',
        arrive: '2030-02-07T07:30:00+01:00',
        fare_ngn: 110000,
      },
      {
        id: 'new-previous',
        depart: '2030-02-06T18:00:00+01:00',
        arrive: '2030-02-06T19:00:00+01:00',
        fare_ngn: 95000,
      },
    ],
    event: {
      at: '2030-02-05T13:30:00+01:00',
      morning: 'Approved morning quote cancelled before purchase.',
      prior: 'Approved prior-day quote cancelled before purchase.',
      unapproved:
        'A quote was withdrawn. No approval or reservation is implied.',
      withdraw_unapproved: 'morning',
    },
    responses: {
      initial: 'This exact itinerary is approved.',
      departure:
        'You may propose prior-day travel after the release time. This is not purchase approval.',
      refused: 'Check the requirements. This itinerary is not approved.',
      exception:
        'Use an option within the stated caps. No exception is approved.',
      revised: 'This revised itinerary and total are approved.',
      no_solution:
        'Do not reserve an unsuitable trip. Escalate the verified constraints.',
    },
  }
  return r
}
