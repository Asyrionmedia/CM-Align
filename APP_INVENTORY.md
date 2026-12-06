# CM Align — APP_INVENTORY

State of this repository on 6 December 2026. Every line describes what the code does now and says how I know. Nothing here is a plan.

Legend: **Built** = implemented and exercised by code or tests · **Partial** = implemented with a real gap · **Not built** = no code for it.

---

## 1. Pages and routes

| Item | Status | How I know |
|---|---|---|
| Single-page app | Built | `files/index.html` is the whole UI; `server.js` serves `files/` and falls back to `index.html` (`server.js:297`). |
| Three tabs: Ask, My readings, My sky | Built | Tab buttons `data-view="ask" / "readings" / "astro"` in `files/index.html:671-673`; views switched by `showView()` in `files/app.js:121`. |
| Reading result screen | Built | `#view-reading` section (`index.html:769`) rendered by `renderReading()` (`app.js:145`). |
| Checkout screen | Not built | Checkout is a redirect to Stripe's hosted page opened from `POST /api/checkout` (`app.js:454`). There is no in-app checkout page. |
| Legal pages (Terms, Privacy, refund, disclaimer) | Not built | No markup, no route; only a fine-print line on the Ask form. |
| Account page | Not built | No accounts exist anywhere in the app. |
| API: `GET /api/config` | Built | `server.js:318`, `worker-main.js:453`. Reports payment/LLM mode and prices. |
| API: `POST /api/checkout` | Built | `server.js:322`, `worker-main.js:454`. |
| API: `GET /api/fulfill` | Built | `server.js:330`; checks the Stripe session and writes the paid reading. |
| API: `POST /api/stripe-webhook` (alias `/api/webhook`) | Built | `server.js:338`, `worker-main.js:456`; signature checked in `payments.js:85 verifyWebhook`. |
| API: `POST /api/rewrite` | Built | `server.js:346`; calls the optional model. |
| API: `POST /api/sky-reading`, `GET /api/sky-reading/:id` | Built | `server.js:354-366`, `worker-main.js:460-462`. |
| API: `GET /health` | Built | `server.js:366`, `worker-main.js:464`. |
| Static asset serving (Node) / built site (Worker) | Built | `server.js` static handler; Worker serves `env.ASSETS` after the API routes. |

## 2. Tarot ordering flow

| Item | Status | How I know |
|---|---|---|
| Tiers and prices | Built | `pricing.js`: quick 1500¢ (3 cards), situation 2500¢ (6), deep 4500¢ (9); follow-up takes 700¢ off. |
| Question form | Built | `files/index.html` Ask form: name, email, question, category (love/work/money/general), follow-up checkbox. |
| Form validation | Built | `pricing.js buildOrder()`: name ≥ 2 chars, valid email, question ≥ 10 chars, known tier and category. |
| Consent / 18+ checkbox | Not built | The only checkbox in `files/index.html` is `#followup`; no age or birth-data consent exists. |
| Price decided on the server | Built | `pricing.js PRICE_CENTS` and `buildOrder()` run on the server; the browser never sends an amount (`app.js:457-460` sends only name, email, question, tier, category, followup). |
| Stripe Checkout | Partial | `POST /api/checkout` creates the session server-side (`server.js:110-146`). Code is complete but has never been run with real `STRIPE_*` keys in this environment. |
| Payment verified before delivery | Built | `fulfilSession()` requires `session.payment_status === "paid"` and `amount_total === order.amountCents`, otherwise no reading (`server.js:168-190`). |
| Reading written once per order | Built | `if (!order.reading)` guard before `composePaid()` (`server.js:193`), so repeat webhooks and repeat fulfil calls do not rewrite it. |
| Delivery in app | Built | The paid order is returned to the browser and rendered in `#view-reading` (`app.js:550-560`). |
| Email copy / receipt | Not built | No mail library or mail call exists in the repository. |
| Unpaid fallback draft | Built (by design) | If checkout cannot be reached, `localDraft()` draws and composes a full reading marked unpaid (`app.js:496-505`). |
| Follow-up | Partial | A follow-up checkbox applies a 700¢ discount and is recorded on the order; there is no separate follow-up question screen or follow-up reading record. |
| Rewrite | Partial | `POST /api/rewrite` exists and calls the model when a key is set (`server.js:253`); there is no limit, price or per-reading counter. |
| New question | Built | Returns to the Ask form (`app.js`). |
| Rating | Built | 1–5 stars stored on the browser order copy (`app.js:185-191`). |

