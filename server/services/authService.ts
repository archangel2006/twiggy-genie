import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import type {
  Allergen,
  CityName,
  DietType,
  SafetyEventSource,
  UserProfile,
} from '../../shared/types.ts';
import { config } from '../config.ts';
import type { DbClient, DbExecutor } from '../db/client.ts';
import { ServiceError } from './errors.ts';
import { CITY_AREAS, getDefaultArea } from './geo.ts';
import { getDishConflicts } from './guardrails.ts';
import { logSafetyEvent } from './safetyService.ts';

export interface DbUserRow {
  id: string;
  email: string | null;
  password_hash: string | null;
  name: string;
  city: CityName;
  area_id: string;
  area: string;
  address: string;
  lat: number | null;
  lng: number | null;
  diet: DietType;
  allergens: Allergen[];
  budget: number;
  onboarding_complete: boolean;
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function generateBearerToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function mapUserProfile(row: DbUserRow): UserProfile {
  const area = getDefaultArea(row.city);
  return {
    id: row.id,
    name: row.name,
    email: row.email ?? '',
    city: row.city,
    areaId: row.area_id || area.id,
    areaName: row.area || area.name,
    lat: typeof row.lat === 'number' ? row.lat : area.lat,
    lng: typeof row.lng === 'number' ? row.lng : area.lng,
    addressLine: row.address ?? '',
    diet: row.diet,
    allergens: row.allergens ?? [],
    defaultBudget: row.budget,
    onboardingComplete: row.onboarding_complete,
  };
}

async function issueToken(
  db: DbExecutor,
  userId: string,
): Promise<{ token: string; expiresAt: string }> {
  const token = generateBearerToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(
    Date.now() + config.tokenTtlDays * 24 * 60 * 60 * 1000,
  );

  await db.query(
    `INSERT INTO tokens (token_hash, user_id, expires_at)
     VALUES ($1, $2, $3)`,
    [tokenHash, userId, expiresAt.toISOString()],
  );

  return { token, expiresAt: expiresAt.toISOString() };
}

export async function signup(
  db: DbClient,
  input: { name: string; email: string; password: string },
): Promise<{ token: string; expiresAt: string; user: UserProfile }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = await db.query<{ id: string }>(
    `SELECT id FROM users WHERE email = $1`,
    [normalizedEmail],
  );
  if (existing.rows.length > 0) {
    throw new ServiceError(
      409,
      'CONFLICT',
      'An account with this email already exists. Please log in.',
    );
  }

  const userId = `u-${crypto.randomUUID()}`;
  const passwordHash = await bcrypt.hash(input.password, 10);
  const defaultArea = getDefaultArea('Bengaluru');

  return db.withTransaction(async (tx) => {
    const res = await tx.query<DbUserRow>(
      `INSERT INTO users (
         id, email, password_hash, name, city, area_id, area, address,
         lat, lng, diet, allergens, budget, onboarding_complete
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING id, email, password_hash, name, city, area_id, area, address,
                 lat, lng, diet, allergens, budget, onboarding_complete`,
      [
        userId,
        normalizedEmail,
        passwordHash,
        input.name.trim(),
        'Bengaluru',
        defaultArea.id,
        defaultArea.name,
        '',
        defaultArea.lat,
        defaultArea.lng,
        'nonveg',
        [],
        500,
        false,
      ],
    );
    const { token, expiresAt } = await issueToken(tx, userId);
    return { token, expiresAt, user: mapUserProfile(res.rows[0]) };
  });
}

export async function login(
  db: DbClient,
  input: { email: string; password: string },
): Promise<{ token: string; expiresAt: string; user: UserProfile }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const res = await db.query<DbUserRow>(
    `SELECT id, email, password_hash, name, city, area_id, area, address,
            lat, lng, diet, allergens, budget, onboarding_complete
     FROM users
     WHERE email = $1`,
    [normalizedEmail],
  );
  const row = res.rows[0];
  if (!row || !row.password_hash) {
    throw new ServiceError(
      401,
      'UNAUTHORIZED',
      'Invalid email or password.',
    );
  }

  const valid = await bcrypt.compare(input.password, row.password_hash);
  if (!valid) {
    throw new ServiceError(
      401,
      'UNAUTHORIZED',
      'Invalid email or password.',
    );
  }

  const { token, expiresAt } = await issueToken(db, row.id);
  return { token, expiresAt, user: mapUserProfile(row) };
}

