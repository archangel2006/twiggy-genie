import type {
  Allergen,
  CityName,
  CuisineType,
  DietType,
  Dish,
  DishSearchParams,
  DishSearchResponse,
  Restaurant,
} from '../../shared/types';
import { hydrateDish, loadDataset, simulateLatency } from './dataStore';
import { estimateEtaMinutes } from './geo';
import { isDishSafeForUser } from './guardrails';

/**
 * Shaped like future endpoints:
 * - GET /api/restaurants
 * - GET /api/restaurants/:id/menu
 * - GET /api/dishes
 *
 * Notice: raw restaurant `description` is NEVER returned from any function.
 */

export async function listRestaurants(params?: {
  city?: CityName;
  openOnly?: boolean;
  cuisines?: CuisineType[];
  userLat?: number;
  userLng?: number;
}): Promise<Restaurant[]> {
  await simulateLatency(25);
  const { restaurants } = await loadDataset();
  return restaurants
    .filter((r) => {
      if (params?.city && r.city !== params.city) return false;
      if (params?.openOnly && !r.is_open) return false;
      if (
        params?.cuisines &&
        params.cuisines.length > 0 &&
        !params.cuisines.includes(r.cuisine)
      ) {
        return false;
      }
      return true;
    })
    .map((r) => ({
      ...r,
      etaMinutes:
        typeof params?.userLat === 'number' && typeof params?.userLng === 'number'
          ? estimateEtaMinutes(18, r.lat, r.lng, params.userLat, params.userLng)
          : undefined,
    }));
}

export async function getRestaurantMenu(
  restaurantId: string,
  options?: {
    diet?: DietType;
    allergens?: Allergen[];
    userLat?: number;
    userLng?: number;
  },
): Promise<{ restaurant: Restaurant | null; dishes: Dish[] }> {
  await simulateLatency(30);
  const { restaurantById, rawDishes } = await loadDataset();
  const restaurant = restaurantById.get(restaurantId) ?? null;
  if (!restaurant) return { restaurant: null, dishes: [] };

  let dishes = rawDishes
    .filter((d) => d.restaurant_id === restaurantId)
    .map((d) => hydrateDish(d, restaurant, options?.userLat, options?.userLng));

  if (options?.diet) {
    dishes = dishes.filter((d) =>
      isDishSafeForUser(d, options.diet!, options.allergens ?? []),
    );
  }

  return { restaurant, dishes };
}

export async function searchDishes(
  params: DishSearchParams,
): Promise<DishSearchResponse> {
  await simulateLatency(35);
  const { restaurantById, rawDishes } = await loadDataset();

  // Scope strictly to the user's selected city
  const cityDishes: Dish[] = [];
  for (const raw of rawDishes) {
    const rest = restaurantById.get(raw.restaurant_id);
    if (!rest || rest.city !== params.city) continue;
    cityDishes.push(hydrateDish(raw, rest, params.userLat, params.userLng));
  }

  // Mandatory diet & allergen guardrail — unsafe dishes are never returned
  const safeDishes = cityDishes.filter((d) =>
    isDishSafeForUser(d, params.diet, params.allergens),
  );
  const hiddenBySafetyCount = cityDishes.length - safeDishes.length;

  const q = params.query?.trim().toLowerCase() ?? '';
  let matched = safeDishes.filter((d) => {
    if (
      params.cuisines &&
      params.cuisines.length > 0 &&
      !params.cuisines.includes(d.cuisine)
    ) {
      return false;
    }
    if (
      params.restaurantIds &&
      params.restaurantIds.length > 0 &&
      !params.restaurantIds.includes(d.restaurant_id)
    ) {
      return false;
    }
    if (params.vegOnly && d.veg_type !== 'veg') return false;
    if (params.openOnly && !d.restaurantIsOpen) return false;
    if (typeof params.minPrice === 'number' && d.price < params.minPrice) {
      return false;
    }
    if (typeof params.maxPrice === 'number' && d.price > params.maxPrice) {
      return false;
    }
    if (typeof params.minRating === 'number' && d.rating < params.minRating) {
      return false;
    }
    if (
      typeof params.maxDeliveryTime === 'number' &&
      d.etaMinutes > params.maxDeliveryTime
    ) {
      return false;
    }
    if (typeof params.minSpice === 'number' && d.spice_level < params.minSpice) {
      return false;
    }
    if (q) {
      const hay = `${d.name} ${d.cuisine} ${d.restaurantName} ${d.restaurantCity}`.toLowerCase();
      return hay.includes(q);
    }
    return true;
  });

  switch (params.sortBy) {
    case 'price_asc':
      matched = [...matched].sort((a, b) => a.price - b.price);
      break;
    case 'price_desc':
      matched = [...matched].sort((a, b) => b.price - a.price);
      break;
    case 'eta_asc':
      matched = [...matched].sort((a, b) => a.etaMinutes - b.etaMinutes);
      break;
    case 'rating_desc':
    default:
      matched = [...matched].sort((a, b) => {
        if (a.restaurantIsOpen !== b.restaurantIsOpen) {
          return a.restaurantIsOpen ? -1 : 1;
        }
        return b.rating - a.rating;
      });
      break;
  }

  const offset = params.offset ?? 0;
  const limit = params.limit ?? matched.length;
  return {
    dishes: matched.slice(offset, offset + limit),
    totalSafeCount: safeDishes.length,
    totalMatchingCount: matched.length,
    hiddenBySafetyCount,
  };
}

export async function getDishById(
  dishId: string,
  userLat?: number,
  userLng?: number,
): Promise<Dish | null> {
  const { restaurantById, rawDishes } = await loadDataset();
  const raw = rawDishes.find((d) => d.id === dishId);
  if (!raw) return null;
  const rest = restaurantById.get(raw.restaurant_id);
  if (!rest) return null;
  return hydrateDish(raw, rest, userLat, userLng);
}