## 3. Card draw

| Item | Status | How I know |
|---|---|---|
| Where the draw happens | Built — both sides | Browser: `CM.draw(tier, id)` on the unpaid path (`app.js:500`). Server: `PRICING.composePaid()` calls `ENGINE.draw(order.tier, order.id)` on the paid path (`pricing.js:75`). |
| Source of randomness | Not built (as specified) | `files/engine.js:57 rngFrom(hashSeed(seedText))` is a seeded pseudo-random generator, not a cryptographic source. The draw is reproducible from the order id. |
| No repeats within a reading | Built | `draw()` shuffles the 78-card deck and slices the tier's count (`engine.js:68-80`). |
| No repeats across readings | Not built | Each draw starts from the full deck independently; nothing tracks previously drawn cards. |
| Reversed cards | Built | `reversed: rnd() < 0.5` (`engine.js:84`). |
| Logged with the order ID | Partial | The order id is the draw seed and the cards are saved on the order (`pricing.js:80-82`), in `data/orders.json` on Node or the D1 `orders` table on the Worker. There is no separate draw log, audit trail or draw timestamp beyond the order's own timestamps. |

## 4. Reading text

| Item | Status | How I know |
|---|---|---|
| Draft text | Built | `files/engine.js compose()` builds the reading from the card records in `files/cards.js`: per-card sections, confidence, contradictions, limits. |
| Paid reading text | Built | The same draft is written on the server when payment verifies (`pricing.js:74-90`). |
| Optional model pass | Partial | `rewrite.js runRewrite()` posts to an OpenAI-compatible endpoint with the `SYSTEM` prompt in `rewrite.js:11`. It is only called from `/api/rewrite`, never automatically at checkout, and no key exists here so it has never produced text. |
| Prompt used | Built | Tarot = the `SYSTEM` constant in `rewrite.js`. The astrology files (`cm_align_astrology_system_prompt.txt`, `cm_align_astrology_style_v1.json`) are used only by `sky-reading.js`. |
| Version stamps | Partial | Sky readings store `model`, `styleVersion` and `libraryVersions` (`sky-reading.js:504-540`). Tarot orders store no model name or prompt version. |
| Banned-phrase / structure checks | Built | `validate.js` checks sections, banned phrases and the footer; `rewrite.js` and `test-app.js` exercise it. |

## 5. My Sky

| Item | Status | How I know |
|---|---|---|
| Chart engine | Built | `files/astro.js`, dependency-free: Julian day, Sun–Pluto longitudes, ascendant/MC, equal houses, aspects, moon phase, transits, 7-day sky strip, SVG wheel. |
| Bodies calculated | Built | `BODY_LIST` (`astro.js:206-216`): Sun, Moon, Mercury, Venus, Mars, Jupiter, Saturn, Uranus, Neptune, Pluto. |
| Aspects calculated | Built | Conjunction 8°, opposition 8°, trine 7°, square 7°, sextile 5° (`astro.js:249-253`), filtered by `meaningfulAspects()`. |
| Houses / angles | Built — with a birth time | Equal houses from the ascendant (`astro.js:343-347`); angles are Ascendant and Midheaven. |
| Unknown birth time | Built | `unknownTime` uses noon and sets `approxTime` (`astro.js:312, 357`); the page hides angles, houses and the angle group (`astro-ui.js:691, 859`) and marks Moon aspects approximate (`astro-ui.js:733`). |
| Page: chart form | Built | `astro-ui.js:405-420`: date, time, "Use noon" checkbox, place text, latitude/longitude, time zone. |
| Page: saved charts | Built | Charts stored under `cmAlignCharts.v1` with an active chart in `cmAlignActiveChart.v1`. |
| Page: Blueprint groups | Built | `blueprintHTML()` (`astro-ui.js:996`) renders Sun, Moon, Rising, planets, houses, angles, patterns and aspects from the libraries. |
| Page: Today's Dispatch | Not built | No dispatch renderer and no dispatch data layer; the view is Blueprint + Journal only. |
| Engine verified against a second source | Not built | No reference ephemeris comparison exists in the repo or its tests. |

