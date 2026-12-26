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
import { attachDishImage } from './dishImages';
import { apiRequest } from './httpClient';

export async function listRestaurants(params?: {
  city?: CityName;
  query?: string;
  cuisines?: CuisineType[];
  openOnly?: boolean;
  vegOnly?: boolean;
  minRating?: number;
  maxPrice?: number;
  maxEtaMinutes?: number;
  userLat?: number;
  userLng?: number;
  diet?: DietType;
  allergens?: Allergen[];
  limit?: number;
}): Promise<Restaurant[]> {
  const qs = new URLSearchParams();
  if (params?.query) qs.set('query', params.query);
  if (params?.cuisines && params.cuisines.length > 0) {
    qs.set('cuisines', params.cuisines.join(','));
  }
  if (params?.openOnly) qs.set('open_only', 'true');
  if (params?.vegOnly) qs.set('veg_only', 'true');
  if (typeof params?.minRating === 'number' && params.minRating > 0) {
    qs.set('min_rating', String(params.minRating));
  }
  if (typeof params?.maxPrice === 'number') {
    qs.set('max_price', String(params.maxPrice));
  }
  if (typeof params?.maxEtaMinutes === 'number') {
    qs.set('max_eta_minutes', String(params.maxEtaMinutes));
  }
  if (typeof params?.limit === 'number') {
    qs.set('limit', String(params.limit));
  }

  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiRequest<{ restaurants: Restaurant[] }>(
    `/api/restaurants${suffix}`,
  );
  return res.restaurants;
}

export async function getRestaurantMenu(
  restaurantId: string,
  params?: { maxPrice?: number; minSpice?: number; maxSpice?: number },
): Promise<{
  restaurant: Restaurant | null;
  dishes: Dish[];
  hiddenCount: number;
}> {
  const qs = new URLSearchParams();
  if (typeof params?.maxPrice === 'number') qs.set('max_price', String(params.maxPrice));
  if (typeof params?.minSpice === 'number') qs.set('min_spice', String(params.minSpice));
  if (typeof params?.maxSpice === 'number') qs.set('max_spice', String(params.maxSpice));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  const res = await apiRequest<{
    restaurant: Restaurant;
    dishes: Dish[];
    hiddenCount: number;
  }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu${suffix}`);

  return {
    restaurant: res.restaurant,
    dishes: res.dishes.map(attachDishImage),
    hiddenCount: res.hiddenCount,
  };
}

export async function searchDishes(
  params: DishSearchParams,
): Promise<DishSearchResponse> {
  const qs = new URLSearchParams();
  if (params.query) qs.set('query', params.query);
  if (params.cuisines && params.cuisines.length > 0) {
    qs.set('cuisines', params.cuisines.join(','));
  }
  if (params.restaurantIds && params.restaurantIds.length > 0) {
    qs.set('restaurant_ids', params.restaurantIds.join(','));
  }
  if (typeof params.minPrice === 'number') qs.set('min_price', String(params.minPrice));
  if (typeof params.maxPrice === 'number') qs.set('max_price', String(params.maxPrice));
  if (typeof params.minRating === 'number' && params.minRating > 0) {
    qs.set('min_rating', String(params.minRating));
  }
  if (typeof params.maxDeliveryTime === 'number') {
    qs.set('max_delivery_time', String(params.maxDeliveryTime));
  }
  if (params.vegOnly) qs.set('veg_only', 'true');
  if (params.openOnly) qs.set('open_only', 'true');
  if (params.sortBy) qs.set('sort_by', params.sortBy);
  if (typeof params.minSpice === 'number') qs.set('min_spice', String(params.minSpice));
  if (typeof params.limit === 'number') qs.set('limit', String(params.limit));
  if (typeof params.offset === 'number') qs.set('offset', String(params.offset));

  const res = await apiRequest<DishSearchResponse>(`/api/dishes?${qs.toString()}`);
  return {
    ...res,
    dishes: res.dishes.map(attachDishImage),
  };
}

export async function getDishesByIds(dishIds: string[]): Promise<Dish[]> {
  const unique = Array.from(new Set(dishIds.filter(Boolean))).slice(0, 100);
  if (unique.length === 0) return [];
  try {
    const qs = new URLSearchParams({
      ids: unique.join(','),
      limit: String(unique.length),
    });
    const res = await apiRequest<DishSearchResponse>(
      `/api/dishes?${qs.toString()}`,
    );
    return res.dishes.map(attachDishImage);
  } catch {
    return [];
  }
}

export async function getDishById(
  dishId: string,
  _lat?: number,
  _lng?: number,
): Promise<Dish | null> {
  const dishes = await getDishesByIds([dishId]);
  return dishes.find((d) => d.id === dishId) ?? null;
}
