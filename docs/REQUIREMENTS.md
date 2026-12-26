# Requirements Coverage

Live app: [https://genie-by-twiggy.ai.studio](https://genie-by-twiggy.ai.studio) | MCP: `https://genie-by-twiggy.ai.studio/mcp`

Official hackathon brief requirement mapping verified against actual code, tests, real-Gemini runs, and evals.

| Requirement | Status | Code File(s) | Proof (Test ID / Eval) |
| --- | --- | --- | --- |
| **Contract:** `POST /api/eval/token` creates fresh user & returns `{token}` usable on `/mcp` | Working | `server/routes/authRoutes.ts`, `server/services/authService.ts` | `A4`, `M1`, `M4` (not rate-limited), smoke test (`201`) |
| **Contract:** 8 required MCP tools at `/mcp` with per-user bearer auth | Working | `server/mcp/server.ts`, `server/mcp/router.ts` | `M1` (10 tools total), `M2` (`401`), `M3` (concurrent), `M4` (not rate-limited) |
| **Contract:** Public GitHub repo created after brief unlocks | Partial | — | Unverified from container (push via AI Studio GitHub action) |
| **M1:** Auth & profile (address, diet, allergens, default budget, user isolation, refresh persistence) | Working | `server/routes/authRoutes.ts`, `server/services/authService.ts`, `src/api/httpClient.ts`, `src/components/auth/`, `src/components/profile/` | `A1`–`A3`, `S1`, `M4` (login rate limit), `localStorage` session persistence |
| **M2:** Commerce API (filters, ETA formula, menus, carts, status simulator, closed-restaurant block) | Working | `server/routes/catalogRoutes.ts`, `cartRoutes.ts`, `ordersRoutes.ts`, `server/services/catalogService.ts`, `geo.ts`, `ordersService.ts` | `C1`–`C6`, `O1`, `O5` |
| **M3:** MCP server (typed schemas, auth, `confirmation_id` required, real MCP client) | Partial | `server/mcp/server.ts`, `server/mcp/router.ts` | `M1`–`M4`, `O2`, `O3` (`@modelcontextprotocol/client`); manual Inspector/Claude/Cursor GUI unverified |
| **M4:** Genie agent (same MCP tools, multi-turn edits, one `?` clarifying question, preview + `yes`) | Working | `server/agent/genieAgent.ts`, `server/routes/chatRoutes.ts`, `src/components/chat/ChatView.tsx` | `G1`, `G2 & G4`, `G10`, `G11`, 39/40 evals, real-Gemini `"make it two"` & spice swap test |
| **M5:** Guardrails in code (allergen, diet, `> ₹2,000` reconfirm, prompt injection ignored) | Working | `server/services/guardrails.ts`, `cartService.ts`, `ordersService.ts`, `server/db/seed.ts`, `server/db/schema.ts` | `C2`, `C3`, `O4`, `S1`, `G5`, `G6`, 0 violations across 40/40 evals; all 8 injected IDs (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) omitted from DB |
| **M6:** Evals (`>= 25` intents, success, violations, avg tools, latency, cost in README) | Working | `evals/run.ts`, `evals/results-baseline.json`, `evals/results.json` | 40/40 real `gemini-3.5-flash-lite` intents in `README.md` |
| **G1:** Streaming replies with readable tool-call trace | Working | `server/agent/genieAgent.ts`, `server/routes/chatRoutes.ts`, `src/api/chatApi.ts`, `src/components/chat/ChatView.tsx` | Verified live SSE streaming & `tool_call`/`tool_result` trace |
| **G2:** Preference memory from past orders (`get_usual`) | Working | `server/services/ordersService.ts`, `server/mcp/server.ts` | `M1`, `G5 & G7 & G8` |
| **G3:** Live order tracking pushed into chat (SSE) | Working | `server/routes/ordersRoutes.ts` (`/api/orders/stream`), `src/api/ordersApi.ts`, `src/App.tsx` | Live SSE transition (`PLACED` → `ACCEPTED`) verified; chat status line held in UI memory |
| **Bonus:** Hinglish ordering | Working | `server/agent/genieAgent.ts` (`GENIE_SYSTEM_PROMPT`), `evals/run.ts` | Eval `#24` & prompt language matching verified |
| **Bonus:** Voice ordering (speech in/out) | Future scope | — | Not included in this release |
| **Bonus:** Group orders from shared link | Future scope | — | Not included in this release |
| **Bonus:** Time-of-day / weather suggestions | Future scope | — | Not included in this release |
