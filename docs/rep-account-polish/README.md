# Rep account review fixes

Captured from the isolated sample preview before and after this change. No sample accounts, assignments or sales were changed during capture.

| Screen | Before | After |
| --- | --- | --- |
| Team on a 375px phone | ![Before team](before-team-375.png) | ![After team](after-team-375.png) |
| Scrolled results on a 375px phone | ![Before scrolled results](before-scrolled-results-375.png) | ![After scrolled results](after-scrolled-results-375.png) |
| Edit Profile on a 375px phone | ![Before profile](before-profile-375.png) | ![After profile](after-profile-375.png) |
| Team at 1440px | ![Before desktop team](before-team-1440.png) | ![After desktop team](after-team-1440.png) |

The results body now scrolls inside the dialog below a stationary header. Long emails stay on one line with an ellipsis; their full value is available in Edit Profile and as the text title.

Confirmation dialogs explain personal login rollout, shared access restoration, password reset and account disabling. Requiring personal logins includes the active account count and a warning when none are active.

![Confirmation on a 375px phone](after-confirmation-375.png)

Validation: 53 regression tests passed, with 4 conditional tests skipped in the default run. A separate password protected run passed all 5 access tests. Targeted tests cover email validation and duplicate rejection, preserved sales and assignments, email audit history, cancellation and confirmation, unassigned dashboard and export access, blocked sales recording and revoked sessions. Hosted checks covered canceled confirmations, unchanged sample team data, and layouts at 375px, 430px and 1440px in light and dark mode with no page errors.

No guest survey, Apps Script, Cloudflare settings, production data or migration changes were made in this follow up.
