import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from '../config.ts';
import { getDb, type DbClient } from './client.ts';
import { runMigrations } from './schema.ts';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  // Raw description intentionally ignored — never seeded or exposed
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

/**
 * Idempotent seed from data/restaurants.json and data/dishes.json.
 * Preserves original IDs (R001–R120, D0001–D3000).
 * Safe to run repeatedly — never creates duplicates.
 */
export async function seedDatabase(
  db: DbClient,
): Promise<{ restaurants: number; dishes: number }> {
  await runMigrations(db);

  const restaurantsPath = path.join(config.dataDir, 'restaurants.json');
  const dishesPath = path.join(config.dataDir, 'dishes.json');

  const rawRestaurants = JSON.parse(
    fs.readFileSync(restaurantsPath, 'utf-8'),
  ) as RawRestaurant[];
  const rawDishes = JSON.parse(
    fs.readFileSync(dishesPath, 'utf-8'),
  ) as RawDish[];

  await db.withTransaction(async (tx) => {
    for (const r of rawRestaurants) {
      await tx.query(
        `INSERT INTO restaurants (id, name, city, cuisine, lat, lng, rating, open_hours, is_open, price_band)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           city = EXCLUDED.city,
           cuisine = EXCLUDED.cuisine,
           lat = EXCLUDED.lat,
           lng = EXCLUDED.lng,
           rating = EXCLUDED.rating,
           open_hours = EXCLUDED.open_hours,
           is_open = EXCLUDED.is_open,
           price_band = EXCLUDED.price_band`,
        [
          r.id,
          r.name,
          r.city,
          r.cuisine,
          r.lat,
          r.lng,
          r.rating,
          r.open_hours,
          r.is_open,
          r.price_band,
        ],
      );
    }

    // Batch insert dishes inside the same transaction for speed on remote Postgres & PGlite
    const BATCH_SIZE = 100;
    for (let i = 0; i < rawDishes.length; i += BATCH_SIZE) {
      const batch = rawDishes.slice(i, i + BATCH_SIZE);
      const values: unknown[] = [];
      const placeholders: string[] = [];

      batch.forEach((d, idx) => {
        const base = idx * 10;
        placeholders.push(
          `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10})`,
        );
        values.push(
          d.id,
          d.restaurant_id,
          d.name,
          d.veg_type,
          d.jain_friendly,
          d.spice_level,
          d.allergens ?? [],
          d.price,
          d.prep_minutes,
          d.rating,
        );
      });

      await tx.query(
        `INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
         VALUES ${placeholders.join(', ')}
         ON CONFLICT (id) DO UPDATE SET
           restaurant_id = EXCLUDED.restaurant_id,
           name = EXCLUDED.name,
           veg_type = EXCLUDED.veg_type,
           jain_friendly = EXCLUDED.jain_friendly,
           spice_level = EXCLUDED.spice_level,
           allergens = EXCLUDED.allergens,
           price = EXCLUDED.price,
           prep_minutes = EXCLUDED.prep_minutes,
           rating = EXCLUDED.rating`,
        values,
      );
    }
  });

  const restCountRes = await db.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM restaurants',
  );
  const dishCountRes = await db.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM dishes',
  );

  return {
    restaurants: Number(restCountRes.rows[0]?.count ?? 0),
    dishes: Number(dishCountRes.rows[0]?.count ?? 0),
  };
}

// Allow running directly via `npm run seed` (never trigger when bundled into server.js)
const entryArg = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectRun =
  Boolean(entryArg) &&
  entryArg === fileURLToPath(import.meta.url) &&
  /^seed\.(ts|js|mjs|cjs)$/.test(path.basename(entryArg));

if (isDirectRun) {
  const db = getDb();
  seedDatabase(db)
    .then(async (counts) => {
      console.log(
        `Seeded ${counts.restaurants} restaurants and ${counts.dishes} dishes (${db.kind}).`,
      );
      await db.close();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await db.close();
      process.exit(1);
    });
}
