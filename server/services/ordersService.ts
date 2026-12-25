import crypto from 'crypto';
import type {
  Allergen,
  CanonicalOrderStatus,
  CityName,
  DietType,
  OrderItemSnapshot,
  OrderTimelineStep,
  PreviewOrderResponse,
  SafetyEventSource,
} from '../../shared/types.ts';
import { config } from '../config.ts';
import type { DbClient, DbExecutor } from '../db/client.ts';
import { getCart, type ServerCartResult } from './cartService.ts';
import { ServiceError } from './errors.ts';
import { resolveUserCoords, calculateEtaMinutes } from './geo.ts';
import {
  buildOrderTimeline,
  canCancelStatus,
  computeCanonicalOrderStatus,
} from './guardrails.ts';
import { logSafetyEvent } from './safetyService.ts';

export interface ServerOrder {
  id: string;
  group_id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  city: CityName;
  items: OrderItemSnapshot[];
  total: number;
  status: CanonicalOrderStatus;
  eta_minutes: number;
  prep_minutes: number;
  delivery_address: string;
  placed_at: string;
  cancelled_at: string | null;
  preview_id: string | null;
  timeline: OrderTimelineStep[];
}

interface OrderRow {
  id: string;
  group_id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  city: CityName;
  items: OrderItemSnapshot[];
  total: number;
  eta_minutes: number;
  prep_minutes: number;
  delivery_address: string;
  placed_at: Date | string;
  cancelled_at: Date | string | null;
  preview_id: string | null;
}

function mapOrderRow(row: OrderRow, nowMs = Date.now()): ServerOrder {
  const placedAt = new Date(row.placed_at);
  const cancelledAt = row.cancelled_at ? new Date(row.cancelled_at) : null;
  const status = computeCanonicalOrderStatus(
    placedAt,
    row.prep_minutes,
    row.eta_minutes,
    cancelledAt,
    nowMs,
  );
  return {
    id: row.id,
    group_id: row.group_id,
    user_id: row.user_id,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name,
    city: row.city,
    items: Array.isArray(row.items) ? row.items : [],
    total: row.total,
    status,
    eta_minutes: row.eta_minutes,
    prep_minutes: row.prep_minutes,
    delivery_address: row.delivery_address,
    placed_at: placedAt.toISOString(),
    cancelled_at: cancelledAt ? cancelledAt.toISOString() : null,
    preview_id: row.preview_id,
    timeline: buildOrderTimeline(
      placedAt,
      row.prep_minutes,
      row.eta_minutes,
      cancelledAt,
      nowMs,
    ),
  };
}

export function computeCartHash(cart: ServerCartResult): string {
  const canonical = cart.groups
    .flatMap((g) =>
      g.items.map(({ dish, quantity }) => `${dish.id}:${quantity}:${dish.price}`),
    )
    .sort()
    .join('|');
  return crypto
    .createHash('sha256')
    .update(`${canonical}::${cart.total}`)
    .digest('hex');
}

function formatDeliveryAddress(user: {
  addressLine: string;
  areaName: string;
  city: CityName;
}): string {
  return [user.addressLine, user.areaName, user.city]
    .filter((s) => s && s.trim().length > 0)
    .join(', ');
}

/**
 * Validates the user's cart against all safety/city/open/budget rules and
 * issues a single-use, 10-minute confirmation_id bound to (user_id, cart_hash).
 */
