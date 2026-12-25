import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/client.ts';
import {
  createRequireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import {
  clearCart,
  getCart,
  removeCartItem,
  setCartItem,
} from '../services/cartService.ts';
import { ServiceError } from '../services/errors.ts';

const setCartItemSchema = z.object({
  dish_id: z.string().trim().min(1).max(64),
  quantity: z.number().int().min(0).max(50).default(1),
});

export function createCartRouter(db: DbClient): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);

  router.get(
    '/api/cart',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const u = req.auth!.userRow;
        const cart = await getCart(db, {
          id: u.id,
          city: u.city,
          lat: u.lat,
          lng: u.lng,
          diet: u.diet,
          allergens: u.allergens ?? [],
        });
        res.json(cart);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/api/cart',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const u = req.auth!.userRow;
        const cart = await clearCart(db, {
          id: u.id,
          city: u.city,
          lat: u.lat,
          lng: u.lng,
          diet: u.diet,
          allergens: u.allergens ?? [],
        });
        res.json(cart);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/api/cart/items',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const rawDishId = req.body?.dish_id ?? req.body?.dishId;
        const rawQty =
          req.body?.quantity === undefined ? 1 : Number(req.body.quantity);
        const parsed = setCartItemSchema.safeParse({
          dish_id: rawDishId,
          quantity: rawQty,
        });
        if (!parsed.success) {
          throw new ServiceError(
            400,
            'VALIDATION_ERROR',
            parsed.error.issues.map((i) => i.message).join('; '),
          );
        }

        const u = req.auth!.userRow;
        const cart = await setCartItem(
          db,
          {
            id: u.id,
            city: u.city,
            lat: u.lat,
            lng: u.lng,
            diet: u.diet,
            allergens: u.allergens ?? [],
          },
          { dishId: parsed.data.dish_id, quantity: parsed.data.quantity },
          'web',
        );
        res.json(cart);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/api/cart/items/:dishId',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const u = req.auth!.userRow;
        const cart = await removeCartItem(
          db,
          {
            id: u.id,
            city: u.city,
            lat: u.lat,
            lng: u.lng,
            diet: u.diet,
            allergens: u.allergens ?? [],
          },
          String(req.params.dishId),
          'web',
        );
        res.json(cart);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
