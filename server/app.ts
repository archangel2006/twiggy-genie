import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import type { GenieModelClient } from './agent/genieAgent.ts';
import { config } from './config.ts';
import type { DbClient } from './db/client.ts';
import { createMcpRouter } from './mcp/router.ts';
import { createAudioRouter } from './routes/audioRoutes.ts';
import { createAuthRouter } from './routes/authRoutes.ts';
import { createCartRouter } from './routes/cartRoutes.ts';
import { createCatalogRouter } from './routes/catalogRoutes.ts';
import { createChatRouter } from './routes/chatRoutes.ts';
import { createOrdersRouter } from './routes/ordersRoutes.ts';
import { ServiceError } from './services/errors.ts';

export interface CreateAppOptions {
  getMcpBaseUrl?: () => string;
  modelClientOverride?: GenieModelClient;
}

export function createApp(db: DbClient, options?: CreateAppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  // Mount audio router first so /api/transcribe can accept up to 10MB base64 audio
  app.use(createAudioRouter(db));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', async (_req, res) => {
    try {
      await db.query('SELECT 1');
      res.json({ ok: true, db: db.kind });
    } catch {
      res.status(503).json({ ok: false, error_code: 'DB_UNAVAILABLE' });
    }
  });

  app.use(createAuthRouter(db));
  app.use(createCatalogRouter(db));
  app.use(createCartRouter(db));
  app.use(createOrdersRouter(db));
  app.use(
    createChatRouter(db, {
      getMcpBaseUrl:
        options?.getMcpBaseUrl ?? (() => `http://127.0.0.1:${config.port}`),
      modelClientOverride: options?.modelClientOverride,
    }),
  );
  app.use(createMcpRouter(db));

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error_code: 'NOT_FOUND',
      message: 'API endpoint not found.',
    });
  });

  // Centralized error handler
  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
      if (err instanceof ServiceError) {
        res.status(err.status).json(err.toPayload());
        return;
      }
      if (
        err &&
        typeof err === 'object' &&
        'type' in err &&
        err.type === 'entity.parse.failed'
      ) {
        res.status(400).json({
          error_code: 'VALIDATION_ERROR',
          message: 'Invalid JSON request body.',
        });
        return;
      }
      console.error('Unhandled server error:', err);
      res.status(500).json({
        error_code: 'INTERNAL_ERROR',
        message: 'Unexpected server error.',
      });
    },
  );

  return app;
}
