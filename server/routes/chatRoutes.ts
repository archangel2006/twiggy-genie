import { Router } from 'express';
import { z } from 'zod';
import {
  getGeminiRuntimeConfig,
  runGenieTurn,
  type GenieModelClient,
} from '../agent/genieAgent.ts';
import type { DbClient } from '../db/client.ts';
import {
  createRequireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import {
  createChat,
  deleteChat,
  getChat,
  listChats,
} from '../services/chatService.ts';
import { ServiceError } from '../services/errors.ts';

const createChatSchema = z.object({
  title: z.string().trim().max(80).optional(),
});

const chatTurnSchema = z.object({
  chat_id: z.string().trim().min(1).max(120).optional(),
  message: z.string().max(4000).default(''),
  confirm_action: z.enum(['confirm', 'cancel']).optional(),
});

export interface ChatRouterOptions {
  getMcpBaseUrl: () => string;
  modelClientOverride?: GenieModelClient;
}

export function createChatRouter(
  db: DbClient,
  options: ChatRouterOptions,
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const activeTurns = new Set<string>();
  const chatRateLimit = createRateLimiter({
    windowMs: 60 * 1000,
    max: 30,
    keyFn: (req) => {
      const authReq = req as AuthenticatedRequest;
      return `chat:${authReq.auth?.user.id ?? req.ip ?? 'unknown'}`;
    },
    message: 'Too many chat messages. Please slow down and try again shortly.',
  });

  router.get(
    '/api/chats',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const chats = await listChats(db, req.auth!.user.id);
        res.json({ chats });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/api/chats',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = createChatSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new ServiceError(
            400,
            'VALIDATION_ERROR',
            parsed.error.issues.map((i) => i.message).join('; '),
          );
        }
        const chat = await createChat(
          db,
          req.auth!.user.id,
          parsed.data.title,
        );
        res.status(201).json({ chat });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/api/chats/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const chat = await getChat(
          db,
          req.auth!.user.id,
          String(req.params.id),
        );
        res.json({ chat });
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/api/chats/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        await deleteChat(db, req.auth!.user.id, String(req.params.id));
        res.json({ ok: true });
      } catch (err) {
        next(err);
      }
    },
  );

  // SSE streaming Genie chat endpoint
  router.post(
    '/api/chat',
    requireAuth,
    chatRateLimit,
    async (req: AuthenticatedRequest, res, next) => {
      const reqStartMs = Date.now();
      let lockKey: string | null = null;
      try {
        const parsed = chatTurnSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          throw new ServiceError(
            400,
            'VALIDATION_ERROR',
            parsed.error.issues.map((i) => i.message).join('; '),
          );
        }

        const { message, confirm_action: confirmAction } = parsed.data;
        if (!confirmAction && !message.trim()) {
          throw new ServiceError(
            400,
            'VALIDATION_ERROR',
            'message cannot be empty.',
          );
        }

        // Fail loudly before opening SSE stream when GEMINI_API_KEY is missing
        if (!confirmAction && !options.modelClientOverride) {
          const { apiKey } = getGeminiRuntimeConfig();
          if (!apiKey) {
            throw new ServiceError(
              503,
              'GEMINI_KEY_MISSING',
              'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to use Genie chat.',
            );
          }
        }

        const userRow = req.auth!.userRow;
        let chatId = parsed.data.chat_id;
        if (chatId) {
          // Verify ownership strictly before streaming
          await getChat(db, userRow.id, chatId);
        } else {
          const fresh = await createChat(
            db,
            userRow.id,
            message.trim().slice(0, 48) || 'New conversation',
          );
          chatId = fresh.id;
        }

        // Block overlapping double-sends for the same user + chat
        const key = `${userRow.id}:${chatId}`;
        if (activeTurns.has(key)) {
          throw new ServiceError(
            409,
            'CONFLICT',
            'A reply is already running for this chat. Please wait a moment.',
          );
        }
        activeTurns.add(key);
        lockKey = key;

        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders?.();

        const abortController = new AbortController();
        res.on('close', () => {
          if (!res.writableEnded) {
            abortController.abort();
          }
        });

        const sendEvent = (event: string, data: Record<string, unknown>) => {
          if (res.writableEnded) return;
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        };

        let lastTurnLog: {
          model: string;
          status: 'ok' | 'error';
          latencyMs: number;
          slowestStep: { step: string; ms: number };
          timings: Record<string, unknown>;
        } | null = null;

        const remainingForTurn = Math.max(
          1_000,
          29_000 - (Date.now() - reqStartMs),
        );

        try {
          await runGenieTurn({
            db,
            userRow,
            userToken: req.auth!.token,
            mcpBaseUrl: options.getMcpBaseUrl(),
            chatId,
            message,
            confirmAction,
            modelClientOverride: options.modelClientOverride,
            signal: abortController.signal,
            deadlineMs: remainingForTurn,
            onTurnLog: (summary) => {
              lastTurnLog = summary;
            },
            emit: (ev) => {
              sendEvent(ev.type, ev.data);
            },
          });
        } catch (err) {
          const code =
            err instanceof ServiceError ? err.error_code : 'MODEL_ERROR';
          const msg =
            err instanceof Error ? err.message : 'Genie turn failed.';
          sendEvent('error', {
            error_code: code,
            message: msg,
            ...(lastTurnLog
              ? {
                  model: (lastTurnLog as { model: string }).model,
                  slowestStep: (lastTurnLog as { slowestStep: unknown }).slowestStep,
                  timings: (lastTurnLog as { timings: unknown }).timings,
                }
              : {}),
          });
        } finally {
          if (!res.writableEnded) res.end();
        }
      } catch (err) {
        next(err);
      } finally {
        if (lockKey) activeTurns.delete(lockKey);
      }
    },
  );

  return router;
}
