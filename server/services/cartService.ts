import type {
  Allergen,
  CartItem,
  CartRestaurantGroup,
  CartSummary,
  CityName,
  CuisineType,
  DietType,
  Dish,
  Restaurant,
  SafetyEventSource,
  UnsafeDishConflict,
  VegType,
} from '../../shared/types.ts';
import { config } from '../config.ts';
import type { DbClient, DbExecutor } from '../db/client.ts';
import { ServiceError } from './errors.ts';
import { calculateEtaMinutes, resolveUserCoords } from './geo.ts';
import {
  findSafeAlternatives,
  getDishConflicts,
  getMatchedAllergens,
  isDietCompatible,
} from './guardrails.ts';
import { logSafetyEvent } from './safetyService.ts';

export interface ServerCartResult extends CartSummary {
  eta: number;
  blocked_items: UnsafeDishConflict[];
}

interface CartJoinedRow {
  dish_id: string;
  quantity: number;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  price: number;
  prep_minutes: number;
  rating: number;
  restaurant_name: string;
  restaurant_city: CityName;
  cuisine: CuisineType;
  restaurant_is_open: boolean;
  open_hours: string;
  lat: number;
  lng: number;
  price_band: 1 | 2 | 3 | 4;
  restaurant_rating: number;
}

export async function getCart(
  db: DbExecutor,
  user: {
    id: string;
    city: CityName;
    lat: number | null;
    lng: number | null;
    diet: DietType;
    allergens: Allergen[];
  },
): Promise<ServerCartResult> {
  const coords = await resolveUserCoords(db, user);
  const res = await db.query<CartJoinedRow>(
    `SELECT ci.dish_id, ci.quantity,
            d.restaurant_id, d.name, d.veg_type, d.jain_friendly,
            d.spice_level, d.allergens, d.price, d.prep_minutes, d.rating,
            r.name AS restaurant_name, r.city AS restaurant_city, r.cuisine,
            r.is_open AS restaurant_is_open, r.open_hours, r.lat, r.lng,
            r.price_band, r.rating AS restaurant_rating
     FROM cart_items ci
     JOIN dishes d ON d.id = ci.dish_id
     JOIN restaurants r ON r.id = d.restaurant_id
     WHERE ci.user_id = $1
     ORDER BY r.name ASC, d.name ASC`,
    [user.id],
  );

  const items: CartItem[] = [];
  const groupMap = new Map<string, CartRestaurantGroup>();
  const blockedItems: UnsafeDishConflict[] = [];
  let itemCount = 0;
  let total = 0;
  let maxEta = 0;
  let hasClosedRestaurant = false;

  for (const row of res.rows) {
    const etaMinutes = calculateEtaMinutes(
      row.prep_minutes,
      row.lat,
      row.lng,
      coords.lat,
      coords.lng,
    );
    maxEta = Math.max(maxEta, etaMinutes);
    if (!row.restaurant_is_open) hasClosedRestaurant = true;

    const conflict = getDishConflicts(
      {
        id: row.dish_id,
        name: row.name,
        restaurant_name: row.restaurant_name,
        veg_type: row.veg_type,
        jain_friendly: row.jain_friendly,
        allergens: row.allergens ?? [],
      },
      user.diet,
      user.allergens,
    );
    if (conflict) {
      blockedItems.push(conflict);
    }

    const dish: Dish = {
      id: row.dish_id,
      restaurant_id: row.restaurant_id,
      name: row.name,
      veg_type: row.veg_type,
      jain_friendly: row.jain_friendly,
      spice_level: row.spice_level,
      allergens: row.allergens ?? [],
      price: row.price,
      prep_minutes: row.prep_minutes,
      rating: row.rating,
      restaurantName: row.restaurant_name,
      restaurantCity: row.restaurant_city,
      cuisine: row.cuisine,
      restaurantIsOpen: row.restaurant_is_open,
      openHours: row.open_hours,
      etaMinutes,
      imageUrl: '',
    };

    const lineTotal = dish.price * row.quantity;
    itemCount += row.quantity;
    total += lineTotal;
    items.push({ dishId: dish.id, quantity: row.quantity });

    const restObj: Restaurant = {
      id: row.restaurant_id,
      name: row.restaurant_name,
      city: row.restaurant_city,
      cuisine: row.cuisine,
      lat: row.lat,
      lng: row.lng,
      rating: row.restaurant_rating,
      open_hours: row.open_hours,
      is_open: row.restaurant_is_open,
      price_band: row.price_band,
      etaMinutes,
    };

    const existing = groupMap.get(restObj.id);
    if (existing) {
      existing.items.push({ dish, quantity: row.quantity, lineTotal });
      existing.subtotal += lineTotal;
      if (etaMinutes > (existing.restaurant.etaMinutes ?? 0)) {
        existing.restaurant.etaMinutes = etaMinutes;
      }
    } else {
      groupMap.set(restObj.id, {
        restaurant: restObj,
        items: [{ dish, quantity: row.quantity, lineTotal }],
        subtotal: lineTotal,
      });
    }
  }

  return {
    items,
    groups: Array.from(groupMap.values()),
    itemCount,
    total,
    eta: maxEta,
    hasClosedRestaurant,
    requiresDoubleConfirm: total > config.highValueThreshold,
    blocked_items: blockedItems,
  };
}

/**
 * Sets quantity for a dish in the user's cart (0 removes it).
 * Enforces city, restaurant open status, allergen, and diet guardrails in code.
 */
