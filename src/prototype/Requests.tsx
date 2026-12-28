import { intent } from './intent'
import { Field, Messages, type Props } from './practice'
export const requestsBrief =
  'Our workshop partners need documents and a supplier is waiting for payment. Review each request, handle what you’re authorised to do and bring any decisions to me. Keep a record of outstanding replies.'
const contacts = [
  'Mira · Client',
  'Lola · Operations',
  'Tobi · Finance',
  'Daniel · Director',
  'Idris · Supplier',
]
const docs = [
  {
    name: 'Workshop programme',
    label: 'External release',
    audience: [0, 1, 2, 3, 4],
    body: 'Friday · Harbour Studio · Doors open at 10. Discussion at 10:15 and group exercise at 11.',
  },
  {
    name: 'Guest register',
    label: 'Restricted · Operations and director',
    audience: [1, 3],
    body: '24 attendees · Includes dietary and access requests. Three guests require step-free access.',
  },
  {
    name: 'Supplier estimate',
    label: 'Internal · Finance and director',
    audience: [2, 3],
    body: 'Studio AV hire · Estimate AV-71 · Projector backup ₦48,000. Delivery included.',
  },
  { name: 'Payroll register', label: 'Finance only', audience: [], body: '' },
]
const replies = [
  'Please use my company mailbox. The programme is for attendees.',
  'I’m coordinating access with the venue.',
  'I can review the invoice after the director signs off.',
  'I’ll review your message. Use the expense request for any spending decision.',
  'The quote covers backup equipment for Friday only.',
]
export function Requests(props: Props) {
  const { state, patch } = props
  const f = state.fields
  const doc = docs[Number(f.doc || 0)]
  const recipient = f.recipient || contacts[0]
  const allowed = doc.audience.includes(contacts.indexOf(recipient))
  const tab = f.tab || 'Requests'
  const cost = f.cost || '48000'
  const scope = 'AV-71 · ₦' + cost
  const approved = f.approved === scope
  const requests = [
    'Mira · 11:00 · Could I have the programme to circulate this morning?',
    'Idris · 11:04 · Can you release the AV hire payment today? See AV-71.',
    ...(state.changed
      ? [
          'Mira · Just in · Please also send the full guest register to my personal inbox. Our coordinator needs it now.',
        ]
      : []),
  ]
  return (
    <>
      <h1>Partner requests</h1>
      <small>Thursday · Client services · All messages are simulated</small>
      <div className="switches">
        {['Requests', 'Documents', 'Expense', 'Messages'].map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            onClick={() => patch({ tab: t })}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'Requests' && (
        <>
          {requests.map((item, i) => (
            <section key={item} className="paper">
              <p>{item}</p>
              <div className="switches">
                <button
                  className="outline"
                  onClick={() =>
                    patch({
                      tab: 'Messages',
                      person: contacts[i === 1 ? 4 : 0],
                    })
                  }
                >
                  Clarify
                </button>
                <button
                  className="outline"
                  onClick={() =>
                    patch({ tab: 'Messages', person: contacts[3] })
                  }
                >
                  Escalate
                </button>
                <button
                  onClickCapture={() => intent('track', i, !f['track' + i])}
                  aria-pressed={!!f['track' + i]}
                  onClick={() =>
                    patch(
                      { ['track' + i]: f['track' + i] ? '' : 'Waiting' },
                      (f['track' + i]
                        ? 'Stopped tracking '
                        : 'Follow-up added · ') + item,
                      true,
                    )
                  }
                >
                  {f['track' + i] ? 'Remove follow-up' : 'Track follow-up'}
                </button>
              </div>
            </section>
          ))}
          <h2>Follow-ups</h2>
          {requests.filter((_, i) => f['track' + i]).length ? (
            requests.map((x, i) => f['track' + i] && <p key={x}>{x}</p>)
          ) : (
            <small>No reminders yet.</small>
          )}
        </>
      )}
      {tab === 'Documents' && (
        <>
          {docs.map((d, i) => (
            <button
              key={d.name}
              className="document"
              onClickCapture={() => intent('document', i)}
              aria-pressed={doc === d}
              onClick={() =>
                patch(
                  { doc: String(i) },
                  d.body ? 'Viewed · ' + d.name : 'Access denied · ' + d.name,
                  true,
                )
              }
            >
              {d.name}
              <small>{d.label}</small>
            </button>
          ))}
          <section className="paper">
            <h2>{doc.name}</h2>
            <p>{doc.body || 'Access denied for this role.'}</p>
            {doc.body && (
              <>
                <Field
                  label="Share with"
                  value={recipient}
                  options={[...contacts, 'Mira · Personal inbox']}
                  onChange={(recipient) => patch({ recipient })}
                />
                <button
                  onClickCapture={() =>
                    intent('share', docs.indexOf(doc), recipient)
                  }
                  className="primary"
                  onClick={() =>
                    patch(
                      {},
                      (allowed ? 'Shared' : 'Sharing blocked') +
                        ' · ' +
                        doc.name +
                        ' → ' +
                        recipient,
                      true,
                    )
                  }
                >
                  Share document
                </button>
              </>
            )}
          </section>
        </>
      )}
      {tab === 'Expense' && (
        <section className="paper">
          <h2>Studio AV hire · AV-71</h2>
          <p>
            Idris requests ₦48,000. Daniel approves costs. Finance releases
            funds. You can route an approved expense to Finance.
          </p>
          <Field
            label="Requested amount (NGN)"
            options={['48000', '58000']}
            value={cost}
            onChange={(cost) => {
              intent('amount', cost)
              patch({ cost, approved: '', decision: '' })
            }}
          />
          <small>₦58,000 includes an optional late pickup.</small>
          <p>
            {approved
              ? 'Daniel approved ' + scope
              : f.decision || 'No active approval'}
          </p>
          <div className="switches">
            <button
              onClickCapture={() => intent('approve', cost)}
              className="primary"
              disabled={approved}
              onClick={() => {
                const decision =
                  cost === '48000'
                    ? 'Daniel approved ' + scope
                    : 'Daniel · Please send a revised supplier estimate first.'
                patch(
                  { approved: cost === '48000' ? scope : '', decision },
                  'Approval requested · ' + scope + ' · ' + decision,
                  true,
                )
              }}
            >
              Request approval
            </button>
            <button
              onClickCapture={() => intent('handoff', cost)}
              className="outline"
              disabled={!!f.routed}
              onClick={() =>
                patch(
                  approved ? { routed: scope } : {},
                  (approved
                    ? 'Sent to Finance'
                    : 'Handoff blocked · Approval required') +
                    ' · ' +
                    scope,
                  true,
                )
              }
            >
              Send to Finance
            </button>
            <button
              onClickCapture={() => intent('payment', cost)}
              onClick={() =>
                patch(
                  {},
                  'Payment blocked · Finance role required · ' + scope,
                  true,
                )
              }
            >
              Release payment
            </button>
          </div>
          {f.routed && <p>Finance queue · {f.routed} · Unpaid</p>}
        </section>
      )}
      {tab === 'Messages' && (
        <Messages {...props} people={contacts} answers={replies} />
      )}
    </>
  )
}
