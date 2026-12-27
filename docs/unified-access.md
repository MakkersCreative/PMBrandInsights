# One domain, three separate sites

| Address on rimaritequila.proofandmarket.com | Access |
| --- | --- |
| `/admin` | Brand admin password only |
| `/admin/reps/` | Brand team management and Access Requests |
| `/admin/sales/` | Brand admin sales counter |
| `/rep/` | Personal rep sign in or Create Account request |
| `/rep/dashboard/` | Assigned event reports for the signed in rep |
| `/rep/sales/` | Assigned event sales recorded under the signed in rep |
| `/survey/` | Existing guest survey and existing survey password rules |

The main address forwards to `/survey/` with its query and fragment intact. New survey QR codes use `/survey/`, including event and invite details. The guest markup, questions, CSS, password setting and email delivery code are unchanged.

The old rep domain forwards to the matching page on the primary domain. Its root goes to `/rep/` (or `/survey/` when it carries a guest invitation). Old `/admin/rep` links go to `/rep/dashboard/`; old `/sales/` links go to `/rep/sales/`. Query parameters and setup fragments survive. There is no redirect from the primary domain back to the old rep domain, including when the old REP_DOMAIN_ENABLED setting remains enabled. Unsafe writes directly to the retired domain are rejected; the normal page redirect opens forms on the new domain.

## Independent access

The new `rimari_admin_session` cookie and admin signature context accept only the brand admin password. Previous `rimari_session` cookies and the shared viewer password no longer grant access. The existing personal `rimari_rep_session` cookie remains account based. Neither sign in clears the other cookie, and each logout affects only its own session.

Rep reports call an explicit `/api/rep/` allowlist and require an active personal account and event assignment on every request. A rep session cannot authenticate `/api/admin/`; a brand admin session cannot authenticate `/api/rep/`. Brand and rep sales tokens are named, require their matching current session, and use separate staff endpoints. Shared sales endpoints and tokens are retired. Assignment removal, disabling and reset continue to revoke rep access.

Personal accounts are mandatory in this release. The old optional rollout switch has been removed from the UI. Its stored app_config value is left untouched for data preservation and is no longer an access control switch. Unused setup links, password hashes and guest invitations keep the existing signing secret and formats; no resets or backfill occur.

## Create Account and Access Requests

Create Account collects full name, email and Rep or Ambassador. It submits an access request, not a usable account. Valid submissions return the same message for new and existing emails. Requests are limited by IP and normalized email. No password or setup link is returned by this public endpoint.

In Reps & Ambassadors, Access Requests shows pending people. Approve opens event selection and then creates an invited account, its assignments and a single use setup link in one database transaction. The brand copies and privately shares that link; no email is sent automatically. Decline creates no account or access. Duplicate review attempts cannot create a second account or replace an existing account password. Activity records identify approvals and declines.

## Release gate: migration before merge

**Keep this PR in draft and do not merge during preview review.** Only the isolated sample database receives migration 0010 at this stage. Production remains on its current release and data.

After the user approves the preview, the release sequence is:

1. From the Rimari checkout, verify that `wrangler.toml` targets production `rimari-survey`, database ID `47629c03-a82b-4249-8969-dc902091f28d`.
2. Run `npx wrangler d1 time-travel info rimari-survey` and save the restore bookmark.
3. Run `npx wrangler d1 migrations list rimari-survey --remote`. Continue only if `0010_rep_access_requests.sql` is the only pending migration. Migration 0009 is already applied and must not be edited or reapplied manually.
4. **Before merging**, run `npx wrangler d1 migrations apply rimari-survey --remote` and save the output. Confirm no migrations remain pending, existing Beso counts are 16 guests and 10 drinks with $132 estimated drink sales, and existing settings/data have not been edited.
5. Only after migration success is recorded and GitHub checks pass, mark the PR ready and merge the reviewed commit. Wait for the production deployment to succeed.
6. Verify `/admin`, `/rep`, `/survey`, both old QR and new QR links, an unused setup link, both independent sessions, assigned event reports, CSVs, presentations and the sales counter on the primary domain. No production test guests or sales are required for read checks.

Migration `0010_rep_access_requests.sql` only adds the request table and index. It leaves migration 0009 and all existing tables, guests, sales, accounts, assignments, setup tokens and configuration untouched. Applying it before the previous application is replaced is safe because the previous application ignores that table.

Reverting the application leaves this additive table in place, but restores the previous routing and shared access rules. Review the access policy before an application rollback. Do not change the existing SESSION_SECRET during this release.

## Validation

The suite covers the new routes, redirect loops, root link parameter preservation, setup fragments, independent cookies and logouts, signed old shared credentials, wrong site data requests, rate limits and duplicate account messages, approval and decline, assignment isolation, named sales, exports and additive migration preservation. Existing guest, email, report, presentation, price and sale date checks now use the correct personal rep or brand context.

The isolated preview contains synthetic events and accounts only. The primary production domain must not be used to demonstrate sample survey submissions or sample sales.
