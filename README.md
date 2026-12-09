# BrandInsights: Rimari Tequila Tasting Survey

A Vite and vanilla JavaScript conversion of the supplied prototype, hosted on Cloudflare Pages with Pages Functions and D1. The original is preserved byte for byte in `design/original.html`. Survey and dashboard data stay in Cloudflare. Follow-up supports Gmail draft mode, plus an optional authorized Google Apps Script sender for direct dashboard delivery.

## Before publishing

- [ ] Create a free Cloudflare account and leave the project on the Free plan.
- [ ] Put this source in your GitHub repository and enable Actions.
- [ ] Create a D1 database and set the real ID in `wrangler.toml`.
- [ ] Apply the remote migration.
- [ ] Set encrypted `ADMIN_PASSWORD`, `VIEWER_PASSWORD`, and `SESSION_SECRET` for production and preview separately.
- [ ] Connect Cloudflare Pages to GitHub and verify the DB binding.
- [ ] Add the custom domain and verify DNS.
- [ ] Test a real phone submission, confirm its row in the dashboard, scan the printed QR, and verify exports.

## 1. Install the tools

Install Node.js 22 or newer from [nodejs.org](https://nodejs.org/). Open a terminal inside this project and run:

```sh
npm ci
```

## 2. Try it locally

Copy `.dev.vars.example` to `.dev.vars`. Replace all example values. Use a unique password and at least 32 random characters for the session secret. `.dev.vars` is ignored by Git; do not commit it.

```sh
npm run db:migrate:local
npm run dev
```

Open `http://localhost:8788` for the survey, `/admin` for the dashboard, and `/admin/card` for the print card. Wrangler uses a local D1 database, not your live database. The seeded event is “Rimari Tasting”; change it in the dashboard before printing cards.

## 3. Create your free Cloudflare database

Create an account at [Cloudflare](https://dash.cloudflare.com/sign-up), then run:

```sh
npx wrangler login
npx wrangler d1 create rimari-survey
```

The command prints a `database_id`. Paste it over the all-zero placeholder in `wrangler.toml`. Keep `binding = "DB"` and `database_name = "rimari-survey"`. Then run:

```sh
npm run db:migrate:remote
```

The database ID is configuration, not a password. Never put your admin password or session secret in `wrangler.toml`.

## 4. Connect Pages to GitHub

In Cloudflare, open **Workers & Pages → Create → Pages → Connect to Git**. Pick the repository containing this app. Set:

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | Folder containing this README, if not the repository root |
| Node version | `22` |

Cloudflare reads the D1 binding from `wrangler.toml`. Verify **Settings → Bindings → D1 database** has variable name **DB** and database **rimari-survey**. Wrangler configuration is the source of truth when present; keep the file and dashboard consistent. For preview deployments, use a separate preview database if you do not want preview submissions in production.

Under **Settings → Variables and Secrets**, add **ADMIN_PASSWORD**, **VIEWER_PASSWORD**, and **SESSION_SECRET** as encrypted secrets, not plaintext build variables. Use distinct, unique dashboard passwords and a session secret with at least 32 random characters. Set all three for the intended environment and redeploy. Do not enable a paid Workers plan. Each push to the production branch then builds and deploys automatically. GitHub Actions separately checks the build and local D1 smoke tests; configure branch protection if you want those checks to gate merges.

Cloudflare references: [D1 bindings](https://developers.cloudflare.com/pages/functions/bindings/#d1-databases), [Wrangler Pages configuration](https://developers.cloudflare.com/pages/functions/wrangler-configuration/).

## 5. Add your domain

Open the Pages project's **Custom domains → Set up a custom domain**, enter `rimaritequila.proofandmarket.com`, and follow the prompts.

If your DNS is on Cloudflare, the record is normally added automatically. If your DNS is elsewhere, add a CNAME at that provider:

| Type | Name | Target |
| --- | --- | --- |
| CNAME | `rimaritequila` | `<project-name>.pages.dev` |

Add the domain in Pages before creating the CNAME. Wait for Cloudflare to show the domain and certificate as active, then visit `https://rimaritequila.proofandmarket.com`.

## 6. Run an event

1. Visit `/admin` and sign in.
2. Click **Edit event**. Enter the name, date and venue. Keep the survey link as `https://rimaritequila.proofandmarket.com`.
3. Click **Create QR code**. A new name/date creates a separate event and makes it current. The same name/date updates the existing event. Historical responses remain separate.
4. Open **Print table card**. The current event's QR is loaded from the API. Click **Print table card** and choose your printer or Save as PDF. Scan the printed result on a phone before distributing it.
5. Select an event in the dashboard to inspect its results. Click **Export CSV** to download guests. Click **Present** for the two slide recap, then download HTML or print to PDF.
6. **Preview with sample data** uses generated browser data and never writes fake guests to D1.
7. Review the follow up email and recipient list in your mail app before sending.

QR codes use `?e=EVENT_ID`. Previously distributed `?event=EVENT_ID` links also work. The event ID is validated against D1 rather than trusting name/date metadata in the QR.

## Dashboard access and password changes

The same login page accepts two passwords. `ADMIN_PASSWORD` grants event management, guest contacts, exports, results, and presentations. `VIEWER_PASSWORD` grants Rep Access: results, sales recording, bottle prices, the guest contact list, CSV exports, and email composition. Event management and staff-access resets remain admin-only. Raw survey result responses still omit contact fields for reps; the dedicated authorized guest list exposes names/emails and communication preferences. Email totals use keyed anonymous identifiers so counts remain accurate without exposing addresses.

Change encrypted `ADMIN_PASSWORD` or `VIEWER_PASSWORD` in Cloudflare and redeploy. Existing signed sessions become invalid because their signatures include the password digest. Changing `SESSION_SECRET` also invalidates every session. **Log out** clears the current browser cookie. Sessions expire after 30 days; the cookie is HttpOnly, Secure, and SameSite=Strict.

## Add another brand later

Copy `src/brands/rimari.json` to a new file and change its ID, guest/card/report fragments, links, images, colors and title. The guest copy and markup are kept in this config to preserve the approved design. Questions are configured there too. Theme CSS lives alongside the brand config. Select the new configuration in `src/app.js`, and set the server's `BRAND` and `BASE` constants to the matching brand and domain. Update metadata, deployment name, and event seed. Every data table has `brand_id` and every API query scopes to the server-selected brand; never select a data tenant from an untrusted request parameter. This version deploys one brand per Pages project, with a shared schema ready for additional brands. A runtime multi-brand domain router is a separate feature.

## Free plan budget and limits

Static routes bypass Functions using `public/_routes.json`. A normal guest uses one configuration request, one optional event lookup, one response creation, up to five progress writes, and one batched click write: approximately 8 to 9 requests. Retries, returning to previous questions, and multiple separated click bursts can add requests. Admin snapshots poll every 15 seconds only while visible. Responses paginate in batches of 500; admin polling reads all rows for the prototype's cross-event charts. For large histories, archive/export older events or add incremental reporting before quotas become tight.

The design targets the requested Free limits: 100,000 Worker requests/day, 5 million D1 rows read/day, 100,000 rows written/day and 500 MB/database. Rate limiting itself consumes indexed D1 reads/writes. Free quotas are shared with other apps in your Cloudflare account, and no architecture can guarantee unlimited traffic stays below them. Monitor Cloudflare's usage dashboards and stay on Free so excess usage does not silently enable a paid plan. See [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/) and [D1 limits](https://developers.cloudflare.com/d1/platform/limits/).

Abuse controls use hashed IP buckets in D1: 60 creates/hour/IP, 600 progress writes/hour/IP, 10 login attempts/hour/IP. Guests on shared venue Wi-Fi share that limit; adjust deliberately for larger events. Expired buckets are cleaned up in bounded batches on submissions. These controls reduce casual abuse; they do not replace traffic monitoring.

## Build and test

```sh
npm run build
npx playwright install chromium
npm test
```

Tests start Wrangler with local D1 and disposable development credentials, finish the guest survey at 390 × 844, confirm the saved row through the authenticated API, exercise login/logout, exports, presentation and card, and check 320/430 px light/dark layouts. Test screenshots are saved in `screenshots/` and uploaded by GitHub Actions. Set `PLAYWRIGHT_CHANNEL=chrome` to use an installed Chrome locally.

The production secrets are never used by the tests. Do not reuse the test values in Cloudflare.

## Files

- `src/app.js`: preserved interaction and report logic with route setup.
- `src/db.js`: fetch adapter, visibility-aware snapshots, downloads and retry queue.
- `src/brands/rimari.json`: brand markup, copy, questions and theme.
- `src/prototype.css`, `src/routes.css`: original styling and fullscreen/route adjustments.
- `functions/api/[[path]].js`: public and authenticated Pages API.
- `migrations/0001_init.sql`: D1 tables and initial event.
- `public/_headers`: static page security headers; API responses add their own headers.

The admin shell is a public static page with a login screen. All private data and all admin writes require a verified server session. Response edit tokens are stored hashed in D1 and are never included in admin exports. Guest credentials and unsent writes are kept in sessionStorage in the current browser tab. Closing that tab can discard writes that have not reached the server; the thank you screen remains available during network failures as requested.

## Temporarily protect the public survey

Set encrypted `SURVEY_PASSWORD` in Cloudflare Pages production secrets and redeploy. The survey page, event configuration API, and response creation and updates require a separate survey session. Dashboard credentials stay independent. Unlocking sets an eight-hour HttpOnly, Secure, SameSite cookie. Changing the survey password invalidates existing survey sessions. Remove the secret and redeploy to reopen the public survey. Existing responses remain in D1. This gate controls use of the live survey; previously saved content cannot be revoked.

## Guest requests for Rimari

The thank-you screen lets guests request Rimari at a bar, restaurant, or liquor store. Business name and city are required; no additional contact details are collected. Apply migration `0002_stock_requests.sql` before deploying. The dashboard groups recent requests by business, city, and business type for the selected event; both dashboard roles can view them. Requests update with the existing refresh controls. Guest submissions obey the survey password gate and use an idempotency key to prevent duplicate saves after a lost acknowledgement. The list contains the latest 1,000 requests.

## Tasting rep handoff

Share `/rep/` (or `/rep/?e=EVENT_ID` to pin an event). It uses the survey background and provides a large survey QR Code with image sharing, plus a password-protected results dashboard at `/admin/rep`. The handoff itself exposes only the event name, date, venue, and survey link. It never embeds passwords or results.

Reps sign in with the view-only password provided separately. They can view live results, share the dashboard link, export an anonymized results CSV, and present/download/share insight slides. Raw survey-result exports remain anonymized for reps. The dedicated Guest List export includes names, emails, event names, and opt-in/unsubscribe status; phone numbers and free-text survey fields remain admin-only. Event editing and admin writes remain blocked. The rep login accepts only the view-only password. QR Codes carry a signed survey-only invitation: guests scan and open the survey without entering a password. Direct survey URLs still require the survey password. The invitation never embeds the password or grants dashboard access; changing the survey password invalidates previously issued QR invitations, so regenerate and reshare codes after changing it.

Use the full dashboard to update the active event before a tasting; the handoff shows the configured event date. No admin button is included on the handoff.

## Event sales and the rep counter

The dashboard now includes **Customer Feedback** and **Event Sales** views. The sales view mirrors Rotundo's quantities, duplicate-safe recording, Undo, optional event prices, timestamped history, CSV export, and presentation/download/share flow. It also separates **Off-premise** (liquor store/bottle shop bottles) and **On-premise** (restaurant/bar Blanco or Reposado, followed by cocktail or neat pour). Sales are manual staff entries, not payment processing or POS-confirmed transactions. Estimated retail value is not brand revenue.

The third button on `/rep/`, **Record Sales**, opens `/sales/?e=EVENT_ID`. It requires an existing dashboard session or the rep password. Reps can record purchases and export/present sales results. Reps can set store bottle prices. Admins alone can reset staff access. Prices are optional and apply only to future sales; previously recorded prices remain unchanged. Unpriced units are identified rather than silently treated as complete revenue.

A staff link/QR grants only the event counter for seven days, keeps its token in the URL fragment, and cannot read dashboard contacts or edit event settings. Admins can create/reset staff links from **Create QR Code**. Resetting invalidates previous staff links. Guest survey QR access and both dashboard passwords remain unchanged by this release.

An unresolved sale is retained in session storage with its original request ID. Retry reuses that ID, including after a reload, to avoid counting twice after a lost response. Undo applies to the same event/access version within two minutes and preserves the entry as voided for the audit export.

Before deploying: apply `migrations/0003_event_sales.sql` to the Rimari D1 database with `wrangler d1 migrations apply rimari-survey --remote`, then deploy the build. This creates new tables and does not alter guest survey responses. Run `npm test` and the gated rep/QR tests before release. No real or sample sales are written to production during verification.

### Bottle pricing and drink expressions

Apply migration `0004_sales_expression.sql` before deploying the expression update. It adds a nullable expression field and backfills existing bottle entries from their known product. Earlier drinks remain `Not Recorded`; they are never assigned a guessed expression. Historical recorded prices and transactions remain intact.

Reps select **Bar / Restaurant → Blanco or Reposado → Cocktail or Neat Pour**. Every new drink requires an expression and serving type. Drink prices are neither requested nor included in retail sales value. Staff tokens and authenticated reps may set **Blanco Bottle Price** and **Reposado Bottle Price** for the event. Only those two price fields are accepted. The shelf price before tax is captured on each future store sale; later changes never reprice earlier entries. Unpriced bottles remain counted but are explicitly excluded from retail value. Values from earlier on-premise entries are preserved in storage but excluded from current bottle retail totals.

CSV and presentation outputs include expressions and bottle-only retail value. The dashboard also shows cocktail and neat-pour counts for each expression. All action buttons use title case. This separates consumer retail spend from brand revenue and avoids estimating revenue from variable cocktail or pour pricing.

## Guest lists, email, rep address, and app icons

Apply `0005_guest_communications.sql` before deploying. It creates preference, campaign, and recipient tables and initializes existing addresses as not opted in to future promotions. Guests can explicitly opt in with the new optional checkbox. The rep dashboard includes **Guest List**, **This Event / All Events**, search, selection, guest-list CSV, **Send Follow-Up**, a custom subject/message, a preview, and accurate email activity. Emails are deduplicated by normalized address. Contacts can be removed from future platform emails; an unsubscribe link requires confirmation rather than acting on a security scanner's GET request.

Temporary sender: `mrtequilashotofficial@gmail.com`. Until Google is authorized, the UI says **Gmail Draft Mode** and offers a Gmail draft (or an EML download for long drafts). It does not claim a draft was sent. For direct sending, follow `google-apps-script/README.md`. Bridge keys are encrypted Cloudflare secrets and never sent to the browser. The server validates recipients against the selected event, consent, and suppression state. Campaign snapshots, batch IDs, short send leases, Google's per-recipient delivery records, and explicit resume limit duplicates after a lost response. Uncertain deliveries are held for review. Drafts cannot be silently converted into sends. No email is sent automatically by deployment, tests, or guest registration.

The rep site is prepared for `https://rimarirep.proofandmarket.com/`, with a black background and gold Rimari logo in its favicon/home-screen icons. Its root serves the rep handoff. Guest survey links remain on `https://rimaritequila.proofandmarket.com/`. Add a proxied CNAME `rimarirep` → `rimari-survey.pages.dev` in the existing Cloudflare zone and verify the Pages custom domain is active. Only after DNS/TLS and root routing are verified, set `REP_DOMAIN_ENABLED=1` and redeploy to redirect old survey-domain `/rep`, `/admin`, and `/sales` pages to the rep host. Without that flag, existing handoff URLs remain working. API and unsubscribe links continue working on either host; dashboard cookies remain host-scoped. No email DNS or survey DNS records are changed.

The rep and sales home-screen manifests have their own start URLs and opaque black/gold icons. The guest survey keeps its teal/gold icon. To refresh an iPhone shortcut that cached an older icon, remove the old shortcut and add the verified new rep address from Safari again.
