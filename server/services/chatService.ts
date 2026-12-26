import crypto from 'crypto';
import type {
  ChatConfirmPayload,
  ChatMessage,
  ChatOrderConfirmState,
  ChatThread,
  ToolCallLog,
} from '../../shared/types.ts';
import type { DbClient } from '../db/client.ts';
import { ServiceError } from './errors.ts';

export interface DbChatRow {
  id: string;
  user_id: string;
  title: string;
  last_order_id: string | null;
  pending_confirmation_id: string | null;
  pending_confirm_state: ChatOrderConfirmState;
  last_search_results: LastSearchDish[];
  created_at: Date | string;
  updated_at: Date | string;
}

export interface LastSearchDish {
  id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  price: number;
  spice_level: number;
  eta_minutes?: number;
}

export interface DbChatMessageMeta {
  toolCalls?: ToolCallLog[];
  dishIds?: string[];
  showCartPreview?: boolean;
}

interface DbChatMessageRow {
  id: string;
  chat_id: string;
  user_id: string;
  role: 'user' | 'assistant';
  content: string;
  meta: DbChatMessageMeta | null;
  created_at: Date | string;
}

function formatTimeLabel(val: Date | string): string {
  const date = new Date(val);
  if (Number.isNaN(date.getTime())) return 'Just now';
  return date.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function mapMessageRow(row: DbChatMessageRow): ChatMessage {
  const meta = row.meta ?? {};
  return {
    id: row.id,
    role: row.role,
    text: row.content,
    toolCalls: Array.isArray(meta.toolCalls) ? meta.toolCalls : undefined,
    dishIds: Array.isArray(meta.dishIds) ? meta.dishIds : undefined,
    showCartPreview: Boolean(meta.showCartPreview),
    timestamp: formatTimeLabel(row.created_at),
  };
}

async function resolvePendingConfirmPayload(
  db: DbClient,
  row: DbChatRow,
): Promise<ChatConfirmPayload | null> {
  if (
    !row.pending_confirmation_id ||
    row.pending_confirm_state === 'none'
  ) {
    return null;
  }

  const res = await db.query<{
    confirmation_id: string;
    total: number;
    expires_at: Date | string;
    used_at: Date | string | null;
  }>(
    `SELECT confirmation_id, total, expires_at, used_at
       FROM previews
      WHERE confirmation_id = $1 AND user_id = $2`,
    [row.pending_confirmation_id, row.user_id],
  );
  const preview = res.rows[0];
  if (!preview || preview.used_at) return null;
  if (new Date(preview.expires_at).getTime() <= Date.now()) return null;

  return {
    confirmationId: preview.confirmation_id,
    total: preview.total,
    eta: 0,
    itemCount: 0,
    requiresHighValueConfirmation: preview.total > 2000,
    state: row.pending_confirm_state,
    expiresAt: new Date(preview.expires_at).toISOString(),
  };
}

export async function listChats(
  db: DbClient,
  userId: string,
): Promise<ChatThread[]> {
  const chatRes = await db.query<DbChatRow>(
    `SELECT id, user_id, title, last_order_id, pending_confirmation_id,
            pending_confirm_state, last_search_results, created_at, updated_at
       FROM chats
      WHERE user_id = $1
      ORDER BY updated_at DESC`,
    [userId],
  );

  if (chatRes.rows.length === 0) {
    return [];
  }

  const chatIds = chatRes.rows.map((r) => r.id);
  const msgRes = await db.query<DbChatMessageRow>(
    `SELECT id, chat_id, user_id, role, content, meta, created_at
       FROM chat_messages
      WHERE user_id = $1 AND chat_id = ANY($2::text[])
      ORDER BY created_at ASC`,
    [userId, chatIds],
  );

  const byChat = new Map<string, ChatMessage[]>();
  for (const row of msgRes.rows) {
    const arr = byChat.get(row.chat_id) ?? [];
    arr.push(mapMessageRow(row));
    byChat.set(row.chat_id, arr);
  }

  const pendingIds = Array.from(
    new Set(
      chatRes.rows
        .filter(
          (r) =>
            Boolean(r.pending_confirmation_id) &&
            r.pending_confirm_state !== 'none',
        )
        .map((r) => r.pending_confirmation_id!),
    ),
  );

  const previewMap = new Map<
    string,
    {
      confirmation_id: string;
      total: number;
      expires_at: Date | string;
      used_at: Date | string | null;
    }
  >();
  if (pendingIds.length > 0) {
    const prevRes = await db.query<{
      confirmation_id: string;
      total: number;
      expires_at: Date | string;
      used_at: Date | string | null;
    }>(
      `SELECT confirmation_id, total, expires_at, used_at
         FROM previews
        WHERE user_id = $1 AND confirmation_id = ANY($2::text[])`,
      [userId, pendingIds],
    );
    for (const p of prevRes.rows) {
      previewMap.set(p.confirmation_id, p);
    }
  }

  const nowMs = Date.now();
  const threads: ChatThread[] = [];
  for (const row of chatRes.rows) {
    let pendingConfirmation: ChatConfirmPayload | null = null;
    if (
      row.pending_confirmation_id &&
      row.pending_confirm_state !== 'none'
    ) {
      const preview = previewMap.get(row.pending_confirmation_id);
      if (
        preview &&
        !preview.used_at &&
        new Date(preview.expires_at).getTime() > nowMs
      ) {
        pendingConfirmation = {
          confirmationId: preview.confirmation_id,
          total: preview.total,
          eta: 0,
          itemCount: 0,
          requiresHighValueConfirmation: preview.total > 2000,
          state: row.pending_confirm_state,
          expiresAt: new Date(preview.expires_at).toISOString(),
        };
      }
    }

    threads.push({
      id: row.id,
      title: row.title,
      updatedAt: formatTimeLabel(row.updated_at),
      messages: byChat.get(row.id) ?? [],
      lastOrderId: row.last_order_id,
      pendingConfirmation,
    });
  }
  return threads;
}

export async function createChat(
  db: DbClient,
  userId: string,
  title = 'New conversation',
): Promise<ChatThread> {
  const id = `chat_${crypto.randomUUID()}`;
  const cleanTitle = title.trim().slice(0, 80) || 'New conversation';
  const res = await db.query<DbChatRow>(
    `INSERT INTO chats (id, user_id, title)
     VALUES ($1, $2, $3)
     RETURNING id, user_id, title, last_order_id, pending_confirmation_id,
               pending_confirm_state, last_search_results, created_at, updated_at`,
    [id, userId, cleanTitle],
  );
  const row = res.rows[0];
  return {
    id: row.id,
    title: row.title,
    updatedAt: 'Just now',
    messages: [],
    lastOrderId: null,
    pendingConfirmation: null,
  };
}

export async function getChatRow(
  db: DbClient,
  userId: string,
  chatId: string,
): Promise<DbChatRow> {
  const res = await db.query<DbChatRow>(
    `SELECT id, user_id, title, last_order_id, pending_confirmation_id,
            pending_confirm_state, last_search_results, created_at, updated_at
       FROM chats
      WHERE id = $1 AND user_id = $2`,
    [chatId, userId],
  );
  const row = res.rows[0];
  if (!row) {
    throw new ServiceError(404, 'NOT_FOUND', 'Chat not found.');
  }
  return row;
}

export async function getChat(
  db: DbClient,
  userId: string,
  chatId: string,
): Promise<ChatThread> {
  const row = await getChatRow(db, userId, chatId);
  const msgRes = await db.query<DbChatMessageRow>(
    `SELECT id, chat_id, user_id, role, content, meta, created_at
       FROM chat_messages
      WHERE user_id = $1 AND chat_id = $2
      ORDER BY created_at ASC`,
    [userId, chatId],
  );
  return {
    id: row.id,
    title: row.title,
    updatedAt: formatTimeLabel(row.updated_at),
    messages: msgRes.rows.map(mapMessageRow),
    lastOrderId: row.last_order_id,
    pendingConfirmation: await resolvePendingConfirmPayload(db, row),
  };
}

export async function getRecentMessages(
  db: DbClient,
  userId: string,
  chatId: string,
  limit = 20,
): Promise<DbChatMessageRow[]> {
  const res = await db.query<DbChatMessageRow>(
    `SELECT id, chat_id, user_id, role, content, meta, created_at
       FROM (
         SELECT id, chat_id, user_id, role, content, meta, created_at
           FROM chat_messages
          WHERE user_id = $1 AND chat_id = $2
          ORDER BY created_at DESC
          LIMIT $3
       ) sub
      ORDER BY created_at ASC`,
    [userId, chatId, limit],
  );
  return res.rows;
}

export async function appendChatMessage(
  db: DbClient,
  userId: string,
  chatId: string,
  role: 'user' | 'assistant',
  content: string,
  meta: DbChatMessageMeta = {},
): Promise<ChatMessage> {
  const id = `msg_${crypto.randomUUID()}`;
  const res = await db.query<DbChatMessageRow>(
    `INSERT INTO chat_messages (id, chat_id, user_id, role, content, meta)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)
     RETURNING id, chat_id, user_id, role, content, meta, created_at`,
    [id, chatId, userId, role, content, JSON.stringify(meta)],
  );
  await db.query(
    `UPDATE chats SET updated_at = NOW() WHERE id = $1 AND user_id = $2`,
    [chatId, userId],
  );
  return mapMessageRow(res.rows[0]);
}

export async function updateChatState(
  db: DbClient,
  userId: string,
  chatId: string,
  patch: {
    title?: string;
    lastOrderId?: string | null;
    pendingConfirmationId?: string | null;
    pendingConfirmState?: ChatOrderConfirmState;
    lastSearchResults?: LastSearchDish[];
  },
): Promise<void> {
  const fields: string[] = ['updated_at = NOW()'];
  const params: unknown[] = [];

  if (patch.title !== undefined) {
    params.push(patch.title.trim().slice(0, 80) || 'New conversation');
    fields.push(`title = $${params.length}`);
  }
  if (patch.lastOrderId !== undefined) {
    params.push(patch.lastOrderId);
    fields.push(`last_order_id = $${params.length}`);
  }
  if (patch.pendingConfirmationId !== undefined) {
    params.push(patch.pendingConfirmationId);
    fields.push(`pending_confirmation_id = $${params.length}`);
  }
  if (patch.pendingConfirmState !== undefined) {
    params.push(patch.pendingConfirmState);
    fields.push(`pending_confirm_state = $${params.length}`);
  }
  if (patch.lastSearchResults !== undefined) {
    params.push(JSON.stringify(patch.lastSearchResults.slice(0, 20)));
    fields.push(`last_search_results = $${params.length}::jsonb`);
  }

  params.push(chatId, userId);
  await db.query(
    `UPDATE chats SET ${fields.join(', ')}
      WHERE id = $${params.length - 1} AND user_id = $${params.length}`,
    params,
  );
}

export async function deleteChat(
  db: DbClient,
  userId: string,
  chatId: string,
): Promise<void> {
  const res = await db.query(
    `DELETE FROM chats WHERE id = $1 AND user_id = $2 RETURNING id`,
    [chatId, userId],
  );
  if (res.rowCount === 0) {
    throw new ServiceError(404, 'NOT_FOUND', 'Chat not found.');
  }
}
