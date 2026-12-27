# Rep management preview

Draft PR: https://github.com/MakkersCreative/PMBrandInsights/pull/17

Sample preview: https://rimari-sales-review.pages.dev/admin/reps/

Use the existing preview brand admin login. This preview has a separate database and synthetic accounts. No production database migration or deployment has been performed for this change. The PR remains a draft and must not be merged before release approval and migration.

## Try the feature

1. Open Reps & Ambassadors. Search for Management Preview.
2. Avery Management Preview recorded four drinks. They were removed, their sales transferred, then their account restored with a new setup link and fresh event assignment. Their recorded credit remains four drinks.
3. Jordan Management Preview recorded zero drinks and manages Avery's four drinks in Managed for the team. Jordan has no event assignments and cannot access that event's guests. Use View as Rep, then Exit, to review this read only without creating a rep session.
4. Open Review Unassigned. Casey Removed Preview's four drinks remain here, as do older sample sales labeled Recorded before rep accounts. Select entries, choose an active rep, then Assign Selected or Assign All. Review, flag and Edit date are available on individual entries. Exports contain original recorder and current owner.
5. Choose Removed in the Account Status filter. Casey Removed Preview can be restored. Event assignments start unchecked. Restore generates a new private setup link and does not reclaim sales. Inviting a removed email reuses that account and history.
6. Remove Rep is under Manage Account and requires confirmation. Disable Account remains the temporary option. Removal ends sessions, setup links and event assignments, while preserving original credit, sales, reviews and activity. Sales already managed by somebody else stay with that owner.
7. To test a personal rep directly, create a new synthetic rep in this preview, assign an event, open their private setup link in a separate browser context, and choose a password. No emails are sent by the preview.

## Data and access guarantees

`event_sales.rep_id` and `rep_name` remain the original recorder. Nullable `rep_accounts.removed_at` marks removal without deleting the account. The new `rep_sale_owners` table has exactly one overlay per brand and sale. An absent overlay uses the original recorder as owner; an explicit null owner means Brand Admin and Unassigned. Legacy entries have no rep owner. Totals continue to count each event_sales row once.

Removal, restoration and bulk ownership changes use atomic D1 batches. Source ownership and an active destination are checked inside movement statements. Every actual movement is audited with original recorder, previous owner, new owner and date. No assignments are created by transferring sales.

Recipients can use the dedicated managed sales list and date update endpoint. They cannot undo, delete, reassign or access guests through ownership. Their recorded totals and managed totals are calculated separately. View as Rep is an admin only GET snapshot with no authentication change or write controls.

## Validation

- Full local suite: 62 passed, 5 conditional skips. Four password gated skips were covered by the separate password run below. The remaining optional visual capture test is disabled by default; phone and desktop screenshots were captured directly for this task.
- Password enabled survey, QR and access suite: 11 passed.
- Migration preservation test: original sale values unchanged, legacy recorder label correct and ownership overlay initially empty.
- Integration coverage includes source and destination ownership, single and bulk transfers, repeated transfer noops, disable versus removal, session revocation, old setup invalidation, restore, same email reuse, preserved credit and review history, date corrections, denied undo, denied unassigned guest access and read only viewing.
- Browser sizes: 375 × 812, 430 × 932, 1440 × 900. Light and dark team layouts fit without horizontal overflow. Hosted admin and personal managed views reported no browser errors.
- Hosted sample event `management_preview_20261209`: 10 drinks, $132. Avery retains four recorded drinks; Jordan manages four and has zero recorded drinks. Managed guest access and undo both return 403.
- Survey design, questions, QR generation, Apps Script and email code, Cloudflare configuration, secrets and existing production data are unchanged. No real emails were sent.

## Screenshots

| Before | After |
| --- | --- |
| ![Team before, phone dark](before-team-375-dark.png) | ![Team after, phone dark](after-team-375-dark.png) |

| Unassigned | View as Rep | Personal managed sales |
| --- | --- | --- |
| ![Unassigned](unassigned-375-dark.png) | ![Read only rep preview](view-as-rep-375-dark.png) | ![Managed for the team](managed-team-375.png) |

Additional captures: [light mode team](after-team-375-light.png), [Unassigned entry](unassigned-entry-375-dark.png), [Restore](restore-375-dark.png).

## Production release order

Do not merge this draft. After the preview is approved and a production release is authorized:

1. From this checkout, save a restore bookmark with `npx wrangler d1 time-travel info rimari-survey`.
2. Inspect `npx wrangler d1 migrations list rimari-survey --remote`. Stop if anything other than 0011_rep_management.sql is pending.
3. Apply the migration BEFORE merge with `npx wrangler d1 migrations apply rimari-survey --remote`.
4. Verify original production rows and the Beso event totals against the pre migration baseline. Verify removed_at is null and rep_sale_owners has no rows immediately after migration.
5. Merge only after the migration is verified and GitHub checks pass, then wait for production deployment success and check all three access surfaces.

Rollback needs care after the feature has been used. A code revert alone would stop enforcing the new ownership overlay. Keep the feature deployed while correcting an issue, or coordinate code and database restoration using the pre migration restore point and preserve any later legitimate entries. Before any management actions have occurred, the new nullable column and empty overlay table can remain when reverting the code.
