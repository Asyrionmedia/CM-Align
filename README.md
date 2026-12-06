# CM Align

A tarot and astrology reading tool. A visitor picks a spread, pays for it by card, and gets a
written reading. There is also a free "My Sky" tab that describes a birth chart.

- `files/` — everything the browser loads: the page, `app.js`, the tarot engine (`engine.js`,
  `cards.js`), the astrology engine (`astro.js`, `astro-ui.js`), the validator, and the library
  JSON files.
- `server.js` — the local Node server: serves `files/`, creates Stripe Checkout sessions,
  confirms payment, and writes the reading.
- `worker-main.js` — the same routes for the hosted Cloudflare Worker. `deploy/build.js`
  concatenates the shared modules into one Worker bundle.
- `tests/` — the test suites. `archive/` — old drafts and screenshots, not used or shipped.
- `data/` — local order and reading logs (`orders.json`, `sky_readings.json`), created on first
  run and not in version control.

## Run locally

Needs Node 24 or newer (developed on 24.22.1).

```bash
npm start
```

The site is then at http://localhost:3000. Without keys it still runs: readings are produced as
drafts and card payment stays off. To turn payment on, copy `.env.example` to `.env`, fill it in,
and start with the file loaded:

```bash
node --env-file=.env server.js
```

## Build

```bash
npm run build
```

Writes `deploy/out/worker.js` and the public files to `deploy/out/public` — the exact set that
the hosted site serves. `deploy/manifest.json` describes that output for deployment.

## Tests

```bash
npm test
```

Runs every `tests/test-*.js` suite in name order and exits non-zero if any fails. A single suite
can be run on its own, e.g. `node tests/test-payments.js`. `tests/test-worker.js` starts
`wrangler dev` on the built bundle, so it needs the `wrangler` CLI available via npx.

## Environment variables

Names only — values belong in `.env` locally and in the host's secret store when published.

- `STRIPE_SECRET_KEY`
- `STRIPE_PUBLISHABLE_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `PUBLIC_URL`
- `LLM_API_KEY`
- `LLM_BASE_URL`
- `LLM_MODEL`
- `CM_DATA_DIR`
- `PORT`

See `.env.example` for what each one does.
