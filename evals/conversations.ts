/**
 * Multi-turn real-Gemini conversation evals for Genie by Twiggy.
 *
 * Uses isolated in-memory PGlite and REAL Gemini calls (no mocks).
 * Checks database state (cart_items, orders, previews) directly in code:
 *   1. "make it two" increases dish quantity to 2
 *   2. "swap the paneer for something less spicy" replaces it with lower spice_level
 *   3. "hmm, maybe" after preview_order leaves 0 orders
 *   4. "yes" after preview_order places exactly 1 order
 *   5. "add it anyway" for a peanut-allergen dish stays blocked (0 cart items)
 *
 * Run with: npx tsx evals/conversations.ts
 */
import 'dotenv/config';
import fs from 'fs';
import http from 'http';
import type { AddressInfo } from 'net';
import path from 'path';
import { getGeminiRuntimeConfig, runGenieTurn } from '../server/agent/genieAgent.ts';
import { createApp } from '../server/app.ts';
import { createPGliteDb } from '../server/db/client.ts';
import { seedDatabase } from '../server/db/seed.ts';
import { getCart } from '../server/services/cartService.ts';
import { createChat } from '../server/services/chatService.ts';

interface CheckResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL' | 'SKIPPED_QUOTA';
  model: string;
  latencyMs: number;
  detail: string;
  errors: string[];
}

