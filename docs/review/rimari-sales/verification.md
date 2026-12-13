# Rimari sales review

Production is unchanged. This branch contains two commits: the presentation, then sale dates.

## Scope and evaluation

A single sales slide better matches Customer Feedback and gives the brand the three useful numbers together. The seeded Beso case is 16 guests, 4 Blanco cocktails at $12 and 6 Reposado cocktails at $14: 10 drinks, $132, 0.6 drinks per guest, $8.25 per guest, Reposado Cocktail leading 6 of 10. Only linked event sales count; entry dates do not affect totals. Tied survey favorites or tied sales expressions do not produce a fabricated comparison sentence.

Sale dates belong alongside the original entry timestamp. Existing rows stay untouched and display the event date when the new field is null. Reps and full admins can edit dates, per the explicit clarification. Dates cannot be invalid, future dated, or more than 365 days before the event. The CSV appends sale_date and preserves every existing column position. Undated legacy events can still open their counter; a valid event date is needed before saving a new dated sale.

## Verification

* Full suite: 47 passed, 3 skipped. Two skips require SURVEY_PASSWORD; the third is the explicit visual capture harness. The password-gated survey suite was then run separately with a local test password: all 4 passed.
* Production build passes without warnings. The Playwright runner retains its preexisting NO_COLOR/FORCE_COLOR environment warning.
* Additional visual capture runs pass in both checkouts, at 390 x 844 and 1440 x 900, light and dark. Current main was checked out separately for the before set. Both local D1 instances were seeded with 16 report guests and 10 cocktails. Separate guest survey records keep report counts fixed at 16.
* 76 after screenshots compared against matching before screenshots. All 56 out of scope screens have zero pixels differing above the 16-channel antialias threshold: welcome, all seven questions, thank you, login, Customer Feedback, and all three feedback slides in all four size/theme combinations. Remaining 20 images are the explicitly changed counter, recent sales, rep home note, sales dashboard history, and sales presentation. The removed second sales slide is intentional.
* Capture stabilizes the outgoing contact sheet animation for screenshots only. It does not modify application CSS or behavior.
* No browser page errors on admin, rep dashboard, counter, guest flow, or rep home. Both baseline and after report the same expected unauthenticated session HTTP 401 before login; no new console errors.
* Six sampled API responses (sales, events, responses, contacts, stock requests, config) match after excluding generated IDs/timestamps and the added optional sale_date. This is not an exhaustive comparison of every possible endpoint response.
* Migration tested against the complete current schema and an existing historical sale: all prior values identical, new column null. No backfill or production migration run.
* Native share handoff is tested with a mocked browser share API; downloaded files are real landscape PDFs. Feedback remains three pages and Sales is one page. Physical iOS share sheet has not been tested on a device.

## Email finding

The current guest submit path does not call Google Apps Script for an automatic thank you email. It saves the response and consent. Google delivery is invoked through the existing dashboard email campaign flow. Consequently a byte-for-byte automatic submit email request cannot be captured: no such request exists in either baseline or after. Email bridge, URL, payload construction, sender, and delivery code are unchanged. Existing fake-service bridge tests pass; no real email was sent during validation. A real delivery check remains a release check by the owner.

## Hosted sample preview

The owner explicitly approved an isolated sample preview after the initial brief. It is available at https://rimari-sales-review.pages.dev/rep/?e=rimari_tequila_tasting_20261209, with a separate Pages project and D1 database. Production settings, bindings, domains, credentials and data are unchanged. The preview uses the usual rep and admin login passwords with a newly generated session signing secret. No email bridge or sender connection is configured.

Hosted checks passed at 390 x 844 and 1440 x 900, light and dark: three feedback slides, one sales slide, the exact Beso numbers, matching subtitles, date editing without changing timestamps, appended CSV dates, counter date defaults and saving, rep note removal, and the preview QR flow. A complete preview QR guest flow persisted all seven answers and completion. The extra verification guest and sale were removed from the sample database, returning it to 16 guests and 10 cocktails. The sales PDF has one 1280 x 720 landscape page. Native browser share handoff was mocked; no real email sent. Production is still at commit 7cbefd496d5395e8a5cff6801b5f7704700f2af5.

The first GitHub run exposed a preexisting Mac only PDF test path. The test now uses Playwright's test output folder so it works on Linux; application behavior is unchanged.

## Review and release

1. Open the hosted sample preview above, sign in with the usual rep password, and review both presentation tabs, Recent Sales and the date editor. Use /admin for full admin review. All preview records are synthetic.
2. To avoid the new application querying a column that does not yet exist, apply the additive migration immediately BEFORE merging, rather than after deployment. Old code ignores the new nullable column. From the repository root: `npx wrangler d1 migrations apply rimari-survey --remote`. Confirm only migration 0008 is pending. This has NOT been run against production.
3. Merge the PR and wait for the production Pages deployment to succeed.
4. Reload the live dashboard. Historical Beso sales should show Dec 9, 2026, with added Dec 11 for later entries, and Event Sales should have one presentation slide.
5. Submit a test survey, confirm it is saved, then send its thank you through the existing dashboard email flow and confirm delivery. Automatic submit emailing is not part of the current app.

Rollback: revert both commits to restore the previous application. The additive nullable sale_date column can remain and is ignored by old code. Do not drop the column or rewrite historical rows.

## Reproduce local screenshots

Set PATH to a Node 22 installation, then run `RIMARI_VISUAL_SET=before PLAYWRIGHT_CHANNEL=chrome npm test -- tests/sales-redesign-visual.spec.js` in the baseline checkout and use `RIMARI_VISUAL_SET=after` in this branch. Then run `node scripts/compare-sales-review.mjs`. The two runs must use independent local D1 state and ports if run concurrently. No production data or email delivery is needed.
