import { Router } from 'express';
import {
  ALLERGEN_OPTIONS,
  CUISINES,
  type Allergen,
  type CuisineType,
} from '../../shared/types.ts';
import type { DbClient } from '../db/client.ts';
import {
  createRequireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import {
  getRestaurantMenu,
  listRestaurants,
  searchDishes,
} from '../services/catalogService.ts';

const validCuisines = new Set<string>(CUISINES);
const validAllergens = new Set<string>(ALLERGEN_OPTIONS.map((a) => a.value));

function parseCsvList(raw: unknown): string[] {
  if (typeof raw === 'string') {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (Array.isArray(raw)) {
    return raw
      .flatMap((item) => (typeof item === 'string' ? item.split(',') : []))
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function parseOptionalNumber(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const num = Number(raw);
  return Number.isFinite(num) ? num : undefined;
}

function parseBoolean(raw: unknown): boolean {
  return raw === 'true' || raw === '1' || raw === true;
}

export function createCatalogRouter(db: DbClient): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);

  router.get(
    '/api/restaurants',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userRow = req.auth!.userRow;
        const cuisines = parseCsvList(req.query.cuisines ?? req.query.cuisine).filter(
          (c): c is CuisineType => validCuisines.has(c),
        );
        const excludeAllergens = parseCsvList(
          req.query.exclude_allergens,
        ).filter((a): a is Allergen => validAllergens.has(a));

        const restaurants = await listRestaurants(
          db,
          {
            city: userRow.city,
            lat: userRow.lat,
            lng: userRow.lng,
            diet: userRow.diet,
            allergens: userRow.allergens ?? [],
          },
          {
            query:
              typeof req.query.query === 'string' ? req.query.query : undefined,
            cuisines,
            openOnly: parseBoolean(req.query.open_only),
            vegOnly: parseBoolean(req.query.veg_only),
            minRating: parseOptionalNumber(req.query.min_rating),
            maxPrice: parseOptionalNumber(req.query.max_price),
            maxEtaMinutes: parseOptionalNumber(req.query.max_eta_minutes),
            minSpice: parseOptionalNumber(req.query.min_spice),
            maxSpice: parseOptionalNumber(req.query.max_spice),
            excludeAllergens,
            limit: parseOptionalNumber(req.query.limit),
            includeDishes: parseBoolean(req.query.include_dishes),
          },
        );
        res.json({ restaurants });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/api/restaurants/:id/menu',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userRow = req.auth!.userRow;
        const result = await getRestaurantMenu(
          db,
          {
            city: userRow.city,
            lat: userRow.lat,
            lng: userRow.lng,
            diet: userRow.diet,
            allergens: userRow.allergens ?? [],
          },
          String(req.params.id),
          {
            maxPrice: parseOptionalNumber(req.query.max_price),
            minSpice: parseOptionalNumber(req.query.min_spice),
            maxSpice: parseOptionalNumber(req.query.max_spice),
          },
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/api/dishes',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userRow = req.auth!.userRow;
        const cuisines = parseCsvList(req.query.cuisines ?? req.query.cuisine).filter(
          (c): c is CuisineType => validCuisines.has(c),
        );
        const restaurantIds = parseCsvList(req.query.restaurant_ids);
        const dishIds = parseCsvList(req.query.ids);
        const excludeAllergens = parseCsvList(
          req.query.exclude_allergens,
        ).filter((a): a is Allergen => validAllergens.has(a));
        const sortByRaw =
          typeof req.query.sort_by === 'string' ? req.query.sort_by : undefined;
        const sortBy =
          sortByRaw === 'rating_desc' ||
          sortByRaw === 'price_asc' ||
          sortByRaw === 'price_desc' ||
          sortByRaw === 'eta_asc'
            ? sortByRaw
            : undefined;

        const result = await searchDishes(
          db,
          {
            city: userRow.city,
            lat: userRow.lat,
            lng: userRow.lng,
            diet: userRow.diet,
            allergens: userRow.allergens ?? [],
          },
          {
            query:
              typeof req.query.query === 'string' ? req.query.query : undefined,
            cuisines,
            restaurantIds,
            dishIds: dishIds.length > 0 ? dishIds : undefined,
            minPrice: parseOptionalNumber(req.query.min_price),
            maxPrice: parseOptionalNumber(req.query.max_price),
            minRating: parseOptionalNumber(req.query.min_rating),
            maxDeliveryTime: parseOptionalNumber(
              req.query.max_delivery_time ?? req.query.max_eta_minutes,
            ),
            vegOnly: parseBoolean(req.query.veg_only),
            openOnly: parseBoolean(req.query.open_only),
            minSpice: parseOptionalNumber(req.query.min_spice),
            maxSpice: parseOptionalNumber(req.query.max_spice),
            excludeAllergens,
            sortBy,
            limit: parseOptionalNumber(req.query.limit),
            offset: parseOptionalNumber(req.query.offset),
          },
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