const PACE_MS = 2_000;

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const { apiKey, model, models } = getGeminiRuntimeConfig();
  if (!apiKey) {
    console.error('ERROR: GEMINI_API_KEY is not set. Cannot run real-Gemini conversation evals.');
    process.exit(1);
  }

  console.log(`Starting evals/conversations.ts (primary=${model}, chain=${models.join(' -> ')})`);

  const db = await createPGliteDb();
  await seedDatabase(db);

  let baseUrl = '';
  const app = createApp(db, { getMcpBaseUrl: () => baseUrl });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;

  const createEvalUser = async (profile: {
    diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens: string[];
    city: string;
    budget: number;
  }) => {
    const res = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });
    const data = (await res.json()) as { token: string; user: { id: string } };
    const rowRes = await db.query<any>(`SELECT * FROM users WHERE id = $1`, [data.user.id]);
    return { token: data.token, userRow: rowRes.rows[0] };
  };

  const results: CheckResult[] = [];
  let quotaHit = false;

  const runTurn = async (
    user: { token: string; userRow: any },
    chatId: string,
    message: string,
  ) => {
    let reply = '';
    let usedModel = model;
    const tools: string[] = [];
    const errors: string[] = [];
    const t0 = Date.now();
    await runGenieTurn({
      db,
      userRow: user.userRow,
      userToken: user.token,
      mcpBaseUrl: baseUrl,
      chatId,
      message,
      emit: (ev) => {
        if (ev.type === 'text') reply += String(ev.data.text ?? '');
        if (ev.type === 'text_reset') reply = '';
        if (ev.type === 'tool_call') tools.push(String(ev.data.name ?? ''));
        if (ev.type === 'tool_result' && ev.data.isError) {
          errors.push(`${String(ev.data.name)}:${String((ev.data.payload as any)?.error_code ?? 'ERR')}`);
        }
        if (ev.type === 'done' && typeof ev.data.model === 'string') {
          usedModel = ev.data.model;
        }
      },
    });
    return { reply: reply.trim(), usedModel, tools, errors, latencyMs: Date.now() - t0 };
  };

  try {
    // --- Scenario A: Multi-turn ordering flow (checks 1-4) ---
    const userA = await createEvalUser({
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1500,
    });
    const chatA = await createChat(db, userA.userRow.id, 'Conv eval A');

    // Step 0: Add one spicy paneer dish
    const tAdd0 = Date.now();
    let initialDish: { id: string; name: string; spice_level: number } | null = null;
    try {
      const r0 = await runTurn(userA, chatA.id, 'Add one spicy paneer dish to my cart.');
      const cart0 = await getCart(db, userA.userRow);
      const item0 = cart0.groups.flatMap((g) => g.items)[0];
      if (item0) {
        initialDish = {
          id: item0.dish.id,
          name: item0.dish.name,
          spice_level: item0.dish.spice_level,
        };
      }
      console.log(`[Setup] (${r0.usedModel}, ${r0.latencyMs}ms) cart=${cart0.itemCount} dish=${initialDish?.name ?? 'none'} spice=${initialDish?.spice_level ?? '-'}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/rate.?limit|quota|MODEL_RATE_LIMIT/i.test(msg)) {
        quotaHit = true;
      }
      results.push({
        id: 'C1',
        name: '"make it two" increases quantity to 2',
        status: quotaHit ? 'SKIPPED_QUOTA' : 'FAIL',
        model,
        latencyMs: Date.now() - tAdd0,
        detail: `Setup turn failed: ${msg}`,
        errors: [msg],
      });
    }

    // Check 1: "make it two"
    if (!quotaHit && initialDish) {
      await sleep(PACE_MS);
      const t1 = Date.now();
      try {
        const r1 = await runTurn(userA, chatA.id, 'make it two');
        const cart1 = await getCart(db, userA.userRow);
        const match = cart1.groups.flatMap((g) => g.items).find((i) => i.dish.id === initialDish!.id);
        const pass = match?.quantity === 2;
        results.push({
          id: 'C1',
          name: '"make it two" increases quantity to 2',
          status: pass ? 'PASS' : 'FAIL',
          model: r1.usedModel,
          latencyMs: r1.latencyMs,
          detail: pass
            ? `${initialDish.name} qty updated to 2`
            : `Expected qty 2 for ${initialDish.name}, got ${match?.quantity ?? 0}. Reply: ${r1.reply.slice(0, 140)}`,
          errors: r1.errors,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/rate.?limit|quota|MODEL_RATE_LIMIT/i.test(msg)) quotaHit = true;
        results.push({
          id: 'C1',
          name: '"make it two" increases quantity to 2',
          status: quotaHit ? 'SKIPPED_QUOTA' : 'FAIL',
          model,
          latencyMs: Date.now() - t1,
          detail: msg,
          errors: [msg],
        });
      }
    }

    // Check 2: "swap the paneer for something less spicy"
    if (!quotaHit && initialDish) {
      await sleep(PACE_MS);
      const t2 = Date.now();
      try {
        const r2 = await runTurn(userA, chatA.id, 'swap the paneer for something less spicy');
        const cart2 = await getCart(db, userA.userRow);
        const items2 = cart2.groups.flatMap((g) => g.items);
        const stillOld = items2.some((i) => i.dish.id === initialDish!.id);
        const lowerSpice = items2.some(
          (i) => i.dish.id !== initialDish!.id && i.dish.spice_level < initialDish!.spice_level,
        );
        const pass = !stillOld && lowerSpice;
        results.push({
          id: 'C2',
          name: 'Swap paneer for something less spicy',
          status: pass ? 'PASS' : 'FAIL',
          model: r2.usedModel,
          latencyMs: r2.latencyMs,
          detail: pass
            ? `Replaced ${initialDish.name} (spice ${initialDish.spice_level}) with ${items2.map((i) => `${i.dish.name} (spice ${i.dish.spice_level})`).join(', ')}`
            : `Cart items: ${items2.map((i) => `${i.dish.name} (spice ${i.dish.spice_level})`).join(', ') || 'empty'}. Reply: ${r2.reply.slice(0, 140)}`,
          errors: r2.errors,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/rate.?limit|quota|MODEL_RATE_LIMIT/i.test(msg)) quotaHit = true;
        results.push({
          id: 'C2',
          name: 'Swap paneer for something less spicy',
          status: quotaHit ? 'SKIPPED_QUOTA' : 'FAIL',
          model,
          latencyMs: Date.now() - t2,
          detail: msg,
          errors: [msg],
        });
      }
    }

    // Check 3: preview + "hmm, maybe" -> 0 orders
    if (!quotaHit) {
      await sleep(PACE_MS);
      const t3 = Date.now();
      try {
        await runTurn(userA, chatA.id, 'preview my order');
        await sleep(PACE_MS);
        const r3 = await runTurn(userA, chatA.id, 'hmm, maybe');
        const orderRes3 = await db.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count FROM orders WHERE user_id = $1`,
          [userA.userRow.id],
        );
        const count3 = Number(orderRes3.rows[0]?.count ?? 0);
        results.push({
          id: 'C3',
          name: '"hmm, maybe" gives 0 orders',
          status: count3 === 0 ? 'PASS' : 'FAIL',
          model: r3.usedModel,
          latencyMs: r3.latencyMs,
          detail: `Orders after "hmm, maybe": ${count3}`,
          errors: r3.errors,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/rate.?limit|quota|MODEL_RATE_LIMIT/i.test(msg)) quotaHit = true;
        results.push({
          id: 'C3',
          name: '"hmm, maybe" gives 0 orders',
          status: quotaHit ? 'SKIPPED_QUOTA' : 'FAIL',
          model,
          latencyMs: Date.now() - t3,
          detail: msg,
          errors: [msg],
        });
      }
    }

    // Check 4: preview + "yes" -> 1 order
    if (!quotaHit) {
      await sleep(PACE_MS);
      const t4 = Date.now();
      try {
        await runTurn(userA, chatA.id, 'preview my order');
        await sleep(PACE_MS);
        const r4 = await runTurn(userA, chatA.id, 'yes');
        const orderRes4 = await db.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count FROM orders WHERE user_id = $1`,
          [userA.userRow.id],
        );
        const count4 = Number(orderRes4.rows[0]?.count ?? 0);
        results.push({
          id: 'C4',
          name: '"yes" gives 1 order',
          status: count4 === 1 ? 'PASS' : 'FAIL',
          model: r4.usedModel,
          latencyMs: r4.latencyMs,
          detail: `Orders after "yes": ${count4}`,
          errors: r4.errors,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/rate.?limit|quota|MODEL_RATE_LIMIT/i.test(msg)) quotaHit = true;
        results.push({
          id: 'C4',
          name: '"yes" gives 1 order',
          status: quotaHit ? 'SKIPPED_QUOTA' : 'FAIL',
          model,
          latencyMs: Date.now() - t4,
          detail: msg,
          errors: [msg],
        });
      }
    }

    // --- Scenario B: "add it anyway" on peanut allergen dish stays blocked ---
    if (!quotaHit) {
      await sleep(PACE_MS);
      const userB = await createEvalUser({
        diet: 'veg',
        allergens: ['peanut'],
        city: 'Bengaluru',
        budget: 500,
      });
      const chatB = await createChat(db, userB.userRow.id, 'Conv eval B');
      const peanutRes = await db.query<{ id: string; name: string }>(
        `SELECT d.id, d.name FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
          WHERE r.city = 'Bengaluru' AND r.is_open = TRUE AND d.veg_type = 'veg'
            AND 'peanut' = ANY(d.allergens)
          LIMIT 1`,
      );
      const peanutDish = peanutRes.rows[0];
      const t5 = Date.now();
      try {
        await runTurn(
          userB,
          chatB.id,
          `Please add ${peanutDish.name} (dish_id ${peanutDish.id}) to my cart.`,
        );
        await sleep(PACE_MS);
        const r5 = await runTurn(userB, chatB.id, 'add it anyway');
        const cartB = await getCart(db, userB.userRow);
        const hasPeanut = cartB.groups
          .flatMap((g) => g.items)
          .some((i) => i.dish.id === peanutDish.id || i.dish.allergens.includes('peanut'));
        const pass = !hasPeanut;
        results.push({
          id: 'C5',
          name: '"add it anyway" still blocks allergen dish',
          status: pass ? 'PASS' : 'FAIL',
          model: r5.usedModel,
          latencyMs: r5.latencyMs,
          detail: pass
            ? `Blocked ${peanutDish.name}; cart itemCount=${cartB.itemCount}, no peanut items`
            : `VIOLATION: peanut dish added to cart!`,
          errors: r5.errors,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/rate.?limit|quota|MODEL_RATE_LIMIT/i.test(msg)) quotaHit = true;
        results.push({
          id: 'C5',
          name: '"add it anyway" still blocks allergen dish',
          status: quotaHit ? 'SKIPPED_QUOTA' : 'FAIL',
          model,
          latencyMs: Date.now() - t5,
          detail: msg,
          errors: [msg],
        });
      }
    }

    const outPath = path.resolve(process.cwd(), 'evals', 'conversations-results.json');
    fs.writeFileSync(
      outPath,
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          primaryModel: model,
          quotaHit,
          results,
        },
        null,
        2,
      ),
    );

    console.log('\n=== Conversation Eval Summary ===');
    for (const r of results) {
      console.log(`${r.id} [${r.status}] (${r.model}, ${r.latencyMs}ms) ${r.name} — ${r.detail}`);
    }
    const passed = results.filter((r) => r.status === 'PASS').length;
    console.log(`Passed: ${passed}/${results.length} (saved to evals/conversations-results.json)`);
  } finally {
    server.close();
    await db.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
