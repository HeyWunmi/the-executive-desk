import { intent } from './intent'
import type { ReactNode } from 'react'

export type Practice = {
  fields: Record<string, string>
  history: string[]
  changed: boolean
}
export const empty: Practice = { fields: {}, history: [], changed: false }
export type Props = {
  state: Practice
  patch: (
    values: Record<string, string>,
    action?: string,
    disrupt?: boolean,
  ) => void
}
export function transition(
  state: Practice,
  values: Record<string, string>,
  action?: string,
  disrupt = false,
): Practice {
  return {
    fields: { ...state.fields, ...values },
    history: action ? [...state.history, action] : state.history,
    changed: state.changed || disrupt,
  }
}
export function Field({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (s: string) => void
  options?: string[]
}) {
  return (
    <label>
      {label}
      {options ? (
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {options.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      ) : (
        <textarea
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  )
}
export function Activity({ items }: { items: string[] }) {
  return (
    <section className="records">
      <h2>Activity</h2>
      {items.length ? (
        [...items].reverse().map((x, i) => <p key={i}>{x}</p>)
      ) : (
        <small>Nothing recorded yet.</small>
      )}
    </section>
  )
}
export function Messages({
  state,
  patch,
  people,
  answers,
  children,
}: Props & { people: string[]; answers: string[]; children?: ReactNode }) {
  const f = state.fields
  const person = f.person || people[0]
  const key = 'draft:' + person
  const topic = 'draft:subject:' + person
  return (
    <section className="messages">
      <h2>Team messages</h2>
      {children}
      <Field
        label="Recipient"
        value={person}
        options={people}
        onChange={(person) => patch({ person })}
      />
      <Field
        label="Subject"
        value={f[topic] || 'General update'}
        options={[
          'General update',
          'Request delivery estimate',
          'Confirm receipt',
          'Request access decision',
          'Request availability',
          'Authorize payment',
          'Confirm completion',
        ]}
        onChange={(v) => patch({ [topic]: v })}
      />
      <Field
        label="Message"
        value={f[key]}
        onChange={(v) => patch({ [key]: v })}
      />
      <button
        className="primary"
        onClickCapture={() =>
          intent('message', person, f[topic] || 'General update', f[key])
        }
        disabled={!f[key]?.trim()}
        onClick={() =>
          patch(
            { [key]: '', [topic]: '' },
            'To ' +
              person +
              ' · ' +
              (f[topic] || 'General update') +
              ' · ' +
              f[key] +
              '\n' +
              person +
              ' · ' +
              answers[people.indexOf(person)],
          )
        }
      >
        Send message
      </button>
      <small>Simulated correspondence · Scripted responses</small>
      <Activity items={state.history.filter((x) => x.startsWith('To '))} />
    </section>
  )
}
