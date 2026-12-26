import type {
  Allergen,
  CartSummary,
  DietType,
  UnsafeDishConflict,
  UserProfile,
} from '../../shared/types';
import { attachDishImage } from './dishImages';
import { ApiClientError, apiRequest } from './httpClient';
import { getDishConflicts } from './guardrails';

const EMPTY_CART: CartSummary = {
  items: [],
  groups: [],
  itemCount: 0,
  total: 0,
  hasClosedRestaurant: false,
  requiresDoubleConfirm: false,
};

function hydrateCart(summary: CartSummary): CartSummary {
  return {
    ...summary,
    groups: summary.groups.map((group) => ({
      ...group,
      items: group.items.map((item) => ({
        ...item,
        dish: attachDishImage(item.dish),
      })),
    })),
  };
}

export async function getCart(_user?: UserProfile | null): Promise<CartSummary> {
  const res = await apiRequest<CartSummary>('/api/cart');
  return hydrateCart(res);
}

/**
 * Sets quantity for a dish (0 removes). Server enforces diet, allergen,
 * city, and closed-restaurant guardrails and logs safety_events.
 */
export async function setCartItemQuantity(
  dishId: string,
  quantity: number,
  user: UserProfile,
): Promise<{ cart: CartSummary; error?: string; conflict?: UnsafeDishConflict }> {
  try {
    const res = await apiRequest<CartSummary>('/api/cart/items', {
      method: 'POST',
      body: { dish_id: dishId, quantity: Math.max(0, Math.floor(quantity)) },
    });
    return { cart: hydrateCart(res) };
  } catch (err) {
    const currentCart = await getCart(user).catch(() => EMPTY_CART);
    if (err instanceof ApiClientError) {
      return {
        cart: currentCart,
        error: err.message,
        conflict: err.conflicts?.[0],
      };
    }
    return { cart: currentCart, error: 'Could not update cart.' };
  }
}

export async function addCartItem(
  dishId: string,
  quantity: number,
  user: UserProfile,
  knownExistingQty?: number,
): Promise<{ cart: CartSummary; error?: string; conflict?: UnsafeDishConflict }> {
  let existingQty = knownExistingQty;
  if (existingQty === undefined) {
    const current = await getCart(user);
    existingQty =
      current.items.find((i) => i.dishId === dishId)?.quantity ?? 0;
  }
  return setCartItemQuantity(dishId, existingQty + Math.max(1, quantity), user);
}

export async function updateCartItemQuantity(
  dishId: string,
  delta: number,
  user: UserProfile | null,
): Promise<CartSummary> {
  if (!user) return EMPTY_CART;
  const current = await getCart(user);
  const existingQty =
    current.items.find((i) => i.dishId === dishId)?.quantity ?? 0;
  const nextQty = Math.max(0, existingQty + delta);

  if (nextQty === 0) {
    const res = await apiRequest<CartSummary>(
      `/api/cart/items/${encodeURIComponent(dishId)}`,
      { method: 'DELETE' },
    );
    return hydrateCart(res);
  }

  const res = await setCartItemQuantity(dishId, nextQty, user);
  return res.cart;
}

export async function removeCartItems(
  dishIds: string[],
  user: UserProfile | null,
): Promise<CartSummary> {
  if (!user) return EMPTY_CART;
  let latest: CartSummary = EMPTY_CART;
  for (const id of dishIds) {
    const res = await apiRequest<CartSummary>(
      `/api/cart/items/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
    latest = hydrateCart(res);
  }
  return dishIds.length > 0 ? latest : getCart(user);
}

export async function clearCart(_user: UserProfile | null): Promise<CartSummary> {
  const res = await apiRequest<CartSummary>('/api/cart', {
    method: 'DELETE',
  });
  return hydrateCart(res);
}

/**
 * Checks the user's current cart items locally using already-loaded dish metadata
 * for instant UI conflict preview before committing profile changes.
 * Server re-validates authoritatively on PATCH /api/me, preview, and place.
 */
export function checkCartItemsSafetyLocally(
  cart: CartSummary,
  diet: DietType,
  allergens: Allergen[],
): UnsafeDishConflict[] {
  const conflicts: UnsafeDishConflict[] = [];
  for (const group of cart.groups) {
    for (const { dish } of group.items) {
      const conflict = getDishConflicts(dish, diet, allergens);
      if (conflict) conflicts.push(conflict);
    }
  }
  return conflicts;
}
