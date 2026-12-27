# Twiggy Genie — Architecture

Live app: [https://genie-by-twiggy.ai.studio](https://genie-by-twiggy.ai.studio) | MCP: `https://genie-by-twiggy.ai.studio/mcp`

Companion docs: [README.md](README.md), [docs/AGENT.md](docs/AGENT.md), [docs/TESTS.md](docs/TESTS.md), [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md).

## 🏗️ System Diagram

```mermaid
flowchart LR
  UI[React 19 + Vite SPA] -->|REST + SSE| EXP[Express Server]
  EXT[External MCP Client] -->|Bearer Token| MCP["/mcp (Streamable HTTP)"]
  EXP --> AGENT[Genie Agent · @google/genai]
  AGENT -->|MCP Client · User Bearer| MCP
  EXP --> SVC[server/services/*]
  MCP --> SVC
  SVC --> DB[(PostgreSQL / PGlite)]
```

A single Node process (`server/index.ts` in dev, bundled `server.js` in production) serves the built SPA (`dist/`), REST/SSE endpoints, and `/mcp`. All business rules and safety checks live in `server/services/` so neither REST routes nor MCP tools can bypass them.

## 🔒 Confirmation Sequence

The model never receives `place_order`. Checkout is server-gated in code (`server/agent/genieAgent.ts` + `server/services/ordersService.ts`):

```mermaid
sequenceDiagram
  participant U as User
  participant G as Genie Agent / API
  participant M as /mcp (User Server)
  participant DB as PostgreSQL

  U->>G: "Order spicy paneer under ₹300"
  G->>M: search_restaurants / add_to_cart
  M->>DB: Check city, open, diet, allergens
  G->>M: preview_order(max_total?)
  M->>DB: Insert previews (10 min, cart_hash)
  M-->>G: confirmation_id, total, requires_high_value
  G-->>U: Show preview + Confirm / Cancel bar
  U->>G: Exact "yes" / "confirm" / "haan" or Confirm button
  opt total > ₹2,000
    G-->>U: Ask for second confirmation
    U->>G: Second "yes" / Confirm
  end
  G->>M: place_order(confirmation_id, confirm_high_value)
  M->>DB: TX: lock preview, recheck profile/cart/open, mark used, insert orders, clear cart
  M-->>G: Orders (1 per restaurant, shared group_id)
  G-->>U: Order placed + live tracking via /api/orders/stream
```

Any message other than exact `/^(yes|confirm|haan)[.!]?$/i` or pressing **Confirm** clears the pending confirmation before continuing the chat turn.

## 🗄️ Data Model (`server/db/schema.ts`)

All 10 tables enable PostgreSQL Row Level Security with zero public policies (backend-role access only):

| Table | Key Columns |
| --- | --- |
| `users` | `id`, `email` (unique, nullable for eval users), `password_hash`, `name`, `city`, `area_id`, `area`, `address`, `lat`, `lng`, `diet`, `allergens[]`, `budget`, `onboarding_complete` |
| `tokens` | `token_hash` (SHA-256 of 32-byte token), `user_id`, `expires_at` |
| `restaurants` | `id`, `name`, `city`, `cuisine`, `lat`, `lng`, `rating`, `open_hours`, `is_open`, `price_band` (`description` omitted intentionally) |
| `dishes` | `id`, `restaurant_id`, `name`, `veg_type`, `jain_friendly`, `spice_level`, `allergens[]`, `price`, `prep_minutes`, `rating` |
| `cart_items` | `(user_id, dish_id)` PK, `quantity` (`> 0`) |
| `previews` | `confirmation_id`, `user_id`, `cart_hash`, `total`, `expires_at`, `used_at` |
| `orders` | `id`, `group_id`, `user_id`, `restaurant_id`, `restaurant_name`, `city`, `items` (JSONB snapshot), `total`, `eta_minutes`, `prep_minutes`, `delivery_address`, `placed_at`, `cancelled_at`, `preview_id` |
| `chats` | `id`, `user_id`, `title`, `last_order_id`, `pending_confirmation_id`, `pending_confirm_state`, `last_search_results` (JSONB) |
| `chat_messages` | `id`, `chat_id`, `user_id`, `role`, `content`, `meta` (JSONB), `created_at` |
| `safety_events` | `id`, `user_id`, `created_at`, `dish_id`, `reason`, `action`, `source` |

## 🔌 Endpoints

| Route | Auth | Purpose |
| --- | --- | --- |
| `GET /health` | Public | DB readiness probe (`{"ok":true,"db":"pg"\|"pglite"}`) |
| `POST /api/eval/token` | Public | Creates isolated user (no email) and returns `{token, expires_at, user}` (not rate-limited) |
| `POST /api/auth/signup`, `/login`, `/logout` | Public / Bearer | Account auth and token revocation; `/login` rate-limited (20 / 15m per IP+email) |
| `GET`, `PATCH /api/me` | Bearer | Read/update profile (supports `removeConflicting`) |
| `GET /api/me/safety-events` | Bearer | Safety audit trail (up to 200 recent events) |
| `GET /api/restaurants`, `/api/restaurants/:id/menu`, `/api/dishes` | Bearer | City-scoped catalog search and safe menu |
| `GET`, `DELETE /api/cart`; `POST /api/cart/items`; `DELETE /api/cart/items/:dishId` | Bearer | Cart CRUD with guardrail checks |
| `POST /api/orders/preview`, `/api/orders` | Bearer | Preview (`confirmation_id`) and transactional order placement |
| `GET /api/orders`, `/api/orders/:id`, `/api/orders/stream` | Bearer | Order history, detail, and SSE status stream (5s poll) |
| `POST /api/orders/:id/cancel` | Bearer | Cancel order in `PLACED` or `ACCEPTED` state |
| `GET`, `POST /api/chats`; `GET`, `DELETE /api/chats/:id` | Bearer | User-isolated chat threads |
| `POST /api/chat` | Bearer | Streaming SSE Genie turn (`503 GEMINI_KEY_MISSING` if key unset; rate-limited 30 / 1m per user/IP) |
| `POST /api/transcribe` | Bearer | Server-side Gemini audio transcription (10 MB limit, 20 / 1m per user/IP, auto-detects English/Hindi/Hinglish and returns Roman script) |
| `ALL /mcp` | Bearer | Remote Streamable HTTP MCP server (`401` if missing/invalid; per-request auth, no shared token map, not rate-limited) |

Exact MCP tool names at `/mcp`: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`, `list_orders`, `get_usual`. Tool input schemas and error codes are documented in [docs/AGENT.md](docs/AGENT.md).

## 🛡️ Guardrails (Enforced in Code)

| Rule | Enforcement |
| --- | --- |
| Diet compatibility | `veg`: `veg` only; `jain`: `veg` + `jain_friendly`; `eggetarian`: `veg` or `egg`; `nonveg`: all (`guardrails.ts`) |
| Allergens | `dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`; any match blocks search, menu, add, preview, place, `get_usual` |
| City & open status | Other cities (`WRONG_CITY`) and `is_open = false` (`RESTAURANT_CLOSED`) rejected on add, preview, and place |
| ETA formula | `prep_minutes + ceil(haversine_km / 20 * 60)`; falls back to city mean restaurant lat/lng when user coords are null (`geo.ts`) |
| Order lifecycle | Computed from `placed_at`: `PLACED` (<2m), `ACCEPTED` (2–4m), `PREPARING` (4–`max(5, prep)`m), `OUT_FOR_DELIVERY`, `DELIVERED` (at `eta`) |
| Cancel rule | Allowed only in `PLACED` or `ACCEPTED`; otherwise `CANNOT_CANCEL` |
| Confirmation & idempotency | 10-min TTL, SHA-256 `cart_hash`, bound to `user_id`, consumed with `UPDATE ... WHERE used_at IS NULL AND expires_at > NOW()` inside `FOR UPDATE` transaction |
| High-value orders | Total `> ₹2,000` requires `confirm_high_value: true` (`HIGH_VALUE_UNCONFIRMED`); checked before consuming the preview ID |
| Budget | Explicit `max_total` blocks preview (`OVER_BUDGET`); profile `budget` returns `overBudgetBy` warning |
| Prompt injections | 8 injected restaurants (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`); `restaurants.description` is never inserted by `seed.ts`, never stored in schema, never returned by API or MCP |
| Profile changes | New diet/allergen conflicts block preview/place (`CART_BLOCKED`) and log deduplicated entries (`profile_changed`, `blocked`, `removed`) to `safety_events` (viewed via the Profile Safety history pop-up) |
| Session & concurrency | Browser stores bearer token in `localStorage` and clears it on logout or `401`; `/mcp` builds a per-request MCP handler closed over `auth.userRow` with no shared token map |
| Rate limiting | Sliding-window in-memory limiter (`server/middleware/rateLimit.ts`) returns `429 RATE_LIMITED` + `Retry-After` on login (20/15m per IP+email), chat (30/1m per user/IP), and `/api/transcribe` (20/1m per user/IP); `/api/eval/token` and `/mcp` are never rate-limited |