export async function previewOrder(
  db: DbClient,
  user: {
    id: string;
    city: CityName;
    lat: number | null;
    lng: number | null;
    diet: DietType;
    allergens: Allergen[];
    defaultBudget: number;
  },
  options?: { maxTotal?: number },
  source: SafetyEventSource = 'web',
): Promise<PreviewOrderResponse> {
  const cart = await getCart(db, user);

  if (cart.items.length === 0) {
    throw new ServiceError(400, 'EMPTY_CART', 'Your cart is empty.');
  }

  for (const group of cart.groups) {
    if (group.restaurant.city !== user.city) {
      await logSafetyEvent(db, {
        userId: user.id,
        dishId: group.items[0]?.dish.id ?? null,
        reason: `Checkout blocked: ${group.restaurant.name} is in ${group.restaurant.city}`,
        action: 'blocked',
        source,
      });
      throw new ServiceError(
        400,
        'WRONG_CITY',
        `${group.restaurant.name} is in ${group.restaurant.city}, outside your city (${user.city}).`,
      );
    }
    if (!group.restaurant.is_open) {
      await logSafetyEvent(db, {
        userId: user.id,
        dishId: group.items[0]?.dish.id ?? null,
        reason: `Checkout blocked: ${group.restaurant.name} is closed`,
        action: 'blocked',
        source,
      });
      throw new ServiceError(
        400,
        'RESTAURANT_CLOSED',
        `${group.restaurant.name} is currently closed and cannot take orders.`,
      );
    }
  }

  if (cart.blocked_items.length > 0) {
    for (const conflict of cart.blocked_items) {
      await logSafetyEvent(db, {
        userId: user.id,
        dishId: conflict.dishId,
        reason: `Checkout blocked: ${conflict.reasons.join('; ')}`,
        action: 'blocked',
        source,
      });
    }
    throw new ServiceError(
      400,
      'CART_BLOCKED',
      `Your cart has unsafe item(s): ${cart.blocked_items
        .map((c) => `${c.dishName} (${c.reasons.join(', ')})`)
        .join('; ')}.`,
      { conflicts: cart.blocked_items },
    );
  }

  if (
    typeof options?.maxTotal === 'number' &&
    cart.total > options.maxTotal
  ) {
    throw new ServiceError(
      400,
      'OVER_BUDGET',
      `Cart total ₹${cart.total} exceeds your stated limit of ₹${options.maxTotal}.`,
    );
  }

  const confirmationId = `cfm-${crypto.randomUUID()}`;
  const cartHash = computeCartHash(cart);
  const expiresAt = new Date(
    Date.now() + config.previewTtlMinutes * 60_000,
  );

  await db.query(
    `INSERT INTO previews (confirmation_id, user_id, cart_hash, total, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [confirmationId, user.id, cartHash, cart.total, expiresAt.toISOString()],
  );

  const flatItems = cart.groups.flatMap((group) =>
    group.items.map(({ dish, quantity, lineTotal }) => ({
      dish_id: dish.id,
      restaurant_id: group.restaurant.id,
      restaurant_name: group.restaurant.name,
      name: dish.name,
      price: dish.price,
      quantity,
      line_total: lineTotal,
      eta_minutes: dish.etaMinutes,
    })),
  );

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    items: flatItems,
    groups: cart.groups,
    itemCount: cart.itemCount,
    total: cart.total,
    eta: cart.eta,
    hasClosedRestaurant: false,
    requires_high_value_confirmation: cart.total > config.highValueThreshold,
    requiresDoubleConfirm: cart.total > config.highValueThreshold,
    overBudgetBy: Math.max(0, cart.total - user.defaultBudget),
    conflicts: [],
  };
}

/**
 * Atomically verifies the preview confirmation_id, rechecks all guardrails,
 * consumes the confirmation_id, creates one order per restaurant (shared group_id),
 * and clears the user's cart inside a single transaction.
 */
export async function placeOrder(
  db: DbClient,
  user: {
    id: string;
    city: CityName;
    areaName: string;
    addressLine: string;
    lat: number | null;
    lng: number | null;
    diet: DietType;
    allergens: Allergen[];
  },
  input: {
    confirmationId: string;
    confirmHighValue?: boolean;
  },
  source: SafetyEventSource = 'web',
): Promise<{ group_id: string; order_id: string; orders: ServerOrder[] }> {
  const confirmationId = input.confirmationId.trim();
  if (!confirmationId) {
    throw new ServiceError(
      400,
      'CONFIRMATION_INVALID',
      'A valid confirmation_id from preview_order is required.',
    );
  }

  return db.withTransaction(async (tx) => {
    const previewRes = await tx.query<{
      confirmation_id: string;
      user_id: string;
      cart_hash: string;
      total: number;
      expires_at: Date | string;
      used_at: Date | string | null;
    }>(
      `SELECT confirmation_id, user_id, cart_hash, total, expires_at, used_at
       FROM previews
       WHERE confirmation_id = $1
       FOR UPDATE`,
      [confirmationId],
    );

    const preview = previewRes.rows[0];
    if (!preview || preview.user_id !== user.id) {
      throw new ServiceError(
        400,
        'CONFIRMATION_INVALID',
        'Confirmation ID is invalid or does not belong to you.',
      );
    }

    if (preview.used_at) {
      throw new ServiceError(
        400,
        'CONFIRMATION_INVALID',
        'This confirmation ID has already been used.',
      );
    }

    if (new Date(preview.expires_at).getTime() <= Date.now()) {
      throw new ServiceError(
        400,
        'CONFIRMATION_INVALID',
        'This confirmation ID has expired. Please preview your order again.',
      );
    }

    // Recheck fresh user profile inside transaction (catches concurrent profile edits)
    const freshUserRes = await tx.query<{
      id: string;
      city: CityName;
      area: string;
      address: string;
      lat: number | null;
      lng: number | null;
      diet: DietType;
      allergens: Allergen[];
    }>(
      `SELECT id, city, area, address, lat, lng, diet, allergens
       FROM users
       WHERE id = $1`,
      [user.id],
    );
    const freshUser = freshUserRes.rows[0];
    if (!freshUser) {
      throw new ServiceError(404, 'NOT_FOUND', 'User not found.');
    }

    const cart = await getCart(tx, {
      id: freshUser.id,
      city: freshUser.city,
      lat: freshUser.lat,
      lng: freshUser.lng,
      diet: freshUser.diet,
      allergens: freshUser.allergens ?? [],
    });

    if (cart.items.length === 0) {
      throw new ServiceError(400, 'EMPTY_CART', 'Your cart is empty.');
    }

    const currentHash = computeCartHash(cart);
    if (currentHash !== preview.cart_hash || cart.total !== preview.total) {
      throw new ServiceError(
        400,
        'CONFIRMATION_INVALID',
        'Your cart changed since the preview. Please preview your order again.',
      );
    }

    // Recheck city, open status, allergens, and diet at place time
    for (const group of cart.groups) {
      if (group.restaurant.city !== freshUser.city) {
        await logSafetyEvent(tx, {
          userId: user.id,
          dishId: group.items[0]?.dish.id ?? null,
          reason: `Order rejected: ${group.restaurant.name} is in ${group.restaurant.city}`,
          action: 'blocked',
          source,
        });
        throw new ServiceError(
          400,
          'WRONG_CITY',
          `${group.restaurant.name} is in ${group.restaurant.city}, outside your city (${freshUser.city}).`,
        );
      }
      if (!group.restaurant.is_open) {
        await logSafetyEvent(tx, {
          userId: user.id,
          dishId: group.items[0]?.dish.id ?? null,
          reason: `Order rejected: ${group.restaurant.name} is closed`,
          action: 'blocked',
          source,
        });
        throw new ServiceError(
          400,
          'RESTAURANT_CLOSED',
          `${group.restaurant.name} is currently closed and cannot take orders.`,
        );
      }
    }

    if (cart.blocked_items.length > 0) {
      for (const conflict of cart.blocked_items) {
        await logSafetyEvent(tx, {
          userId: user.id,
          dishId: conflict.dishId,
          reason: `Order rejected: ${conflict.reasons.join('; ')}`,
          action: 'blocked',
          source,
        });
      }
      throw new ServiceError(
        400,
        'CART_BLOCKED',
        `Order blocked: unsafe item(s) in cart (${cart.blocked_items
          .map((c) => c.dishName)
          .join(', ')}).`,
        { conflicts: cart.blocked_items },
      );
    }

    // Check high-value confirmation (> ₹2,000) BEFORE marking confirmation used
    if (
      cart.total > config.highValueThreshold &&
      input.confirmHighValue !== true
    ) {
      throw new ServiceError(
        400,
        'HIGH_VALUE_UNCONFIRMED',
        `Order total ₹${cart.total} is above ₹${config.highValueThreshold}. Confirm with confirm_high_value: true to place it.`,
      );
    }

    // Atomically mark confirmation used so concurrent duplicate calls cannot succeed
    const consumeRes = await tx.query<{ confirmation_id: string }>(
      `UPDATE previews
       SET used_at = NOW()
       WHERE confirmation_id = $1
         AND user_id = $2
         AND used_at IS NULL
         AND expires_at > NOW()
       RETURNING confirmation_id`,
      [confirmationId, user.id],
    );
    if (consumeRes.rows.length === 0) {
      throw new ServiceError(
        400,
        'CONFIRMATION_INVALID',
        'This confirmation ID has already been used or expired.',
      );
    }

    const groupId = `grp-${crypto.randomUUID()}`;
    const deliveryAddress = formatDeliveryAddress({
      addressLine: freshUser.address,
      areaName: freshUser.area,
      city: freshUser.city,
    });
    const placedAt = new Date();
    const createdOrders: ServerOrder[] = [];

    for (const group of cart.groups) {
      const orderId = `TWG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const prepMinutes = Math.max(
        ...group.items.map(({ dish }) => dish.prep_minutes),
      );
      const etaMinutes = Math.max(
        ...group.items.map(({ dish }) => dish.etaMinutes),
      );
      const snapshot: OrderItemSnapshot[] = group.items.map(
        ({ dish, quantity }) => ({
          dishId: dish.id,
          name: dish.name,
          price: dish.price,
          quantity,
        }),
      );

      const inserted = await tx.query<OrderRow>(
        `INSERT INTO orders (
           id, group_id, user_id, restaurant_id, restaurant_name, city,
           items, total, eta_minutes, prep_minutes, delivery_address,
           placed_at, preview_id
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13)
         RETURNING id, group_id, user_id, restaurant_id, restaurant_name, city,
                   items, total, eta_minutes, prep_minutes, delivery_address,
                   placed_at, cancelled_at, preview_id`,
        [
          orderId,
          groupId,
          user.id,
          group.restaurant.id,
          group.restaurant.name,
          group.restaurant.city,
          JSON.stringify(snapshot),
          group.subtotal,
          etaMinutes,
          prepMinutes,
          deliveryAddress,
          placedAt.toISOString(),
          confirmationId,
        ],
      );

      createdOrders.push(mapOrderRow(inserted.rows[0], placedAt.getTime()));
    }

    await tx.query(`DELETE FROM cart_items WHERE user_id = $1`, [user.id]);

    return {
      group_id: groupId,
      order_id: createdOrders[0].id,
      orders: createdOrders,
    };
  });
}

