import type {
  CartItem,
  OrderPreview,
  OrderRecord,
  UserProfile,
} from '../../shared/types';
import { buildCartSummary, checkItemsSafety } from './cartApi';
import {
  STORAGE_KEYS,
  loadDataset,
  readStorage,
  simulateLatency,
  writeStorage,
} from './dataStore';
import { computeLiveOrderStatus } from './guardrails';

/**
 * Shaped like future endpoints:
 * - POST /api/orders/preview
 * - GET  /api/orders
 * - POST /api/orders
 * - GET  /api/orders/:id
 * - POST /api/orders/:id/cancel
 */

function generateOrderId(): string {
  const num = Math.floor(1000 + Math.random() * 8999);
  return `TWG-2026-${num}`;
}

async function seedOrdersIfEmpty(): Promise<OrderRecord[]> {
  const existing = readStorage<OrderRecord[] | null>(STORAGE_KEYS.orders, null);
  if (existing) return existing;

  const { restaurantById, rawDishes } = await loadDataset();
  const r1 = restaurantById.get('R001');
  const d1 = rawDishes.find((d) => d.id === 'D0001');
  const d6 = rawDishes.find((d) => d.id === 'D0006');
  const r7 = restaurantById.get('R007');
  const r7Dish = rawDishes.find((d) => d.restaurant_id === 'R007');

  const now = Date.now();
  const seeded: OrderRecord[] = [];

  if (r1 && d1 && d6) {
    seeded.push({
      id: 'TWG-2026-8419',
      restaurantId: r1.id,
      restaurantName: r1.name,
      city: r1.city,
      items: [
        { dishId: d1.id, name: d1.name, price: d1.price, quantity: 1 },
        { dishId: d6.id, name: d6.name, price: d6.price, quantity: 1 },
      ],
      total: d1.price + d6.price,
      status: 'Preparing',
      placedAtMs: now - 21_000,
      placedAtLabel: 'Just now',
      deliveryAddress: 'Indiranagar, Bengaluru',
      estimatedMins: 24,
    });
  }

  if (r7 && r7Dish) {
    seeded.push({
      id: 'TWG-2026-7932',
      restaurantId: r7.id,
      restaurantName: r7.name,
      city: r7.city,
      items: [
        {
          dishId: r7Dish.id,
          name: r7Dish.name,
          price: r7Dish.price,
          quantity: 1,
        },
      ],
      total: r7Dish.price,
      status: 'Delivered',
      placedAtMs: now - 3 * 24 * 60 * 60 * 1000,
      placedAtLabel: '22 Dec 2026, 8:15 PM',
      deliveryAddress: 'Indiranagar, Bengaluru',
      estimatedMins: 28,
    });
  }

  writeStorage(STORAGE_KEYS.orders, seeded);
  return seeded;
}

export async function previewOrder(user: UserProfile): Promise<OrderPreview> {
  await simulateLatency(25);
  const items = readStorage<CartItem[]>(STORAGE_KEYS.cart, []);
  const summary = await buildCartSummary(items, user);
  const conflicts = await checkItemsSafety(
    items.map((i) => i.dishId),
    user.diet,
    user.allergens,
  );
  return {
    groups: summary.groups,
    itemCount: summary.itemCount,
    total: summary.total,
    hasClosedRestaurant: summary.hasClosedRestaurant,
    requiresDoubleConfirm: summary.requiresDoubleConfirm,
    overBudgetBy: Math.max(0, summary.total - user.defaultBudget),
    conflicts,
  };
}

export async function listOrders(): Promise<OrderRecord[]> {
  await simulateLatency(25);
  const orders = await seedOrdersIfEmpty();
  const now = Date.now();
  const synced = orders.map((order) => ({
    ...order,
    status: computeLiveOrderStatus(order.placedAtMs, order.status, now),
  }));
  writeStorage(STORAGE_KEYS.orders, synced);
  return synced;
}

export async function getOrder(orderId: string): Promise<OrderRecord | null> {
  const orders = await listOrders();
  return orders.find((o) => o.id === orderId) ?? null;
}

export async function createOrdersFromCart(
  user: UserProfile,
): Promise<{
  orders: OrderRecord[];
  error?: string;
  conflicts?: Awaited<ReturnType<typeof checkItemsSafety>>;
}> {
  await simulateLatency(60);
  const preview = await previewOrder(user);

  if (preview.groups.length === 0) {
    return { orders: [], error: 'Your cart is empty.' };
  }
  if (preview.conflicts.length > 0) {
    return {
      orders: [],
      error: 'One or more cart items conflict with your diet or allergens.',
      conflicts: preview.conflicts,
    };
  }
  if (preview.hasClosedRestaurant) {
    return {
      orders: [],
      error: 'Closed restaurants cannot be ordered from.',
    };
  }

  const nowMs = Date.now();
  const placedAtLabel = `Today, ${new Date(nowMs).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
  const addressText = [user.addressLine, user.areaName, user.city]
    .filter(Boolean)
    .join(', ');

  const created: OrderRecord[] = preview.groups.map((group) => ({
    id: generateOrderId(),
    restaurantId: group.restaurant.id,
    restaurantName: group.restaurant.name,
    city: group.restaurant.city,
    items: group.items.map(({ dish, quantity }) => ({
      dishId: dish.id,
      name: dish.name,
      price: dish.price,
      quantity,
    })),
    total: group.subtotal,
    status: 'Placed',
    placedAtMs: nowMs,
    placedAtLabel,
    deliveryAddress: addressText,
    estimatedMins:
      group.items[0]?.dish.etaMinutes ?? group.restaurant.etaMinutes ?? 28,
  }));

  const existing = await seedOrdersIfEmpty();
  const next = [...created, ...existing];
  writeStorage(STORAGE_KEYS.orders, next);
  writeStorage(STORAGE_KEYS.cart, []);

  return { orders: created };
}

export async function cancelOrder(
  orderId: string,
): Promise<{ order: OrderRecord | null; error?: string }> {
  await simulateLatency(40);
  const orders = await listOrders();
  const target = orders.find((o) => o.id === orderId);
  if (!target) return { order: null, error: 'Order not found.' };
  if (
    target.status === 'Out for delivery' ||
    target.status === 'Delivered' ||
    target.status === 'Cancelled'
  ) {
    return {
      order: target,
      error: `Cannot cancel order once it is ${target.status.toLowerCase()}.`,
    };
  }

  const updated: OrderRecord = {
    ...target,
    status: 'Cancelled',
    cancelledAtMs: Date.now(),
  };
  const next = orders.map((o) => (o.id === orderId ? updated : o));
  writeStorage(STORAGE_KEYS.orders, next);
  return { order: updated };
}
