// Run a single supervised synthetic journey. The browser never loads the policy.
import { chromium } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { openRun } from '../server/workplace-ledger.mjs'
const [html, policy, output] = process.argv.slice(2)
if (!output || existsSync(output))
  throw Error(
    'Provide standalone file, private policy and fresh local SQLite filename',
  )
process.umask(0o077)
const run = await openRun(output, policy)
const url = pathToFileURL(resolve(html)).href
const browser = await chromium.launch({
  headless: false,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
})
try {
  const page = await browser.newPage({ offline: true })
  let revision = 0
  let finish, fail
  const done = new Promise((resolve, reject) => {
    finish = resolve
    fail = reject
  })
  page.on('close', () => fail(Error('Closed before all submissions')))
  await page.exposeBinding('recordPractice', ({ frame }, command) => {
    try {
      if (frame !== page.mainFrame() || frame.url() !== url)
        throw Error('Unknown source')
      revision = run.record(randomUUID(), revision, command)
      if (command.type === 'submit' && run.report()) finish(run.report())
    } catch (e) {
      fail(e)
    }
  })
  await page.addInitScript(() => {
    window.addEventListener('northstar-command', (e) =>
      window.recordPractice(e.detail),
    )
  })
  await page.goto(url)
  console.log(
    'Supervised local simulation. Use the five missions in order. Avoid preview jumps and resets.',
  )
  console.log(JSON.stringify(await done, null, 2))
} finally {
  await browser.close()
  run.close()
}