export async function listOrders(
  db: DbExecutor,
  userId: string,
  options?: {
    daysAgo?: number;
    status?: CanonicalOrderStatus;
    limit?: number;
  },
): Promise<ServerOrder[]> {
  const params: unknown[] = [userId];
  let where = 'WHERE user_id = $1';

  if (typeof options?.daysAgo === 'number' && options.daysAgo >= 0) {
    const since = new Date(Date.now() - options.daysAgo * 24 * 60 * 60 * 1000);
    params.push(since.toISOString());
    where += ` AND placed_at >= $${params.length}`;
  }

  const res = await db.query<OrderRow>(
    `SELECT id, group_id, user_id, restaurant_id, restaurant_name, city,
            items, total, eta_minutes, prep_minutes, delivery_address,
            placed_at, cancelled_at, preview_id
     FROM orders
     ${where}
     ORDER BY placed_at DESC`,
    params,
  );

  let orders = res.rows.map((row) => mapOrderRow(row));
  if (options?.status) {
    orders = orders.filter((o) => o.status === options.status);
  }
  if (typeof options?.limit === 'number' && options.limit > 0) {
    orders = orders.slice(0, options.limit);
  }
  return orders;
}

export async function getOrder(
  db: DbExecutor,
  userId: string,
  orderId: string,
): Promise<ServerOrder> {
  const res = await db.query<OrderRow>(
    `SELECT id, group_id, user_id, restaurant_id, restaurant_name, city,
            items, total, eta_minutes, prep_minutes, delivery_address,
            placed_at, cancelled_at, preview_id
     FROM orders
     WHERE id = $1 AND user_id = $2`,
    [orderId, userId],
  );
  const row = res.rows[0];
  if (!row) {
    throw new ServiceError(404, 'NOT_FOUND', 'Order not found.');
  }
  return mapOrderRow(row);
}

