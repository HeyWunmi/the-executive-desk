// Avoid publishing Playwright traces, screenshots, credentials or private page text.
export default class SafeReporter {
  executed = 0
  onBegin(_config, suite) {
    console.log(`Prepared browser cases: ${suite.allTests().length}`)
  }
  onTestEnd(test, result) {
    this.executed++
    console.log(
      `${test.parent.project().name}: ${test.title}: ${result.status}`,
    )
  }
  onEnd(result) {
    if (!this.executed)
      console.log('Discovery/configuration only: no hosted checks executed.')
    else
      console.log(
        `Hosted browser checks: ${result.status}. Investigate failures privately; no raw errors or page content logged.`,
      )
  }
}
