import type {
  Allergen,
  CityName,
  CuisineType,
  Dish,
  Restaurant,
  VegType,
} from '../../shared/types';
import asianNoodlesImg from '../../data/assets/asian_noodles.jpg';
import bhelPuriImg from '../../data/assets/bhel_puri.jpg';
import biryaniImg from '../../data/assets/biryani.jpg';
import chineseWokImg from '../../data/assets/chinese_wok.jpg';
import chocolateBrownieImg from '../../data/assets/chocolate_brownie.jpg';
import coastalSeafoodImg from '../../data/assets/coastal_seafood.jpg';
import dabeliImg from '../../data/assets/dabeli.jpg';
import healthyBowlImg from '../../data/assets/healthy_bowl.jpg';
import idliVadaImg from '../../data/assets/idli_vada.jpg';
import indianSweetsImg from '../../data/assets/indian_sweets.jpg';
import kathiRollImg from '../../data/assets/kathi_roll.jpg';
import masalaDosaImg from '../../data/assets/masala_dosa.jpg';
import northIndianCurryImg from '../../data/assets/north_indian_curry.jpg';
import paniPuriImg from '../../data/assets/pani_puri.jpg';
import pavBhajiImg from '../../data/assets/pav_bhaji.jpg';
import rasmalaiImg from '../../data/assets/rasmalai.jpg';
import vadaPavImg from '../../data/assets/vada_pav.jpg';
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
  'South Indian': masalaDosaImg,
  Biryani: biryaniImg,
  'North Indian': northIndianCurryImg,
  'Street Food': pavBhajiImg,
  Chinese: chineseWokImg,
  Healthy: healthyBowlImg,
  Seafood: coastalSeafoodImg,
  Desserts: indianSweetsImg,
};

function pickDishImage(cuisine: CuisineType, dishName: string): string {
  const lower = dishName.toLowerCase();

  // Biryani
  if (lower.includes('biryani')) {
    return biryaniImg;
  }

  // Street Food — exact per-dish photos
  if (lower.includes('pani puri')) {
    return paniPuriImg;
  }
  if (lower.includes('vada pav')) {
    return vadaPavImg;
  }
  if (lower.includes('bhel puri')) {
    return bhelPuriImg;
  }
  if (lower.includes('kathi roll')) {
    return kathiRollImg;
  }
  if (lower.includes('dabeli')) {
    return dabeliImg;
  }
  if (lower.includes('pav bhaji')) {
    return pavBhajiImg;
  }

  // Desserts — exact per-dish photos
  if (lower.includes('rasmalai')) {
    return rasmalaiImg;
  }
  if (lower.includes('brownie') || lower.includes('chocolate')) {
    return chocolateBrownieImg;
  }
  if (
    lower.includes('gulab jamun') ||
    lower.includes('custard') ||
    lower.includes('chikki')
  ) {
    return indianSweetsImg;
  }

  // South Indian items
  if (lower.includes('dosa')) {
    return masalaDosaImg;
  }
  if (
    lower.includes('idli') ||
    lower.includes('vada') ||
    lower.includes('upma') ||
    lower.includes('lemon rice')
  ) {
    return idliVadaImg;
  }
  if (lower.includes('chettinad')) {
    return northIndianCurryImg;
  }

  // Chinese items
  if (lower.includes('noodle')) {
    return asianNoodlesImg;
  }
  if (
    lower.includes('manchurian') ||
    lower.includes('kung pao') ||
    lower.includes('chilli paneer') ||
    lower.includes('fried rice') ||
    lower.includes('schezwan')
  ) {
    return chineseWokImg;
  }

  // Healthy items
  if (
    lower.includes('salad') ||
    lower.includes('sprouts') ||
    lower.includes('quinoa') ||
    lower.includes('khichdi') ||
    lower.includes('grilled chicken bowl')
  ) {
    return healthyBowlImg;
  }

  // Coastal & Seafood items
  if (lower.includes('veg thali')) {
    return northIndianCurryImg;
  }
  if (
    lower.includes('fish fry') ||
    lower.includes('crab') ||
    lower.includes('prawn')
  ) {
    return coastalSeafoodImg;
  }

  // North Indian items
  if (
    lower.includes('paneer') ||
    lower.includes('dal') ||
    lower.includes('chole') ||
    lower.includes('paratha') ||
    lower.includes('rogan josh') ||
    lower.includes('butter chicken') ||
    lower.includes('jeera rice')
  ) {
    return northIndianCurryImg;
  }

  return CUISINE_IMAGE_MAP[cuisine] ?? northIndianCurryImg;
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
