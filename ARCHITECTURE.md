# Twiggy Genie: Architecture

Companion files: `AGENT.md` (tools, agent, guardrails; wins on those topics) and `TESTS.md`.

## 1. System
```mermaid
flowchart LR
  UI[React + Vite web app] -->|REST, SSE| API[Express server]
  EXT[Claude / Cursor / Inspector] -->|bearer| MCP[/mcp/]
  API --> AGENT[Genie agent: AI SDK + Gemini]
  AGENT -->|MCP client, user token| MCP
  API --> SVC[services: rules and guardrails]
  MCP --> SVC
  SVC --> DB[(Supabase Postgres)]
```
One Node server serves the built frontend, the API and `/mcp`.

## 2. Stack and layout
TypeScript, React, Vite, Express, `pg`, Supabase Postgres, MCP SDK v2, Vercel AI SDK with Gemini, zod, vitest.

```
data/ shared/types.ts
src/        api/ components/{layout,auth,menu,cart,chat,orders,profile}
server/     index.ts config.ts routes/ services/ mcp/ agent/ db/
tests/  evals/run.ts
```

## 3. Data model
| Table | Key columns |
|---|---|
| users | id, email (unique, nullable), password_hash, name, city, area, address, lat, lng, diet, allergens[], budget |
| tokens | token_hash, user_id, expires_at |
| restaurants, dishes | dataset fields with original ids |
| cart_items | user_id, dish_id, quantity; unique (user_id, dish_id) |
| previews | confirmation_id, user_id, cart_hash, total, expires_at, used_at |
| orders | id, group_id, user_id, restaurant_id, items (snapshot), total, eta_minutes, prep_minutes, placed_at, cancelled_at, preview_id |
| chats | id, user_id, title, last_order_id, pending_confirmation_id |
| chat_messages | chat_id, user_id, role, content, created_at |
| safety_events | user_id, created_at, dish_id, reason, action, source |

## 4. Auth
Email and password (bcrypt). Random 32-byte bearer tokens, only the SHA-256 hash stored, with expiry. The same token works for the web app, API and MCP. Every user-owned query filters by the token's user id. `POST /api/eval/token` takes `{diet, allergens, city, budget}`, creates a fresh user without email and returns `{token}`.

## 5. Commerce rules
| Rule | Definition |
|---|---|
| Diet | veg: veg. jain: veg and jain_friendly. eggetarian: veg, egg. nonveg: all |
| Allergens | dairy, gluten, soy, peanut, tree_nut, egg, shellfish; any match blocks |
| City | only the user's city |
| Closed | `is_open = false` cannot be added, previewed or placed |
| ETA | prep_minutes + ceil(distance_km / 20 * 60); no user lat/lng: city's mean restaurant position |
| Cart | may mix restaurants; no fees or tax |
| Order | one preview covers the cart; one order per restaurant, shared group_id |
| Status | computed from placed_at: PLACED, ACCEPTED (2 min), PREPARING (4), OUT_FOR_DELIVERY (max prep, at least 5), DELIVERED (ETA) |
| Cancel | only PLACED or ACCEPTED |

## 6. Endpoints
| Route | Purpose |
|---|---|
| POST /api/eval/token | Test user and token |
| POST /api/auth/signup, login, logout | Sessions |
| GET, PATCH /api/me | Profile |
| GET /api/me/safety-events | Safety history |
| GET /api/restaurants, /api/restaurants/:id/menu, /api/dishes | Search and menus |
| GET /api/cart; POST /api/cart/items; DELETE /api/cart/items/:dishId | Cart |
| POST /api/orders/preview, /api/orders | Preview and place |
| GET /api/orders, /api/orders/:id, /api/orders/stream | History and tracking |
| POST /api/orders/:id/cancel | Cancel |
| GET, POST /api/chats; GET /api/chats/:id; POST /api/chat | Chat (SSE) |
| GET /health | Health check |

MCP tools at `/mcp`: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order, list_orders, get_usual.

## 7. Trade-offs
| Choice | Gain | Cost |
|---|---|---|
| One server | One deployment | Web and agent scale together |
| Rules in services | MCP and web cannot bypass them | All access goes through services |
| One agent, no planner | Simple and predictable | Less suited to long tasks |
| Status computed from time | No worker, survives restarts | Not real rider data |
| Mixed-restaurant cart | Flexible | Several orders per confirmation |
| No allergy override | Safer | Cannot order for someone else |

**Limit:** with external MCP clients the server proves a preview happened, not that a human said yes.
