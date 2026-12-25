import type {
  Allergen,
  ApiErrorPayload,
  CanonicalOrderStatus,
  CityName,
  DietType,
  OrderTimelineStep,
  UnsafeDishConflict,
  VegType,
} from '../../shared/types.ts';
import type { DbExecutor } from '../db/client.ts';
import { calculateEtaMinutes } from './geo.ts';

export interface SafetyDishCandidate {
  id: string;
  name: string;
  restaurant_name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  allergens: Allergen[];
}

export function formatAllergen(allergen: Allergen): string {
  return allergen === 'tree_nut' ? 'tree nut' : allergen;
}

export function isDietCompatible(
  vegType: VegType,
  jainFriendly: boolean,
  diet: DietType,
): boolean {
  if (diet === 'jain') return vegType === 'veg' && jainFriendly;
  if (diet === 'veg') return vegType === 'veg';
  if (diet === 'eggetarian') return vegType === 'veg' || vegType === 'egg';
  return true;
}

export function getMatchedAllergens(
  dishAllergens: Allergen[],
  userAllergens: Allergen[],
): Allergen[] {
  return dishAllergens.filter((a) => userAllergens.includes(a));
}

export function getDishConflicts(
  dish: SafetyDishCandidate,
  diet: DietType,
  userAllergens: Allergen[],
): UnsafeDishConflict | null {
  const reasons: string[] = [];

  if (!isDietCompatible(dish.veg_type, dish.jain_friendly, diet)) {
    if (diet === 'jain') {
      reasons.push(
        dish.veg_type !== 'veg'
          ? `contains ${dish.veg_type === 'egg' ? 'egg' : 'meat/seafood'} (not Jain)`
          : 'not Jain-friendly',
      );
    } else if (diet === 'veg') {
      reasons.push(
        `contains ${dish.veg_type === 'egg' ? 'egg' : 'meat/seafood'} (breaks Vegetarian diet)`,
      );
    } else if (diet === 'eggetarian') {
      reasons.push('contains meat/seafood (breaks Eggetarian diet)');
    }
  }

  const matched = getMatchedAllergens(dish.allergens, userAllergens);
  if (matched.length > 0) {
    reasons.push(
      `contains listed allergen: ${matched.map(formatAllergen).join(', ')}`,
    );
  }

  if (reasons.length === 0) return null;

  return {
    dishId: dish.id,
    dishName: dish.name,
    restaurantName: dish.restaurant_name,
    reasons,
  };
}

/**
 * Computes canonical order status purely from timestamps (ARCHITECTURE.md §5):
 * - CANCELLED if cancelled_at is set
 * - PLACED: 0 to <2 min
 * - ACCEPTED: 2 to <4 min
 * - PREPARING: 4 to <max(5, prep_minutes) min
 * - OUT_FOR_DELIVERY: max(5, prep_minutes) to <eta_minutes
 * - DELIVERED: >= eta_minutes
 */
export function computeCanonicalOrderStatus(
  placedAt: Date,
  prepMinutes: number,
  etaMinutes: number,
  cancelledAt: Date | null,
  nowMs: number = Date.now(),
): CanonicalOrderStatus {
  if (cancelledAt) return 'CANCELLED';

  const elapsedMinutes = Math.max(0, (nowMs - placedAt.getTime()) / 60_000);
  const outForDeliveryAt = Math.max(5, prepMinutes);
  const deliveredAt = Math.max(outForDeliveryAt, etaMinutes);

  if (elapsedMinutes >= deliveredAt) return 'DELIVERED';
  if (elapsedMinutes >= outForDeliveryAt) return 'OUT_FOR_DELIVERY';
  if (elapsedMinutes >= 4) return 'PREPARING';
  if (elapsedMinutes >= 2) return 'ACCEPTED';
  return 'PLACED';
}

export function canCancelStatus(status: CanonicalOrderStatus): boolean {
  return status === 'PLACED' || status === 'ACCEPTED';
}

