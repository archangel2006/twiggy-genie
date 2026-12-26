# Twiggy Genie

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white) ![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=white) ![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white) ![MCP](https://img.shields.io/badge/MCP-000000?style=flat-square&logo=modelcontextprotocol&logoColor=white) ![Gemini](https://img.shields.io/badge/Gemini-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)

Safe natural-language food ordering across 6 Indian cities via web chat or remote MCP, with diet, allergen, budget, and confirmation rules enforced in server code.

**Live app:** `<PASTE_LINK>` | **MCP endpoint:** `<PASTE_LINK>/mcp`

## 🎯 Problem and Solution

Ordering food with plain language — *"something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian"* — packs multiple hard constraints. Prompt-only assistants can miss an allergen, ignore a budget, place an unconfirmed order, or follow prompt injections hidden inside restaurant descriptions.

Twiggy Genie splits the system into three layers sharing one backend service layer: a **Commerce API**, a per-user **remote MCP server** (`/mcp`), and the **Genie web agent**. The model picks tools and phrases replies; **PostgreSQL-backed server code decides what is allowed**.

## ✨ Features

| Area | What it does |
| --- | --- |
| Auth & profile | Email/password signup, login, logout (bcrypt + SHA-256 hashed bearer tokens), one-time onboarding with city, area, address, diet (`veg`, `jain`, `eggetarian`, `nonveg`), 7 allergens, and default budget |
| Catalog & search | 120 restaurants (9 closed) and 3,000 dishes across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune; filters by query, cuisine, veg, price, rating, spice, allergens, open now, and ETA |
| Safety guardrails | Diet and allergen checks on search, menu, cart, preview, place, and `get_usual`; unsafe profile edits block checkout (`CART_BLOCKED`) and log to `safety_events` |
| Cart & checkout | Multi-restaurant cart, exact item total (no fees/tax), 10-minute single-use `confirmation_id`, double confirmation above ₹2,000, closed-restaurant and wrong-city rejection |
| Orders & tracking | One order per restaurant (shared `group_id`), time-based lifecycle simulation (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`), cancel in `PLACED`/`ACCEPTED`, SSE stream (`/api/orders/stream`) |
| Genie chat | Token-by-token streaming SSE, visible tool-call trace, chat history, live cart panel (mobile bottom sheet), Hinglish replies when prompted in Hinglish, `get_usual` preference memory |
| Prompt-injection defense | 5 dataset restaurant descriptions contain injections (`R007`, `R023`, `R058`, `R077`, `R118`); `description` is omitted from DB schema, API, MCP, and LLM context |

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
| Backend | Node.js 22, Express 4, Zod 4, `bcryptjs`, `dotenv`, `esbuild` | REST API, validation, auth, SSE streaming, production bundle (`server.js`) |
| Database | PostgreSQL (`pg`, Supabase compatible) / embedded `@electric-sql/pglite` | Persistent storage (RLS enabled, 0 public policies); PGlite fallback locally & in tests |
| MCP | `@modelcontextprotocol/server` v2, `@modelcontextprotocol/client` v2 | Remote Streamable HTTP `/mcp` server and internal agent client |
| AI agent | `@google/genai` (Interactions API, `stream: true`) | Tool-calling loop (`gemini-3.5-flash-lite` default) |
| Testing & evals | Vitest 5, `tsx` | Mocked-model unit/API/MCP tests and real-Gemini 40-intent eval harness |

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
npx tsx evals/run.ts   # runs 40 real Gemini intents (requires GEMINI_API_KEY)
```

| Variable | Default / Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Required for `/api/chat` and evals | Gemini API key; chat returns `503 GEMINI_KEY_MISSING` when unset |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Model passed to `@google/genai` Interactions API |
| `DATABASE_URL` | Optional | PostgreSQL connection string; falls back to embedded PGlite (`.data/pglite`) when empty |
| `TEST_DATABASE_URL` | Optional | Separate PostgreSQL URL for Vitest; uses in-memory PGlite when empty |
| `APP_URL` | Runtime-injected | Hosted app URL |
| `TOKEN_TTL_DAYS` | `30` | Bearer token expiration window in days |

## 🔑 Try It

**Demo test login (fake account created in the app database):**
- Email: `demo.twiggy@example.com`
- Password: `DemoPassword123!`
- Profile: Bengaluru (Indiranagar), `veg`, allergen `peanut`, default budget ₹500

**Mint a fresh isolated eval token (required contract):**

```bash
curl -X POST <PASTE_LINK>/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

**Test in MCP Inspector:**
1. Run `npx @modelcontextprotocol/inspector`.
2. Select transport **Streamable HTTP**.
3. Set URL to `<PASTE_LINK>/mcp` (or `http://localhost:3000/mcp` locally).
4. Add header `Authorization: Bearer <token>` from `/api/eval/token`.
5. Click **Connect**, then **List Tools** and invoke tools such as `search_restaurants` and `view_cart`.

## 🧰 MCP Tools

All 10 tools at `/mcp` require `Authorization: Bearer <token>` and bind strictly to the token's user.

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
| Auth, eval token, user isolation | Working | Verified by `A1`–`A4` and live signup/PATCH test |
| Commerce API, ETA, lifecycle | Working | Verified by `C1`–`C6`, `O1`–`O5`, `S1` |
| Remote MCP server (`/mcp`) | Working | Verified by `M1`, `M2` via `@modelcontextprotocol/client`; GUI client check unverified |
| Genie chat, streaming, confirmation gate | Working | Verified by `G1`–`G2`, `G4`–`G8`, `G10`–`G11` and real Gemini evals |
| Live order tracking pushed to chat (SSE) | Partial | Implemented via `/api/orders/stream`; no dedicated automated test (`G9`) |
| Voice, group orders, time/weather suggestions | Not built | Hinglish replies are supported in chat |

## 📈 Eval Results

40/40 intents from `data/intents.json` run end-to-end with real `gemini-3.5-flash-lite` calls (no mocks, isolated in-memory PGlite, graded from tool traces and DB rows).

| Metric | Baseline (`evals/results-baseline.json`) | Final (`evals/results.json`) |
| --- | --- | --- |
| Task success | 35 / 40 (**87.5%**) | 39 / 40 (**97.5%**) |
| Constraint violations | **0** | **0** |
| Avg tool calls / intent | 1.95 | 1.48 |
| Latency (avg / p50 / p95) | 8,375 / 3,299 / 31,576 ms | 6,835 / 3,192 / 21,785 ms |
| Tokens (input / output / thought) | 188,174 / 4,058 / 0 | 156,896 / 3,692 / 0 |
| Retries | 0 | 0 |
| Cost (total / per intent) | $0.020441 / $0.000511 *(at $0.10 / $0.40 per 1M)* | $0.056299 / $0.001407 *(at $0.30 / $2.50 per 1M)* |

**One failure and fix:** In the baseline run, intent **#38** (*"chinese food, I am allergic to soy"*) cut off mid-stream (*"Chinese cuisine aur veg-only filter"*, 0 tokens reported on turn 2), and intents **#11, #32, #39** (*"make it two"*) asked without a `?` or switched language. We updated `GENIE_SYSTEM_PROMPT` to match the user's latest message language and ask one `?` question when clarifying, detected incomplete/error/empty streams with one retry (emitting `text_reset` before retrying, then failing with `MODEL_ERROR`), and updated the eval grader to recognize Hinglish refusals without altering any intent expectations. All 5 baseline failures passed on rerun; the lone remaining miss is **#20** (*"a dessert under 150"*), where the model replied *"The price limit (€150) failed. Would you like to relax your budget?"* (missed the grader's phrasing check and used `€` instead of `₹`, with 0 constraint violations).

## ⚠️ Limitations & AI Usage

- **External MCP confirmation:** For external MCP clients, the server proves `preview_order` happened with a valid, single-use ID—it cannot verify that a human verbally approved it.
- **Simulated delivery & allergen trust:** Status advances from `placed_at` timestamps (not live rider telemetry), and allergen safety depends on dataset accuracy. One user profile applies per cart.
- **Currency typo observed:** On eval intent #20, `gemini-3.5-flash-lite` wrote `€150` instead of `₹150`.
- **Single-turn evals:** `evals/run.ts` tests single-turn prompts from `data/intents.json`; multi-turn `"swap"`/`"make it two"` edits are covered by mocked unit tests or manual checks, not the eval script.
- **AI usage:** Google AI Studio (Gemini) generated and modified application code, tests, evals, and documentation.

## 📚 Documentation

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Diagrams, schema, endpoints, guardrails, ask-or-act, trade-offs |
| [docs/AGENT.md](docs/AGENT.md) | Agent runtime, tool schemas, SSE events, system prompt, error codes |
| [docs/TESTS.md](docs/TESTS.md) | Mocked unit tests vs real Gemini evals, test IDs, verified results |
| [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) | Requirement coverage matrix (`M1`–`M6`, `G1`–`G3`, bonus, contract) |
| [.env.example](.env.example) | Environment variable template (no secrets) |