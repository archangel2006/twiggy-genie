import { createMcpHandler } from '@modelcontextprotocol/server';
import { Router, type Request, type Response } from 'express';
import type { DbClient } from '../db/client.ts';
import { extractBearerToken } from '../middleware/auth.ts';
import { authenticateToken, type DbUserRow } from '../services/authService.ts';
import { createTwiggyMcpServer } from './server.ts';

/**
 * Converts an Express request into a Web Standard Request for MCP SDK v2
 * `createMcpHandler().fetch(...)`.
 */
function toWebRequest(req: Request): globalThis.Request {
  const protocol = req.protocol || 'http';
  const host = req.get('host') || 'localhost:3000';
  const url = `${protocol}://${host}${req.originalUrl}`;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const v of value) headers.append(key, v);
    } else {
      headers.set(key, value);
    }
  }

  const hasBody =
    req.method !== 'GET' && req.method !== 'HEAD' && req.body !== undefined;
  const body =
    hasBody && typeof req.body !== 'string' && !Buffer.isBuffer(req.body)
      ? JSON.stringify(req.body)
      : hasBody
        ? (req.body as string | Buffer)
        : undefined;

  if (body !== undefined && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }

  return new globalThis.Request(url, {
    method: req.method,
    headers,
    body: body as BodyInit | undefined,
  });
}

async function writeWebResponse(
  webRes: globalThis.Response,
  res: Response,
): Promise<void> {
  res.status(webRes.status);
  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'transfer-encoding') return;
    res.setHeader(key, value);
  });

  if (!webRes.body) {
    res.end();
    return;
  }

  const reader = webRes.body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
  } finally {
    res.end();
  }
}

/**
 * Mounts remote Streamable HTTP MCP endpoint at `/mcp` with strict per-user
 * bearer token auth (401 when missing, invalid, or expired).
 */
export function createMcpRouter(db: DbClient): Router {
  const router = Router();
  const userByToken = new Map<string, DbUserRow>();

  const mcpHandler = createMcpHandler(
    ({ authInfo }) => {
      const userRow = authInfo?.token
        ? userByToken.get(authInfo.token)
        : undefined;
      if (!userRow) {
        throw new Error('Unauthorized MCP request');
      }
      return createTwiggyMcpServer(db, userRow);
    },
    {
      // Support both 2026-07-28 modern traffic and 2025-era clients (MCP Inspector / Cursor / Claude)
      legacy: 'stateless',
    },
  );

  router.all('/mcp', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="twiggy-mcp"');
      res.status(401).json({
        error_code: 'UNAUTHORIZED',
        message: 'Missing Authorization: Bearer <token> header.',
      });
      return;
    }

    const auth = await authenticateToken(db, token);
    if (!auth) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="twiggy-mcp"');
      res.status(401).json({
        error_code: 'UNAUTHORIZED',
        message: 'Invalid or expired bearer token.',
      });
      return;
    }

    userByToken.set(token, auth.userRow);
    try {
      const webReq = toWebRequest(req);
      const webRes = await mcpHandler.fetch(webReq, {
        authInfo: {
          token,
          clientId: auth.user.id,
          scopes: ['mcp'],
        },
        parsedBody:
          req.method !== 'GET' && req.method !== 'HEAD' ? req.body : undefined,
      });
      await writeWebResponse(webRes, res);
    } catch (err) {
      console.error('[mcp] request error:', err);
      if (!res.headersSent) {
        res.status(500).json({
          error_code: 'INTERNAL_ERROR',
          message: 'MCP request failed.',
        });
      }
    } finally {
      userByToken.delete(token);
    }
  });

  return router;
}
