import type {
  ChatConfirmPayload,
  ChatMessage,
  ChatOrderConfirmState,
  ChatStreamEvent,
  ChatThread,
  ToolCallLog,
  UserProfile,
} from '../../shared/types';
import { apiRequest, getAuthToken, setAuthToken } from './httpClient';

export async function listChats(): Promise<ChatThread[]> {
  const res = await apiRequest<{ chats: ChatThread[] }>('/api/chats');
  return res.chats;
}

export async function createChat(title = 'New conversation'): Promise<ChatThread> {
  const res = await apiRequest<{ chat: ChatThread }>('/api/chats', {
    method: 'POST',
    body: { title },
  });
  return res.chat;
}

export async function getChat(threadId: string): Promise<ChatThread | null> {
  try {
    const res = await apiRequest<{ chat: ChatThread }>(
      `/api/chats/${encodeURIComponent(threadId)}`,
    );
    return res.chat;
  } catch {
    return null;
  }
}

export async function deleteChat(threadId: string): Promise<ChatThread[]> {
  await apiRequest<{ ok: boolean }>(
    `/api/chats/${encodeURIComponent(threadId)}`,
    { method: 'DELETE' },
  );
  const remaining = await listChats();
  if (remaining.length === 0) {
    const fresh = await createChat('New conversation');
    return [fresh];
  }
  return remaining;
}

/**
 * Messages are persisted server-side by POST /api/chat.
 * Kept for compatibility with ChatView state refresh.
 */
export async function saveChatMessages(
  _threadId: string,
  _messages: ChatMessage[],
  _nextTitle?: string,
): Promise<ChatThread[]> {
  return listChats();
}

export async function transcribeAudio(
  audioBase64: string,
  mimeType: string,
): Promise<string> {
  const res = await apiRequest<{ text: string }>('/api/transcribe', {
    method: 'POST',
    body: { audio: audioBase64, mimeType },
  });
  return (res.text ?? '').trim();
}

export async function* streamChat(params: {
  threadId?: string;
  message: string;
  user: UserProfile;
  orderConfirm: ChatOrderConfirmState;
  isFirstMessage?: boolean;
  confirmAction?: 'confirm' | 'cancel';
}): AsyncGenerator<ChatStreamEvent, void, unknown> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutMs = 31_000;
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let res: Response;
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        chat_id: params.threadId,
        message: params.message,
        ...(params.confirmAction ? { confirm_action: params.confirmAction } : {}),
      }),
    });
  } catch (err) {
    window.clearTimeout(timer);
    if (timedOut) {
      yield {
        type: 'error',
        errorCode: 'MODEL_TIMEOUT',
        message: 'Genie took longer than 30 seconds to reply. Please tap Retry.',
      };
      return;
    }
    yield {
      type: 'error',
      errorCode: 'MODEL_ERROR',
      message:
        err instanceof Error
          ? err.message
          : 'Unable to reach Genie right now.',
    };
    return;
  }

  if (!res.ok) {
    window.clearTimeout(timer);
    if (res.status === 401) {
      setAuthToken(null);
    }
    let errorCode = 'MODEL_ERROR';
    let message = `Chat request failed (HTTP ${res.status}).`;
    try {
      const json = (await res.json()) as {
        error_code?: string;
        message?: string;
      };
      if (json.error_code) errorCode = json.error_code;
      if (json.message) message = json.message;
    } catch {
      // keep default message
    }
    yield { type: 'error', errorCode, message };
    return;
  }

  if (!res.body) {
    window.clearTimeout(timer);
    yield {
      type: 'error',
      errorCode: 'MODEL_ERROR',
      message: 'Streaming response body was empty.',
    };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const toolCallsById = new Map<string, ToolCallLog>();

  try {
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      if (!frame.trim() || frame.trim().startsWith(':')) continue;
      let eventName = 'message';
      const dataLines: string[] = [];
      for (const line of frame.split('\n')) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length === 0) continue;

      let data: Record<string, unknown>;
      try {
        data = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
      } catch {
        continue;
      }

      if (eventName === 'tool_call') {
        const id = String(data.id ?? `tc-${Date.now()}`);
        const tc: ToolCallLog = {
          id,
          call: String(data.call ?? data.name ?? 'tool'),
          result: 'Running…',
          status: 'running',
        };
        toolCallsById.set(id, tc);
        yield { type: 'tool', toolCall: tc };
      } else if (eventName === 'tool_result') {
        const tc = data.toolCall as ToolCallLog | undefined;
        if (tc) {
          toolCallsById.set(tc.id, tc);
          yield { type: 'tool', toolCall: tc };
        }
      } else if (eventName === 'text') {
        yield { type: 'delta', text: String(data.text ?? '') };
      } else if (eventName === 'text_reset') {
        yield { type: 'text_reset' };
      } else if (eventName === 'cart') {
        yield { type: 'cart', cartChanged: true };
      } else if (eventName === 'confirm') {
        yield {
          type: 'confirm',
          confirm: data as unknown as ChatConfirmPayload,
        };
      } else if (eventName === 'error') {
        yield {
          type: 'error',
          errorCode: String(data.error_code ?? 'MODEL_ERROR'),
          message: String(data.message ?? 'Genie encountered an error.'),
        };
      } else if (eventName === 'done') {
        yield {
          type: 'done',
          chatId: typeof data.chatId === 'string' ? data.chatId : undefined,
          dishIds: Array.isArray(data.dishIds)
            ? (data.dishIds as string[])
            : [],
          showCartPreview: Boolean(data.showCartPreview),
          suggestedReplies: Array.isArray(data.suggestedReplies)
            ? (data.suggestedReplies as string[])
            : [],
          nextOrderConfirm:
            (data.nextOrderConfirm as ChatOrderConfirmState) ?? 'none',
          cartChanged: Boolean(data.cartChanged),
          orderPlacedIds: Array.isArray(data.orderPlacedIds)
            ? (data.orderPlacedIds as string[])
            : undefined,
            threadTitle:
              typeof data.threadTitle === 'string' ? data.threadTitle : undefined,
            confirm: (data.confirm as ChatConfirmPayload | null) ?? null,
            model: typeof data.model === 'string' ? data.model : undefined,
          };
        }
      }
    }
  } catch (err) {
    if (timedOut) {
      yield {
        type: 'error',
        errorCode: 'MODEL_TIMEOUT',
        message: 'Genie took longer than 30 seconds to reply. Please tap Retry.',
      };
      return;
    }
    yield {
      type: 'error',
      errorCode: 'MODEL_ERROR',
      message:
        err instanceof Error
          ? err.message
          : 'Connection lost while waiting for Genie.',
    };
  } finally {
    window.clearTimeout(timer);
    reader.releaseLock();
  }
}
