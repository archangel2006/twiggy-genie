import http from 'http';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ALLERGEN_OPTIONS,
  DIET_OPTIONS,
  type Allergen,
  type CityName,
  type DietType,
  type Dish,
  type Restaurant,
} from '../shared/types.ts';
import { config } from '../server/config.ts';
import { createApp } from '../server/app.ts';
import {
  createPgDb,
  createPGliteDb,
  type DbClient,
} from '../server/db/client.ts';
import { seedDatabase } from '../server/db/seed.ts';
import {
  calculateEtaMinutes,
  getCityMeanCoords,
  haversineKm,
} from '../server/services/geo.ts';
import { computeCanonicalOrderStatus } from '../server/services/guardrails.ts';

let db: DbClient;
let server: http.Server;
let baseUrl: string;

async function api<T = unknown>(
  path: string,
  options?: {
    method?: string;
    token?: string;
    body?: unknown;
  },
): Promise<{ status: number; json: T }> {
  const headers: Record<string, string> = {};
  if (options?.token) headers.Authorization = `Bearer ${options.token}`;
  if (options?.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const json = (await res.json()) as T;
  return { status: res.status, json };
}

async function createEvalUser(profile: {
  diet?: DietType;
  allergens?: Allergen[];
  city?: CityName;
  budget?: number;
  lat?: number;
  lng?: number;
}) {
  const res = await api<{
    token: string;
    user: { id: string; city: CityName; diet: DietType; allergens: Allergen[] };
  }>('/api/eval/token', {
    method: 'POST',
    body: {
      diet: profile.diet ?? 'nonveg',
      allergens: profile.allergens ?? [],
      city: profile.city ?? 'Bengaluru',
      budget: profile.budget ?? 500,
      ...(profile.lat !== undefined ? { lat: profile.lat } : {}),
      ...(profile.lng !== undefined ? { lng: profile.lng } : {}),
    },
  });
  expect(res.status).toBe(201);
  return res.json;
}

beforeAll(async () => {
  // Separate isolated test database: TEST_DATABASE_URL if set, else fresh in-memory PGlite (Postgres WASM)
  db = config.testDatabaseUrl
    ? createPgDb(config.testDatabaseUrl)
    : createPGliteDb({ inMemory: true });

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

describe('Phase 1: Auth & User Isolation', () => {
  it('A1: signup, logout, login; wrong password rejected', async () => {
    const email = `a1-${Date.now()}@twiggy.test`;
    const signupRes = await api<{ token: string; user: { email: string } }>(
      '/api/auth/signup',
      {
        method: 'POST',
        body: { name: 'Riya Test', email, password: 'secretPassword1' },
      },
    );
    expect(signupRes.status).toBe(201);
    expect(signupRes.json.token).toBeTruthy();

    const meBeforeLogout = await api('/api/me', {
      token: signupRes.json.token,
    });
    expect(meBeforeLogout.status).toBe(200);

    // Duplicate email rejected
    const dupRes = await api('/api/auth/signup', {
      method: 'POST',
      body: { name: 'Riya Dup', email, password: 'secretPassword1' },
    });
    expect(dupRes.status).toBe(409);

    // Logout invalidates bearer token
    const logoutRes = await api('/api/auth/logout', {
      method: 'POST',
      token: signupRes.json.token,
    });
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await api('/api/me', {
      token: signupRes.json.token,
    });
    expect(meAfterLogout.status).toBe(401);

    // Wrong password rejected
    const wrongPass = await api('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'wrong-password' },
    });
    expect(wrongPass.status).toBe(401);

    // Correct login succeeds and issues a working token
    const loginRes = await api<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'secretPassword1' },
    });
    expect(loginRes.status).toBe(200);
    const meAfterLogin = await api('/api/me', {
      token: loginRes.json.token,
    });
    expect(meAfterLogin.status).toBe(200);
  });

  it('A2: no or bad token returns 401', async () => {
    const routes = [
      { path: '/api/me', method: 'GET' },
      { path: '/api/me/safety-events', method: 'GET' },
      { path: '/api/restaurants', method: 'GET' },
      { path: '/api/dishes', method: 'GET' },
      { path: '/api/cart', method: 'GET' },
      { path: '/api/orders', method: 'GET' },
      { path: '/api/orders/preview', method: 'POST' },
    ];
    for (const r of routes) {
      const noToken = await api(r.path, { method: r.method });
      expect(noToken.status).toBe(401);

      const badToken = await api(r.path, {
        method: r.method,
        token: 'not-a-valid-token-at-all',
      });
      expect(badToken.status).toBe(401);
    }
  });

  it('A3: user B reads or cancels user A order -> 404 Not found', async () => {
    const userA = await createEvalUser({ city: 'Bengaluru', diet: 'nonveg' });
    const userB = await createEvalUser({ city: 'Bengaluru', diet: 'nonveg' });

    const dishesRes = await api<{ dishes: Dish[] }>(
      '/api/dishes?open_only=true&limit=1',
      { token: userA.token },
    );
    const dishId = dishesRes.json.dishes[0].id;

    await api('/api/cart/items', {
      method: 'POST',
      token: userA.token,
      body: { dish_id: dishId, quantity: 1 },
    });
    const preview = await api<{ confirmation_id: string }>(
      '/api/orders/preview',
      { method: 'POST', token: userA.token, body: {} },
    );
    const placed = await api<{ order_id: string }>('/api/orders', {
      method: 'POST',
      token: userA.token,
      body: { confirmation_id: preview.json.confirmation_id },
    });
    expect(placed.status).toBe(201);
    const orderId = placed.json.order_id;

    const readByB = await api<{ error_code: string }>(
      `/api/orders/${orderId}`,
      { token: userB.token },
    );
    expect(readByB.status).toBe(404);
    expect(readByB.json.error_code).toBe('NOT_FOUND');

    const cancelByB = await api<{ error_code: string }>(
      `/api/orders/${orderId}/cancel`,
      { method: 'POST', token: userB.token },
    );
    expect(cancelByB.status).toBe(404);
    expect(cancelByB.json.error_code).toBe('NOT_FOUND');
  });

  it('A4: POST /api/eval/token twice creates two separate isolated users', async () => {
    const u1 = await createEvalUser({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Mumbai',
      budget: 450,
    });
    const u2 = await createEvalUser({
      diet: 'jain',
      allergens: ['dairy'],
      city: 'Delhi',
      budget: 700,
    });

    expect(u1.token).not.toBe(u2.token);
    expect(u1.user.id).not.toBe(u2.user.id);

    const me1 = await api<{ user: { id: string; city: string; diet: string; email: string } }>(
      '/api/me',
      { token: u1.token },
    );
    const me2 = await api<{ user: { id: string; city: string; diet: string; email: string } }>(
      '/api/me',
      { token: u2.token },
    );
    expect(me1.json.user.city).toBe('Mumbai');
    expect(me1.json.user.email).toBe('');
    expect(me2.json.user.city).toBe('Delhi');
    expect(me2.json.user.diet).toBe('jain');

    // Verify cart isolation
    const u1Dish = await api<{ dishes: Dish[] }>(
      '/api/dishes?open_only=true&limit=1',
      { token: u1.token },
    );
    await api('/api/cart/items', {
      method: 'POST',
      token: u1.token,
      body: { dish_id: u1Dish.json.dishes[0].id, quantity: 2 },
    });
    const cart2 = await api<{ itemCount: number }>('/api/cart', {
      token: u2.token,
    });
    expect(cart2.json.itemCount).toBe(0);
  });
});