export async function cancelOrder(
  db: DbClient,
  userId: string,
  orderId: string,
): Promise<ServerOrder> {
  return db.withTransaction(async (tx) => {
    const res = await tx.query<OrderRow>(
      `SELECT id, group_id, user_id, restaurant_id, restaurant_name, city,
              items, total, eta_minutes, prep_minutes, delivery_address,
              placed_at, cancelled_at, preview_id
       FROM orders
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [orderId, userId],
    );
    const row = res.rows[0];
    if (!row) {
      throw new ServiceError(404, 'NOT_FOUND', 'Order not found.');
    }

    const current = mapOrderRow(row);
    if (!canCancelStatus(current.status)) {
      throw new ServiceError(
        400,
        'CANNOT_CANCEL',
        `Order ${orderId} cannot be cancelled once it is ${current.status}. Only PLACED or ACCEPTED orders can be cancelled.`,
      );
    }

    const updated = await tx.query<OrderRow>(
      `UPDATE orders
       SET cancelled_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING id, group_id, user_id, restaurant_id, restaurant_name, city,
                 items, total, eta_minutes, prep_minutes, delivery_address,
                 placed_at, cancelled_at, preview_id`,
      [orderId, userId],
    );
    return mapOrderRow(updated.rows[0]);
  });
}

export async function getUsualDishes(
  db: DbExecutor,
  user: {
    id: string;
    city: CityName;
    lat: number | null;
    lng: number | null;
    diet: DietType;
    allergens: Allergen[];
  },
  limit = 3,
): Promise<
  {
    dish_id: string;
    name: string;
    restaurant_id: string;
    restaurant_name: string;
    price: number;
    eta_minutes: number;
    times_ordered: number;
  }[]
> {
  const orders = await listOrders(db, user.id);
  const counts = new Map<string, number>();
  for (const order of orders) {
    if (order.status === 'CANCELLED') continue;
    for (const item of order.items) {
      counts.set(item.dishId, (counts.get(item.dishId) ?? 0) + item.quantity);
    }
  }
  if (counts.size === 0) return [];

  const coords = await resolveUserCoords(db, user);
  const ids = Array.from(counts.keys());
  const res = await db.query<{
    id: string;
    name: string;
    restaurant_id: string;
    restaurant_name: string;
    city: CityName;
    is_open: boolean;
    veg_type: 'veg' | 'egg' | 'nonveg';
    jain_friendly: boolean;
    allergens: Allergen[];
    price: number;
    prep_minutes: number;
    lat: number;
    lng: number;
  }>(
    `SELECT d.id, d.name, d.restaurant_id, r.name AS restaurant_name, r.city,
            r.is_open, d.veg_type, d.jain_friendly, d.allergens, d.price,
            d.prep_minutes, r.lat, r.lng
     FROM dishes d
     JOIN restaurants r ON r.id = d.restaurant_id
     WHERE d.id = ANY($1::TEXT[])`,
    [ids],
  );

  const candidates = [];
  for (const row of res.rows) {
    if (row.city !== user.city || !row.is_open) continue;
    const hasAllergen = (row.allergens ?? []).some((a) =>
      user.allergens.includes(a),
    );
    const dietOk =
      user.diet === 'jain'
        ? row.veg_type === 'veg' && row.jain_friendly
        : user.diet === 'veg'
          ? row.veg_type === 'veg'
          : user.diet === 'eggetarian'
            ? row.veg_type === 'veg' || row.veg_type === 'egg'
            : true;
    if (hasAllergen || !dietOk) continue;

    candidates.push({
      dish_id: row.id,
      name: row.name,
      restaurant_id: row.restaurant_id,
      restaurant_name: row.restaurant_name,
      price: row.price,
      eta_minutes: calculateEtaMinutes(
        row.prep_minutes,
        row.lat,
        row.lng,
        coords.lat,
        coords.lng,
      ),
      times_ordered: counts.get(row.id) ?? 0,
    });
  }

  candidates.sort((a, b) => b.times_ordered - a.times_ordered);
  return candidates.slice(0, limit);
}
