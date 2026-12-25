import type {
  ChatMessage,
  ChatOrderConfirmState,
  ChatStreamEvent,
  ChatThread,
  UserProfile,
} from '../../shared/types';

/**
 * Phase 1 placeholder for chat API.
 * Real Genie agent + MCP tool loop (POST /api/chat, GET/POST /api/chats) is built in Phase 2.
 * No mock dataset is imported or used here.
 */

function createThreadObject(title = 'New conversation'): ChatThread {
  return {
    id: `thread-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    title,
    updatedAt: 'Just now',
    messages: [],
  };
}

let inMemoryThreads: ChatThread[] = [createThreadObject('Order ideas')];

export async function listChats(): Promise<ChatThread[]> {
  return [...inMemoryThreads];
}

export async function createChat(title = 'New conversation'): Promise<ChatThread> {
  const fresh = createThreadObject(title);
  inMemoryThreads = [fresh, ...inMemoryThreads];
  return fresh;
}

export async function getChat(threadId: string): Promise<ChatThread | null> {
  return inMemoryThreads.find((c) => c.id === threadId) ?? null;
}

export async function deleteChat(threadId: string): Promise<ChatThread[]> {
  inMemoryThreads = inMemoryThreads.filter((c) => c.id !== threadId);
  if (inMemoryThreads.length === 0) {
    inMemoryThreads = [createThreadObject('New conversation')];
  }
  return [...inMemoryThreads];
}

export async function saveChatMessages(
  threadId: string,
  messages: ChatMessage[],
  nextTitle?: string,
): Promise<ChatThread[]> {
  inMemoryThreads = inMemoryThreads.map((t) =>
    t.id === threadId
      ? {
          ...t,
          title: nextTitle ?? t.title,
          updatedAt: 'Just now',
          messages,
        }
      : t,
  );
  return [...inMemoryThreads];
}

export async function* streamChat(params: {
  threadId?: string;
  message: string;
  user: UserProfile;
  orderConfirm: ChatOrderConfirmState;
  isFirstMessage?: boolean;
}): AsyncGenerator<ChatStreamEvent, void, unknown> {
  const text =
    'Genie chat agent and MCP tools are scheduled for Phase 2. For now, browse, filter, manage your cart, and place or track orders using the Home, Cart, Orders, and Profile tabs — all backed by the live Phase 1 API and database.';
  yield { type: 'delta', text };
  yield {
    type: 'done',
    dishIds: [],
    showCartPreview: false,
    suggestedReplies: ['Show top dishes', 'Check my cart'],
    nextOrderConfirm: params.orderConfirm,
  };
}
