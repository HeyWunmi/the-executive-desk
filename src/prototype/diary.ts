// Synthetic practice data only. Live calendars must use authorized scenario state.
export const tuesday = [
  {
    start: '09:00',
    end: '11:30',
    title: 'Strategy meeting',
    location: 'Northstar · Boardroom',
    status: 'Confirmed',
  },
  { start: '11:30', end: '12:00' },
  {
    start: '12:00',
    end: '12:45',
    title: 'Lunch',
    location: 'Northstar · Staff lounge',
    status: 'Personal block',
  },
  { start: '12:45', end: '14:00' },
  {
    start: '14:00',
    end: '15:00',
    title: 'Client calls',
    location: 'Video conference',
    status: 'Confirmed',
  },
  { start: '15:00', end: '16:00' },
  {
    start: '16:00',
    end: '16:30',
    title: 'Open office',
    location: 'Northstar · Daniel’s office',
    status: 'Open for proposals',
  },
  { start: '16:30', end: '17:00' },
] as const

export const diaryText = [
  'Tuesday · Lagos time',
  ...tuesday.flatMap((slot) =>
    'title' in slot ? [`${slot.start}–${slot.end} ${slot.title}`] : [],
  ),
].join('\n')
