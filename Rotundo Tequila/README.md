# Rotundo Tequila Survey

Rotundo version of the Proof & Market Rimari survey. Includes five questions, durable Cloudflare D1 response storage, admin and view-only dashboard access, event QR Codes, CSV exports, presentations and follow-up drafts.

Live survey: https://rotundo-survey.pages.dev/
Dashboard: https://rotundo-survey.pages.dev/admin

## Development

Use Node 22. Run `npm ci`, `npm run db:migrate:local`, and `npm run dev`. For tests run `PLAYWRIGHT_CHANNEL=chrome npm test` with Chrome installed, or install Playwright Chromium and run `npm test`.

## Deployment

The Cloudflare Pages project is `rotundo-survey`. `wrangler.toml` binds its separate D1 database as `DB`. Build with `npm run build`, then `npx wrangler pages deploy dist --project-name rotundo-survey --branch main`. Admin, viewer and session secrets are configured on Cloudflare and excluded from source.

## Brand and location sources

- https://rotundotequila.com/ — official logo, brand contact and social links.
- https://rotundotequila.com/home/ — Blanco and Reposado details.
- https://rotundotequila.com/points-of-sale/ — all nine Georgia locations and their official Google Maps links.
- https://rotundotequila.com/shop/ — official online shop marked coming soon.
- https://www.argonautliquor.com/product/s-10001/p-34684233/buy-rotundo-blanco-tequila — online product listing. Georgia delivery is not verified.

Research checked December 3, 2026. Location listing does not establish current stock. The survey says to confirm availability before visiting. Background photo supplied by the user.

## Georgia address verification

The final page uses the original Rimari card structure, with each full address, Directions link and Copy address control. Map links retain Rotundo’s exact destinations.

Address references (checked December 3, 2026):
- Pinky Promise: https://luma.com/45lhgybk and Rotundo’s exact Google Maps destination.
- The Liquor Cabinet, Norcross: https://www.loc8nearme.com/georgia/norcross/the-liquor-cabinet/3724409/ (the Norcross location, not the similarly named Springfield store).
- Chico Cantina: https://www.chicocantina.com/
- VIP Package: https://gbj.com/decatur/food-drink/vip-package-store
- Jax Package: https://www.waze.com/live-map/directions/jax-package-store-e-college-ave-2754-decatur?to=place.w.180683090.1806961970.2946573
- Wine & Liquor Emporium: https://greenwoodwhiskey.com/findgreenwood/
- International Beverage: https://www.loc8nearme.com/georgia/atlanta/liquor-stores/
- Sigman Bottle Shop: https://www.waze.com/live-map/directions/sigman-bottle-shop-sigman-rd-nw-439-conyers?to=place.w.180879697.1808796969.1136082
- Alky’s: https://alkys.net/

## Repository folder

This application lives in `Rotundo Tequila/`. From the repository root:

```sh
cd "Rotundo Tequila"
npm ci
npm run build
```

For Cloudflare Pages Git integration, select this repository and set the root directory to `Rotundo Tequila`, build command to `npm run build`, and output directory to `dist`. Use the existing `rotundo-survey` Pages project and existing D1 binding; do not create a second database. The dashboard secrets are already configured in Cloudflare. No passwords or session secrets are included in this folder.

The root application remains the separate Rimari survey. GitHub stores source; the Rotundo survey is served from its Cloudflare URL, not from a GitHub Pages subfolder.

## Event sales

The dashboard has Customer Feedback and Event Sales views sharing the event selector. Staff access is created inside Create QR Code; customer codes remain survey-only. Staff links expire after seven days and can be invalidated with Reset staff access. They allow recording sales and undoing recent entries, but cannot read dashboard results or change settings.

Apply migration `0003_event_sales.sql` before deployment. Sales record product, quantity, tasting participation, time, and the optional unit price at purchase. Retries use a persistent idempotency key; undone entries remain in exports as voided records and are excluded from totals. Prices apply prospectively. Tasting-linked units are a subset of sales, not additional purchases or proof of causal lift. Export includes every recorded sale for the selected event, including voids. Present / Share Event adds a sales slide to the existing feedback presentation (or a sales-only slide when there are no survey responses).
