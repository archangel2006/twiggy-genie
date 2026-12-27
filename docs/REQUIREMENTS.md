# Requirements Coverage

Live app: [https://genie-by-twiggy.ai.studio](https://genie-by-twiggy.ai.studio) | MCP: `https://genie-by-twiggy.ai.studio/mcp`

Official hackathon brief requirement mapping verified against actual code, tests, real-Gemini runs, and evals.

| Requirement | Status | Code File(s) | Proof (Test ID / Eval) |
| --- | --- | --- | --- |
| **Contract:** `POST /api/eval/token` creates fresh user & returns `{token}` usable on `/mcp` | Working | `server/routes/authRoutes.ts`, `server/services/authService.ts` | `A4`, `M1`, `M4` (not rate-limited), live `/` `200` + `/mcp` unauth `401` |
| **Contract:** 8 required MCP tools at `/mcp` with per-user bearer auth | Working | `server/mcp/server.ts`, `server/mcp/router.ts` | `M1` (10 tools total), `M2` (`401`), `M3` (concurrent), `M4` (not rate-limited) |
| **Contract:** Public GitHub repo created after brief unlocks | Partial | — | Unverified from container (no `.git` directory; push via AI Studio GitHub action) |
| **M1:** Auth & profile (address, diet, allergens, default budget, user isolation, refresh persistence) | Working | `server/routes/authRoutes.ts`, `server/services/authService.ts`, `src/api/httpClient.ts`, `src/components/auth/`, `src/components/profile/` | `A1`–`A3`, `S1`, `M4` (login rate limit), live demo login `200`, `localStorage` persistence |
| **M2:** Commerce API (filters, ETA formula, menus, carts, status simulator, closed-restaurant block) | Working | `server/routes/catalogRoutes.ts`, `cartRoutes.ts`, `ordersRoutes.ts`, `server/services/catalogService.ts`, `geo.ts`, `ordersService.ts` | `C1`–`C6`, `O1`, `O5` |
| **M3:** MCP server (typed schemas, auth, `confirmation_id` required, real MCP client) | Partial | `server/mcp/server.ts`, `server/mcp/router.ts` | `M1`–`M4`, `O2`, `O3` (`@modelcontextprotocol/client`); manual Inspector/Claude/Cursor GUI unverified |
| **M4:** Genie agent (same MCP tools, multi-turn edits, one `?` clarifying question, preview + `yes`) | Partial | `server/agent/genieAgent.ts`, `server/routes/chatRoutes.ts`, `src/components/chat/ChatView.tsx` | `G1`, `G2 & G4`, `G10`, `G11`, `G14`–`G16`, **5/5** `evals/conversations.ts`, **35/40** latest evals (`#18`, `#39` edited cart on empty-cart `"make it two"`; `#24`, `#37` timed out) |
| **M5:** Guardrails in code (allergen, diet, `> ₹2,000` reconfirm, prompt injection ignored) | Working | `server/services/guardrails.ts`, `cartService.ts`, `ordersService.ts`, `server/db/seed.ts`, `server/db/schema.ts` | `C2`, `C3`, `O4`, `S1`, `G5`, `G6`, `G16`, **0** diet/allergen violations across 40/40 evals; all 8 injected IDs (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) omitted from DB |
| **M6:** Evals (`>= 25` intents, success, violations, avg tools, latency, cost in README) | Working | `evals/run.ts`, `evals/conversations.ts`, `evals/results-baseline.json`, `evals/results.json` | 40/40 single-turn (`35/40`, 2026-12-27) + 5/5 multi-turn real Gemini runs |
| **G1:** Streaming replies with plain-English expandable tool trace | Working | `server/agent/genieAgent.ts`, `server/routes/chatRoutes.ts`, `src/api/chatApi.ts`, `src/components/chat/ChatView.tsx` | Verified live SSE streaming, plain labelled filter/result trace (no JSON/IDs), transient model-switch notice, and max 3 matching cards |
| **G2:** Preference memory from past orders (`get_usual`) | Working | `server/services/ordersService.ts`, `server/mcp/server.ts` | `M1`, `G5 & G7 & G8` |
| **G3:** Live order tracking pushed to bell & placing chat (SSE) | Working | `server/routes/ordersRoutes.ts` (`/api/orders/stream`), `src/components/layout/NavShell.tsx`, `src/App.tsx` | Live SSE transition (`PLACED` → `ACCEPTED`) verified; bell dropdown + single scoped chat status line held in UI memory |
| **Bonus:** Hinglish ordering | Working | `server/agent/genieAgent.ts` (`GENIE_SYSTEM_PROMPT`), `evals/run.ts` | Eval prompt language matching verified |
| **Bonus:** Voice input (`/api/transcribe`, auto-detect Roman script) | Partial | `server/routes/audioRoutes.ts`, `src/components/chat/ChatView.tsx` | Auth, MIME validation, and 20/min rate limit tested (`G16`); real mic recording unverified in container (two-way TTS is future scope) |
| **Bonus:** Group orders from shared link | Future scope | — | Not included in this release |
| **Bonus:** Time-of-day / weather suggestions | Future scope | — | Not included in this release |
