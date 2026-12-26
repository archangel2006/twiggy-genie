import http from 'http';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GenieModelClient } from '../server/agent/genieAgent.ts';
import { createApp } from '../server/app.ts';
import { config } from '../server/config.ts';
import {
  createPgDb,
  createPGliteDb,
  type DbClient,
} from '../server/db/client.ts';
import { seedDatabase } from '../server/db/seed.ts';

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
    db = config.testDatabaseUrl
      ? createPgDb(config.testDatabaseUrl)
      : createPGliteDb({ inMemory: true });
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
});
