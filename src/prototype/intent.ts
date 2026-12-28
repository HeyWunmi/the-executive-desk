// Optional one-way local test interface. No network, persistence or scoring here.
export function intent(type: string, ...args: (string | number | boolean)[]) {
  window.dispatchEvent(
    new CustomEvent('northstar-command', { detail: { type, args } }),
  )
}
export const reports = [
  ['Waiting for a decision', 'All matters resolved', 'New deadline received'],
  ['Awaiting consent', 'Meeting confirmed', 'Attendees notified'],
  ['Delivery at risk', 'Everything delivered', 'Awaiting figures'],
  ['Awaiting approval', 'Sent to Finance', 'Payment complete'],
  ['Itinerary proposed', 'Itinerary approved', 'Reservation paid'],
]
