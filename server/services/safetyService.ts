import crypto from 'crypto';
import type {
  SafetyEvent,
  SafetyEventAction,
  SafetyEventSource,
} from '../../shared/types.ts';
import type { DbExecutor } from '../db/client.ts';

export async function logSafetyEvent(
  db: DbExecutor,
  event: {
    userId: string;
    dishId: string | null;
    reason: string;
    action: SafetyEventAction;
    source: SafetyEventSource;
  },
): Promise<SafetyEvent> {
  const id = `se-${crypto.randomUUID()}`;
  const res = await db.query<{
    id: string;
    user_id: string;
    created_at: Date | string;
    dish_id: string | null;
    reason: string;
    action: SafetyEventAction;
    source: SafetyEventSource;
  }>(
    `INSERT INTO safety_events (id, user_id, dish_id, reason, action, source)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, user_id, created_at, dish_id, reason, action, source`,
    [id, event.userId, event.dishId, event.reason, event.action, event.source],
  );
  const row = res.rows[0];
  return {
    id: row.id,
    userId: row.user_id,
    createdAt: new Date(row.created_at).toISOString(),
    dishId: row.dish_id,
    reason: row.reason,
    action: row.action,
    source: row.source,
  };
}

export async function listSafetyEvents(
  db: DbExecutor,
  userId: string,
  limit = 100,
): Promise<SafetyEvent[]> {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const res = await db.query<{
    id: string;
    user_id: string;
    created_at: Date | string;
    dish_id: string | null;
    dish_name: string | null;
    reason: string;
    action: SafetyEventAction;
    source: SafetyEventSource;
  }>(
    `SELECT se.id, se.user_id, se.created_at, se.dish_id, d.name AS dish_name,
            se.reason, se.action, se.source
     FROM safety_events se
     LEFT JOIN dishes d ON d.id = se.dish_id
     WHERE se.user_id = $1
     ORDER BY se.created_at DESC
     LIMIT $2`,
    [userId, safeLimit],
  );

  return res.rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    createdAt: new Date(row.created_at).toISOString(),
    dishId: row.dish_id,
    dishName: row.dish_name,
    reason: row.reason,
    action: row.action,
    source: row.source,
  }));
}