## 6. Library

| Item | Status | How I know |
|---|---|---|
| Files loaded by the page | Built | `LIB_URLS` (`astro-ui.js:110-114`): v1, v2, v3, v4, v5, v6, v8, v9, v11. |
| Files present but not loaded | — | v10 (transits) is in the folder but in no load list; v0.1 and `cm_align_astrology_entries_v0.1.csv` are not loaded; **v7 does not exist in the repository**. |
| Files loaded by the server reading | Built | `deploy/build.js:27-30 SKY_LIBRARIES`: v1–v6 and v8, plus the style file and system prompt. |
| Lookup by id only, approved entries only | Built | `entryById()` searches loaded libraries in order and returns only `status === "approved"` entries; a missing id renders nothing. |
| Entries displayed | Built | Blueprint cards for sun/moon/rising signs, planets by sign, houses when the time is known, angle group (Midheaven, Descendant) when the time is known, patterns (house cluster, chart ruler, element/modality), and aspects from v4 + the v9 pair list with a 5-card cap. |
| Journal prompts | Built | v11 `house_prompts` / `aspect_prompts` / `transit_prompts`, read through the v11 `field_map` with a fallback name list when v11 is absent (`astro-ui.js` prompt helpers). |

## 7. Journal

| Item | Status | How I know |
|---|---|---|
| Fields saved | Built | `addEntry()` writes `id, date, note, promptId, entryId, prompt, libraryVersion` (`astro-ui.js:1290-1315`). |
| Prompt selector | Built | `<select id="journalPrompt">` in the journal form (`astro-ui.js:1141`), listing "No prompt" plus the prompts for the entries currently on the page. |
| Prompt rules | Built | Own `journal_prompt` / `check_in` first, else the v11 house/aspect/transit prompt; prompt not repeated within 14 days; transit entries not repeated within 7 days except station/eclipse days. |
| Where it is stored | Partial | Browser only: `cmAlignJournal.v1`, per chart id. Nothing is sent to a server. |
| History display | Built | Entries listed by date with the prompt that was answered. |
| "This didn't fit" on interpretations | Not built | No such control exists in the sky views. |

## 8. Accounts and storage

| Item | Status | How I know |
|---|---|---|
| Sign-in / accounts | Not built | No auth code, no session, no password or OAuth anywhere. |
| Browser storage | Built | `localStorage`: `cmAlignCharts.v1`, `cmAlignActiveChart.v1`, `cmAlignJournal.v1`, `cmAlignOrders.v1`. |
| Server storage (Node) | Built — local files | `orders-store.js` and `sky-store.js` read/write `data/orders.json` and `data/sky-readings.json` (`CM_DATA_DIR` overrides the folder). `data/` is git-ignored. |
| Server storage (hosted) | Built — D1 | `worker-main.js` creates `orders` and `sky_readings` tables holding JSON blobs keyed by order/session id (lines 106-140, 385-410). No `user_id` column. |
| Per-user isolation | Not built | Records are keyed by order id or reading id only; anyone with an id could read it. |
| Export / delete my data | Not built | No endpoint or UI. |

## 9. Payments and bookings

| Item | Status | How I know |
|---|---|---|
| Processor | Built — Stripe | `payments.js` creates a Checkout Session (`createSession`), retrieves it (`retrieveSession`) and verifies webhook signatures (`verifyWebhook`). Square is not implemented. |
| Live mode flag | Built | `GET /api/config` reports whether keys are present and whether they are test or live. |
| Payment keys | Not present here | No `STRIPE_*` variable is set in this environment, so `/api/checkout` currently answers 503 `payments_off` and the app falls back to the unpaid draft. |
| Live sessions ($120/hour, $30/15 min) | Not built | No booking component, link, price or copy for live sessions exists in the app. |

