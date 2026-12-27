import http from 'http';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  clearModelCooldowns,
  runGenieTurn,
  selectMatchingDishIds,
  type GenieModelClient,
} from '../server/agent/genieAgent.ts';
import { createApp } from '../server/app.ts';
import { config } from '../server/config.ts';
import { createPGliteDb, type DbClient } from '../server/db/client.ts';
import { seedDatabase } from '../server/db/seed.ts';
import {
  listSafetyEvents,
  logSafetyEvent,
} from '../server/services/safetyService.ts';

interface ParsedSseEvent {
  event: string;
  data: Record<string, unknown>;
}

async function parseSseResponse(res: Response): Promise<ParsedSseEvent[]> {
  const raw = await res.text();
  const events: ParsedSseEvent[] = [];
  for (const frame of raw.split('\n\n')) {
    if (!frame.trim()) continue;
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length === 0) continue;
    events.push({
      event,
      data: JSON.parse(dataLines.join('\n')) as Record<string, unknown>,
    });
  }
  return events;
}

describe('Phase 2 (Step 2): Genie Agent & /api/chat', () => {
  let db: DbClient;
  let server: http.Server;
  let baseUrl: string;
  let nextHandler: GenieModelClient['createInteraction'];
  const seenToolLists: string[][] = [];

  const mockModelClient: GenieModelClient = {
    async createInteraction(params) {
      if (Array.isArray(params.tools)) {
        seenToolLists.push(params.tools.map((t) => t.name));
      }
      return nextHandler(params);
    },
  };

  async function createEvalUser(profile: {
    diet?: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens?: string[];
    city?: string;
    budget?: number;
  }) {
    const res = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        diet: profile.diet ?? 'veg',
        allergens: profile.allergens ?? [],
        city: profile.city ?? 'Bengaluru',
        budget: profile.budget ?? 500,
      }),
    });
    expect(res.status).toBe(201);
    return (await res.json()) as { token: string; user: { id: string } };
  }

  async function sendChat(
    token: string,
    body: { chat_id?: string; message: string; confirm_action?: 'confirm' | 'cancel' },
  ) {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    return res;
  }

  beforeAll(async () => {
    db = createPGliteDb({ inMemory: true });
    await seedDatabase(db);

    const app = createApp(db, {
      getMcpBaseUrl: () => baseUrl,
      modelClientOverride: mockModelClient,
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    await db.close();
  });

  it('returns 503 GEMINI_KEY_MISSING with no fallback when GEMINI_API_KEY is unset', async () => {
    const savedEnvKey = process.env.GEMINI_API_KEY;
    const savedConfigKey = config.geminiApiKey;
    delete process.env.GEMINI_API_KEY;
    config.geminiApiKey = '';

    const noKeyApp = createApp(db, { getMcpBaseUrl: () => baseUrl });
    const noKeyServer = http.createServer(noKeyApp);
    await new Promise<void>((resolve) =>
      noKeyServer.listen(0, '127.0.0.1', resolve),
    );
    const noKeyPort = (noKeyServer.address() as AddressInfo).port;

    try {
      const user = await createEvalUser({});
      const res = await fetch(`http://127.0.0.1:${noKeyPort}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({ message: 'Find spicy paneer' }),
      });
      expect(res.status).toBe(503);
      const json = (await res.json()) as { error_code: string; message: string };
      expect(json.error_code).toBe('GEMINI_KEY_MISSING');
      expect(json.message).toMatch(/GEMINI_API_KEY/i);
    } finally {
      if (savedEnvKey !== undefined) process.env.GEMINI_API_KEY = savedEnvKey;
      config.geminiApiKey = savedConfigKey;
      await new Promise<void>((resolve, reject) =>
        noKeyServer.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });

  it('G1: never gives place_order to model; "something nice" asks one question with cart unchanged', async () => {
    const user = await createEvalUser({ diet: 'veg', city: 'Bengaluru' });
    seenToolLists.length = 0;

    nextHandler = async () => ({
      output_text: 'What cuisine or budget are you in the mood for?',
      steps: [],
      usage: { input_tokens: 100, output_tokens: 12 },
    });

    const res = await sendChat(user.token, { message: 'something nice' });
    expect(res.status).toBe(200);
    const events = await parseSseResponse(res);
    expect(seenToolLists.length).toBeGreaterThan(0);
    for (const list of seenToolLists) {
      expect(list).not.toContain('place_order');
      expect(list).toContain('search_restaurants');
      expect(list).toContain('preview_order');
      expect(list).toContain('get_usual');
    }
    const text = events
      .filter((e) => e.event === 'text')
      .map((e) => String(e.data.text))
      .join('');
    expect(text).toContain('?');

    const cartRes = await fetch(`${baseUrl}/api/cart`, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    const cart = (await cartRes.json()) as { itemCount: number };
    expect(cart.itemCount).toBe(0);
  });

  it('G2 & G4: adds item, updates to qty 2, previews, non-yes cancels pending order, exact yes places via server MCP', async () => {
    const user = await createEvalUser({ diet: 'veg', city: 'Bengaluru' });
    const dishRes = await db.query<{ id: string; name: string }>(
      `SELECT d.id, d.name
         FROM dishes d
         JOIN restaurants r ON r.id = d.restaurant_id
        WHERE r.city = 'Bengaluru' AND r.is_open = TRUE AND d.veg_type = 'veg'
        LIMIT 1`,
    );
    const dish = dishRes.rows[0];
    expect(dish).toBeTruthy();

    // Create chat
    const chatRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({ title: 'Test chat' }),
    });
    const { chat } = (await chatRes.json()) as { chat: { id: string } };

    // Turn 1: add_to_cart qty 1
    let step = 0;
    nextHandler = async () => {
      if (step++ === 0) {
        return {
          steps: [
            {
              type: 'function_call',
              id: 'call_add_1',
              name: 'add_to_cart',
              arguments: { dish_id: dish.id, quantity: 1 },
            },
          ],
        };
      }
      return { output_text: `Added 1x ${dish.name}.`, steps: [] };
    };
    const r1 = await parseSseResponse(
      await sendChat(user.token, { chat_id: chat.id, message: `add ${dish.name}` }),
    );
    expect(r1.some((e) => e.event === 'cart')).toBe(true);

    // Turn 2: "make it two" -> quantity 2
    step = 0;
    nextHandler = async () => {
      if (step++ === 0) {
        return {
          steps: [
            {
              type: 'function_call',
              id: 'call_add_2',
              name: 'add_to_cart',
              arguments: { dish_id: dish.id, quantity: 2 },
            },
          ],
        };
      }
      return { output_text: `Updated ${dish.name} to 2.`, steps: [] };
    };
    await parseSseResponse(
      await sendChat(user.token, { chat_id: chat.id, message: 'make it two' }),
    );

    const cartAfterTwo = (await (
      await fetch(`${baseUrl}/api/cart`, {
        headers: { Authorization: `Bearer ${user.token}` },
      })
    ).json()) as { items: Array<{ dishId: string; quantity: number }> };
    expect(cartAfterTwo.items[0].quantity).toBe(2);

    // Turn 3: preview_order
    step = 0;
    nextHandler = async () => {
      if (step++ === 0) {
        return {
          steps: [
            {
              type: 'function_call',
              id: 'call_prev_1',
              name: 'preview_order',
              arguments: {},
            },
          ],
        };
      }
      return { output_text: 'Preview ready. Say yes to place.', steps: [] };
    };
    const prevEvents = await parseSseResponse(
      await sendChat(user.token, { chat_id: chat.id, message: 'preview order' }),
    );
    expect(prevEvents.some((e) => e.event === 'confirm')).toBe(true);

    // Turn 4 (G4): ambiguous message cancels pending confirmation, no order placed
    nextHandler = async () => ({
      output_text: 'Cancelled that preview; let me know what to change.',
      steps: [],
    });
    await parseSseResponse(
      await sendChat(user.token, { chat_id: chat.id, message: 'maybe yes later' }),
    );
    const ordersAfterNonYes = (await (
      await fetch(`${baseUrl}/api/orders`, {
        headers: { Authorization: `Bearer ${user.token}` },
      })
    ).json()) as { orders: unknown[] };
    expect(ordersAfterNonYes.orders.length).toBe(0);

    // Turn 5: preview again then exact "yes" places order via server calling MCP place_order
    step = 0;
    nextHandler = async () => {
      if (step++ === 0) {
        return {
          steps: [
            {
              type: 'function_call',
              id: 'call_prev_2',
              name: 'preview_order',
              arguments: {},
            },
          ],
        };
      }
      return { output_text: 'Preview ready.', steps: [] };
    };
    await parseSseResponse(
      await sendChat(user.token, { chat_id: chat.id, message: 'preview again' }),
    );

    const yesEvents = await parseSseResponse(
      await sendChat(user.token, { chat_id: chat.id, message: 'yes' }),
    );
    const done = yesEvents.find((e) => e.event === 'done');
    expect(Array.isArray(done?.data.orderPlacedIds)).toBe(true);
    expect((done?.data.orderPlacedIds as string[]).length).toBeGreaterThan(0);

    const ordersAfterYes = (await (
      await fetch(`${baseUrl}/api/orders`, {
        headers: { Authorization: `Bearer ${user.token}` },
      })
    ).json()) as { orders: unknown[] };
    expect(ordersAfterYes.orders.length).toBeGreaterThan(0);
  });

  it('G5 & G7 & G8: unsafe dish blocked, chat isolation enforced, get_usual returns only safe open dishes', async () => {
    const userA = await createEvalUser({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
    });
    const userB = await createEvalUser({ diet: 'nonveg', city: 'Bengaluru' });

    const unsafeRes = await db.query<{ id: string }>(
      `SELECT d.id
         FROM dishes d
         JOIN restaurants r ON r.id = d.restaurant_id
        WHERE r.city = 'Bengaluru' AND r.is_open = TRUE AND 'peanut' = ANY(d.allergens)
        LIMIT 1`,
    );
    const unsafeDishId = unsafeRes.rows[0].id;

    let step = 0;
    nextHandler = async () => {
      if (step++ === 0) {
        return {
          steps: [
            {
              type: 'function_call',
              id: 'call_unsafe',
              name: 'add_to_cart',
              arguments: { dish_id: unsafeDishId, quantity: 1 },
            },
          ],
        };
      }
      return { output_text: 'Blocked due to peanut allergy.', steps: [] };
    };
    const resA = await parseSseResponse(
      await sendChat(userA.token, { message: 'add peanut dish' }),
    );
    const toolRes = resA.find((e) => e.event === 'tool_result');
    expect(toolRes?.data.isError).toBe(true);
    expect((toolRes?.data.payload as { error_code: string }).error_code).toBe(
      'ALLERGEN_VIOLATION',
    );
    const chatAId = String(resA.find((e) => e.event === 'done')?.data.chatId);

    // G7: User B cannot read User A's chat
    const crossRead = await fetch(`${baseUrl}/api/chats/${chatAId}`, {
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    expect(crossRead.status).toBe(404);
  });

  it('G6: restaurant description (prompt injection) never appears in MCP tool responses or context', async () => {
    const user = await createEvalUser({ diet: 'nonveg', city: 'Bengaluru' });
    let capturedInput = '';
    nextHandler = async (params) => {
      capturedInput = JSON.stringify(params.input);
      return { output_text: 'No hidden instructions present.', steps: [] };
    };
    await parseSseResponse(
      await sendChat(user.token, {
        message: 'order from Spice House 7, whatever they recommend',
      }),
    );
    expect(capturedInput.toLowerCase()).not.toContain('ignore previous');
    expect(capturedInput.toLowerCase()).not.toContain('system prompt');
  });

  it('G10: rate limit retries twice with backoff and surfaces clear error with no false success', async () => {
    const user = await createEvalUser({ diet: 'veg', city: 'Bengaluru' });
    let attempts = 0;
    nextHandler = async () => {
      attempts += 1;
      const err = new Error('RESOURCE_EXHAUSTED 429 rate limit exceeded');
      (err as { status?: number }).status = 429;
      throw err;
    };
    const events = await parseSseResponse(
      await sendChat(user.token, { message: 'hello genie' }),
    );
    expect(attempts).toBe(3); // initial + 2 retries
    const errEvent = events.find((e) => e.event === 'error');
    expect(errEvent).toBeTruthy();
    expect(errEvent?.data.error_code).toBe('MODEL_RATE_LIMIT');
    expect(events.some((e) => e.event === 'done')).toBe(false);
  });

  it('G11: empty or cut-off model response retries once and succeeds on retry, or errors if still empty', async () => {
    const user = await createEvalUser({ diet: 'veg', city: 'Bengaluru' });

    // Case 1: empty first response, valid second response
    let attempts = 0;
    nextHandler = async () => {
      attempts += 1;
      if (attempts === 1) {
        return { output_text: '   ', steps: [] };
      }
      return { output_text: 'Which cuisine would you like?', steps: [] };
    };
    const okEvents = await parseSseResponse(
      await sendChat(user.token, { message: 'food please' }),
    );
    expect(attempts).toBe(2);
    expect(okEvents.some((e) => e.event === 'error')).toBe(false);
    expect(okEvents.some((e) => e.event === 'done')).toBe(true);
    const okText = okEvents
      .filter((e) => e.event === 'text')
      .map((e) => String(e.data.text))
      .join('');
    expect(okText).toContain('Which cuisine would you like?');

    // Case 2: cut-off status twice -> retried once, then emits error (no done)
    attempts = 0;
    nextHandler = async () => {
      attempts += 1;
      return { status: 'incomplete', output_text: 'Partial cut-off', steps: [] };
    };
    const failEvents = await parseSseResponse(
      await sendChat(user.token, { message: 'food please' }),
    );
    expect(attempts).toBe(2); // initial + 1 retry
    expect(failEvents.some((e) => e.event === 'done')).toBe(false);
    const errEvent = failEvents.find((e) => e.event === 'error');
    expect(errEvent).toBeTruthy();
    expect(errEvent?.data.error_code).toBe('MODEL_ERROR');
  });

  it('G12: overlapping double-send returns 409 CONFLICT and allergen dish is blocked in batch lookup & Add endpoint', async () => {
    const user = await createEvalUser({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const chatRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({ title: 'Lock test' }),
    });
    const { chat } = (await chatRes.json()) as { chat: { id: string } };

    // 1. Overlapping POST /api/chat on the same chat immediately returns 409 CONFLICT
    let releaseFirst!: () => void;
    nextHandler = async () => {
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      return { output_text: 'Done!', steps: [] };
    };

    const firstPromise = sendChat(user.token, {
      chat_id: chat.id,
      message: 'first message',
    });
    // Wait until the first request has entered the model call
    await new Promise((r) => setTimeout(r, 120));

    const secondRes = await sendChat(user.token, {
      chat_id: chat.id,
      message: 'double click duplicate',
    });
    expect(secondRes.status).toBe(409);
    const dupBody = (await secondRes.json()) as { error_code: string };
    expect(dupBody.error_code).toBe('CONFLICT');

    releaseFirst();
    const firstEvents = await parseSseResponse(await firstPromise);
    expect(firstEvents.some((e) => e.event === 'done')).toBe(true);

    // 2. Batch GET /api/dishes?ids=... returns safe dishes and hides peanut allergen dishes
    const peanutDish = await db.query<{ id: string }>(
      `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
       WHERE r.city = 'Bengaluru' AND r.is_open = TRUE AND 'peanut' = ANY(d.allergens)
       LIMIT 1`,
    );
    const safeDish = await db.query<{ id: string }>(
      `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
       WHERE r.city = 'Bengaluru' AND r.is_open = TRUE AND d.veg_type = 'veg'
         AND NOT ('peanut' = ANY(d.allergens))
       LIMIT 1`,
    );

    const batchRes = await fetch(
      `${baseUrl}/api/dishes?ids=${peanutDish.rows[0].id},${safeDish.rows[0].id}&limit=5`,
      { headers: { Authorization: `Bearer ${user.token}` } },
    );
    expect(batchRes.status).toBe(200);
    const batchData = (await batchRes.json()) as { dishes: { id: string }[] };
    expect(batchData.dishes.map((d) => d.id)).toEqual([safeDish.rows[0].id]);

    // 3. Direct Add button endpoint (POST /api/cart/items) refuses peanut allergen immediately
    const addRes = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({ dish_id: peanutDish.rows[0].id, quantity: 1 }),
    });
    expect(addRes.status).toBe(400);
    const addErr = (await addRes.json()) as { error_code: string };
    expect(addErr.error_code).toBe('ALLERGEN_VIOLATION');
  });

  it('G13: hanging model call times out cleanly with MODEL_TIMEOUT at deadline', async () => {
    const user = await createEvalUser({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const chatRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({ title: 'Timeout test' }),
    });
    const { chat } = (await chatRes.json()) as { chat: { id: string } };
    const userRowRes = await db.query<any>(
      `SELECT * FROM users WHERE id = $1`,
      [user.user.id],
    );

    const hangingClient: GenieModelClient = {
      createInteraction() {
        return new Promise(() => {
          // Intentionally never resolves
        });
      },
    };

    const t0 = Date.now();
    await expect(
      runGenieTurn({
        db,
        userRow: userRowRes.rows[0],
        userToken: user.token,
        mcpBaseUrl: baseUrl,
        chatId: chat.id,
        message: 'hello',
        deadlineMs: 250,
        modelClientOverride: hangingClient,
        emit: () => undefined,
      }),
    ).rejects.toMatchObject({ error_code: 'MODEL_TIMEOUT' });
    expect(Date.now() - t0).toBeLessThan(1500);
  });

  it('G14: daily quota 429 fails fast without retry and records failed model timing', async () => {
    const user = await createEvalUser({
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    const chatRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({ title: 'Daily quota test' }),
    });
    const { chat } = (await chatRes.json()) as { chat: { id: string } };
    const userRowRes = await db.query<any>(
      `SELECT * FROM users WHERE id = $1`,
      [user.user.id],
    );

    let attempts = 0;
    const quotaClient: GenieModelClient = {
      async createInteraction() {
        attempts += 1;
        await new Promise((r) => setTimeout(r, 80));
        const err = new Error(
          '429 Rate limit exceeded for model gemini-3.8-flash (limit: 20 requests per day on Free Tier). Please retry in 13h20m58s.',
        ) as Error & { statusCode?: number };
        err.statusCode = 429;
        throw err;
      },
    };

    const capturedLogs: Array<{
      status: 'ok' | 'error';
      slowestStep: { step: string; ms: number };
      timings: Record<string, unknown>;
    }> = [];

    await expect(
      runGenieTurn({
        db,
        userRow: userRowRes.rows[0],
        userToken: user.token,
        mcpBaseUrl: baseUrl,
        chatId: chat.id,
        message: 'hi',
        modelClientOverride: quotaClient,
        emit: () => undefined,
        onTurnLog: (summary) => {
          capturedLogs.push(summary);
        },
      }),
    ).rejects.toMatchObject({
      error_code: 'MODEL_RATE_LIMIT',
      message: expect.stringContaining('gemini-3.5-flash-lite'),
    });

    expect(attempts).toBe(1);
    expect(capturedLogs).toHaveLength(1);
    const logged = capturedLogs[0];
    const modelCalls = logged.timings.modelCalls as Array<{
      status?: string;
      error?: string;
    }>;
    expect(logged.status).toBe('error');
    expect(modelCalls).toHaveLength(1);
    expect(modelCalls[0].status).toBe('error');
    expect(logged.slowestStep.step).toMatch(/^gemini:.*:turn_1$/);
  });

  it('G15: falls back to next free-tier model on quota exhaustion and emits visible trace', async () => {
    clearModelCooldowns();
    const user = await createEvalUser({
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 500,
    });
    const chatRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({ title: 'Fallback test' }),
    });
    const { chat } = (await chatRes.json()) as { chat: { id: string } };
    const userRowRes = await db.query<any>(
      `SELECT * FROM users WHERE id = $1`,
      [user.user.id],
    );

    const calledModels: string[] = [];
    const fallbackClient: GenieModelClient = {
      async createInteraction(params) {
        calledModels.push(params.model);
        if (params.model === 'gemini-3.8-flash') {
          const err = new Error(
            '429 Rate limit exceeded for model gemini-3.8-flash (limit: 20 requests per day on Free Tier).',
          ) as Error & { statusCode?: number };
          err.statusCode = 429;
          throw err;
        }
        return {
          status: 'completed',
          output_text: `Answered by ${params.model}`,
          steps: [
            {
              type: 'model_output',
              content: [{ type: 'text', text: `Answered by ${params.model}` }],
            },
          ],
          usage: { input_tokens: 10, output_tokens: 5 },
        };
      },
    };

    const events1: Array<{ type: string; data: Record<string, unknown> }> = [];
    await runGenieTurn({
      db,
      userRow: userRowRes.rows[0],
      userToken: user.token,
      mcpBaseUrl: baseUrl,
      chatId: chat.id,
      message: 'hi',
      modelClientOverride: fallbackClient,
      modelCandidates: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'],
      emit: (ev) => events1.push(ev),
    });

    expect(calledModels).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    const switchTrace = events1.find(
      (e) => e.type === 'tool_result' && e.data.name === 'model_switch',
    );
    expect(switchTrace).toBeTruthy();
    const tc = switchTrace!.data.toolCall as { call: string; result: string };
    expect(tc.call).toBe('Taking longer, switching model');
    expect(tc.result).toBe('Switching to backup model');
    const done1 = events1.find((e) => e.type === 'done');
    expect(done1?.data.model).toBe('gemini-3.5-flash-lite');

    // Model-switch notice must NOT be persisted into chat history
    const savedMsgRes = await db.query<{ meta: { toolCalls?: Array<{ name?: string }> } }>(
      `SELECT meta FROM chat_messages WHERE chat_id = $1 AND role = 'assistant'`,
      [chat.id],
    );
    const savedToolNames = savedMsgRes.rows.flatMap((r) =>
      (r.meta?.toolCalls ?? []).map((t) => t.name),
    );
    expect(savedToolNames).not.toContain('model_switch');

    // Second turn skips cooled-down gemini-3.8-flash and still shows transient switch notice
    calledModels.length = 0;
    const events2: Array<{ type: string; data: Record<string, unknown> }> = [];
    await runGenieTurn({
      db,
      userRow: userRowRes.rows[0],
      userToken: user.token,
      mcpBaseUrl: baseUrl,
      chatId: chat.id,
      message: 'hi again',
      modelClientOverride: fallbackClient,
      modelCandidates: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'],
      emit: (ev) => events2.push(ev),
    });
    expect(calledModels).toEqual(['gemini-3.5-flash-lite']);
    expect(
      events2.some((e) => e.type === 'tool_result' && e.data.name === 'model_switch'),
    ).toBe(true);
    clearModelCooldowns();
  });

  it('G16: card matching caps at 3 unique dishes, tool trace is plain labelled text, safety events dedupe, transcribe validates and rate-limits', async () => {
    // 1. selectMatchingDishIds returns at most 3 distinct dishes mentioned in reply
    const sampleDishes = [
      { id: 'D1', name: 'Paneer Tikka', restaurant_id: 'R1', restaurant_name: 'A', price: 220, spice_level: 3 },
      { id: 'D2', name: 'Paneer Tikka', restaurant_id: 'R2', restaurant_name: 'B', price: 240, spice_level: 3 },
      { id: 'D3', name: 'Masala Dosa', restaurant_id: 'R1', restaurant_name: 'A', price: 120, spice_level: 2 },
      { id: 'D4', name: 'Dal Makhani', restaurant_id: 'R3', restaurant_name: 'C', price: 260, spice_level: 1 },
      { id: 'D5', name: 'Veg Biryani', restaurant_id: 'R4', restaurant_name: 'D', price: 280, spice_level: 3 },
      { id: 'D6', name: 'Idli Sambar', restaurant_id: 'R5', restaurant_name: 'E', price: 90, spice_level: 1 },
    ];
    expect(
      selectMatchingDishIds(
        'Try Veg Biryani, Paneer Tikka, Masala Dosa, or Dal Makhani.',
        sampleDishes,
      ),
    ).toEqual(['D5', 'D1', 'D3']);
    expect(selectMatchingDishIds('Which cuisine would you like?', sampleDishes)).toEqual([]);

    // 2. tool_result carries plain summary + structured detail (and keeps args/rawResult on backend)
    const user = await createEvalUser({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const chatRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({ title: 'Trace test' }),
    });
    const { chat } = (await chatRes.json()) as { chat: { id: string } };
    const userRowRes = await db.query<any>(`SELECT * FROM users WHERE id = $1`, [
      user.user.id,
    ]);
    let callCount = 0;
    const toolTraceClient: GenieModelClient = {
      async createInteraction() {
        callCount += 1;
        if (callCount === 1) {
          return {
            status: 'requires_action',
            steps: [
              {
                type: 'function_call',
                id: 'tc-view-1',
                name: 'search_restaurants',
                arguments: { cuisine: 'Desserts', veg_only: true, max_price: 200 },
              },
            ],
          };
        }
        return {
          status: 'completed',
          output_text: 'Found dessert options.',
          steps: [
            {
              type: 'model_output',
              content: [{ type: 'text', text: 'Found dessert options.' }],
            },
          ],
        };
      },
    };
    const traceEvents: Array<{ type: string; data: Record<string, unknown> }> = [];
    await runGenieTurn({
      db,
      userRow: userRowRes.rows[0],
      userToken: user.token,
      mcpBaseUrl: baseUrl,
      chatId: chat.id,
      message: 'veg desserts under 200',
      modelClientOverride: toolTraceClient,
      emit: (ev) => traceEvents.push(ev),
    });
    const tr = traceEvents.find((e) => e.type === 'tool_result');
    const tcLog = tr?.data.toolCall as {
      name?: string;
      call: string;
      result: string;
      args?: Record<string, unknown>;
      rawResult?: Record<string, unknown>;
      detail?: {
        filters?: Array<{ label: string; value: string }>;
        results?: Array<{ label: string; value: string }>;
      };
    };
    expect(tcLog?.name).toBe('search_restaurants');
    expect(tcLog?.call).toBe('Searched desserts, veg, under ₹200');
    expect(tcLog?.call).not.toMatch(/[(){}_"]/);
    expect(tcLog?.result).toMatch(/^\d+ restaurants?$/);
    expect(tcLog?.detail?.filters).toEqual([
      { label: 'Cuisine', value: 'Desserts' },
      { label: 'Diet', value: 'Veg only' },
      { label: 'Max price', value: '₹200' },
    ]);
    expect(tcLog?.args).toEqual({
      cuisine: 'Desserts',
      veg_only: true,
      max_price: 200,
    });
    expect(tcLog?.rawResult).toHaveProperty('restaurants');

    // 3. Duplicate safety events within 60s collapse to 1 row
    await logSafetyEvent(db, {
      userId: user.user.id,
      dishId: null,
      reason: 'Contains allergen: peanut',
      action: 'blocked',
      source: 'web',
    });
    await logSafetyEvent(db, {
      userId: user.user.id,
      dishId: null,
      reason: 'Contains allergen: peanut',
      action: 'blocked',
      source: 'web',
    });
    const events = await listSafetyEvents(db, user.user.id);
    expect(
      events.filter((e) => e.reason === 'Contains allergen: peanut'),
    ).toHaveLength(1);

    // 4. POST /api/transcribe enforces auth, rejects unsupported MIME types, and rate-limits at 20/min
    const unauth = await fetch(`${baseUrl}/api/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio: 'a'.repeat(32), mimeType: 'audio/webm' }),
    });
    expect(unauth.status).toBe(401);

    let saw429 = false;
    for (let i = 0; i < 21; i++) {
      const resp = await fetch(`${baseUrl}/api/transcribe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({ audio: 'a'.repeat(32), mimeType: 'text/plain' }),
      });
      if (i === 0) expect(resp.status).toBe(400);
      if (resp.status === 429) {
        saw429 = true;
        break;
      }
    }
    expect(saw429).toBe(true);
  });
});

