import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import http from 'http';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { createPGliteDb, type DbClient } from '../server/db/client.ts';
import { seedDatabase } from '../server/db/seed.ts';

let db: DbClient;
let server: http.Server;
let baseUrl: string;

async function createEvalToken(profile: {
  diet?: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens?: string[];
  city?: string;
  budget?: number;
}) {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      diet: profile.diet ?? 'nonveg',
      allergens: profile.allergens ?? [],
      city: profile.city ?? 'Bengaluru',
      budget: profile.budget ?? 500,
    }),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { token: string; user: { id: string } };
}

async function connectMcpClient(token: string): Promise<Client> {
  const client = new Client({
    name: 'twiggy-test-inspector',
    version: '1.0.0',
  });
  const transport = new StreamableHTTPClientTransport(
    new URL(`${baseUrl}/mcp`),
    {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    },
  );
  await client.connect(transport);
  return client;
}

function parseToolJson(result: Awaited<ReturnType<Client['callTool']>>) {
  const textPart = (result.content as { type: string; text?: string }[]).find(
    (p) => p.type === 'text',
  );
  expect(textPart?.text).toBeTruthy();
  return JSON.parse(textPart!.text!) as Record<string, unknown>;
}

beforeAll(async () => {
  db = createPGliteDb({ inMemory: true });
  await seedDatabase(db);

  const app = createApp(db);
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve())),
  );
  await db.close();
});