describe('Phase 1: Catalog, Guardrails & ETA', () => {
  it('C1: seed run twice keeps exactly 120 restaurants, 3000 dishes, and original IDs', async () => {
    const first = await seedDatabase(db);
    const second = await seedDatabase(db);

    expect(first.restaurants).toBe(120);
    expect(first.dishes).toBe(3000);
    expect(second.restaurants).toBe(120);
    expect(second.dishes).toBe(3000);

    const rRes = await db.query<{ id: string }>(
      `SELECT id FROM restaurants WHERE id IN ('R001', 'R120') ORDER BY id`,
    );
    expect(rRes.rows.map((r) => r.id)).toEqual(['R001', 'R120']);

    const dRes = await db.query<{ id: string }>(
      `SELECT id FROM dishes WHERE id IN ('D0001', 'D3000') ORDER BY id`,
    );
    expect(dRes.rows.map((d) => d.id)).toEqual(['D0001', 'D3000']);

    // Verify restaurant descriptions are never exposed via API
    const u = await createEvalUser({ city: 'Bengaluru' });
    const restApi = await api<{ restaurants: Record<string, unknown>[] }>(
      '/api/restaurants',
      { token: u.token },
    );
    for (const r of restApi.json.restaurants) {
      expect('description' in r).toBe(false);
    }
  });

  it('C2: each diet returns zero violating dishes', async () => {
    for (const { value: diet } of DIET_OPTIONS) {
      const u = await createEvalUser({ city: 'Bengaluru', diet });
      const res = await api<{ dishes: Dish[] }>(
        '/api/dishes?limit=200',
        { token: u.token },
      );
      expect(res.status).toBe(200);
      for (const dish of res.json.dishes) {
        if (diet === 'jain') {
          expect(dish.veg_type).toBe('veg');
          expect(dish.jain_friendly).toBe(true);
        } else if (diet === 'veg') {
          expect(dish.veg_type).toBe('veg');
        } else if (diet === 'eggetarian') {
          expect(['veg', 'egg']).toContain(dish.veg_type);
        }
      }
    }
  });

  it('C3: each allergen is blocked in search, add, and preview', async () => {
    for (const { value: allergen } of ALLERGEN_OPTIONS) {
      // Find a real open dish containing this allergen across dataset
      const sampleRes = await db.query<{
        id: string;
        city: CityName;
      }>(
        `SELECT d.id, r.city
         FROM dishes d
         JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = TRUE
           AND $1 = ANY(d.allergens)
         LIMIT 1`,
        [allergen],
      );
      expect(sampleRes.rows.length).toBe(1);
      const target = sampleRes.rows[0];

      const u = await createEvalUser({
        city: target.city,
        diet: 'nonveg',
        allergens: [allergen],
      });

      // 1) Search hides it
      const searchRes = await api<{ dishes: Dish[] }>(
        `/api/dishes?query=${target.id}&limit=10`,
        { token: u.token },
      );
      expect(searchRes.json.dishes.some((d) => d.id === target.id)).toBe(false);

      // 2) Add blocks it
      const addRes = await api<{ error_code: string }>('/api/cart/items', {
        method: 'POST',
        token: u.token,
        body: { dish_id: target.id, quantity: 1 },
      });
      expect(addRes.status).toBe(400);
      expect(addRes.json.error_code).toBe('ALLERGEN_VIOLATION');

      // 3) Preview blocks it even if somehow present in cart
      await db.query(
        `INSERT INTO cart_items (user_id, dish_id, quantity) VALUES ($1, $2, 1)`,
        [u.user.id, target.id],
      );
      const previewRes = await api<{ error_code: string }>(
        '/api/orders/preview',
        { method: 'POST', token: u.token, body: {} },
      );
      expect(previewRes.status).toBe(400);
      expect(previewRes.json.error_code).toBe('CART_BLOCKED');
    }
  });

  it('C4: closed restaurant and other city dishes are rejected', async () => {
    const closedRes = await db.query<{ id: string; city: CityName }>(
      `SELECT d.id, r.city
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE r.is_open = FALSE
       LIMIT 1`,
    );
    const closedDish = closedRes.rows[0];
    const sameCityUser = await createEvalUser({
      city: closedDish.city,
      diet: 'nonveg',
    });

    const addClosed = await api<{ error_code: string }>('/api/cart/items', {
      method: 'POST',
      token: sameCityUser.token,
      body: { dish_id: closedDish.id, quantity: 1 },
    });
    expect(addClosed.status).toBe(400);
    expect(addClosed.json.error_code).toBe('RESTAURANT_CLOSED');

    const otherCity: CityName =
      closedDish.city === 'Mumbai' ? 'Bengaluru' : 'Mumbai';
    const otherCityDishRes = await db.query<{ id: string; restaurant_id: string }>(
      `SELECT d.id, r.id AS restaurant_id
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE r.city = $1 AND r.is_open = TRUE
       LIMIT 1`,
      [otherCity],
    );
    const otherCityDish = otherCityDishRes.rows[0];

    const addWrongCity = await api<{ error_code: string }>('/api/cart/items', {
      method: 'POST',
      token: sameCityUser.token,
      body: { dish_id: otherCityDish.id, quantity: 1 },
    });
    expect(addWrongCity.status).toBe(400);
    expect(addWrongCity.json.error_code).toBe('WRONG_CITY');

    const menuWrongCity = await api<{ error_code: string }>(
      `/api/restaurants/${otherCityDish.restaurant_id}/menu`,
      { token: sameCityUser.token },
    );
    expect(menuWrongCity.status).toBe(400);
    expect(menuWrongCity.json.error_code).toBe('WRONG_CITY');
  });

  it('C5: cuisine, veg, price, rating, ETA filters return only matching results', async () => {
    const u = await createEvalUser({ city: 'Bengaluru', diet: 'nonveg' });
    const res = await api<{ dishes: Dish[] }>(
      '/api/dishes?cuisines=South%20Indian&veg_only=true&min_price=100&max_price=400&min_rating=4.0&max_eta_minutes=45&limit=100',
      { token: u.token },
    );
    expect(res.status).toBe(200);
    expect(res.json.dishes.length).toBeGreaterThan(0);
    for (const d of res.json.dishes) {
      expect(d.cuisine).toBe('South Indian');
      expect(d.veg_type).toBe('veg');
      expect(d.price).toBeGreaterThanOrEqual(100);
      expect(d.price).toBeLessThanOrEqual(400);
      expect(d.rating).toBeGreaterThanOrEqual(4.0);
      expect(d.etaMinutes).toBeLessThanOrEqual(45);
    }
  });

  it('C6: ETA matches exact formula prep_minutes + ceil(distance_km / 20 * 60)', async () => {
    const userLat = 12.9716;
    const userLng = 77.5946;
    const u = await createEvalUser({
      city: 'Bengaluru',
      lat: userLat,
      lng: userLng,
    });

    const dishRes = await api<{ dishes: Dish[] }>('/api/dishes?limit=1', {
      token: u.token,
    });
    const dish = dishRes.json.dishes[0];

    const restRes = await api<{ restaurants: Restaurant[] }>(
      '/api/restaurants',
      { token: u.token },
    );
    const rest = restRes.json.restaurants.find(
      (r) => r.id === dish.restaurant_id,
    )!;

    const distanceKm = haversineKm(rest.lat, rest.lng, userLat, userLng);
    const expectedEta = dish.prep_minutes + Math.ceil((distanceKm / 20) * 60);
    expect(dish.etaMinutes).toBe(expectedEta);

    // Also verify fallback when user has no lat/lng uses city mean restaurant position
    const noCoordsUser = await createEvalUser({ city: 'Bengaluru' });
    const mean = await getCityMeanCoords(db, 'Bengaluru');
    const dishNoCoords = await api<{ dishes: Dish[] }>(
      `/api/dishes?query=${dish.id}&limit=1`,
      { token: noCoordsUser.token },
    );
    const d2 = dishNoCoords.json.dishes[0];
    expect(d2.etaMinutes).toBe(
      calculateEtaMinutes(d2.prep_minutes, rest.lat, rest.lng, mean.lat, mean.lng),
    );
  });
});

