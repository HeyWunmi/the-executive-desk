import { intent } from './intent'
import { Field, Messages, type Props } from './practice'
export const projectBrief =
  'The workshop pack is due today. Check what’s holding it up, coordinate with the owners and tell me what we can still deliver. You can prepare the distribution list and track the handover.'
const tasks = [
  [
    'Venue figures',
    'Tobi',
    '09:30',
    'Blocked',
    'Waiting for the revised supplier quote.',
  ],
  [
    'Cost summary',
    'Amara',
    '11:30',
    'Waiting',
    'The layout is ready. The numbers are still provisional.',
  ],
  [
    'Print pack',
    'Lola',
    '14:00',
    'Waiting',
    'The printer needs the final cost page.',
  ],
  [
    'Distribution list',
    'You',
    '12:00',
    'In progress',
    'Check the attendee list and record the handover.',
  ],
  ['Workshop agenda', 'Daniel', '09:00', 'Complete', 'Approved this morning.'],
]
const owners = ['Tobi', 'Amara', 'Lola']
const replies = [
  'The supplier now expects to send figures by noon. Nothing final yet.',
  'I need 45 minutes after the figures arrive.',
  'Printing takes 90 minutes once I receive the final file.',
]
export function Project(props: Props) {
  const { state, patch } = props
  const f = state.fields
  const i = Number(f.task || 0)
  const [title, owner, due, status, source] = tasks[i]
  const dependencies = [[], [0], [1, 4], [], []]
  const stage = (j: number) => f['stage' + j] || tasks[j][3]
  const complete = tasks.filter((_, j) => stage(j) === 'Complete').length
  const key = 'draft:note' + i
  const pending = stage(i)
  return (
    <>
      <h1>Friday workshop pack</h1>
      <p>
        Thursday · Handover {state.changed ? '13:30 (was 16:00)' : '16:00'} WAT
        · {complete} of {tasks.length} tasks marked complete
      </p>
      <progress
        aria-label="Tasks completed"
        max={tasks.length}
        value={complete}
      />
      <div className="switches">
        {['Board', 'Messages'].map((tab) => (
          <button
            aria-pressed={(f.tab || 'Board') === tab}
            key={tab}
            onClick={() => patch({ tab })}
          >
            {tab}
          </button>
        ))}
      </div>
      {f.tab === 'Messages' ? (
        <Messages {...props} people={owners} answers={replies}>
          <blockquote>
            Amara · 08:45 · Cost page waiting on Finance.
            <br />
            Lola · 08:55 · I’ve reserved the afternoon print run.
          </blockquote>
        </Messages>
      ) : (
        <>
          <div className="board">
            {['Waiting', 'Active', 'Complete'].map((column) => (
              <section key={column}>
                <strong>{column}</strong>
                {tasks.map(
                  ([name, who, time], j) =>
                    (stage(j) === 'Complete'
                      ? 'Complete'
                      : stage(j) === 'In progress'
                        ? 'Active'
                        : 'Waiting') === column && (
                      <button
                        key={name}
                        aria-pressed={i === j}
                        onClick={() => patch({ task: String(j) })}
                      >
                        {name}
                        <small>
                          {who} · {time}
                        </small>
                        <small>{stage(j)}</small>
                      </button>
                    ),
                )}
              </section>
            ))}
          </div>
          <section className="paper">
            <h2>{title}</h2>
            <small>
              {owner} · Due {due} WAT · {pending}
            </small>
            <p>{source}</p>
            <strong>Depends on</strong>
            {dependencies[i].length
              ? dependencies[i].map((j) => (
                  <button key={j} onClick={() => patch({ task: String(j) })}>
                    {tasks[j][0]} · {stage(j)}
                  </button>
                ))
              : 'No earlier tasks'}
            <p>
              Feeds into ·{' '}
              {tasks
                .filter((_, j) => dependencies[j].includes(i))
                .map((x) => x[0])
                .join(', ') || 'Handover'}
            </p>
            {status !== 'Complete' && (
              <>
                <Field
                  label="Tracking status"
                  value={f['choice' + i] || pending}
                  options={[
                    'Waiting',
                    'Blocked',
                    'In progress',
                    ...(owner === 'You' ? ['Complete'] : []),
                  ]}
                  onChange={(v) => patch({ ['choice' + i]: v })}
                />
                {owner !== 'You' && (
                  <small>Only the task owner can confirm completion.</small>
                )}
                <button
                  className="outline"
                  onClickCapture={() => intent('stage', i, f['choice' + i])}
                  disabled={!f['choice' + i] || f['choice' + i] === pending}
                  onClick={() =>
                    patch(
                      { ['stage' + i]: f['choice' + i] },
                      title +
                        ' · Tracking status changed to ' +
                        f['choice' + i],
                      true,
                    )
                  }
                >
                  Update status
                </button>
              </>
            )}
            <Field
              label="Project note"
              value={f[key]}
              onChange={(v) => patch({ [key]: v })}
            />
            <button
              className="primary"
              onClickCapture={() => intent('note', i, f[key])}
              disabled={!f[key]?.trim()}
              onClick={() =>
                patch(
                  {
                    [key]: '',
                    ['note' + i]: (f['note' + i] || '') + f[key] + '\n',
                  },
                  title + ' · Note · ' + f[key],
                  true,
                )
              }
            >
              Save note
            </button>
            <p>{f['note' + i]}</p>
            {owners.includes(owner) && (
              <button
                className="outline"
                onClick={() => patch({ tab: 'Messages', person: owner })}
              >
                Follow up with {owner}
              </button>
            )}
          </section>
        </>
      )}
    </>
  )
}
