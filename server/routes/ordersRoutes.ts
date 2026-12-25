import { Router } from 'express';
import { z } from 'zod';
import type { CanonicalOrderStatus } from '../../shared/types.ts';
import type { DbClient } from '../db/client.ts';
import {
  createRequireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { ServiceError } from '../services/errors.ts';
import {
  cancelOrder,
  getOrder,
  listOrders,
  placeOrder,
  previewOrder,
} from '../services/ordersService.ts';

const previewSchema = z.object({
  max_total: z.number().finite().positive().max(1_000_000).optional(),
});

const placeSchema = z.object({
  confirmation_id: z.string().trim().min(1).max(200),
  confirm_high_value: z.boolean().optional(),
});

const validStatuses = new Set<string>([
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
]);

export function createOrdersRouter(db: DbClient): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);

  router.post(
    '/api/orders/preview',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = previewSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new ServiceError(
            400,
            'VALIDATION_ERROR',
            parsed.error.issues.map((i) => i.message).join('; '),
          );
        }
        const u = req.auth!.userRow;
        const preview = await previewOrder(
          db,
          {
            id: u.id,
            city: u.city,
            lat: u.lat,
            lng: u.lng,
            diet: u.diet,
            allergens: u.allergens ?? [],
            defaultBudget: u.budget,
          },
          { maxTotal: parsed.data.max_total },
          'web',
        );
        res.json(preview);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/api/orders',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = placeSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new ServiceError(
            400,
            'VALIDATION_ERROR',
            'confirmation_id is required to place an order.',
          );
        }
        const u = req.auth!.userRow;
        const result = await placeOrder(
          db,
          {
            id: u.id,
            city: u.city,
            areaName: u.area,
            addressLine: u.address,
            lat: u.lat,
            lng: u.lng,
            diet: u.diet,
            allergens: u.allergens ?? [],
          },
          {
            confirmationId: parsed.data.confirmation_id,
            confirmHighValue: parsed.data.confirm_high_value,
          },
          'web',
        );
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  // SSE stream of live order status transitions — MUST be registered before /:id
  router.get(
    '/api/orders/stream',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const userId = req.auth!.user.id;
      const lastSeen = new Map<string, string>();
      let closed = false;

      const sendSnapshot = async () => {
        if (closed) return;
        try {
          const orders = await listOrders(db, userId);
          for (const order of orders) {
            const prev = lastSeen.get(order.id);
            if (prev !== order.status) {
              lastSeen.set(order.id, order.status);
              res.write(
                `event: status\ndata: ${JSON.stringify({
                  order_id: order.id,
                  status: order.status,
                  eta_minutes: order.eta_minutes,
                  restaurant_name: order.restaurant_name,
                  timeline: order.timeline,
                })}\n\n`,
              );
            }
          }
          res.write(`: heartbeat\n\n`);
        } catch {
          // ignore transient stream errors
        }
      };

      await sendSnapshot();
      const timer = setInterval(() => {
        void sendSnapshot();
      }, 5000);

      req.on('close', () => {
        closed = true;
        clearInterval(timer);
      });
    },
  );

  router.get(
    '/api/orders',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const daysAgoRaw = req.query.days_ago;
        const daysAgo =
          daysAgoRaw !== undefined ? Number(daysAgoRaw) : undefined;
        const limitRaw = req.query.limit;
        const limit = limitRaw !== undefined ? Number(limitRaw) : undefined;
        const statusRaw =
          typeof req.query.status === 'string'
            ? req.query.status.toUpperCase()
            : undefined;
        const status =
          statusRaw && validStatuses.has(statusRaw)
            ? (statusRaw as CanonicalOrderStatus)
            : undefined;

        const orders = await listOrders(db, req.auth!.user.id, {
          daysAgo:
            daysAgo !== undefined && Number.isFinite(daysAgo)
              ? daysAgo
              : undefined,
          status,
          limit:
            limit !== undefined && Number.isFinite(limit) ? limit : undefined,
        });
        res.json({ orders });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/api/orders/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const order = await getOrder(
          db,
          req.auth!.user.id,
          String(req.params.id),
        );
        res.json({ order });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/api/orders/:id/cancel',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const order = await cancelOrder(
          db,
          req.auth!.user.id,
          String(req.params.id),
        );
        res.json({ order });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