## 10. Environment variables and third-party services

Variable names (values never in the repo; `.env.example` lists names only):

| Name | Used by | Notes |
|---|---|---|
| `STRIPE_SECRET_KEY` | `payments.js` | Required for checkout. |
| `STRIPE_PUBLISHABLE_KEY` | `/api/config` | Reported to the browser for display. |
| `STRIPE_WEBHOOK_SECRET` | `payments.js verifyWebhook` | Without it the webhook is refused. |
| `PUBLIC_URL` | `payments.js` | Return URL after checkout; falls back to the request origin. |
| `LLM_API_KEY` | `rewrite.js`, `sky-reading.js` | Without it the tarot draft ships as-is and sky readings are refused with a message. |
| `LLM_BASE_URL` | `rewrite.js`, `sky-reading.js` | Defaults to `https://api.openai.com/v1`. |
| `LLM_MODEL` | `rewrite.js`, `sky-reading.js` | Defaults to `gpt-4o-mini`. |
| `CM_DATA_DIR` | `orders-store.js`, `sky-store.js` | Overrides the local `data/` folder. Not listed in `.env.example`. |
| `DB`, `ASSETS` (bindings, not env files) | `worker-main.js` | D1 database and static assets supplied by the host. |

Third-party services touched by the code: Stripe (checkout, webhook), an OpenAI-compatible chat endpoint (optional), Cloudflare Workers + D1 (hosting and the order/reading log).

Not stubbed but missing: email, analytics, monitoring, review queue, question classifier, legal pages, accounts.

## 11. Tests

`node deploy/build.js` builds the Worker and publishes 15 static files. These suites pass:

| Suite | Checks |
|---|---|
| `test-engine.js` | 46,258 |
| `test-astro-ui.js` (My Sky page + journal) | 1,038 |
| `test-server.js` | 654 |
| `test-astro.js` | 228 |
| `test-sky-reading.js` | 117 |
| `test-app.js` | 76 |
| `test-payments.js` | 74 |
| `test-worker.js` | 66 |

## 12. Known bugs, gaps and what I could not verify

- **The draw is deterministic.** Cards come from a seeded generator seeded by the order id, and ids run in sequence (`CMA-YYMMDD-001`). Anyone who knows the id and the code can predict the cards. This is not a cryptographic draw.
- **A full reading is produced without payment** when Stripe cannot be reached: `localDraft()` renders everything, marked unpaid. The paywall is a label in that path, not a gate.
- **Two storage models.** Node writes JSON files in `data/`, the hosted Worker writes D1 rows. They are separate implementations of the same idea and are not synced.
- **No per-user records.** Orders, readings and journal entries are not tied to a person; both the server logs and the browser storage are keyed by id only.
- **JavaScript is required for everything.** All views and data live in the browser scripts; there is no server-rendered HTML.
- **Not verified, at all:** a real Stripe checkout and webhook (no keys), any model call (no key), email (not built), the chart engine against a second ephemeris source, and the paid path end to end.
- **Not verified in this repository snapshot:** the hosted deployment. The live site runs an older build than this code (the journal prompt work in this repo has not been deployed).
- **Known limits in the sky view:** equal houses only (no Placidus), unknown birth time falls back to noon, and the aspect matching used for library entries has its own orb table (6°/4°) that differs from the engine's display orbs (8°/7°/5°).
- **Journal: transit prompts cannot appear yet** because no transit/dispatch entries are rendered anywhere, so only sign, house, angle, pattern and aspect prompts are reachable.
- **Duplicate content files** are committed (`cm_align_astrology_sample_reading.md` and `cm_align_astrology_sample_reading (1).md`; v0.1/v1 library drafts) — kept because they were supplied, not because the app reads them.