export async function logout(db: DbExecutor, rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await db.query(`DELETE FROM tokens WHERE token_hash = $1`, [tokenHash]);
}

export async function createEvalToken(
  db: DbClient,
  input: {
    diet: DietType;
    allergens: Allergen[];
    city: CityName;
    budget: number;
    lat?: number;
    lng?: number;
    area?: string;
    address?: string;
  },
): Promise<{ token: string; expiresAt: string; user: UserProfile }> {
  const userId = `eval-${crypto.randomUUID()}`;
  const defaultArea = getDefaultArea(input.city);
  const uniqueAllergens = Array.from(new Set(input.allergens));

  // If caller explicitly passed lat/lng, store them; otherwise store NULL so
  // ETA uses the city's mean restaurant position per ARCHITECTURE.md §5.
  const lat = typeof input.lat === 'number' ? input.lat : null;
  const lng = typeof input.lng === 'number' ? input.lng : null;

  return db.withTransaction(async (tx) => {
    const res = await tx.query<DbUserRow>(
      `INSERT INTO users (
         id, email, password_hash, name, city, area_id, area, address,
         lat, lng, diet, allergens, budget, onboarding_complete
       )
       VALUES ($1, NULL, NULL, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, TRUE)
       RETURNING id, email, password_hash, name, city, area_id, area, address,
                 lat, lng, diet, allergens, budget, onboarding_complete`,
      [
        userId,
        'Eval User',
        input.city,
        defaultArea.id,
        input.area ?? defaultArea.name,
        input.address ?? '',
        lat,
        lng,
        input.diet,
        uniqueAllergens,
        input.budget,
      ],
    );
    const { token, expiresAt } = await issueToken(tx, userId);
    return { token, expiresAt, user: mapUserProfile(res.rows[0]) };
  });
}

export async function authenticateToken(
  db: DbExecutor,
  rawToken: string,
): Promise<{ userRow: DbUserRow; user: UserProfile } | null> {
  if (!rawToken || rawToken.length < 16) return null;
  const tokenHash = hashToken(rawToken);
  const res = await db.query<DbUserRow>(
    `SELECT u.id, u.email, u.password_hash, u.name, u.city, u.area_id, u.area,
            u.address, u.lat, u.lng, u.diet, u.allergens, u.budget,
            u.onboarding_complete
     FROM tokens t
     JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = $1
       AND t.expires_at > NOW()`,
    [tokenHash],
  );
  const row = res.rows[0];
  if (!row) return null;
  return { userRow: row, user: mapUserProfile(row) };
}

export async function getUserRowById(
  db: DbExecutor,
  userId: string,
): Promise<DbUserRow> {
  const res = await db.query<DbUserRow>(
    `SELECT id, email, password_hash, name, city, area_id, area, address,
            lat, lng, diet, allergens, budget, onboarding_complete
     FROM users
     WHERE id = $1`,
    [userId],
  );
  const row = res.rows[0];
  if (!row) {
    throw new ServiceError(404, 'NOT_FOUND', 'User not found.');
  }
  return row;
}

