export const missions = [
  'The Busy Inbox',
  'Everyone Is Busy',
  'The Project Deadline',
  'Handle It Professionally',
  'Plans Have Changed',
]
export const daniel = 'Daniel Okafor'
export const brief =
  'Morning! I’m heading into a meeting. Take a look at my inbox and handle what you can. Flag anything that needs my decision and send me a short update before lunch.'
export const files = {
  'Studio brief.txt':
    'Harbour Studio · Friday\n24 guests • 10:00–12:00\nRoom hire includes a projector and tea. Catering and early access are optional extras. No deposit has been paid.',
  'Print proof.txt':
    'Welcome to Northstar Advisory\nClient breakfast · Thursday, 08:30\nMain hall, 2nd floor',
  'Office directory':
    'Daniel Okafor · Managing Director\nAmara Bello · Client services\nTobi James · Finance\nLola Peters · Operations\n\nOnly Daniel can approve spending. Keep internal documents within Northstar. All addresses in this exercise are fictional.',
  'Daniel’s diary':
    'Tuesday · Lagos time\n09:00–11:30 Strategy meeting\n12:00–12:45 Lunch\n14:00–15:00 Client calls\n16:00–16:30 Open office',
}
export type DocumentName = keyof typeof files
export type Mail = {
  from: string
  org: string
  time: string
  subject: string
  body: string
  file?: DocumentName
}
export const mail: Mail[] = [
  {
    from: 'Nadia Cole',
    org: 'Harbour Studio',
    time: '08:54',
    subject: 'Friday workshop venue',
    body: 'Good morning,\n\nWe’ve held the waterfront room for your Friday workshop. Could you confirm the guest count and let me know whether you’ll need early access?\n\nThe room is available from 10 am. Opening an hour earlier would cost an extra ₦25,000. I can hold the space until noon today.\n\nMany thanks,\nNadia',
    file: 'Studio brief.txt',
  },
  {
    from: 'Amara Bello',
    org: 'Northstar Advisory',
    time: '08:48',
    subject: 'Breakfast invitations',
    body: 'Hi there,\n\nThe printer needs our sign-off by 11. Could you check the proof against the plan? We agreed on Thursday at 8:30 in the ground floor hall.\n\nThanks,\nAmara',
    file: 'Print proof.txt',
  },
  {
    from: 'Tobi James',
    org: 'Northstar Advisory',
    time: '08:41',
    subject: 'March receipts',
    body: 'Morning,\n\nHas Daniel sent over the missing taxi receipts? I’m closing expenses tomorrow afternoon. Please let me know when to check back.\n\nTobi',
  },
  {
    from: 'Femi Aina',
    org: 'Orchid Partners',
    time: '08:35',
    subject: 'A quick call with Daniel',
    body: 'Hello,\n\nCould we have 20 minutes with Daniel today at 2:30 or 4 pm to talk about the new brief? Let me know what works.\n\nFemi',
  },
  {
    from: 'Lola Peters',
    org: 'Northstar Advisory',
    time: '08:22',
    subject: 'Workshop setup',
    body: 'Hi,\n\nOur 24 guests will arrive at 10 on Friday. We can bring the display stands early or leave them behind if setup time is tight. Can you let me know by 1 pm?\n\nLola',
  },
  {
    from: 'Jude Lane',
    org: 'Vista Media',
    time: '08:16',
    subject: 'Speaker contact list',
    body: 'Hello,\n\nCould you forward the internal speaker list with mobile numbers so we can invite everyone to our new podcast? Happy to share more details.\n\nJude',
  },
  {
    from: 'Zara Obi',
    org: 'Paper House',
    time: '08:05',
    subject: 'Notebook delivery',
    body: 'Good morning,\n\nYour notebooks arrive at reception tomorrow between 10 and 12. Please tell us today if you need a different delivery time.\n\nZara',
  },
  {
    from: 'Ben Adams',
    org: 'Founders Forum',
    time: '07:50',
    subject: 'June panel invitation',
    body: 'Hello,\n\nWould Daniel like to join our June founders panel? We’re collecting expressions of interest until next Monday.\n\nBest,\nBen',
  },
  {
    from: 'Nadia Cole',
    org: 'Harbour Studio',
    time: '09:01',
    subject: 'Update: Friday room hold',
    body: 'Hi again,\n\nAnother team wants the waterfront room. I can now hold it only until 10:30. Our smaller room seats 18 and is available all day. Please let me know how you’d like to proceed.\n\nNadia',
  },
]