export function buildOrderTimeline(
  placedAt: Date,
  prepMinutes: number,
  etaMinutes: number,
  cancelledAt: Date | null,
  nowMs: number = Date.now(),
): OrderTimelineStep[] {
  const outForDeliveryAt = Math.max(5, prepMinutes);
  const deliveredAt = Math.max(outForDeliveryAt, etaMinutes);
  const placedMs = placedAt.getTime();
  const status = computeCanonicalOrderStatus(
    placedAt,
    prepMinutes,
    etaMinutes,
    cancelledAt,
    nowMs,
  );

  const steps: { status: Exclude<CanonicalOrderStatus, 'CANCELLED'>; min: number }[] = [
    { status: 'PLACED', min: 0 },
    { status: 'ACCEPTED', min: 2 },
    { status: 'PREPARING', min: 4 },
    { status: 'OUT_FOR_DELIVERY', min: outForDeliveryAt },
    { status: 'DELIVERED', min: deliveredAt },
  ];

  const orderIdx = steps.findIndex((s) => s.status === status);

  return steps.map((step, idx) => ({
    status: step.status,
    at: new Date(placedMs + step.min * 60_000).toISOString(),
    reached: !cancelledAt && idx <= orderIdx,
  }));
}

/**
 * Finds up to 3 safe open alternatives: same restaurant first, then same cuisine,
 * ranked by similar spice and price (AGENT.md §7).
 */
export async function findSafeAlternatives(
  db: DbExecutor,
  target: {
    id: string;
    restaurant_id: string;
    cuisine: string;
    name: string;
    price: number;
    spice_level: number;
  },
  user: {
    city: CityName;
    diet: DietType;
    allergens: Allergen[];
  },
  userCoords: { lat: number; lng: number },
  limit = 3,
): Promise<NonNullable<ApiErrorPayload['alternatives']>> {
  const res = await db.query<{
    id: string;
    name: string;
    restaurant_id: string;
    restaurant_name: string;
    cuisine: string;
    lat: number;
    lng: number;
    price: number;
    spice_level: number;
    prep_minutes: number;
    veg_type: VegType;
    jain_friendly: boolean;
    allergens: Allergen[];
  }>(
    `SELECT d.id, d.name, d.restaurant_id, r.name AS restaurant_name, r.cuisine,
            r.lat, r.lng, d.price, d.spice_level, d.prep_minutes,
            d.veg_type, d.jain_friendly, d.allergens
     FROM dishes d
     JOIN restaurants r ON r.id = d.restaurant_id
     WHERE r.city = $1
       AND r.is_open = TRUE
       AND d.id <> $2
     ORDER BY
       CASE
         WHEN d.restaurant_id = $3 THEN 0
         WHEN r.cuisine = $4 THEN 1
         ELSE 2
       END,
       ABS(d.spice_level - $5),
       ABS(d.price - $6),
       d.rating DESC
     LIMIT 60`,
    [
      user.city,
      target.id,
      target.restaurant_id,
      target.cuisine,
      target.spice_level,
      target.price,
    ],
  );

  const safe: NonNullable<ApiErrorPayload['alternatives']> = [];
  for (const row of res.rows) {
    if (
      getDishConflicts(
        {
          id: row.id,
          name: row.name,
          restaurant_name: row.restaurant_name,
          veg_type: row.veg_type,
          jain_friendly: row.jain_friendly,
          allergens: row.allergens ?? [],
        },
        user.diet,
        user.allergens,
      ) !== null
    ) {
      continue;
    }

    safe.push({
      id: row.id,
      name: row.name,
      restaurant_id: row.restaurant_id,
      restaurant_name: row.restaurant_name,
      price: row.price,
      spice_level: row.spice_level,
      veg_type: row.veg_type,
      jain_friendly: row.jain_friendly,
      eta_minutes: calculateEtaMinutes(
        row.prep_minutes,
        row.lat,
        row.lng,
        userCoords.lat,
        userCoords.lng,
      ),
    });

    if (safe.length >= limit) break;
  }

  return safe;
}
