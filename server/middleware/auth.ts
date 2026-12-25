import type { NextFunction, Request, Response } from 'express';
import type { UserProfile } from '../../shared/types.ts';
import type { DbClient } from '../db/client.ts';
import { authenticateToken, type DbUserRow } from '../services/authService.ts';

export interface AuthenticatedRequest extends Request {
  auth?: {
    token: string;
    user: UserProfile;
    userRow: DbUserRow;
  };
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

export function createRequireAuth(db: DbClient) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({
          error_code: 'UNAUTHORIZED',
          message: 'Missing or invalid bearer token.',
        });
        return;
      }

      const auth = await authenticateToken(db, token);
      if (!auth) {
        res.status(401).json({
          error_code: 'UNAUTHORIZED',
          message: 'Invalid or expired bearer token.',
        });
        return;
      }

      req.auth = { token, user: auth.user, userRow: auth.userRow };
      next();
    } catch (err) {
      next(err);
    }
  };
}