export async function setCartItem(
  db: DbClient,
  user: {
    id: string;
    city: CityName;
    lat: number | null;
    lng: number | null;
    diet: DietType;
    allergens: Allergen[];
  },
  input: { dishId: string; quantity: number },
  source: SafetyEventSource = 'web',
): Promise<ServerCartResult> {
  const dishId = input.dishId.trim();
  const quantity = Math.floor(input.quantity);

  if (quantity < 0) {
    throw new ServiceError(
      400,
      'VALIDATION_ERROR',
      'Quantity cannot be negative.',
    );
  }

  if (quantity === 0) {
    return removeCartItem(db, user, dishId, source);
  }

  const res = await db.query<{
    id: string;
    name: string;
    restaurant_id: string;
    restaurant_name: string;
    city: CityName;
    cuisine: CuisineType;
    is_open: boolean;
    veg_type: VegType;
    jain_friendly: boolean;
    allergens: Allergen[];
    price: number;
    spice_level: number;
  }>(
    `SELECT d.id, d.name, d.restaurant_id, r.name AS restaurant_name, r.city,
            r.cuisine, r.is_open, d.veg_type, d.jain_friendly, d.allergens,
            d.price, d.spice_level
     FROM dishes d
     JOIN restaurants r ON r.id = d.restaurant_id
     WHERE d.id = $1`,
    [dishId],
  );
  const dish = res.rows[0];
  if (!dish) {
    throw new ServiceError(404, 'NOT_FOUND', `Dish ${dishId} not found.`);
  }

  if (dish.city !== user.city) {
    await logSafetyEvent(db, {
      userId: user.id,
      dishId: dish.id,
      reason: `Blocked dish from ${dish.city} (user city is ${user.city})`,
      action: 'blocked',
      source,
    });
    throw new ServiceError(
      400,
      'WRONG_CITY',
      `${dish.name} is from ${dish.restaurant_name} in ${dish.city}, outside your city (${user.city}).`,
    );
  }

  if (!dish.is_open) {
    await logSafetyEvent(db, {
      userId: user.id,
      dishId: dish.id,
      reason: `Restaurant ${dish.restaurant_name} is closed`,
      action: 'blocked',
      source,
    });
    const coords = await resolveUserCoords(db, user);
    const alternatives = await findSafeAlternatives(db, dish, user, coords);
    throw new ServiceError(
      400,
      'RESTAURANT_CLOSED',
      `${dish.restaurant_name} is currently closed and cannot take orders.`,
      { alternatives },
    );
  }

  const matchedAllergens = getMatchedAllergens(
    dish.allergens ?? [],
    user.allergens,
  );
  const dietOk = isDietCompatible(dish.veg_type, dish.jain_friendly, user.diet);

  if (matchedAllergens.length > 0 || !dietOk) {
    const coords = await resolveUserCoords(db, user);
    const alternatives = await findSafeAlternatives(db, dish, user, coords);
    const conflict = getDishConflicts(dish, user.diet, user.allergens);
    const reason =
      conflict?.reasons.join('; ') ?? 'Conflicts with your diet or allergen rules';

    await logSafetyEvent(db, {
      userId: user.id,
      dishId: dish.id,
      reason,
      action: 'blocked',
      source,
    });

    const code =
      matchedAllergens.length > 0 ? 'ALLERGEN_VIOLATION' : 'DIET_VIOLATION';
    throw new ServiceError(
      400,
      code,
      `${dish.name} cannot be added: ${reason}.`,
      { alternatives, conflicts: conflict ? [conflict] : undefined },
    );
  }

  await db.query(
    `INSERT INTO cart_items (user_id, dish_id, quantity)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id, dish_id) DO UPDATE SET quantity = EXCLUDED.quantity`,
    [user.id, dish.id, quantity],
  );

  return getCart(db, user);
}

export async function removeCartItem(
  db: DbClient,
  user: {
    id: string;
    city: CityName;
    lat: number | null;
    lng: number | null;
    diet: DietType;
    allergens: Allergen[];
  },
  dishId: string,
  source: SafetyEventSource = 'web',
): Promise<ServerCartResult> {
  const existing = await db.query<{
    dish_id: string;
    name: string;
    restaurant_name: string;
    veg_type: VegType;
    jain_friendly: boolean;
    allergens: Allergen[];
  }>(
    `SELECT ci.dish_id, d.name, r.name AS restaurant_name,
            d.veg_type, d.jain_friendly, d.allergens
     FROM cart_items ci
     JOIN dishes d ON d.id = ci.dish_id
     JOIN restaurants r ON r.id = d.restaurant_id
     WHERE ci.user_id = $1 AND ci.dish_id = $2`,
    [user.id, dishId],
  );

  const row = existing.rows[0];
  if (row) {
    const conflict = getDishConflicts(
      {
        id: row.dish_id,
        name: row.name,
        restaurant_name: row.restaurant_name,
        veg_type: row.veg_type,
        jain_friendly: row.jain_friendly,
        allergens: row.allergens ?? [],
      },
      user.diet,
      user.allergens,
    );
    await db.query(
      `DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2`,
      [user.id, dishId],
    );
    if (conflict) {
      await logSafetyEvent(db, {
        userId: user.id,
        dishId: row.dish_id,
        reason: `Removed unsafe item: ${conflict.reasons.join('; ')}`,
        action: 'removed',
        source,
      });
    }
  }

  return getCart(db, user);
}

export async function clearCart(
  db: DbClient,
  user: {
    id: string;
    city: CityName;
    lat: number | null;
    lng: number | null;
    diet: DietType;
    allergens: Allergen[];
  },
): Promise<ServerCartResult> {
  await db.query(`DELETE FROM cart_items WHERE user_id = $1`, [user.id]);
  return getCart(db, user);
}
