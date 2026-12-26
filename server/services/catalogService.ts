import type {
  Allergen,
  CityName,
  CuisineType,
  DietType,
  Dish,
  Restaurant,
  VegType,
} from '../../shared/types.ts';
import type { DbExecutor } from '../db/client.ts';
import { ServiceError } from './errors.ts';
import { calculateEtaMinutes, resolveUserCoords } from './geo.ts';
import { getDishConflicts, isDietCompatible } from './guardrails.ts';

interface JoinedDishRow {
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
  restaurant_name: string;
  restaurant_city: CityName;
  cuisine: CuisineType;
  restaurant_is_open: boolean;
  open_hours: string;
  lat: number;
  lng: number;
}

interface RestaurantRow {
  id: string;
  name: string;
  city: CityName;
  cuisine: CuisineType;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: 1 | 2 | 3 | 4;
}

function hydrateDish(
  row: JoinedDishRow,
  userLat: number,
  userLng: number,
): Dish {
  return {
    id: row.id,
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
    etaMinutes: calculateEtaMinutes(
      row.prep_minutes,
      row.lat,
      row.lng,
      userLat,
      userLng,
    ),
    // Image URLs are attached client-side from data/assets/ so server never imports .jpg files
    imageUrl: '',
  };
}

export async function listRestaurants(
  db: DbExecutor,
  user: {
    city: CityName;
    lat: number | null;
    lng: number | null;
    diet: DietType;
    allergens: Allergen[];
  },
  params?: {
    query?: string;
    cuisine?: CuisineType;
    cuisines?: CuisineType[];
    openOnly?: boolean;
    vegOnly?: boolean;
    minRating?: number;
    maxPrice?: number;
    maxEtaMinutes?: number;
    minSpice?: number;
    maxSpice?: number;
    excludeAllergens?: Allergen[];
    limit?: number;
    includeDishes?: boolean;
  },
): Promise<
  (Restaurant & {
    etaMinutes: number;
    matchingDishes?: Dish[];
  })[]
> {
  const coords = await resolveUserCoords(db, user);
  const restRes = await db.query<RestaurantRow>(
    `SELECT id, name, city, cuisine, lat, lng, rating, open_hours, is_open, price_band
     FROM restaurants
     WHERE city = $1
     ORDER BY is_open DESC, rating DESC, name ASC`,
    [user.city],
  );

  const query = params?.query?.trim().toLowerCase() ?? '';
  const cuisinesFilter =
    params?.cuisines && params.cuisines.length > 0
      ? params.cuisines
      : params?.cuisine
        ? [params.cuisine]
        : [];
  const excludedAllergens = Array.from(
    new Set([...user.allergens, ...(params?.excludeAllergens ?? [])]),
  );

  // Pull dishes once for ETA, dish-name matching, and safe dish previews
  const dishRes = await db.query<JoinedDishRow>(
    `SELECT d.id, d.restaurant_id, d.name, d.veg_type, d.jain_friendly,
            d.spice_level, d.allergens, d.price, d.prep_minutes, d.rating,
            r.name AS restaurant_name, r.city AS restaurant_city, r.cuisine,
            r.is_open AS restaurant_is_open, r.open_hours, r.lat, r.lng
     FROM dishes d
     JOIN restaurants r ON r.id = d.restaurant_id
     WHERE r.city = $1
     ORDER BY d.rating DESC, d.price ASC`,
    [user.city],
  );

  const dishesByRestaurant = new Map<string, Dish[]>();
  for (const row of dishRes.rows) {
    const safe =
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
        excludedAllergens,
      ) === null;
    if (!safe) continue;
    if (params?.vegOnly && row.veg_type !== 'veg') continue;
    if (typeof params?.maxPrice === 'number' && row.price > params.maxPrice) continue;
    if (typeof params?.minSpice === 'number' && row.spice_level < params.minSpice) continue;
    if (typeof params?.maxSpice === 'number' && row.spice_level > params.maxSpice) continue;

    const dish = hydrateDish(row, coords.lat, coords.lng);
    if (
      typeof params?.maxEtaMinutes === 'number' &&
      dish.etaMinutes > params.maxEtaMinutes
    ) {
      continue;
    }

    const list = dishesByRestaurant.get(row.restaurant_id) ?? [];
    list.push(dish);
    dishesByRestaurant.set(row.restaurant_id, list);
  }

  const results: (Restaurant & { etaMinutes: number; matchingDishes?: Dish[] })[] = [];

  for (const r of restRes.rows) {
    if (cuisinesFilter.length > 0 && !cuisinesFilter.includes(r.cuisine)) continue;
    if (params?.openOnly && !r.is_open) continue;
    if (typeof params?.minRating === 'number' && r.rating < params.minRating) continue;

    const restDishes = dishesByRestaurant.get(r.id) ?? [];
    const restEta = calculateEtaMinutes(15, r.lat, r.lng, coords.lat, coords.lng);

    let matchedDishes = restDishes;
    if (query) {
      const restMatches =
        r.name.toLowerCase().includes(query) ||
        r.cuisine.toLowerCase().includes(query) ||
        r.id.toLowerCase() === query;
      if (!restMatches) {
        matchedDishes = restDishes.filter(
          (d) =>
            d.name.toLowerCase().includes(query) ||
            d.id.toLowerCase() === query,
        );
        if (matchedDishes.length === 0) continue;
      }
    } else if (
      params?.vegOnly ||
      typeof params?.maxPrice === 'number' ||
      typeof params?.maxEtaMinutes === 'number' ||
      typeof params?.minSpice === 'number' ||
      typeof params?.maxSpice === 'number'
    ) {
      if (matchedDishes.length === 0) continue;
    }

    const entry: Restaurant & { etaMinutes: number; matchingDishes?: Dish[] } = {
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
      etaMinutes:
        matchedDishes.length > 0
          ? Math.min(...matchedDishes.map((d) => d.etaMinutes))
          : restEta,
    };

    if (params?.includeDishes) {
      entry.matchingDishes = matchedDishes.slice(0, 3);
    }

    results.push(entry);
  }

  if (typeof params?.limit === 'number' && params.limit > 0) {
    return results.slice(0, params.limit);
  }
  return results;
}

