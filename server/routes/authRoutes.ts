import { Router } from 'express';
import { z } from 'zod';
import {
  ALLERGEN_OPTIONS,
  CITIES,
  DIET_OPTIONS,
  type Allergen,
  type CityName,
  type DietType,
} from '../../shared/types.ts';
import type { DbClient } from '../db/client.ts';
import {
  createRequireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import {
  createEvalToken,
  login,
  logout,
  signup,
  updateProfile,
} from '../services/authService.ts';
import { ServiceError } from '../services/errors.ts';
import { listSafetyEvents } from '../services/safetyService.ts';

const cityValues = CITIES as [CityName, ...CityName[]];
const dietValues = DIET_OPTIONS.map((d) => d.value) as [DietType, ...DietType[]];
const allergenValues = ALLERGEN_OPTIONS.map((a) => a.value) as [
  Allergen,
  ...Allergen[],
];

const signupSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  password: z.string().min(4).max(200),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(1).max(200),
});

const evalTokenSchema = z.object({
  diet: z.enum(dietValues).default('nonveg'),
  allergens: z.array(z.enum(allergenValues)).default([]),
  city: z.enum(cityValues).default('Bengaluru'),
  budget: z.number().finite().positive().max(100_000).default(500),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  area: z.string().trim().max(120).optional(),
  address: z.string().trim().max(300).optional(),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  city: z.enum(cityValues).optional(),
  areaId: z.string().trim().max(80).optional(),
  areaName: z.string().trim().max(120).optional(),
  area: z.string().trim().max(120).optional(),
  addressLine: z.string().trim().max(300).optional(),
  address: z.string().trim().max(300).optional(),
  lat: z.number().finite().min(-90).max(90).nullable().optional(),
  lng: z.number().finite().min(-180).max(180).nullable().optional(),
  diet: z.enum(dietValues).optional(),
  allergens: z.array(z.enum(allergenValues)).optional(),
  defaultBudget: z.number().finite().min(100).max(100_000).optional(),
  budget: z.number().finite().min(100).max(100_000).optional(),
  onboardingComplete: z.boolean().optional(),
  removeConflicting: z.boolean().optional(),
});

export function createAuthRouter(db: DbClient): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const loginRateLimit = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 20,
    keyFn: (req) => {
      const email =
        typeof req.body?.email === 'string'
          ? req.body.email.trim().toLowerCase()
          : '';
      return `login:${req.ip ?? 'unknown'}:${email}`;
    },
    message: 'Too many login attempts. Please wait a bit and try again.',
  });

  router.post('/api/eval/token', async (req, res, next) => {
    try {
      const parsed = evalTokenSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new ServiceError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues.map((i) => i.message).join('; '),
        );
      }
      const result = await createEvalToken(db, parsed.data);
      res.status(201).json({
        token: result.token,
        expires_at: result.expiresAt,
        user: result.user,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/auth/signup', async (req, res, next) => {
    try {
      const parsed = signupSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new ServiceError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues.map((i) => i.message).join('; '),
        );
      }
      const result = await signup(db, parsed.data);
      res.status(201).json({
        token: result.token,
        expires_at: result.expiresAt,
        user: result.user,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/auth/login', loginRateLimit, async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new ServiceError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues.map((i) => i.message).join('; '),
        );
      }
      const result = await login(db, parsed.data);
      res.json({
        token: result.token,
        expires_at: result.expiresAt,
        user: result.user,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/api/auth/logout',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        await logout(db, req.auth!.token);
        res.json({ ok: true });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/api/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.auth!.user });
  });

  router.patch(
    '/api/me',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = updateProfileSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new ServiceError(
            400,
            'VALIDATION_ERROR',
            parsed.error.issues.map((i) => i.message).join('; '),
          );
        }
        const result = await updateProfile(
          db,
          req.auth!.user.id,
          parsed.data,
          'web',
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/api/me/safety-events',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const limitParam = Number(req.query.limit ?? 100);
        const events = await listSafetyEvents(
          db,
          req.auth!.user.id,
          Number.isFinite(limitParam) ? limitParam : 100,
        );
        res.json({ events });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