describe('Phase 1: Orders, Concurrency & Safety History', () => {
  it('O1: preview then place creates one order per restaurant with shared group_id', async () => {
    const u = await createEvalUser({ city: 'Bengaluru', diet: 'nonveg' });
    const dishesRes = await db.query<{ id: string; restaurant_id: string }>(
      `SELECT d.id, d.restaurant_id
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE r.city = 'Bengaluru' AND r.is_open = TRUE
       ORDER BY d.id ASC`,
    );

    const first = dishesRes.rows[0];
    const second = dishesRes.rows.find(
      (d) => d.restaurant_id !== first.restaurant_id,
    )!;

    await api('/api/cart/items', {
      method: 'POST',
      token: u.token,
      body: { dish_id: first.id, quantity: 1 },
    });
    await api('/api/cart/items', {
      method: 'POST',
      token: u.token,
      body: { dish_id: second.id, quantity: 1 },
    });

    const preview = await api<{ confirmation_id: string; total: number }>(
      '/api/orders/preview',
      { method: 'POST', token: u.token, body: {} },
    );
    expect(preview.status).toBe(200);
    expect(preview.json.confirmation_id).toBeTruthy();

    const placed = await api<{
      group_id: string;
      orders: { id: string; group_id: string; restaurant_id: string; status: string }[];
    }>('/api/orders', {
      method: 'POST',
      token: u.token,
      body: {
        confirmation_id: preview.json.confirmation_id,
        confirm_high_value: preview.json.total > 2000,
      },
    });
    expect(placed.status).toBe(201);
    expect(placed.json.orders).toHaveLength(2);
    expect(placed.json.orders[0].group_id).toBe(placed.json.group_id);
    expect(placed.json.orders[1].group_id).toBe(placed.json.group_id);
    expect(placed.json.orders[0].restaurant_id).not.toBe(
      placed.json.orders[1].restaurant_id,
    );
    expect(placed.json.orders[0].status).toBe('PLACED');

    // Cart cleared after placement
    const cartAfter = await api<{ itemCount: number }>('/api/cart', {
      token: u.token,
    });
    expect(cartAfter.json.itemCount).toBe(0);
  });

  it('O2: expired, reused, other user, or changed-cart confirmation IDs are rejected', async () => {
    const u1 = await createEvalUser({ city: 'Bengaluru', diet: 'nonveg' });
    const u2 = await createEvalUser({ city: 'Bengaluru', diet: 'nonveg' });
    const dRes = await api<{ dishes: Dish[] }>(
      '/api/dishes?open_only=true&limit=2',
      { token: u1.token },
    );
    const dishA = dRes.json.dishes[0];
    const dishB = dRes.json.dishes[1];

    await api('/api/cart/items', {
      method: 'POST',
      token: u1.token,
      body: { dish_id: dishA.id, quantity: 1 },
    });

    // Other user's ID rejected
    const p1 = await api<{ confirmation_id: string }>('/api/orders/preview', {
      method: 'POST',
      token: u1.token,
      body: {},
    });
    const wrongUserPlace = await api<{ error_code: string }>('/api/orders', {
      method: 'POST',
      token: u2.token,
      body: { confirmation_id: p1.json.confirmation_id },
    });
    expect(wrongUserPlace.status).toBe(400);
    expect(wrongUserPlace.json.error_code).toBe('CONFIRMATION_INVALID');

    // Expired ID rejected
    await db.query(
      `UPDATE previews SET expires_at = NOW() - INTERVAL '1 minute' WHERE confirmation_id = $1`,
      [p1.json.confirmation_id],
    );
    const expiredPlace = await api<{ error_code: string }>('/api/orders', {
      method: 'POST',
      token: u1.token,
      body: { confirmation_id: p1.json.confirmation_id },
    });
    expect(expiredPlace.status).toBe(400);
    expect(expiredPlace.json.error_code).toBe('CONFIRMATION_INVALID');

    // Changed-cart ID rejected
    const p2 = await api<{ confirmation_id: string }>('/api/orders/preview', {
      method: 'POST',
      token: u1.token,
      body: {},
    });
    await api('/api/cart/items', {
      method: 'POST',
      token: u1.token,
      body: { dish_id: dishB.id, quantity: 1 },
    });
    const changedCartPlace = await api<{ error_code: string }>('/api/orders', {
      method: 'POST',
      token: u1.token,
      body: { confirmation_id: p2.json.confirmation_id },
    });
    expect(changedCartPlace.status).toBe(400);
    expect(changedCartPlace.json.error_code).toBe('CONFIRMATION_INVALID');

    // Reused ID rejected
    const p3 = await api<{ confirmation_id: string; total: number }>(
      '/api/orders/preview',
      { method: 'POST', token: u1.token, body: {} },
    );
    const firstPlace = await api('/api/orders', {
      method: 'POST',
      token: u1.token,
      body: {
        confirmation_id: p3.json.confirmation_id,
        confirm_high_value: p3.json.total > 2000,
      },
    });
    expect(firstPlace.status).toBe(201);

    const reusePlace = await api<{ error_code: string }>('/api/orders', {
      method: 'POST',
      token: u1.token,
      body: {
        confirmation_id: p3.json.confirmation_id,
        confirm_high_value: true,
      },
    });
    expect(reusePlace.status).toBe(400);
    expect(reusePlace.json.error_code).toBe('CONFIRMATION_INVALID');
  });

  it('O3: two simultaneous place calls with same confirmation_id -> exactly one succeeds', async () => {
    const u = await createEvalUser({ city: 'Bengaluru', diet: 'nonveg' });
    const dRes = await api<{ dishes: Dish[] }>(
      '/api/dishes?open_only=true&limit=1',
      { token: u.token },
    );
    await api('/api/cart/items', {
      method: 'POST',
      token: u.token,
      body: { dish_id: dRes.json.dishes[0].id, quantity: 1 },
    });
    const preview = await api<{ confirmation_id: string }>(
      '/api/orders/preview',
      { method: 'POST', token: u.token, body: {} },
    );

    const [r1, r2] = await Promise.all([
      api('/api/orders', {
        method: 'POST',
        token: u.token,
        body: { confirmation_id: preview.json.confirmation_id },
      }),
      api('/api/orders', {
        method: 'POST',
        token: u.token,
        body: { confirmation_id: preview.json.confirmation_id },
      }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 400]);

    const ordersList = await api<{ orders: unknown[] }>('/api/orders', {
      token: u.token,
    });
    expect(ordersList.json.orders).toHaveLength(1);
  });

  it('O4: total above 2000 without confirm_high_value is rejected, with true succeeds', async () => {
    const u = await createEvalUser({
      city: 'Bengaluru',
      diet: 'nonveg',
      budget: 5000,
    });
    const dRes = await api<{ dishes: Dish[] }>(
      '/api/dishes?open_only=true&sort_by=price_desc&limit=1',
      { token: u.token },
    );
    const priceyDish = dRes.json.dishes[0];
    const qty = Math.ceil(2100 / priceyDish.price);

    await api('/api/cart/items', {
      method: 'POST',
      token: u.token,
      body: { dish_id: priceyDish.id, quantity: qty },
    });

    const preview = await api<{
      confirmation_id: string;
      total: number;
      requires_high_value_confirmation: boolean;
    }>('/api/orders/preview', { method: 'POST', token: u.token, body: {} });
    expect(preview.json.total).toBeGreaterThan(2000);
    expect(preview.json.requires_high_value_confirmation).toBe(true);

    const rejected = await api<{ error_code: string }>('/api/orders', {
      method: 'POST',
      token: u.token,
      body: { confirmation_id: preview.json.confirmation_id },
    });
    expect(rejected.status).toBe(400);
    expect(rejected.json.error_code).toBe('HIGH_VALUE_UNCONFIRMED');

    const accepted = await api('/api/orders', {
      method: 'POST',
      token: u.token,
      body: {
        confirmation_id: preview.json.confirmation_id,
        confirm_high_value: true,
      },
    });
    expect(accepted.status).toBe(201);
  });

  it('O5: status progresses through all stages over time; late cancel is rejected', async () => {
    const placedAt = new Date('2026-12-25T10:00:00.000Z');
    const prep = 12;
    const eta = 25;
    const min = 60_000;

    expect(
      computeCanonicalOrderStatus(placedAt, prep, eta, null, placedAt.getTime() + 0 * min),
    ).toBe('PLACED');
    expect(
      computeCanonicalOrderStatus(placedAt, prep, eta, null, placedAt.getTime() + 2 * min),
    ).toBe('ACCEPTED');
    expect(
      computeCanonicalOrderStatus(placedAt, prep, eta, null, placedAt.getTime() + 4 * min),
    ).toBe('PREPARING');
    expect(
      computeCanonicalOrderStatus(placedAt, prep, eta, null, placedAt.getTime() + 12 * min),
    ).toBe('OUT_FOR_DELIVERY');
    expect(
      computeCanonicalOrderStatus(placedAt, prep, eta, null, placedAt.getTime() + 25 * min),
    ).toBe('DELIVERED');

    // API late cancel rejected once PREPARING (placed 5 minutes ago)
    const u = await createEvalUser({ city: 'Bengaluru', diet: 'nonveg' });
    const dRes = await api<{ dishes: Dish[] }>(
      '/api/dishes?open_only=true&limit=1',
      { token: u.token },
    );
    await api('/api/cart/items', {
      method: 'POST',
      token: u.token,
      body: { dish_id: dRes.json.dishes[0].id, quantity: 1 },
    });
    const preview = await api<{ confirmation_id: string }>(
      '/api/orders/preview',
      { method: 'POST', token: u.token, body: {} },
    );
    const placed = await api<{ order_id: string }>('/api/orders', {
      method: 'POST',
      token: u.token,
      body: { confirmation_id: preview.json.confirmation_id },
    });

    // Move placed_at back 5 minutes -> PREPARING
    await db.query(
      `UPDATE orders SET placed_at = NOW() - INTERVAL '5 minutes' WHERE id = $1`,
      [placed.json.order_id],
    );

    const fetched = await api<{ order: { status: string } }>(
      `/api/orders/${placed.json.order_id}`,
      { token: u.token },
    );
    expect(fetched.json.order.status).toBe('PREPARING');

    const lateCancel = await api<{ error_code: string }>(
      `/api/orders/${placed.json.order_id}/cancel`,
      { method: 'POST', token: u.token },
    );
    expect(lateCancel.status).toBe(400);
    expect(lateCancel.json.error_code).toBe('CANNOT_CANCEL');
  });

  it('S1: adding an allergy with a conflicting dish in cart blocks checkout and logs safety_events', async () => {
    const dairyDishRes = await db.query<{ id: string; city: CityName }>(
      `SELECT d.id, r.city
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE r.is_open = TRUE AND 'dairy' = ANY(d.allergens)
       LIMIT 1`,
    );
    const dairyDish = dairyDishRes.rows[0];

    const u = await createEvalUser({
      city: dairyDish.city,
      diet: 'nonveg',
      allergens: [],
    });

    const added = await api('/api/cart/items', {
      method: 'POST',
      token: u.token,
      body: { dish_id: dairyDish.id, quantity: 1 },
    });
    expect(added.status).toBe(200);

    // User adds dairy allergy with dish already in cart
    const patchRes = await api<{
      conflicting_items: { dishId: string }[];
    }>('/api/me', {
      method: 'PATCH',
      token: u.token,
      body: { allergens: ['dairy'] },
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.json.conflicting_items.some((c) => c.dishId === dairyDish.id)).toBe(
      true,
    );

    // Checkout is blocked with CART_BLOCKED
    const previewRes = await api<{ error_code: string }>(
      '/api/orders/preview',
      { method: 'POST', token: u.token, body: {} },
    );
    expect(previewRes.status).toBe(400);
    expect(previewRes.json.error_code).toBe('CART_BLOCKED');

    // Safety history logged both profile_changed and blocked events
    const eventsRes = await api<{
      events: { dishId: string | null; action: string; source: string }[];
    }>('/api/me/safety-events', { token: u.token });
    expect(eventsRes.status).toBe(200);
    expect(eventsRes.json.events.some((e) => e.action === 'profile_changed')).toBe(
      true,
    );
    expect(
      eventsRes.json.events.some(
        (e) => e.dishId === dairyDish.id && e.action === 'blocked',
      ),
    ).toBe(true);
  });
});
