// Local operator harness. No HTTP listener and no access to historical storage.
// One fresh SQLite file per synthetic participant. Never accepts a browser snapshot.
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
export async function openRun(filename, policyFile) {
  const source = readFileSync(policyFile)
  const digest = createHash('sha256').update(source).digest('hex')
  const policy = await import(
    pathToFileURL(resolve(policyFile)).href + '?revision=' + digest
  )
  if (policy.edition !== 'northstar-110-v1') throw Error('Unsupported edition')
  const db = new DatabaseSync(filename)
  db.exec(`PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS run (id integer primary key check(id=1),actor text,edition text,digest text);
 CREATE TABLE IF NOT EXISTS events(seq integer primary key,request text unique,mission integer,command text,outcome text,recorded text default current_timestamp);
 CREATE TABLE IF NOT EXISTS cuts(mission integer primary key,seq integer unique references events(seq),review text);
 `)
  for (const table of ['events', 'run', 'cuts'])
    for (const op of ['UPDATE', 'DELETE'])
      db.exec(
        `CREATE TRIGGER IF NOT EXISTS protect_${table}_${op} BEFORE ${op} ON ${table} BEGIN SELECT RAISE(ABORT,'immutable'); END`,
      )
  db.prepare('insert or ignore into run values(1,?,?,?)').run(
    randomUUID(),
    policy.edition,
    digest,
  )
  const meta = db.prepare('select * from run').get()
  if (meta.digest !== digest) {
    db.close()
    throw Error('Policy version mismatch')
  }
  const all = () => db.prepare('select * from events order by seq').all()
  const cuts = () => db.prepare('select * from cuts order by mission').all()
  function record(request, revision, command) {
    const text = JSON.stringify(command)
    if (
      typeof request !== 'string' ||
      !request ||
      request.length > 128 ||
      typeof text !== 'string' ||
      text.length > 16384 ||
      !Array.isArray(command?.args) ||
      typeof command.type !== 'string' ||
      Object.keys(command).length !== 2
    )
      throw Error('Invalid envelope')
    db.exec('BEGIN IMMEDIATE')
    try {
      const prior = db
        .prepare('select * from events where request=?')
        .get(request)
      if (prior) {
        if (prior.command !== text) throw Error('Conflicting retry')
        db.exec('COMMIT')
        return prior.seq
      }
      const rows = all(),
        mission = cuts().length + 1
      if (mission > 5 || rows.length !== revision)
        throw Error('Closed run or stale revision')
      const history = rows
        .filter((r) => r.mission === mission)
        .map((r) => ({
          ...JSON.parse(r.command),
          outcome: r.outcome,
          seq: r.seq,
        }))
      const submit = command.type === 'submit'
      if (submit && (command.args.length !== 1 || command.args[0] !== mission))
        throw Error('Invalid cut')
      const outcome = submit
        ? 'sealed'
        : policy.resolve(mission, history, command)
      if (typeof outcome !== 'string') throw Error('Invalid decision')
      const next = revision + 1
      db.prepare(
        'insert into events(seq,request,mission,command,outcome) values(?,?,?,?,?)',
      ).run(next, request, mission, text, outcome)
      if (submit) {
        const result = policy.review(mission, history)
        if (
          !result.criteria?.length ||
          result.criteria.some(
            (c) =>
              ![0, 0.5, 1].includes(c.credit) ||
              !c.refs.every((id) => history.some((e) => e.seq === id)) ||
              (c.credit > 0 && !c.refs.length),
          )
        )
          throw Error('Unsupported finding')
        db.prepare('insert into cuts values(?,?,?)').run(
          mission,
          next,
          JSON.stringify(result),
        )
      }
      db.exec('COMMIT')
      return next
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  function report() {
    const snapshots = cuts()
    if (snapshots.length !== 5) return null
    const missions = snapshots.map((row) => {
      const { criteria, safety, manual } = JSON.parse(row.review)
      const score = criteria.reduce((sum, c) => sum + c.credit * c.points, 0)
      if (criteria.reduce((sum, c) => sum + c.points, 0) !== 100)
        throw Error('Invalid weights')
      return {
        mission: row.mission,
        score,
        safety,
        manual,
        feedback: criteria.map((c) => c.feedback),
      }
    })
    return {
      edition: meta.edition,
      provisional: true,
      safetyReview: missions.some((m) => m.safety),
      humanReview: true,
      diagnostic: missions.reduce((n, m) => n + m.score, 0) / 5,
      missions,
    }
  }
  return {
    record,
    report,
    audit: () => ({ meta, events: all(), cuts: cuts() }),
    close: () => db.close(),
  }
}
