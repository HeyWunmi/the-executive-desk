# Five-mission review captures

These screenshots use **public synthetic fixtures**, not confidential scenarios or real candidates. The displayed test pass/score verifies UI behavior only; private pilot policies remain unvalidated and show provisional results. Captures are committed so they can be reviewed on GitHub outside the development environment.

- [Desktop workplace](workspace-desktop.png)
- [Mobile workplace](workspace-mobile.png)
- [Desktop result](results-desktop.png)
- [Mobile result](results-mobile.png)

Validation: 90 unit/database tests, 10 Playwright tests across desktop and mobile, no WCAG 2 A/AA violations reported by the included axe scans. Lint, strict TypeScript, production build and public-build boundary scan passed. Local private-suite import smoke also passed. Live staging/PostgREST contention and independent grading calibration remain outstanding; see the [acceptance guide](../../assessment/FIVE_MISSIONS.md).
