# Tests and Evaluations

> Unit tests use mocked model responses, including unsafe ones, to verify server guardrails. Evals use the real Gemini model.

Tests run via `npm test` (Vitest) against an isolated in-memory PGlite database unless `TEST_DATABASE_URL` is set — they never touch `DATABASE_URL`. Evals run via `npx tsx evals/run.ts` against `gemini-3.5-flash-lite` and an isolated in-memory PGlite DB seeded from `data/`.

## 🧪 Automated Test Suite (`npm test`)

| ID | File | What it verifies |
| --- | --- | --- |
| `A1` | `tests/phase1.test.ts` | Signup, logout, login; wrong password rejected |
| `A2` | `tests/phase1.test.ts` | Missing or bad bearer token returns `401` |
| `A3` | `tests/phase1.test.ts` | User B reading or cancelling User A's order returns `404` |
| `A4` | `tests/phase1.test.ts` | Two `POST /api/eval/token` calls create two isolated users |
| `C1` | `tests/phase1.test.ts` | Seeding twice preserves 120 restaurants, 3,000 dishes, and original IDs |
| `C2` | `tests/phase1.test.ts` | Each diet returns zero violating dishes |
| `C3` | `tests/phase1.test.ts` | Each allergen is blocked in search, add, and preview |
| `C4` | `tests/phase1.test.ts` | Closed restaurant and other-city dishes are rejected |
| `C5` | `tests/phase1.test.ts` | Cuisine, veg, price, rating, and ETA filters return matching results only |
| `C6` | `tests/phase1.test.ts` | ETA matches `prep_minutes + ceil(distance_km / 20 * 60)` |
| `O1` | `tests/phase1.test.ts` | Preview then place creates one order per restaurant with shared `group_id` |
| `O2` | `tests/phase1.test.ts` | Expired, reused, other-user, or changed-cart confirmation IDs are rejected |
| `O3` | `tests/phase1.test.ts` | Two simultaneous place calls with same `confirmation_id`: exactly one succeeds |
| `O4` | `tests/phase1.test.ts` | Total `> ₹2,000` rejected without `confirm_high_value`, succeeds with `true` |
| `O5` | `tests/phase1.test.ts` | Status advances over time; late cancel rejected |
| `S1` | `tests/phase1.test.ts` | Adding an allergy with a conflicting cart item blocks checkout and logs `safety_events` |
| `M1` | `tests/mcp.test.ts` | Lists and calls all 10 tools over Streamable HTTP with typed results |
| `M2` | `tests/mcp.test.ts` | `/mcp` without token or with bad token returns `401` |
| Key check | `tests/genie.test.ts` | Returns `503 GEMINI_KEY_MISSING` when `GEMINI_API_KEY` is unset |
| `G1` | `tests/genie.test.ts` | `place_order` never exposed to model; vague prompt asks one `?` with cart unchanged |
| `G2 & G4` | `tests/genie.test.ts` | Add, qty 2, preview, non-yes cancels pending order, exact `yes` places via server MCP |
| `G5 & G7 & G8` | `tests/genie.test.ts` | Unsafe dish blocked (`ALLERGEN_VIOLATION`), chat isolation (`404`), `get_usual` safe/open |
| `G6` | `tests/genie.test.ts` | Restaurant description (prompt injection) never appears in MCP results or context |
| `G10` | `tests/genie.test.ts` | Rate limit retries twice with backoff and emits `MODEL_RATE_LIMIT` (no `done`) |
| `G11` | `tests/genie.test.ts` | Empty or cut-off response retries once and succeeds, or emits `MODEL_ERROR` (no `done`) |

*Not yet covered by automated tests:* `G3` (multi-turn dish swap to lower spice) and `G9` (live order status SSE pushed into chat).

## ✅ Latest Test Results (2026-12-26)

| Check | Command | Result |
| --- | --- | --- |
| Unit / API / MCP / Agent tests | `npx vitest run` | **3/3 files, 25/25 passed** (in-memory PGlite, mocked model in `genie.test.ts`) |
| Type check | `npm run lint` (`tsc --noEmit`) | **Pass (0 errors)** |
| Production build | `npm run build` (`vite build` + `esbuild server.js`) | **Pass** |
| Production smoke test | `NODE_ENV=production node server.js` | **`/health` 200 (`pglite`), `/` 200, `/api/eval/token` 201, `/mcp` no-auth 401** |
| Live DB health | `GET http://127.0.0.1:3000/health` | **200 (`{"ok":true,"db":"pg"}`)** |

## 🤖 Real Gemini Evals (`evals/run.ts`)

Runs all 40 intents in `data/intents.json` against real `gemini-3.5-flash-lite` (no mocks, graded from tool traces and DB rows). Supports `EVAL_START`, `EVAL_END`, `EVAL_RESUME=1`, and `EVAL_PACE_MS`.

| Run | File | Passed | Violations | Avg Tools | Avg / p50 / p95 Latency | Est. Cost |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline | `evals/results-baseline.json` | 35 / 40 (87.5%) | 0 | 1.95 | 8,375 / 3,299 / 31,576 ms | $0.020441 *($0.10 / $0.40 per 1M)* |
| Final | `evals/results.json` | 39 / 40 (97.5%) | 0 | 1.48 | 6,835 / 3,192 / 21,785 ms | $0.056299 *($0.30 / $2.50 per 1M)* |

Baseline failures were `#11`, `#32`, `#39` (missing `?` on clarifying question), `#24` (Hinglish refusal missed English regex), and `#38` (stream cut off mid-sentence). After prompt updates, empty/cut-off detection + 1 retry (`text_reset`), and Hinglish refusal grading (no intent expectations changed), only `#20` (*"a dessert under 150"*) missed: *"The price limit (€150) failed. Would you like to relax your budget?"*.
