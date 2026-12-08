# Beginner workflow — before and after

All captures use public synthetic fixtures and local SQL, not confidential scenarios or real candidate scores. “Before” captures come from PR #6 commit `803cccd`; “after” captures show this improvement pass. The synthetic fixture uses an unvalidated policy with zero-point safety gates and displays **Pilot result — not a certification**. A separate unit test confirms that even a test-only policy returning pass retains the pilot label.

| Screen            | Before                                 | After                                                                             |
| ----------------- | -------------------------------------- | --------------------------------------------------------------------------------- |
| Desktop workplace | [Before](before/workspace-desktop.png) | [After](after/workspace-desktop.png)                                              |
| Mobile workplace  | [Before](before/workspace-mobile.png)  | [After](after/workspace-mobile.png)                                               |
| Desktop results   | [Before](before/results-desktop.png)   | [After](after/results-desktop.png)                                                |
| Mobile results    | [Before](before/results-mobile.png)    | [After](after/results-mobile.png)                                                 |
| Untimed practice  | New in this pass                       | [Desktop](after/orientation-desktop.png) · [Mobile](after/orientation-mobile.png) |

[UX audit, scoring investigation, migration and acceptance notes](../../assessment/BEGINNER_REVIEW.md).