export async function getRestaurantMenu(
  db: DbExecutor,
  user: {
    city: CityName;
    lat: number | null;
    lng: number | null;
    diet: DietType;
    allergens: Allergen[];
  },
  restaurantId: string,
  params?: {
    maxPrice?: number;
    minSpice?: number;
    maxSpice?: number;
  },
): Promise<{
  restaurant: Restaurant & { etaMinutes: number };
  dishes: Dish[];
  hiddenCount: number;
}> {
  const coords = await resolveUserCoords(db, user);
  const restRes = await db.query<RestaurantRow>(
    `SELECT id, name, city, cuisine, lat, lng, rating, open_hours, is_open, price_band
     FROM restaurants
     WHERE id = $1`,
    [restaurantId],
  );
  const rest = restRes.rows[0];
  if (!rest) {
    throw new ServiceError(404, 'NOT_FOUND', `Restaurant ${restaurantId} not found.`);
  }
  if (rest.city !== user.city) {
    throw new ServiceError(
      400,
      'WRONG_CITY',
      `${rest.name} is in ${rest.city}, not in your city (${user.city}).`,
    );
  }

  const dishRes = await db.query<JoinedDishRow>(
    `SELECT d.id, d.restaurant_id, d.name, d.veg_type, d.jain_friendly,
            d.spice_level, d.allergens, d.price, d.prep_minutes, d.rating,
            r.name AS restaurant_name, r.city AS restaurant_city, r.cuisine,
            r.is_open AS restaurant_is_open, r.open_hours, r.lat, r.lng
     FROM dishes d
     JOIN restaurants r ON r.id = d.restaurant_id
     WHERE d.restaurant_id = $1
     ORDER BY d.rating DESC, d.price ASC`,
    [restaurantId],
  );

  const safeDishes: Dish[] = [];
  let hiddenCount = 0;

  for (const row of dishRes.rows) {
    const conflict = getDishConflicts(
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
    );
    if (conflict) {
      hiddenCount++;
      continue;
    }
    if (typeof params?.maxPrice === 'number' && row.price > params.maxPrice) continue;
    if (typeof params?.minSpice === 'number' && row.spice_level < params.minSpice) continue;
    if (typeof params?.maxSpice === 'number' && row.spice_level > params.maxSpice) continue;

    safeDishes.push(hydrateDish(row, coords.lat, coords.lng));
  }

  const etaMinutes =
    safeDishes.length > 0
      ? Math.min(...safeDishes.map((d) => d.etaMinutes))
      : calculateEtaMinutes(15, rest.lat, rest.lng, coords.lat, coords.lng);

  return {
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
      cuisine: rest.cuisine,
      lat: rest.lat,
      lng: rest.lng,
      rating: rest.rating,
      open_hours: rest.open_hours,
      is_open: rest.is_open,
      price_band: rest.price_band,
      etaMinutes,
    },
    dishes: safeDishes,
    hiddenCount,
  };
}

