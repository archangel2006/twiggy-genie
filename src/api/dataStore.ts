import type {
  Allergen,
  CityName,
  CuisineType,
  Dish,
  Restaurant,
  VegType,
} from '../../shared/types';
import { estimateEtaMinutes } from './geo';

interface RawRestaurant {
  id: string;
  name: string;
  city: CityName;
  cuisine: CuisineType;
  /** Raw description may contain untrusted text / prompt injections — NEVER expose it. */
  description?: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: 1 | 2 | 3 | 4;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  price: number;
  prep_minutes: number;
  rating: number;
}

const CUISINE_IMAGE_MAP: Record<CuisineType, string> = {
  'South Indian': '/src/assets/images/dish_masala_dosa_1798186819662.jpg',
  Biryani: '/src/assets/images/dish_biryani_1798186820574.jpg',
  'North Indian': '/src/assets/images/dish_north_indian_1798186821377.jpg',
  'Street Food': '/src/assets/images/dish_masala_dosa_1798186819662.jpg',
  Chinese: '/src/assets/images/dish_asian_bowl_1798186819688.jpg',
  Healthy: '/src/assets/images/dish_asian_bowl_1798186819688.jpg',
  Seafood: '/src/assets/images/dish_biryani_1798186820574.jpg',
  Desserts: '/src/assets/images/dish_dessert_1798186821639.jpg',
};

function pickDishImage(cuisine: CuisineType, dishName: string): string {
  const lower = dishName.toLowerCase();
  if (lower.includes('biryani') || lower.includes('pulao') || lower.includes('rice')) {
    return '/src/assets/images/dish_biryani_1798186820574.jpg';
  }
  if (lower.includes('pizza') || lower.includes('pasta')) {
    return '/src/assets/images/dish_pizza_1798186821277.jpg';
  }
  if (
    lower.includes('cake') ||
    lower.includes('gulab') ||
    lower.includes('brownie') ||
    lower.includes('halwa') ||
    lower.includes('kheer') ||
    lower.includes('ice cream') ||
    lower.includes('jamun') ||
    lower.includes('coffee') ||
    lower.includes('tea') ||
    lower.includes('lassi') ||
    lower.includes('milk')
  ) {
    return '/src/assets/images/dish_dessert_1798186821639.jpg';
  }
  if (
    lower.includes('noodle') ||
    lower.includes('manchurian') ||
    lower.includes('momos') ||
    lower.includes('ramen') ||
    lower.includes('salad') ||
    lower.includes('bowl')
  ) {
    return '/src/assets/images/dish_asian_bowl_1798186819688.jpg';
  }
  if (
    lower.includes('dosa') ||
    lower.includes('idli') ||
    lower.includes('vada') ||
    lower.includes('upma') ||
    lower.includes('uttapam') ||
    lower.includes('chaat') ||
    lower.includes('samosa')
  ) {
    return '/src/assets/images/dish_masala_dosa_1798186819662.jpg';
  }
  if (
    lower.includes('paneer') ||
    lower.includes('dal') ||
    lower.includes('naan') ||
    lower.includes('roti') ||
    lower.includes('tikka') ||
    lower.includes('masala') ||
    lower.includes('curry') ||
    lower.includes('korma')
  ) {
    return '/src/assets/images/dish_north_indian_1798186821377.jpg';
  }
  return CUISINE_IMAGE_MAP[cuisine] ?? '/src/assets/images/dish_north_indian_1798186821377.jpg';
}

export interface SafeDatasetCache {
  /** Restaurants with `description` permanently stripped */
  restaurants: Restaurant[];
  restaurantById: Map<string, Restaurant>;
  rawDishes: RawDish[];
}

let cachePromise: Promise<SafeDatasetCache> | null = null;

/**
 * Lazily loads data/restaurants.json and data/dishes.json via Vite code-splitting.
 * Raw restaurant `description` fields are stripped immediately upon load so
 * untrusted data / prompt injections never enter app state or UI.
 */
export function loadDataset(): Promise<SafeDatasetCache> {
  if (cachePromise) return cachePromise;

  cachePromise = Promise.all([
    import('../../data/restaurants.json'),
    import('../../data/dishes.json'),
  ]).then(([restMod, dishMod]) => {
    const rawRestaurants = restMod.default as RawRestaurant[];
    const rawDishes = dishMod.default as RawDish[];

    const restaurants: Restaurant[] = rawRestaurants.map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      open_hours: r.open_hours,
      is_open: r.is_open,
      price_band: r.price_band,
      // Explicitly omit r.description — NEVER display or pass downstream
    }));

    const restaurantById = new Map<string, Restaurant>();
    for (const r of restaurants) {
      restaurantById.set(r.id, r);
    }

    return {
      restaurants,
      restaurantById,
      rawDishes,
    };
  });

  return cachePromise;
}

export function hydrateDish(
  raw: RawDish,
  restaurant: Restaurant,
  userLat?: number,
  userLng?: number,
): Dish {
  const etaMinutes =
    typeof userLat === 'number' && typeof userLng === 'number'
      ? estimateEtaMinutes(raw.prep_minutes, restaurant.lat, restaurant.lng, userLat, userLng)
      : raw.prep_minutes + 12;

  return {
    id: raw.id,
    restaurant_id: raw.restaurant_id,
    name: raw.name,
    veg_type: raw.veg_type,
    jain_friendly: raw.jain_friendly,
    spice_level: raw.spice_level,
    allergens: raw.allergens,
    price: raw.price,
    prep_minutes: raw.prep_minutes,
    rating: raw.rating,
    restaurantName: restaurant.name,
    restaurantCity: restaurant.city,
    cuisine: restaurant.cuisine,
    restaurantIsOpen: restaurant.is_open,
    openHours: restaurant.open_hours,
    etaMinutes,
    imageUrl: pickDishImage(restaurant.cuisine, raw.name),
  };
}

export const STORAGE_KEYS = {
  user: 'twiggy_genie_v2_user',
  cart: 'twiggy_genie_v2_cart',
  orders: 'twiggy_genie_v2_orders',
  chats: 'twiggy_genie_v2_chats',
} as const;

export function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStorage<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota issues
  }
}

export function removeStorage(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/** Tiny async pause so API calls behave like realistic network responses */
export function simulateLatency(ms = 40): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
