import {
  HIGH_VALUE_THRESHOLD,
  type Allergen,
  type CartItem,
  type CartRestaurantGroup,
  type CartSummary,
  type DietType,
  type Dish,
  type Restaurant,
  type UnsafeDishConflict,
  type UserProfile,
} from '../../shared/types';
import {
  STORAGE_KEYS,
  hydrateDish,
  loadDataset,
  readStorage,
  simulateLatency,
  writeStorage,
} from './dataStore';
import { estimateEtaMinutes } from './geo';
import { getDishConflicts } from './guardrails';

/**
 * Shaped like future endpoints:
 * - GET    /api/cart
 * - DELETE /api/cart
 * - POST   /api/cart/items
 * - PATCH  /api/cart/items
 * - DELETE /api/cart/items
 *
 * Rules:
 * - Allows dishes from multiple restaurants, grouped by restaurant
 * - No delivery fee or tax (total === sum of price × quantity)
 * - Closed restaurants cannot be added or ordered
 * - Strict diet & allergen validation
 */

export async function buildCartSummary(
  items: CartItem[],
  user?: Pick<UserProfile, 'lat' | 'lng'> | null,
): Promise<CartSummary> {
  const { restaurantById, rawDishes } = await loadDataset();
  const dishMap = new Map(rawDishes.map((d) => [d.id, d]));

  const groupMap = new Map<string, CartRestaurantGroup>();
  let itemCount = 0;
  let total = 0;
  let hasClosedRestaurant = false;

  for (const item of items) {
    if (item.quantity <= 0) continue;
    const raw = dishMap.get(item.dishId);
    if (!raw) continue;
    const rest = restaurantById.get(raw.restaurant_id);
    if (!rest) continue;

    if (!rest.is_open) hasClosedRestaurant = true;

    const dish: Dish = hydrateDish(raw, rest, user?.lat, user?.lng);
    const lineTotal = dish.price * item.quantity;
    itemCount += item.quantity;
    total += lineTotal;

    const restaurantWithEta: Restaurant = {
      ...rest,
      etaMinutes:
        typeof user?.lat === 'number' && typeof user?.lng === 'number'
          ? estimateEtaMinutes(raw.prep_minutes, rest.lat, rest.lng, user.lat, user.lng)
          : rest.etaMinutes,
    };

    const existing = groupMap.get(rest.id);
    if (existing) {
      existing.items.push({ dish, quantity: item.quantity, lineTotal });
      existing.subtotal += lineTotal;
    } else {
      groupMap.set(rest.id, {
        restaurant: restaurantWithEta,
        items: [{ dish, quantity: item.quantity, lineTotal }],
        subtotal: lineTotal,
      });
    }
  }

  return {
    items,
    groups: Array.from(groupMap.values()),
    itemCount,
    total,
    hasClosedRestaurant,
    requiresDoubleConfirm: total > HIGH_VALUE_THRESHOLD,
  };
}

export async function getCart(user?: UserProfile | null): Promise<CartSummary> {
  await simulateLatency(20);
  const items = readStorage<CartItem[]>(STORAGE_KEYS.cart, []);
  return buildCartSummary(items, user);
}

export async function addCartItem(
  dishId: string,
  quantity: number,
  user: UserProfile,
): Promise<{ cart: CartSummary; error?: string; conflict?: UnsafeDishConflict }> {
  await simulateLatency(30);
  const { restaurantById, rawDishes } = await loadDataset();
  const raw = rawDishes.find((d) => d.id === dishId);
  if (!raw) {
    return { cart: await getCart(user), error: 'Dish not found.' };
  }
  const rest = restaurantById.get(raw.restaurant_id);
  if (!rest) {
    return { cart: await getCart(user), error: 'Restaurant not found.' };
  }
  if (!rest.is_open) {
    return {
      cart: await getCart(user),
      error: `${rest.name} is currently closed and cannot take orders.`,
    };
  }

  const dish = hydrateDish(raw, rest, user.lat, user.lng);
  const conflict = getDishConflicts(dish, user.diet, user.allergens);
  if (conflict) {
    return {
      cart: await getCart(user),
      error: `${dish.name} conflicts with your diet or allergen rules.`,
      conflict,
    };
  }

  const current = readStorage<CartItem[]>(STORAGE_KEYS.cart, []);
  const existing = current.find((i) => i.dishId === dishId);
  const next = existing
    ? current.map((i) =>
        i.dishId === dishId
          ? { ...i, quantity: Math.max(1, i.quantity + quantity) }
          : i,
      )
    : [...current, { dishId, quantity: Math.max(1, quantity) }];

  writeStorage(STORAGE_KEYS.cart, next);
  return { cart: await buildCartSummary(next, user) };
}

export async function updateCartItemQuantity(
  dishId: string,
  delta: number,
  user: UserProfile | null,
): Promise<CartSummary> {
  await simulateLatency(20);
  const current = readStorage<CartItem[]>(STORAGE_KEYS.cart, []);
  const next = current
    .map((i) =>
      i.dishId === dishId ? { ...i, quantity: i.quantity + delta } : i,
    )
    .filter((i) => i.quantity > 0);
  writeStorage(STORAGE_KEYS.cart, next);
  return buildCartSummary(next, user);
}

export async function removeCartItems(
  dishIds: string[],
  user: UserProfile | null,
): Promise<CartSummary> {
  await simulateLatency(20);
  const toRemove = new Set(dishIds);
  const current = readStorage<CartItem[]>(STORAGE_KEYS.cart, []);
  const next = current.filter((i) => !toRemove.has(i.dishId));
  writeStorage(STORAGE_KEYS.cart, next);
  return buildCartSummary(next, user);
}

export async function clearCart(user: UserProfile | null): Promise<CartSummary> {
  await simulateLatency(20);
  writeStorage(STORAGE_KEYS.cart, []);
  return buildCartSummary([], user);
}

export async function checkItemsSafety(
  dishIds: string[],
  diet: DietType,
  allergens: Allergen[],
): Promise<UnsafeDishConflict[]> {
  const { restaurantById, rawDishes } = await loadDataset();
  const dishMap = new Map(rawDishes.map((d) => [d.id, d]));
  const conflicts: UnsafeDishConflict[] = [];

  for (const id of dishIds) {
    const raw = dishMap.get(id);
    if (!raw) continue;
    const rest = restaurantById.get(raw.restaurant_id);
    if (!rest) continue;
    const dish = hydrateDish(raw, rest);
    const conflict = getDishConflicts(dish, diet, allergens);
    if (conflict) conflicts.push(conflict);
  }
  return conflicts;
}
