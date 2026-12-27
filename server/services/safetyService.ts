import crypto from 'crypto';
import type {
  SafetyEvent,
  SafetyEventAction,
  SafetyEventSource,
} from '../../shared/types.ts';
import type { DbExecutor } from '../db/client.ts';

const SAFETY_DEDUPE_WINDOW_MS = 60 * 1000;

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
  const sinceIso = new Date(Date.now() - SAFETY_DEDUPE_WINDOW_MS).toISOString();
  const existing = await db.query<{
    id: string;
    user_id: string;
    created_at: Date | string;
    dish_id: string | null;
    reason: string;
    action: SafetyEventAction;
    source: SafetyEventSource;
  }>(
    `SELECT id, user_id, created_at, dish_id, reason, action, source
       FROM safety_events
      WHERE user_id = $1
        AND dish_id IS NOT DISTINCT FROM $2
        AND action = $3
        AND reason = $4
        AND source = $5
        AND created_at >= $6
      ORDER BY created_at DESC
      LIMIT 1`,
    [
      event.userId,
      event.dishId,
      event.action,
      event.reason,
      event.source,
      sinceIso,
    ],
  );
  if (existing.rows[0]) {
    const row = existing.rows[0];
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

  // Collapse any pre-existing duplicate entries (same dish/action/reason/source)
  const seen = new Set<string>();
  const deduped: SafetyEvent[] = [];
  for (const row of res.rows) {
    const key = `${row.dish_id ?? ''}|${row.action}|${row.reason.trim().toLowerCase()}|${row.source}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push({
      id: row.id,
      userId: row.user_id,
      createdAt: new Date(row.created_at).toISOString(),
      dishId: row.dish_id,
      dishName: row.dish_name,
      reason: row.reason,
      action: row.action,
      source: row.source,
    });
  }
  return deduped;
}
