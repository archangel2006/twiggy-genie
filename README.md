# Twiggy Genie

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white) ![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=white) ![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white) ![MCP](https://img.shields.io/badge/MCP-000000?style=flat-square&logo=modelcontextprotocol&logoColor=white) ![Gemini](https://img.shields.io/badge/Gemini-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)

A food ordering platform where you describe what you want, in the built-in Genie chat or any MCP-capable assistant, and diet and allergy rules are enforced in code.

**Live app:** `<LIVE_URL>` | **MCP endpoint:** `<LIVE_URL>/mcp`

## Contents
[Problem](#-problem) | [Solution](#solution) | [Features](#-features) | [Architecture](#️-architecture) | [Getting started](#-getting-started) | [MCP tools](#mcp-tools) | [Safety](#️-safety-and-edge-cases) | [Status](#status-tests-and-evals) | [Documentation](#documentation)

## 🎯 Problem
Food apps are opening to AI assistants, so people can order by asking: "Something spicy under ₹300 in 30 minutes, no peanuts, I am vegetarian." That sentence carries five constraints. An assistant that misses one can suggest unsafe food, overspend or order without permission. Restaurant text can also contain instructions meant to manipulate the model.

## Solution
Twiggy Genie has three parts that share one set of rules:

| Part | Role |
|---|---|
| Commerce API | Restaurants, menus, carts, orders and status simulation |
| MCP server | Exposes those actions to external assistants, per user |
| Genie | Web agent that orders through the same MCP tools |

The model decides what to search for; **server code decides what is allowed**.

## ✨ Features
| Area | What you get |
|---|---|
| Account and onboarding | Signup, login, one-time setup: city, area, address, diet, seven allergens, budget |
| Discovery | 120 restaurants and 3,000 dishes in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune |
| Filters | Multiple cuisines and restaurants, price range, rating, delivery time, veg only, open now |
| Cart | Several restaurants in one cart, exact item total, no fees or tax, double confirmation above ₹2,000 |
| Safety | Conflicts name the dish and reason, with Remove, Edit profile or Cancel; safety history in Profile |
| Orders | Status advances automatically, cancel early, safe one-click reorder |
| Genie | Streaming chat, chat history, tool trace, live cart panel (bottom sheet on phones), Hinglish |
| Memory | Past orders and "my usual" |

## 🏗️ Architecture
```mermaid
flowchart LR
  U[User] --> A[Genie: one Gemini tool loop]
  A --> M[MCP tools]
  X[Claude / Cursor] --> M
  M --> S[Services and guardrails]
  S --> D[(PostgreSQL)]
```
| Part | Design |
|---|---|
| Planning | No separate planner; at most 8 tool calls per message |
| Short-term memory | Recent messages, cart, last results, last order |
| Long-term memory | Profile and order history |
| Ask or act | Acts on any dish, cuisine or constraint; asks one question when there is none or a reference is unclear |
| Confirmation | The model never receives `place_order`; the server calls it after a clear yes |

Data model, endpoints and trade-offs are in [ARCHITECTURE.md](ARCHITECTURE.md). Tool inputs, errors and agent rules are in [AGENT.md](AGENT.md).

### How delivery and status work
ETA = preparation time + travel time at 20 km/h. Status moves through Placed, Accepted, Preparing, Out for delivery and Delivered, computed from the order time. It is a simulation, not rider tracking.

### Stack
TypeScript, React, Vite, Express, PostgreSQL, MCP TypeScript SDK v2, Vercel AI SDK, Gemini, zod, Vitest.

## 🚀 Getting started
```bash
npm install
cp .env.example .env
npm run dev       # http://localhost:3000
npm test          # tests
npm run lint      # type check
npm run build     # production build
```
| Variable | Purpose |
|---|---|
| DATABASE_URL | Postgres; local runs fall back to embedded PGlite |
| TEST_DATABASE_URL | Optional separate test database |
| GEMINI_API_KEY, GEMINI_MODEL | Genie model |

### Try it
Web test login: `<EMAIL>` / `<PASSWORD>`

```bash
curl -X POST <LIVE_URL>/api/eval/token -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```
Run `npx @modelcontextprotocol/inspector`, choose Streamable HTTP, enter `<LIVE_URL>/mcp` and add `Authorization: Bearer <token>`.

## Project structure
```text
├── data/          dataset (restaurants, dishes, intents) and food images
├── shared/        types used by frontend and backend
├── src/           React frontend
│   ├── api/       every call to the backend
│   └── components/  layout, auth, menu, cart, chat, orders, profile
├── server/
│   ├── routes/    HTTP endpoints
│   ├── services/  search, cart, orders, ETA, guardrails
│   ├── mcp/       MCP tools
│   ├── agent/     Genie (in progress)
│   └── db/        schema and seed
├── tests/
└── evals/
```

| Frontend module | Endpoints |
|---|---|
| `authApi` | `/api/auth/*`, `/api/me` |
| `catalogApi` | `/api/restaurants`, `/api/restaurants/:id/menu`, `/api/dishes` |
| `cartApi` | `/api/cart`, `/api/cart/items` |
| `ordersApi` | `/api/orders`, `/api/orders/preview` |
| `chatApi` | `/api/chat`, `/api/chats` |

## MCP tools
| Tool | Purpose |
|---|---|
| `search_restaurants` | Search by cuisine, price, rating, spice and ETA |
| `get_menu` | Safe dishes of a restaurant |
| `add_to_cart` | Add, change quantity or remove |
| `view_cart` | Items, total and blocked items |
| `preview_order` | Summary and confirmation id |
| `place_order` | Place with a valid confirmation id |
| `track_order` | Status and ETA |
| `cancel_order` | Cancel before preparation |
| `list_orders` | Past orders |
| `get_usual` | Most repeated safe dishes |

## 🛡️ Safety and edge cases
| Case | Behaviour |
|---|---|
| Allergen or diet conflict | Not added; safe alternatives offered |
| Allergy added with dish in cart | Checkout blocked until removed or undone |
| Vague request | One clarifying question |
| Expired, reused or changed-cart confirmation | Rejected |
| Double click or repeated "yes" | One order only |
| Total above ₹2,000 | Second confirmation |
| Closed restaurant or other city | Rejected |
| Instructions in restaurant text | Never shown to the model |
| Another user's order | Not found |
| Model limit or tool failure | Clear error; no false success |

## Status, tests and evals
| Item | Status |
|---|---|
| Auth and Commerce API | Built; tests passed on embedded database |
| MCP server | Built; external client check pending |
| Genie agent, streaming, tracking | Pending verification |
| Evals | Not run |

`npm test` runs the tests.

| Eval metric | Result |
|---|---|
| Task success / violations | TBD |
| Average tool calls / latency / cost | TBD |

**One eval failure and fix:** TBD

## Limitations
- With external MCP clients, the server proves a preview happened, not that a person said yes.
- Allergen data is only as accurate as the restaurant listing.
- Ordering for someone with different restrictions is not supported.

## Documentation
| Document | Contents |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | System design, data model, endpoints, trade-offs |
| [AGENT.md](AGENT.md) | Tool contracts, agent behaviour, guardrails |
| [TESTS.md](TESTS.md) | Test cases and results |

## AI usage
Google AI Studio (Gemini) generated the application code. Claude helped with planning, documentation and an early prototype.