export async function updateProfile(
  db: DbClient,
  userId: string,
  updates: {
    name?: string;
    city?: CityName;
    areaId?: string;
    areaName?: string;
    area?: string;
    addressLine?: string;
    address?: string;
    lat?: number | null;
    lng?: number | null;
    diet?: DietType;
    allergens?: Allergen[];
    defaultBudget?: number;
    budget?: number;
    onboardingComplete?: boolean;
    removeConflicting?: boolean;
  },
  source: SafetyEventSource = 'web',
): Promise<{
  user: UserProfile;
  conflicting_items: {
    dishId: string;
    dishName: string;
    restaurantName: string;
    reasons: string[];
  }[];
  removed_dish_ids: string[];
}> {
  return db.withTransaction(async (tx) => {
    const current = await getUserRowById(tx, userId);

    const nextCity = updates.city ?? current.city;
    const cityAreas = CITY_AREAS[nextCity];
    const requestedAreaId = updates.areaId;
    const matchedArea = requestedAreaId
      ? cityAreas.find((a) => a.id === requestedAreaId)
      : undefined;
    const fallbackArea = getDefaultArea(nextCity);

    const nextAreaId = matchedArea?.id ?? (updates.city && updates.city !== current.city ? fallbackArea.id : current.area_id);
    const nextAreaName =
      updates.areaName ??
      updates.area ??
      matchedArea?.name ??
      (updates.city && updates.city !== current.city ? fallbackArea.name : current.area);
    const nextLat =
      updates.lat !== undefined
        ? updates.lat
        : matchedArea?.lat ??
          (updates.city && updates.city !== current.city ? fallbackArea.lat : current.lat);
    const nextLng =
      updates.lng !== undefined
        ? updates.lng
        : matchedArea?.lng ??
          (updates.city && updates.city !== current.city ? fallbackArea.lng : current.lng);
    const nextAddress =
      updates.addressLine ?? updates.address ?? current.address;
    const nextName = updates.name?.trim() || current.name;
    const nextDiet = updates.diet ?? current.diet;
    const nextAllergens = updates.allergens
      ? Array.from(new Set(updates.allergens))
      : current.allergens ?? [];
    const nextBudget = updates.defaultBudget ?? updates.budget ?? current.budget;
    const nextOnboarding =
      updates.onboardingComplete ?? current.onboarding_complete;

    const updatedRes = await tx.query<DbUserRow>(
      `UPDATE users
       SET name = $2,
           city = $3,
           area_id = $4,
           area = $5,
           address = $6,
           lat = $7,
           lng = $8,
           diet = $9,
           allergens = $10,
           budget = $11,
           onboarding_complete = $12
       WHERE id = $1
       RETURNING id, email, password_hash, name, city, area_id, area, address,
                 lat, lng, diet, allergens, budget, onboarding_complete`,
      [
        userId,
        nextName,
        nextCity,
        nextAreaId,
        nextAreaName,
        nextAddress,
        nextLat,
        nextLng,
        nextDiet,
        nextAllergens,
        nextBudget,
        nextOnboarding,
      ],
    );

    const dietChanged = nextDiet !== current.diet;
    const addedAllergens = nextAllergens.filter(
      (a) => !(current.allergens ?? []).includes(a),
    );
    const restrictionChanged = dietChanged || addedAllergens.length > 0;

    // Inspect cart items for any conflicts under the updated profile
    const cartRes = await tx.query<{
      dish_id: string;
      name: string;
      restaurant_name: string;
      veg_type: 'veg' | 'egg' | 'nonveg';
      jain_friendly: boolean;
      allergens: Allergen[];
    }>(
      `SELECT ci.dish_id, d.name, r.name AS restaurant_name,
              d.veg_type, d.jain_friendly, d.allergens
       FROM cart_items ci
       JOIN dishes d ON d.id = ci.dish_id
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE ci.user_id = $1`,
      [userId],
    );

    const conflicts = [];
    for (const row of cartRes.rows) {
      const conflict = getDishConflicts(
        {
          id: row.dish_id,
          name: row.name,
          restaurant_name: row.restaurant_name,
          veg_type: row.veg_type,
          jain_friendly: row.jain_friendly,
          allergens: row.allergens ?? [],
        },
        nextDiet,
        nextAllergens,
      );
      if (conflict) conflicts.push(conflict);
    }

    const removedDishIds: string[] = [];

    if (restrictionChanged) {
      const changes: string[] = [];
      if (dietChanged) changes.push(`diet changed to ${nextDiet}`);
      if (addedAllergens.length > 0) {
        changes.push(`added allergen(s): ${addedAllergens.join(', ')}`);
      }
      await logSafetyEvent(tx, {
        userId,
        dishId: null,
        reason: `Profile restriction updated (${changes.join('; ')})`,
        action: 'profile_changed',
        source,
      });
    }

    if (conflicts.length > 0 && updates.removeConflicting) {
      for (const c of conflicts) {
        await tx.query(
          `DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2`,
          [userId, c.dishId],
        );
        removedDishIds.push(c.dishId);
        await logSafetyEvent(tx, {
          userId,
          dishId: c.dishId,
          reason: `Removed after profile update: ${c.reasons.join('; ')}`,
          action: 'removed',
          source,
        });
      }
    } else if (conflicts.length > 0 && restrictionChanged) {
      for (const c of conflicts) {
        await logSafetyEvent(tx, {
          userId,
          dishId: c.dishId,
          reason: `Cart item blocked after profile update: ${c.reasons.join('; ')}`,
          action: 'blocked',
          source,
        });
      }
    }

    return {
      user: mapUserProfile(updatedRes.rows[0]),
      conflicting_items: updates.removeConflicting ? [] : conflicts,
      removed_dish_ids: removedDishIds,
    };
  });
}
