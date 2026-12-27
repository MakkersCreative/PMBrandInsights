# Individual reps and ambassadors

## Brand workflow

Open `/admin/reps/` and use the existing brand admin login. The dashboard also links to **Reps & Ambassadors**.

1. Choose **Invite a Rep**, enter the person's name and email, choose Rep or Ambassador, and select their events.
2. Copy the private setup link and share it directly with that person. The link works once and expires after 48 hours. No email is sent automatically.
3. The rep chooses a password or passphrase of at least 12 characters. They then use email and password on Rep Home.
4. Use **Verify Rep** after the brand has checked the person's identity. This is a manual brand approval, not an automatic email or identity check.
5. Use **View Rep Results** to review all of that person's events, sales, estimates, entry timestamps, and submission activity. Filter by event or export the rep CSV.
6. Mark an entry **Verified** or **Needs Review**. Flagging requires a note. The rep's identity must be brand verified before entries can be marked verified. Editing a reviewed sale invalidates its review.
7. Once the team is invited and assigned, choose **Require Personal Logins**. This retires the shared rep/view-only password and existing shared staff links. Full brand admin access and public guest QR surveys continue. The brand admin can reverse this setting during rollout.

Assignment removal takes effect on the next server request. Disabling an account or generating a replacement setup link also revokes its sessions and named sales links. Passwords cannot be viewed or recovered by the brand; use a new setup link to reset access.

## What is attributed

New personal-account sales receive `rep_id` and the rep's name from the authenticated server session. Client supplied names and IDs cannot change the submitter. The saved name is a snapshot and stays unchanged if the profile is renamed. Sales links also require that same rep's valid session and current assignment; forwarding a counter link cannot impersonate the rep.

Historical sales keep null rep fields. They remain visible in their event reports and exports as legacy/shared entries, rather than being guessed onto a person. Brand admin counter entries in personal-access mode are labeled Brand admin.

Event survey and guest counts are shown as shared event totals. They are not claimed as guests collected personally by a particular rep. Individual sales, bottle retail values, estimated drink values, and reviews are attributed to the rep. The full event feedback report is linked from each event in the rep detail view. Estimated values use the existing event price rules and disclose unpriced entries.

Verified means reviewed by the brand. This feature does not establish payment confirmation or POS reconciliation.

## Access boundaries

Personal reps can retrieve only assigned events, results, guest lists and sales. Exports use the same server scope. They can correct dates and undo only their own sales, subject to the existing undo window. Brand team management, event creation, report resets, email sending and other reps' review notes are blocked. Rep and Ambassador have the same event-scoped permissions.

Brand admins manage all people, assignments, reviews, resets and exports for this brand. Existing brand admin access remains available during rollout. New rep routes do not rely on the guest survey password. Guest QR invitations still bypass the guest password as before.

## Storage and authentication

Migration `0009_rep_accounts.sql` adds account, assignment, hashed invitation/session, review and activity tables, plus nullable `rep_id` and `rep_name` on sales. It does not backfill historical data or modify event/guest records. Personal access starts optional (`rep_accounts_required=0`).

Session and setup secrets are 256-bit random values; only their SHA-256 hashes are stored. Sessions use HttpOnly, Secure, SameSite=Strict cookies and expire in seven days. Setup links expire in 48 hours and are consumed atomically. Account versions invalidate outstanding sessions and named staff tokens on disable/reset. APIs retain same-origin write checks and add per-account and per-IP failed-login limits.

Passwords use native Web Crypto PBKDF2 SHA-256 with a random 128-bit salt and 100,000 iterations, with a server-side HMAC pepper using the existing long-lived SESSION_SECRET. The Workers native iteration ceiling is respected. Keep SESSION_SECRET stable across normal deployments; rotating it requires new setup links for rep passwords as well as session reauthentication. Brand admin password rotation does not change SESSION_SECRET. No new dependencies or external authentication provider are required.

References: [Cloudflare Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/) and [Workers PBKDF2 implementation limit](https://github.com/cloudflare/workerd/issues/1346).

## Release and rollback

Review in the isolated sample preview first. Production has not been migrated or deployed for this feature.

Before merging, confirm only migration 0009 is pending, then run `npx wrangler d1 migrations apply rimari-survey --remote` from the repository root. Deploy after the additive migration succeeds. Keep personal access optional until the brand's accounts and assignments are ready, then enable it in Team Manager.

To roll back the application, first turn off Require Personal Logins, then revert the feature commit. The additive tables and nullable columns may remain. No historical sale attribution is removed or rewritten.

## Validation

Automated checks cover invitation creation and single use, activation, password sign in, account and event scopes, attempted submitter spoofing, counter-link forwarding, cross-rep edits/undo, review invalidation, disabled/reassigned/reset accounts, legacy-access retirement, historical data preservation, brand UI review and CSV export. Separate password-gated tests cover rep access with a protected guest survey and a complete guest QR submission.

Phone and desktop review covers Rep Home, sign in, Team Manager and rep detail. Native sharing uses the existing implementation; physical iOS sharing and real payment validation are outside this feature.
