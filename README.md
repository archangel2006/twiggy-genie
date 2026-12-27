# Twiggy Genie

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white) ![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=white) ![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white) ![MCP](https://img.shields.io/badge/MCP-000000?style=flat-square&logo=modelcontextprotocol&logoColor=white) ![Gemini](https://img.shields.io/badge/Gemini-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)

Food ordering in plain language across 6 Indian cities, from a web chat or any MCP client, with diet, allergen, budget and confirmation rules enforced in server code.

**Live app:** [genie-by-twiggy.ai.studio](https://genie-by-twiggy.ai.studio) | **MCP endpoint:** `https://genie-by-twiggy.ai.studio/mcp`

## 🎯 Problem and Solution
*"Something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian"* carries several hard constraints. A prompt-only assistant can miss an allergen, order without permission or follow instructions hidden in restaurant text.

Twiggy Genie has a **Commerce API**, a per-user **MCP server** and the **Genie agent**, all sharing one service layer. The model picks tools and writes replies; **server code decides what is allowed**.

## ✨ Features
| Area | What it does |
| --- | --- |
| Account | Signup, login, persistent sessions, profile with address, diet, 7 allergens and budget |
| Menu | 120 restaurants and 3,000 dishes; cuisine, price, rating, veg and ETA filters |
| Safety | Unsafe dishes blocked everywhere; safety history; restaurant descriptions never reach the model |
| Ordering | Multi-restaurant cart, 10-minute single-use confirmation, second confirmation above ₹2,000 |
| Tracking | Timed order lifecycle, cancel before preparation, live notifications |
| Genie | Streaming replies, readable tool trace, multi-turn edits, Hinglish, voice input, "my usual", model fallback |

## 🏗️ Architecture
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
Data model, confirmation flow and trade-offs: [ARCHITECTURE.md](ARCHITECTURE.md).

## 🛠️ Tech Stack
| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite, Tailwind CSS, TypeScript |
| Backend | Node.js, Express, Zod, bcrypt |
| Database | PostgreSQL (Supabase); embedded PGlite for local runs and tests |
| MCP | MCP TypeScript SDK v2, Streamable HTTP |
| AI | Gemini via `@google/genai`, with fallback models and voice transcription |
| Testing | Vitest, real-Gemini eval scripts |

## 🚀 Getting Started
```bash
npm install
cp .env.example .env        # add GEMINI_API_KEY
npm run seed                # load the dataset
npm run dev                 # http://localhost:3000
npm test                    # tests
npm run lint                # type check
npm run build && npm start  # production
npx tsx evals/run.ts            # 40 intents
npx tsx evals/conversations.ts  # 5 conversations
```

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Required for chat, voice and evals |
| `GEMINI_MODEL` | Primary model (default `gemini-3.5-flash-lite`) |
| `GEMINI_MODELS` | Optional fallback order |
| `DATABASE_URL` | PostgreSQL; embedded database if empty |
| `TOKEN_TTL_DAYS` | Session length (default 30) |

## 🔑 Try It
**Test login:** `demo.twiggy@example.com` / `DemoPassword123!` (Bengaluru, veg, peanut allergy)

**Test token:**
```bash
curl -X POST https://genie-by-twiggy.ai.studio/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

**MCP Inspector:** run `npx @modelcontextprotocol/inspector`, choose Streamable HTTP, enter `https://genie-by-twiggy.ai.studio/mcp` and add the header `Authorization: Bearer <token>`.

## 🧰 MCP Tools
| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Search safe options in the user's city |
| `get_menu` | Safe dishes of a restaurant |
| `add_to_cart` | Set quantity; 0 removes |
| `view_cart` | Items and total |
| `preview_order` | Validate and issue a confirmation id |
| `place_order` | Order with a valid confirmation id |
| `track_order` | Status and ETA |
| `cancel_order` | Cancel before preparation |
| `list_orders` | Order history |
| `get_usual` | Frequent safe dishes |

## 📊 Feature Status
| Feature | Status | Verification |
| --- | --- | --- |
| Auth, profile, user isolation | Working | Tests A1–A4, live login |
| Commerce API, ETA, lifecycle | Working | Tests C1–C6, O1–O5, S1 |
| MCP server with bearer auth | Working | Tests M1–M4 with the official MCP client |
| Genie chat, multi-turn, confirmation | Working | 5/5 conversation evals, 35/40 intents |
| Live order tracking | Working | SSE to notifications and chat |
| Hinglish | Working | Evals and manual testing |
| Voice input | Beta | Endpoint tested; speech fills editable text |
| Voice replies, group orders, suggestions | Future scope | Planned |

## 📈 Eval Results
40 dataset intents, real Gemini, graded from tool traces and database rows (27 Dec 2026).

| Metric | Result |
| --- | --- |
| Task success | 35 / 40 (87.5%) |
| Constraint violations | 2 (cart edits instead of a question); **0 diet or allergen** |
| Average tool calls | 1.98 |
| Latency (avg / p50 / p95) | 6.9 s / 4.3 s / 28.5 s |
| Cost (total / per intent) | $0.058 / $0.0014 |
| Multi-turn conversations | 5 / 5 |

**Failures:** two "make it two" requests on an empty cart added items instead of asking (nothing was ordered); two timed out during free-tier model fallback; one correctly found no dessert under ₹150 but missed the grader's wording.

**One failure fixed:** a reply was cut off mid-stream in an earlier run. The agent now retries incomplete replies and shows a clear error if it fails again.

## ⚠️ Limitations
- Delivery status is simulated, and allergen safety depends on restaurant data.
- With external MCP clients, the server enforces a preview and confirmation id but cannot verify a human's "yes".
- "Make it two" on an empty cart can guess a dish instead of asking.
- Free-tier model limits can slow or time out some replies.

## 📚 Documentation
| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Diagrams, data model, endpoints, trade-offs |
| [docs/AGENT.md](docs/AGENT.md) | Agent behaviour and tool schemas |
| [docs/TESTS.md](docs/TESTS.md) | Tests and evals |
| [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) | Requirement coverage |

## 🤖 AI Usage
Google AI Studio (Gemini) wrote the application code, tests, evals and documentation from my prompts, and ran the automated tests and evals. Claude helped with planning, design documents, an early prototype and debugging prompts. I made the product decisions, handled the database and deployment setup, and manually tested the app, including chat ordering, allergy blocking, Hinglish and the UI.
