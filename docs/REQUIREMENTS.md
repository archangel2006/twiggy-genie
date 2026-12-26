# Requirements Coverage

Official hackathon brief requirement mapping verified against actual code, tests, and evals.

| Requirement | Status | Code File(s) | Proof (Test ID / Eval) |
| --- | --- | --- | --- |
| **Contract:** `POST /api/eval/token` creates fresh user & returns `{token}` usable on `/mcp` | Working | `server/routes/authRoutes.ts`, `server/services/authService.ts` | `A4`, `M1`, smoke test (`201`) |
| **Contract:** 8 required MCP tools at `/mcp` with per-user bearer auth | Working | `server/mcp/server.ts`, `server/mcp/router.ts` | `M1` (10 tools total), `M2` (`401`) |
| **Contract:** Public GitHub repo created after brief unlocks | Partial | — | Unverified from container (user manages repo) |
| **M1:** Auth & profile (address, diet, allergens, default budget, user isolation) | Working | `server/routes/authRoutes.ts`, `server/services/authService.ts`, `src/components/auth/`, `src/components/profile/` | `A1`, `A2`, `A3`, `S1`, live demo signup |
| **M2:** Commerce API (filters, ETA formula, menus, carts, status simulator, closed-restaurant block) | Working | `server/routes/catalogRoutes.ts`, `cartRoutes.ts`, `ordersRoutes.ts`, `server/services/catalogService.ts`, `geo.ts`, `ordersService.ts` | `C1`–`C6`, `O1`, `O5` |
| **M3:** MCP server (typed schemas, auth, `confirmation_id` required, real MCP client) | Partial | `server/mcp/server.ts`, `server/mcp/router.ts` | `M1`, `M2`, `O2`, `O3` (automated `@modelcontextprotocol/client`); manual Inspector/Claude/Cursor GUI unverified |
| **M4:** Genie agent (same MCP tools, multi-turn edits, one `?` clarifying question, preview + `yes`) | Partial | `server/agent/genieAgent.ts`, `server/routes/chatRoutes.ts`, `src/components/chat/ChatView.tsx` | `G1`, `G2 & G4`, `G10`, `G11`, 39/40 evals; no automated `G3` swap test or multi-turn eval |
| **M5:** Guardrails in code (allergen, diet, `> ₹2,000` reconfirm, prompt injection ignored) | Working | `server/services/guardrails.ts`, `cartService.ts`, `ordersService.ts`, `server/db/seed.ts`, `server/db/schema.ts` | `C2`, `C3`, `O4`, `S1`, `G5`, `G6`, 0 violations across 40/40 evals |
| **M6:** Evals (`>= 25` intents, success, violations, avg tools, latency, cost in README) | Working | `evals/run.ts`, `evals/results-baseline.json`, `evals/results.json` | 40/40 real `gemini-3.5-flash-lite` intents in `README.md` |
| **G1:** Streaming replies with readable tool-call trace | Working | `server/agent/genieAgent.ts`, `server/routes/chatRoutes.ts`, `src/api/chatApi.ts`, `src/components/chat/ChatView.tsx` | Verified live SSE streaming & `tool_call`/`tool_result` trace |
| **G2:** Preference memory from past orders (`get_usual`) | Working | `server/services/ordersService.ts`, `server/mcp/server.ts` | `M1`, `G5 & G7 & G8` |
| **G3:** Live order tracking pushed into chat (SSE) | Partial | `server/routes/ordersRoutes.ts` (`/api/orders/stream`), `src/api/ordersApi.ts`, `src/App.tsx` | Implemented in code; no automated `G9` test |
| **Bonus:** Hinglish ordering | Working | `server/agent/genieAgent.ts` (`GENIE_SYSTEM_PROMPT`), `evals/run.ts` | Baseline `#24` & prompt matching verified |
| **Bonus:** Voice ordering (speech in/out) | Not built | — | Not in `src/` or `server/` |
| **Bonus:** Group orders from shared link | Not built | — | Not in `src/` or `server/` |
| **Bonus:** Time-of-day / weather suggestions | Not built | — | Not in `src/` or `server/` |