describe('Phase 2 (Step 1): MCP Server (/mcp)', () => {
  it('M1: list and call all 10 tools over Streamable HTTP with typed results', async () => {
    const user = await createEvalToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    const client = await connectMcpClient(user.token);

    try {
      const listed = await client.listTools();
      const toolNames = listed.tools.map((t) => t.name).sort();
      expect(toolNames).toEqual(
        [
          'add_to_cart',
          'cancel_order',
          'get_menu',
          'get_usual',
          'list_orders',
          'place_order',
          'preview_order',
          'search_restaurants',
          'track_order',
          'view_cart',
        ].sort(),
      );

      // 1. search_restaurants
      const searchRes = await client.callTool({
        name: 'search_restaurants',
        arguments: { max_price: 400, limit: 3 },
      });
      expect(searchRes.isError).toBeFalsy();
      const searchData = parseToolJson(searchRes) as {
        restaurants: {
          id: string;
          is_open: boolean;
          description?: string;
          dishes: { id: string; veg_type: string; allergens: string[] }[];
        }[];
      };
      expect(searchData.restaurants.length).toBeGreaterThan(0);
      for (const r of searchData.restaurants) {
        expect('description' in r).toBe(false);
        for (const d of r.dishes) {
          expect(d.veg_type).toBe('veg');
          expect(d.allergens).not.toContain('peanut');
        }
      }

      const openRest = searchData.restaurants.find(
        (r) => r.is_open && r.dishes.length > 0,
      )!;

      // 2. get_menu
      const menuRes = await client.callTool({
        name: 'get_menu',
        arguments: { restaurant_id: openRest.id },
      });
      expect(menuRes.isError).toBeFalsy();
      const menuData = parseToolJson(menuRes) as {
        dishes: { id: string }[];
        hidden_count: number;
      };
      expect(menuData.dishes.length).toBeGreaterThan(0);
      expect(typeof menuData.hidden_count).toBe('number');

      const safeDishId = menuData.dishes[0].id;

      // Verify peanut allergen dish is blocked via MCP and logged with source='mcp'
      const peanutRes = await db.query<{ id: string }>(
        `SELECT d.id
         FROM dishes d
         JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.city = 'Bengaluru' AND r.is_open = TRUE AND 'peanut' = ANY(d.allergens)
         LIMIT 1`,
      );
      const blockedAdd = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: peanutRes.rows[0].id, quantity: 1 },
      });
      expect(blockedAdd.isError).toBe(true);
      const blockedPayload = parseToolJson(blockedAdd) as { error_code: string };
      expect(blockedPayload.error_code).toBe('ALLERGEN_VIOLATION');

      // 3. add_to_cart
      const addRes = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: safeDishId, quantity: 1 },
      });
      expect(addRes.isError).toBeFalsy();

      // 4. view_cart
      const cartRes = await client.callTool({
        name: 'view_cart',
        arguments: {},
      });
      expect(cartRes.isError).toBeFalsy();
      const cartData = parseToolJson(cartRes) as { item_count: number };
      expect(cartData.item_count).toBe(1);

      // 5. preview_order
      const previewRes = await client.callTool({
        name: 'preview_order',
        arguments: {},
      });
      expect(previewRes.isError).toBeFalsy();
      const previewData = parseToolJson(previewRes) as {
        confirmation_id: string;
        total: number;
      };
      expect(previewData.confirmation_id).toBeTruthy();

      // 6. place_order
      const placeRes = await client.callTool({
        name: 'place_order',
        arguments: {
          confirmation_id: previewData.confirmation_id,
          confirm_high_value: previewData.total > 2000,
        },
      });
      expect(placeRes.isError).toBeFalsy();
      const placeData = parseToolJson(placeRes) as {
        order_id: string;
        orders: { id: string; status: string }[];
      };
      expect(placeData.order_id).toBeTruthy();
      expect(placeData.orders[0].status).toBe('PLACED');

      // 7. track_order
      const trackRes = await client.callTool({
        name: 'track_order',
        arguments: { order_id: placeData.order_id },
      });
      expect(trackRes.isError).toBeFalsy();
      const trackData = parseToolJson(trackRes) as {
        status: string;
        timeline: unknown[];
      };
      expect(trackData.status).toBe('PLACED');
      expect(trackData.timeline).toHaveLength(5);

      // 8. list_orders
      const listRes = await client.callTool({
        name: 'list_orders',
        arguments: { limit: 5 },
      });
      expect(listRes.isError).toBeFalsy();
      const listData = parseToolJson(listRes) as { orders: { id: string }[] };
      expect(listData.orders.some((o) => o.id === placeData.order_id)).toBe(
        true,
      );

      // 9. get_usual
      const usualRes = await client.callTool({
        name: 'get_usual',
        arguments: { limit: 3 },
      });
      expect(usualRes.isError).toBeFalsy();
      const usualData = parseToolJson(usualRes) as {
        dishes: { dish_id: string }[];
      };
      expect(usualData.dishes.some((d) => d.dish_id === safeDishId)).toBe(true);

      // 10. cancel_order
      const cancelRes = await client.callTool({
        name: 'cancel_order',
        arguments: { order_id: placeData.order_id },
      });
      expect(cancelRes.isError).toBeFalsy();
      const cancelData = parseToolJson(cancelRes) as { status: string };
      expect(cancelData.status).toBe('CANCELLED');

      // Confirm safety_events recorded source='mcp'
      const eventsRes = await db.query<{ source: string; action: string }>(
        `SELECT source, action FROM safety_events WHERE user_id = $1`,
        [user.user.id],
      );
      expect(
        eventsRes.rows.some((e) => e.source === 'mcp' && e.action === 'blocked'),
      ).toBe(true);
    } finally {
      await client.close();
    }
  });

  it('M2: /mcp without token or with bad token returns 401', async () => {
    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
    });

    const noToken = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body,
    });
    expect(noToken.status).toBe(401);

    const badToken = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: 'Bearer invalid-token-123',
      },
      body,
    });
    expect(badToken.status).toBe(401);
  });

  it('M3: concurrent /mcp calls with the same bearer token all succeed without races', async () => {
    const user = await createEvalToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });

    const clients = await Promise.all(
      Array.from({ length: 8 }, () => connectMcpClient(user.token)),
    );
    try {
      const results = await Promise.all(
        clients.map((client, idx) =>
          idx % 2 === 0
            ? client.callTool({
                name: 'search_restaurants',
                arguments: { max_price: 400, limit: 2 },
              })
            : client.callTool({
                name: 'view_cart',
                arguments: {},
              }),
        ),
      );

      for (const res of results) {
        expect(res.isError).toBeFalsy();
        const payload = parseToolJson(res);
        expect(payload).toBeTruthy();
        expect('error_code' in payload).toBe(false);
      }
    } finally {
      await Promise.all(clients.map((c) => c.close()));
    }
  });

  it('M4: rate limits login and chat only, never /api/eval/token or /mcp', async () => {
    // /api/eval/token accepts > 20 rapid requests without 429
    const evalStatuses = await Promise.all(
      Array.from({ length: 25 }, () =>
        fetch(`${baseUrl}/api/eval/token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ city: 'Bengaluru', diet: 'veg' }),
        }).then((r) => r.status),
      ),
    );
    expect(evalStatuses.every((s) => s === 201)).toBe(true);

    // /mcp accepts > 30 rapid requests with one token without 429
    const user = await createEvalToken({ city: 'Bengaluru', diet: 'veg' });
    const mcpStatuses = await Promise.all(
      Array.from({ length: 32 }, () =>
        fetch(`${baseUrl}/mcp`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
            Authorization: `Bearer ${user.token}`,
          },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/list',
          }),
        }).then((r) => r.status),
      ),
    );
    expect(mcpStatuses.includes(429)).toBe(false);
    expect(mcpStatuses.every((s) => s === 200)).toBe(true);

    // POST /api/auth/login hits 429 after 20 attempts for same IP+email
    let login429 = 0;
    for (let i = 0; i < 22; i++) {
      const r = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'ratelimit-test@example.com',
          password: 'wrong-password',
        }),
      });
      if (r.status === 429) login429++;
    }
    expect(login429).toBeGreaterThanOrEqual(2);

    // POST /api/chat hits 429 after 30 attempts for same user
    let chat429 = 0;
    for (let i = 0; i < 32; i++) {
      const r = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({ message: '' }),
      });
      if (r.status === 429) chat429++;
    }
    expect(chat429).toBeGreaterThanOrEqual(2);
  });
});