export async function searchDishes(
  db: DbExecutor,
  user: {
    city: CityName;
    lat: number | null;
    lng: number | null;
    diet: DietType;
    allergens: Allergen[];
  },
  params: {
    query?: string;
    cuisines?: CuisineType[];
    restaurantIds?: string[];
    dishIds?: string[];
    minPrice?: number;
    maxPrice?: number;
    minRating?: number;
    maxDeliveryTime?: number;
    vegOnly?: boolean;
    openOnly?: boolean;
    minSpice?: number;
    maxSpice?: number;
    excludeAllergens?: Allergen[];
    sortBy?: 'rating_desc' | 'price_asc' | 'price_desc' | 'eta_asc';
    limit?: number;
    offset?: number;
  },
): Promise<{
  dishes: Dish[];
  totalSafeCount: number;
  totalMatchingCount: number;
  hiddenBySafetyCount: number;
}> {
  const coords = await resolveUserCoords(db, user);
  const dishIds =
    params.dishIds && params.dishIds.length > 0
      ? Array.from(new Set(params.dishIds)).slice(0, 100)
      : null;

  const dishRes = dishIds
    ? await db.query<JoinedDishRow>(
        `SELECT d.id, d.restaurant_id, d.name, d.veg_type, d.jain_friendly,
                d.spice_level, d.allergens, d.price, d.prep_minutes, d.rating,
                r.name AS restaurant_name, r.city AS restaurant_city, r.cuisine,
                r.is_open AS restaurant_is_open, r.open_hours, r.lat, r.lng
         FROM dishes d
         JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.city = $1 AND d.id = ANY($2::text[])`,
        [user.city, dishIds],
      )
    : await db.query<JoinedDishRow>(
        `SELECT d.id, d.restaurant_id, d.name, d.veg_type, d.jain_friendly,
                d.spice_level, d.allergens, d.price, d.prep_minutes, d.rating,
                r.name AS restaurant_name, r.city AS restaurant_city, r.cuisine,
                r.is_open AS restaurant_is_open, r.open_hours, r.lat, r.lng
         FROM dishes d
         JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.city = $1`,
        [user.city],
      );

  const excludedAllergens = Array.from(
    new Set([...user.allergens, ...(params.excludeAllergens ?? [])]),
  );

  let hiddenBySafetyCount = 0;
  const safePool: Dish[] = [];

  for (const row of dishRes.rows) {
    const safeDiet = isDietCompatible(
      row.veg_type,
      row.jain_friendly,
      user.diet,
    );
    const hasAllergen = (row.allergens ?? []).some((a) =>
      excludedAllergens.includes(a),
    );
    if (!safeDiet || hasAllergen) {
      hiddenBySafetyCount++;
      continue;
    }
    safePool.push(hydrateDish(row, coords.lat, coords.lng));
  }

  const query = params.query?.trim().toLowerCase() ?? '';
  let filtered = safePool;

  if (query) {
    filtered = filtered.filter(
      (d) =>
        d.name.toLowerCase().includes(query) ||
        d.restaurantName.toLowerCase().includes(query) ||
        d.cuisine.toLowerCase().includes(query) ||
        d.id.toLowerCase() === query ||
        d.restaurant_id.toLowerCase() === query,
    );
  }

  if (params.cuisines && params.cuisines.length > 0) {
    const allowed = new Set(params.cuisines);
    filtered = filtered.filter((d) => allowed.has(d.cuisine));
  }

  if (params.restaurantIds && params.restaurantIds.length > 0) {
    const allowed = new Set(params.restaurantIds);
    filtered = filtered.filter((d) => allowed.has(d.restaurant_id));
  }

  if (params.vegOnly) {
    filtered = filtered.filter((d) => d.veg_type === 'veg');
  }

  if (params.openOnly) {
    filtered = filtered.filter((d) => d.restaurantIsOpen);
  }

  if (typeof params.minPrice === 'number') {
    filtered = filtered.filter((d) => d.price >= params.minPrice!);
  }

  if (typeof params.maxPrice === 'number') {
    filtered = filtered.filter((d) => d.price <= params.maxPrice!);
  }

  if (typeof params.minRating === 'number' && params.minRating > 0) {
    filtered = filtered.filter((d) => d.rating >= params.minRating!);
  }

  if (typeof params.maxDeliveryTime === 'number') {
    filtered = filtered.filter((d) => d.etaMinutes <= params.maxDeliveryTime!);
  }

  if (typeof params.minSpice === 'number') {
    filtered = filtered.filter((d) => d.spice_level >= params.minSpice!);
  }

  if (typeof params.maxSpice === 'number') {
    filtered = filtered.filter((d) => d.spice_level <= params.maxSpice!);
  }

  filtered.sort((a, b) => {
    if (a.restaurantIsOpen !== b.restaurantIsOpen) {
      return a.restaurantIsOpen ? -1 : 1;
    }
    switch (params.sortBy) {
      case 'price_asc':
        return a.price - b.price;
      case 'price_desc':
        return b.price - a.price;
      case 'eta_asc':
        return a.etaMinutes - b.etaMinutes;
      case 'rating_desc':
      default:
        return b.rating - a.rating || a.price - b.price;
    }
  });

  const offset = Math.max(0, params.offset ?? 0);
  const limit = Math.max(1, Math.min(200, params.limit ?? 24));

  return {
    dishes: filtered.slice(offset, offset + limit),
    totalSafeCount: safePool.length,
    totalMatchingCount: filtered.length,
    hiddenBySafetyCount,
  };
}