## 🤔 Ask-or-Act Policy

Implemented via `GENIE_SYSTEM_PROMPT` and the tool loop in `server/agent/genieAgent.ts`:
- **Act** whenever the message includes a dish, cuisine, constraint, or clear reference in cart/search history (at most 8 tool calls/turn).
- **Ask** exactly one short question ending in `?` when nothing is actionable (e.g., *"something nice"*) or a reference is ambiguous (e.g., *"make it two"* with an empty cart).
- **Match language** of the user's latest message (English gets English; Hinglish only when prompted in Hinglish).

## ⚖️ Trade-offs

| Choice | Gain | Cost |
| --- | --- | --- |
| Single Express process (`server.js`) | Simple deployment, zero devDeps at runtime | Web, API, agent, and `/mcp` scale together |
| Guardrails in `server/services/` | Web, MCP, and Genie share identical enforcement | Slightly stricter coupling around service contracts |
| Single tool-calling loop, no planner | Low latency, predictable behavior, max 8 tool calls | Less suited for complex multi-step workflows |
| Timestamp-based order status | Survives restarts, no background worker needed | Simulation, not real rider telemetry |
| `confirmation_id` in DB | Proves preview & prevents double-ordering | External MCP clients still can't prove human consent |
| Multi-restaurant cart | Flexible ordering in one checkout | Creates one order row per restaurant (`group_id`) |
| No allergy override | Strict safety guarantee | Cannot order food for someone with a different diet |
| In-memory rate limiter | Zero extra infrastructure | Resets on restart and is scoped per process |
