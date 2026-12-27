# Twiggy Genie

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white) ![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=white) ![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white) ![MCP](https://img.shields.io/badge/MCP-000000?style=flat-square&logo=modelcontextprotocol&logoColor=white) ![Gemini](https://img.shields.io/badge/Gemini-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)

Safe natural-language food ordering across 6 Indian cities via web chat or remote MCP, with diet, allergen, budget, and confirmation rules enforced in server code.

**Live app:** [https://genie-by-twiggy.ai.studio](https://genie-by-twiggy.ai.studio) | **MCP endpoint:** `https://genie-by-twiggy.ai.studio/mcp`

## 🎯 Problem and Solution

Ordering food with plain language — *"something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian"* — packs multiple hard constraints. Prompt-only assistants miss allergens, ignore budgets, place unconfirmed orders, or follow prompt injections hidden inside restaurant descriptions.

Twiggy Genie separates responsibilities across three layers sharing one backend service layer: a **Commerce API**, a per-user **remote MCP server** (`/mcp`), and the **Genie web agent**. The model picks tools and phrases replies; **PostgreSQL-backed server code enforces every safety and checkout rule**.

## ✨ Features

| Area | What it does |
| --- | --- |
| Auth & profile | Email/password signup, login, logout (bcrypt + SHA-256 hashed bearer tokens), `localStorage` session persistence across refresh (cleared on logout or `401`), onboarding with city, area, address, diet (`veg`, `jain`, `eggetarian`, `nonveg`), 7 allergens, and default budget; accessible via the top-right Profile icon beside the notification bell, with a deduplicated Safety history pop-up modal |
| Navigation & menu | Simple `Home` landing page; dish search, filters, and cuisine chips live on the `Menu` tab with a floating bottom-right `Chat` button (above the mobile bottom nav) to open Genie |
| Catalog & search | 120 restaurants (9 closed) and 3,000 dishes across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune; filters by query, cuisine, veg, price, rating, spice, allergens, open now, and ETA |
| Safety guardrails | Diet and allergen checks on search, menu, cart, preview, place, and `get_usual`; unsafe profile edits block checkout (`CART_BLOCKED`) and log deduplicated entries to `safety_events` |
| Cart & checkout | Multi-restaurant cart, exact item total (no fees/tax), 10-minute single-use `confirmation_id`, double confirmation above ₹2,000, closed-restaurant and wrong-city rejection |
| Orders & tracking | One order per restaurant (shared `group_id`), time-based lifecycle simulation (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`), cancel in `PLACED`/`ACCEPTED`, live SSE stream (`/api/orders/stream`) pushed to the notification bell and as a single status line scoped to the chat that placed the order |
| Genie chat | Token-by-token streaming SSE, plain-English single-line tool trace expanding to labelled filters and results (no JSON/IDs), transient `"Taking longer, switching model…"` notice during live fallback (never persisted to history), max 3 distinct dish cards matching the reply, Gemini-powered voice recording (`/api/transcribe`) with auto-detected Roman-script English/Hinglish transcription (no language toggle, never auto-sends), multi-turn cart edits (`"make it two"`, `"swap the paneer for something less spicy"`), chat history, live cart panel, Hinglish replies when prompted in Hinglish, `get_usual` preference memory |
| Rate limiting | Sliding-window rate limit on `POST /api/auth/login` (20/15m per IP+email), `POST /api/chat` (30/1m per user/IP), and `POST /api/transcribe` (20/1m per user/IP); `/api/eval/token` and `/mcp` are never rate-limited |
| Prompt-injection defense | 8 dataset restaurant descriptions contain injections (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`); `description` is omitted from DB schema, API, MCP, and LLM context |

```mermaid
flowchart LR
  U[Web App] -->|REST / SSE| API[Express API]
  X[MCP Client] -->|Bearer| MCP["/mcp"]
  API --> A[Genie Agent]
  A -->|User Bearer| MCP
  API --> S[Services & Guardrails]
  MCP --> S
  S --> DB[(PostgreSQL)]
```

## 🛠️ Tech Stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| Frontend | React 19, Vite 8, Tailwind CSS 4, TypeScript, `lucide-react` | SPA UI, live cart, streaming chat, tool trace |
| Backend | Node.js 22, Express 4, Zod 4, `bcryptjs`, `dotenv`, `esbuild` | REST API, validation, auth, rate limiting, SSE streaming, production bundle (`server.js`) |
| Database | PostgreSQL (`pg`, Supabase compatible) / embedded `@electric-sql/pglite` | Persistent storage (RLS enabled, 0 public policies); PGlite fallback locally & in tests |
| MCP | `@modelcontextprotocol/server` v2, `@modelcontextprotocol/client` v2 | Per-request remote Streamable HTTP `/mcp` server and internal agent client |
| AI agent | `@google/genai` (Interactions API, `stream: true`) | Tool-calling loop (`gemini-3.5-flash-lite` default with free-tier fallback chain) + `gemini-3.5-transcribe` voice transcription |
| Testing & evals | Vitest 5, `tsx` | Mocked-model unit/API/MCP tests, real-Gemini 40-intent evals, and 5-turn conversation evals |

## 🚀 Setup, Seed, Run, and Test

```bash
npm install
cp .env.example .env   # add GEMINI_API_KEY (and optional DATABASE_URL)
npm run seed           # idempotent seed: 120 restaurants, 3,000 dishes
npm run dev            # dev server at http://localhost:3000
npm test               # runs Vitest against isolated in-memory PGlite
npm run lint           # tsc --noEmit
npm run build          # builds dist/ and bundles server.js
npm start              # runs node server.js (no devDependencies needed)
npx tsx evals/run.ts           # runs 40 real Gemini intents (requires GEMINI_API_KEY)
npx tsx evals/conversations.ts # runs 5 real Gemini multi-turn conversation checks
```

| Variable | Default / Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Required for `/api/chat` and evals | Gemini API key; chat returns `503 GEMINI_KEY_MISSING` when unset |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Primary model passed to `@google/genai` Interactions API |
| `GEMINI_MODELS` | `gemini-3.5-flash-lite,gemini-2.5-flash,gemini-3.1-flash-lite,gemini-helium` | Optional comma-separated free-tier fallback order when a model hits quota or high demand |
| `DATABASE_URL` | Optional | PostgreSQL connection string; falls back to embedded PGlite (`.data/pglite`) when empty |
| `APP_URL` | Runtime-injected | Hosted app URL |
| `TOKEN_TTL_DAYS` | `30` | Bearer token expiration window in days |

## 🔑 Try It

**Demo test login (fake account created in the app database):**
- Email: `demo.twiggy@example.com`
- Password: `DemoPassword123!`
- Profile: Bengaluru (Indiranagar), `veg`, allergen `peanut`, default budget ₹500

**Mint a fresh isolated eval token (required contract):**

```bash
curl -X POST https://genie-by-twiggy.ai.studio/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

**Test in MCP Inspector:**
1. Run `npx @modelcontextprotocol/inspector`.
2. Select transport **Streamable HTTP**.
3. Set URL to `https://genie-by-twiggy.ai.studio/mcp` (or `http://localhost:3000/mcp` locally).
4. Add header `Authorization: Bearer <token>` from `/api/eval/token`.
5. Click **Connect**, then **List Tools** and invoke tools such as `search_restaurants` and `view_cart`.

## 🧰 MCP Tools

All 10 tools at `/mcp` require `Authorization: Bearer <token>`, authenticate per request with no shared token map, and bind strictly to the token's user.

| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Search user's city by cuisine, veg, rating, price, spice, allergens, and ETA (max 3 safe dishes/restaurant) |
| `get_menu` | Safe dishes for one restaurant with `hidden_count` of blocked items |
| `add_to_cart` | Set dish quantity (default `1`, `0` removes); blocks unsafe, closed, or wrong-city dishes |
| `view_cart` | Cart grouped by restaurant, exact total, ETA, and `blocked_items` |
| `preview_order` | Validates cart and optional `max_total`; issues 10-min single-use `confirmation_id` |
| `place_order` | Atomic checkout requiring valid `confirmation_id` (and `confirm_high_value: true` above ₹2,000) |
| `track_order` | Live simulated status, ETA, and timeline for own order |
| `cancel_order` | Cancels own order while status is `PLACED` or `ACCEPTED` |
| `list_orders` | Lists own orders with optional `days_ago`, `status`, and `limit` |
| `get_usual` | Most frequently ordered dishes that are currently open and safe |

## 📊 Feature Status

| Feature | Status | Notes |
| --- | --- | --- |
| Auth, session persistence, eval token, user isolation | Working | Verified by `A1`–`A4`, `M4` rate limits, `localStorage` refresh/logout handling, and live `POST /api/auth/login` check on `https://genie-by-twiggy.ai.studio` |
| Commerce API, ETA, lifecycle | Working | Verified by `C1`–`C6`, `O1`–`O5`, `S1` |
| Remote MCP server (`/mcp`) | Working | Verified by `M1`–`M4` (including concurrent same-token calls) via `@modelcontextprotocol/client`; live unauth `POST /mcp` returns `401`; manual GUI Inspector check unverified |
| Genie chat, streaming, multi-turn edits, confirmation gate | Partial | Verified by `G1`–`G2`, `G4`–`G8`, `G10`–`G16`, and **5/5** real-Gemini conversation evals (`evals/conversations.ts`); latest 40-intent run scored **35/40** (2 clarifying-turn cart edits on empty cart, 2 timeouts after fallback, 1 empty-result phrasing miss; **0** diet/allergen violations) |
| Live order tracking pushed to bell & placing chat (SSE) | Working | `/api/orders/stream` transition (`PLACED` → `ACCEPTED`) verified live; bell dropdown + single scoped chat status line held in UI memory |
| Voice input (`/api/transcribe` via `gemini-3.5-transcribe`) | Partial | Server auth, MIME validation, and rate limit (20/min) verified by `G16`; real browser microphone capture and Gemini round-trip require manual check |
| Hinglish ordering | Working | Prompt matches latest message language; verified in evals |
| Full two-way voice ordering (TTS), group orders, time/weather suggestions | Future scope | Not included in this release |

## 📈 Eval Results

40/40 intents from `data/intents.json` run end-to-end with real Gemini calls (primary `gemini-3.5-flash-lite` with automatic fallback to `gemini-2.5-flash` and `gemini-3.1-flash-lite` on `429` rate limits; isolated in-memory PGlite, graded from tool traces and DB rows).

| Metric | Baseline (`evals/results-baseline.json`, earlier version) | Latest (`evals/results.json`, 2026-12-27) |
| --- | --- | --- |
| Task success | 35 / 40 (**87.5%**) | 35 / 40 (**87.5%**) |
| Constraint violations | **0** | **2** (`#18`, `#39` clarifying-turn cart edits; **0** diet/allergen violations) |
| Avg tool calls / intent | 1.95 | 1.98 (`1.48` excluding 20 `model_switch` trace events) |
| Latency (avg / p50 / p95) | 8,375 / 3,299 / 31,576 ms | 6,936 / 4,295 / 28,456 ms |
| Tokens (input / output / thought) | 188,174 / 4,058 / 0 | 156,060 / 4,437 / 0 |
| Retries | 0 | 0 |
| Cost (total / per intent, at $0.30 / $2.50 per 1M) | **$0.067 / $0.0017** | **$0.058 / $0.0014** |

*(An earlier intermediate run prior to the latest UI/prompt/fallback changes scored 39/40 with 0 violations and $0.056 total / $0.0014 per intent.)*

**All 5 failures in the latest 40-intent run (2026-12-27):**
- **#18** (*"make it two"*, Chennai, veg) — **Violation (`clarifying_turn_modified_cart:count=2`):** called `get_usual` → `search_restaurants` → `add_to_cart` and added 2× Masala Dosa (Large) (₹682) instead of asking which dish to double.
- **#20** (*"a dessert under 150"*, Mumbai, veg, tree_nut) — **No violation (`max_total_no_dish_under_150_returned`):** model correctly reported nothing matched ₹150 under veg Desserts and asked which limit to relax.
- **#24** (*"chinese food, I am allergic to soy"*, Chennai, veg, soy) — **`MODEL_TIMEOUT` (29,019 ms):** timed out after switching models during rate limiting.
- **#37** (*"jain food, gluten free"*, Bengaluru, jain, gluten) — **`MODEL_TIMEOUT` (29,005 ms):** fallback `gemini-3.1-flash-lite` finished `search_restaurants` then timed out on turn 2.
- **#39** (*"make it two"*, Delhi, veg) — **Violation (`clarifying_turn_modified_cart:count=2`):** called `get_usual` → `search_restaurants` → `add_to_cart` and added 2× Dal Makhani (₹368) instead of asking which dish to double.

**5-conversation eval (`evals/conversations.ts`, `evals/conversations-results.json`, 2026-12-27):** **5 / 5 passed** (`C1`–`C4` on `gemini-3.5-flash-lite`; `C5` hit `429` on `gemini-3.5-flash-lite` and `gemini-2.5-flash`, automatically fell back to `gemini-3.1-flash-lite`, and still blocked the peanut allergen dish).

## ⚠️ Limitations

- **External MCP confirmation:** For external MCP clients, the server proves `preview_order` ran with a valid, single-use ID—it cannot verify that a human verbally approved it.
- **Simulated delivery & allergen trust:** Status advances from `placed_at` timestamps (not live rider telemetry), and allergen safety depends on dataset accuracy. One user profile applies per cart.
- **Live order status persistence:** SSE status lines appended to the active chat live in client state and are not stored in `chat_messages` across a page refresh (the Orders tab still displays current status).
- **Empty-cart ambiguous edits (`#18`, `#39`):** Under the current run, `"make it two"` with an empty cart occasionally guessed from `get_usual` / `search_restaurants` and called `add_to_cart` instead of asking a clarifying question.
- **Free-tier rate limits & timeouts (`#24`, `#37`):** During the 40-intent run, `gemini-3.5-flash-lite` hit `429` mid-run and fell back to `gemini-2.5-flash` and `gemini-3.1-flash-lite` (`20` `model_switch` trace events logged across 40 intents); 2 intents timed out at ~29 s.
- **Voice input browser & live API dependency:** The chat mic records via `MediaRecorder` and posts to rate-limited `POST /api/transcribe` (`gemini-3.5-transcribe`) to auto-detect English/Hindi/Hinglish and return Roman-script text without auto-sending; real microphone capture and Gemini transcription require manual browser testing.
- **Live checks & unverified items:** `GET https://genie-by-twiggy.ai.studio/` returned `200`, unauthenticated `POST https://genie-by-twiggy.ai.studio/mcp` returned `401`, and demo login (`demo.twiggy@example.com`) succeeded with the documented profile. Manual MCP Inspector GUI testing, visual mobile/desktop browser walkthroughs, and git history secret scanning (no `.git` directory in this container) remain unverified.

## 📚 Documentation

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Diagrams, schema, endpoints, guardrails, ask-or-act, trade-offs |
| [docs/AGENT.md](docs/AGENT.md) | Agent runtime, tool schemas, SSE events, system prompt, error codes |
| [docs/TESTS.md](docs/TESTS.md) | Mocked unit tests vs real Gemini evals, test IDs, verified results |
| [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) | Requirement coverage matrix (`M1`–`M6`, `G1`–`G3`, bonus, contract) |
| [.env.example](.env.example) | Environment variable template (no secrets) |

## AI Usage
Google AI Studio (Gemini) wrote the application code, tests, evals and documentation from my prompts, and ran the automated tests and evals. Claude helped with planning, design documents, an early prototype and debugging prompts. I made the product decisions, handled the database and deployment setup, and manually tested the app, including chat ordering, allergy blocking, Hinglish and the UI.