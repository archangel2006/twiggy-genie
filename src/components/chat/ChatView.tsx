import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  Mic,
  Minus,
  PanelLeft,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  ShoppingBag,
  Square,
  SquarePen,
  Star,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CartSummary,
  ChatConfirmPayload,
  ChatMessage,
  ChatOrderConfirmState,
  ChatThread,
  Dish,
  UserProfile,
} from '../../../shared/types';
import {
  formatDietLabel,
  formatRupees,
  formatVegTag,
  getDishesByIds,
  streamChat,
} from '../../api';
import { CartPanelContent } from '../cart/CartPanelContent';
import { DishImage } from '../layout/DishImage';

type VoiceLang = 'en-IN' | 'hi-IN';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike {
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  readonly error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface SpeechRecognitionConstructorLike {
  new (): SpeechRecognitionLike;
}

function getSpeechRecognitionCtor(): SpeechRecognitionConstructorLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructorLike;
    webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface ChatViewProps {
  user: UserProfile;
  cart: CartSummary;
  onAddDish: (dish: Dish) => Promise<void>;
  onUpdateQty: (dishId: string, delta: number) => Promise<void>;
  onClearCart: () => Promise<void>;
  onPlaceOrder: () => Promise<void>;
  onRefreshCart: () => Promise<void>;
  onRefreshOrders: () => Promise<void>;
  threads: ChatThread[];
  activeThreadId: string;
  onSelectThread: (id: string) => void;
  onNewThread: () => Promise<void>;
  onDeleteThread: (id: string) => Promise<void>;
  onThreadsChange: (threads: ChatThread[]) => void;
  onOrderPlaced?: (chatId: string, orderIds: string[]) => void;
}

const STARTER_QUESTIONS = [
  'Find spicy under ₹350',
  'Quick under 30 min',
  'Build a feast above ₹2,000',
  'Which kitchens are open?',
];

function nowLabel(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function ChatView({
  user,
  cart,
  onAddDish,
  onUpdateQty,
  onClearCart,
  onPlaceOrder,
  onRefreshCart,
  onRefreshOrders,
  threads,
  activeThreadId,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  onThreadsChange,
  onOrderPlaced,
}: ChatViewProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [orderConfirm, setOrderConfirm] = useState<ChatOrderConfirmState>('none');
  const [pendingConfirm, setPendingConfirm] = useState<ChatConfirmPayload | null>(null);
  const [errorMsgIds, setErrorMsgIds] = useState<Record<string, boolean>>({});
  const [retryPayloads, setRetryPayloads] = useState<
    Record<string, { text: string; confirmAction?: 'confirm' | 'cancel' }>
  >({});
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [dishCache, setDishCache] = useState<Record<string, Dish>>({});
  const [hydratingIds, setHydratingIds] = useState<Record<string, boolean>>({});
  const [suggestedReplies, setSuggestedReplies] = useState<string[]>([
    'Show top dishes',
    'My usual',
    'Check my cart',
  ]);

  const [recording, setRecording] = useState(false);
  const [voiceLang, setVoiceLang] = useState<VoiceLang>('en-IN');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false);
  const requestedDishIdsRef = useRef<Set<string>>(new Set());
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const baseInputRef = useRef('');
  const activeThread =
    threads.find((thread) => thread.id === activeThreadId) ?? threads[0];

  // Batch-hydrate dishIds referenced in chat history in ONE request (no N+1, no loop)
  useEffect(() => {
    const missingIds = new Set<string>();
    for (const msg of activeThread?.messages ?? []) {
      for (const id of msg.dishIds ?? []) {
        if (!dishCache[id] && !requestedDishIdsRef.current.has(id)) {
          missingIds.add(id);
        }
      }
    }
    if (missingIds.size === 0) return;

    const batch = Array.from(missingIds);
    for (const id of batch) requestedDishIdsRef.current.add(id);

    setHydratingIds((prev) => {
      const next = { ...prev };
      for (const id of batch) next[id] = true;
      return next;
    });

    let cancelled = false;
    getDishesByIds(batch).then((dishes) => {
      if (cancelled) return;
      if (dishes.length > 0) {
        setDishCache((prev) => {
          const next = { ...prev };
          for (const d of dishes) next[d.id] = d;
          return next;
        });
      }
      setHydratingIds((prev) => {
        const next = { ...prev };
        for (const id of batch) delete next[id];
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [activeThread?.messages, dishCache]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length, streaming]);

  useEffect(() => {
    const pending = activeThread?.pendingConfirmation ?? null;
    setPendingConfirm(pending);
    setOrderConfirm(pending ? pending.state : 'none');
  }, [activeThread?.id, activeThread?.pendingConfirmation]);

  useEffect(() => {
    if (cart.itemCount === 0 && orderConfirm !== 'none') {
      setOrderConfirm('none');
      setPendingConfirm(null);
    }
  }, [cart.itemCount, orderConfirm]);

  const toggleToolDetail = (id: string) => {
    setExpandedTools((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const stopRecording = () => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    setRecording(false);
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Ignore stop calls when recognition has already ended
      }
    }
  };

  useEffect(() => {
    return () => {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (rec) {
        try {
          rec.abort();
        } catch {
          // Ignore abort errors on unmount
        }
      }
    };
  }, []);

  const startRecording = () => {
    if (recording || streaming) return;
    setVoiceError(null);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError(
        'Voice input is not supported in this browser. Try Chrome, Edge, or Safari.',
      );
      return;
    }

    let recognition: SpeechRecognitionLike;
    try {
      recognition = new Ctor();
    } catch {
      setVoiceError('Could not start voice recognition on this device.');
      return;
    }

    baseInputRef.current = input.trim();
    recognition.lang = voiceLang;
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i++) {
        const segment = event.results[i]?.[0]?.transcript?.trim();
        if (segment) parts.push(segment);
      }
      const spoken = parts.join(' ').trim();
      const base = baseInputRef.current;
      // Fill the input box only — never auto-send
      setInput(base ? (spoken ? `${base} ${spoken}` : base) : spoken);
    };

    recognition.onerror = (event) => {
      if (event.error === 'aborted') return;
      if (
        event.error === 'not-allowed' ||
        event.error === 'service-not-allowed'
      ) {
        setVoiceError(
          'Microphone access was denied. Allow mic permission to speak.',
        );
      } else if (event.error === 'no-speech') {
        setVoiceError('No speech detected. Please try again.');
      } else if (event.error === 'audio-capture') {
        setVoiceError('No microphone was found on this device.');
      } else if (event.error === 'network') {
        setVoiceError('Voice input needs an active internet connection.');
      } else {
        setVoiceError('Voice recognition stopped. Please try again.');
      }
      stopRecording();
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      setRecording(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setRecording(true);
    } catch {
      recognitionRef.current = null;
      setRecording(false);
      setVoiceError('Could not start microphone listening. Please try again.');
    }
  };

  const handleSelectVoiceLang = (lang: VoiceLang) => {
    if (lang === voiceLang) return;
    if (recording) stopRecording();
    setVoiceError(null);
    setVoiceLang(lang);
  };

  const handleSend = async (
    rawText?: string,
    confirmAction?: 'confirm' | 'cancel',
    replaceErrorMsgId?: string,
  ) => {
    const content = (
      rawText ??
      (confirmAction === 'confirm'
        ? 'yes'
        : confirmAction === 'cancel'
          ? 'cancel'
          : input)
    ).trim();
    if (!content || sendingRef.current || streaming || !activeThread) return;

    if (recording) stopRecording();

    // Synchronous single-flight lock prevents double sends before React re-renders
    sendingRef.current = true;
    if (!confirmAction && !replaceErrorMsgId) setInput('');
    setStreaming(true);

    const isFirstMessage = activeThread.messages.length === 0;
    const baseMessages = replaceErrorMsgId
      ? activeThread.messages.filter((m) => m.id !== replaceErrorMsgId)
      : activeThread.messages;

    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text: content,
      timestamp: nowLabel(),
    };
    const assistantMsgId = `msg-a-${Date.now() + 1}`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      text: '',
      toolCalls: [],
      dishIds: [],
      showCartPreview: false,
      timestamp: nowLabel(),
      isStreaming: true,
    };

    let workingMessages: ChatMessage[] = replaceErrorMsgId
      ? [...baseMessages, placeholderAssistant]
      : [...baseMessages, userMsg, placeholderAssistant];
    if (replaceErrorMsgId) {
      setErrorMsgIds((prev) => {
        const next = { ...prev };
        delete next[replaceErrorMsgId];
        return next;
      });
      setRetryPayloads((prev) => {
        const next = { ...prev };
        delete next[replaceErrorMsgId];
        return next;
      });
    }

    const pushWorking = (nextTitle?: string) => {
      const updated = threads.map((t) =>
        t.id === activeThread.id
          ? {
              ...t,
              title: nextTitle ?? t.title,
              updatedAt: 'Just now',
              messages: workingMessages,
            }
          : t,
      );
      onThreadsChange(updated);
    };

    pushWorking();

    try {
      const stream = streamChat({
        threadId: activeThread.id,
        message: content,
        user,
        orderConfirm,
        isFirstMessage,
        confirmAction,
      });

      let sawError = false;
      for await (const event of stream) {
        if (event.type === 'tool') {
          workingMessages = workingMessages.map((m) => {
            if (m.id !== assistantMsgId) return m;
            const existing = m.toolCalls ?? [];
            const idx = existing.findIndex((t) => t.id === event.toolCall.id);
            const nextTools =
              idx >= 0
                ? existing.map((t, i) => (i === idx ? event.toolCall : t))
                : [...existing, event.toolCall];
            return { ...m, toolCalls: nextTools };
          });
          pushWorking();
        } else if (event.type === 'delta') {
          workingMessages = workingMessages.map((m) =>
            m.id === assistantMsgId
              ? { ...m, text: m.text + event.text }
              : m,
          );
          pushWorking();
        } else if (event.type === 'text_reset') {
          workingMessages = workingMessages.map((m) =>
            m.id === assistantMsgId ? { ...m, text: '' } : m,
          );
          pushWorking();
        } else if (event.type === 'cart') {
          await onRefreshCart();
        } else if (event.type === 'confirm') {
          setPendingConfirm(event.confirm);
          setOrderConfirm(event.confirm.state);
        } else if (event.type === 'error') {
          sawError = true;
          setErrorMsgIds((prev) => ({ ...prev, [assistantMsgId]: true }));
          setRetryPayloads((prev) => ({
            ...prev,
            [assistantMsgId]: { text: content, confirmAction },
          }));
          workingMessages = workingMessages.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  text: event.message,
                  isStreaming: false,
                }
              : m,
          );
          pushWorking();
        } else if (event.type === 'done') {
          workingMessages = workingMessages.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  dishIds: event.dishIds,
                  showCartPreview: event.showCartPreview,
                  isStreaming: false,
                }
              : m,
          );
          setOrderConfirm(event.nextOrderConfirm);
          setPendingConfirm(event.confirm ?? null);
          if (event.suggestedReplies.length > 0) {
            setSuggestedReplies(event.suggestedReplies);
          }
          pushWorking(event.threadTitle);

          if (event.cartChanged) {
            void onRefreshCart();
          }
          if (event.orderPlacedIds && event.orderPlacedIds.length > 0) {
            onOrderPlaced?.(activeThread.id, event.orderPlacedIds);
            void onRefreshOrders();
          }
        }
      }
      if (!sawError) {
        setErrorMsgIds((prev) => {
          if (!prev[assistantMsgId]) return prev;
          const next = { ...prev };
          delete next[assistantMsgId];
          return next;
        });
        setRetryPayloads((prev) => {
          if (!prev[assistantMsgId]) return prev;
          const next = { ...prev };
          delete next[assistantMsgId];
          return next;
        });
      }
    } catch (err) {
      setErrorMsgIds((prev) => ({ ...prev, [assistantMsgId]: true }));
      setRetryPayloads((prev) => ({
        ...prev,
        [assistantMsgId]: { text: content, confirmAction },
      }));
      workingMessages = workingMessages.map((m) =>
        m.id === assistantMsgId
          ? {
              ...m,
              text:
                err instanceof Error
                  ? err.message
                  : 'Unable to reach Genie right now.',
              isStreaming: false,
            }
          : m,
      );
      pushWorking();
    } finally {
      sendingRef.current = false;
      setStreaming(false);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className="relative flex w-full h-full bg-white overflow-hidden">
      {/* Main Full-Width Chat Column */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Slim Chat Header */}
        <div className="h-12 px-3 sm:px-5 border-b border-[#e8e2da] flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open chat history"
              title="Chat history"
              className="h-9 w-9 rounded-lg flex items-center justify-center text-[#1a1816] hover:bg-[#f8f6f3] transition-colors shrink-0"
            >
              <PanelLeft className="h-5 w-5" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={() => {
                void onNewThread();
                setOrderConfirm('none');
              }}
              aria-label="New chat"
              title="New chat"
              className="h-9 w-9 rounded-lg flex items-center justify-center text-[#66605a] hover:bg-[#f8f6f3] hover:text-[#1a1816] transition-colors shrink-0"
            >
              <SquarePen className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </button>

            <span className="ml-1 font-display text-[17px] font-semibold text-[#1a1816] truncate">
              {activeThread && activeThread.messages.length > 0
                ? activeThread.title
                : 'Genie assistant'}
            </span>
          </div>

          {/* Mobile cart bottom-sheet trigger */}
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="lg:hidden h-8 px-3 rounded-lg bg-[#fdf1ef] hover:bg-[#fae2de] text-[#e2372a] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>
              {cart.itemCount} · {formatRupees(cart.total)}
            </span>
          </button>
        </div>

        {/* Always-visible Active Diet & Allergen Safety Strip */}
        <div className="px-3 sm:px-5 py-1.5 bg-[#fcfbf9] border-b border-[#e8e2da] flex items-center gap-2 text-[11px] sm:text-xs text-[#66605a] shrink-0 overflow-x-auto no-scrollbar">
          <ShieldCheck className="h-3.5 w-3.5 text-[#1f6f4a] shrink-0" />
          <span className="font-semibold text-[#1a1816] whitespace-nowrap">
            {formatDietLabel(user.diet)}
          </span>
          <span className="text-[#d8d0c7]">·</span>
          <span className="whitespace-nowrap">
            {user.allergens.length > 0
              ? `No ${user.allergens.join(', ')}`
              : 'No allergens set'}
          </span>
          <span className="text-[#d8d0c7]">·</span>
          <span className="whitespace-nowrap">{user.city}</span>
          <span className="text-[#d8d0c7]">·</span>
          <span className="whitespace-nowrap tabular-nums">
            Budget {formatRupees(user.defaultBudget)}
          </span>
        </div>

        {/* Scrollable Conversation Area */}
        <div className="flex-1 min-h-0 overflow-y-auto bg-[#fcfbf9]">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5">
            {!activeThread || activeThread.messages.length === 0 ? (
              <div className="py-4 sm:py-10 text-center">
                <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1a1816] [text-wrap:balance]">
                  What can I order for you?
                </h1>
                <p className="mt-2 text-xs sm:text-sm text-[#66605a]">
                  {formatDietLabel(user.diet)} filter in {user.city}
                  {user.allergens.length > 0
                    ? ` · Excluding ${user.allergens.join(', ')}`
                    : ''}{' '}
                  · Explicit &ldquo;yes&rdquo; to place orders
                </p>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                  {STARTER_QUESTIONS.map((question) => (
                    <button
                      key={question}
                      type="button"
                      disabled={streaming}
                      onClick={() => void handleSend(question)}
                      className="p-3.5 rounded-2xl bg-white hover:bg-[#fdf1ef] hover:text-[#e2372a] disabled:opacity-50 text-sm font-medium text-[#1a1816] border border-[#e8e2da] hover:border-[#f5c7c2] transition-colors flex items-center justify-between gap-3"
                    >
                      <span>{question}</span>
                      <ChevronRight className="h-4 w-4 text-[#8c847c] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeThread.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  {/* Visible expandable tool-call trace rows */}
                  {msg.toolCalls && msg.toolCalls.length > 0 && (
                    <div className="mb-1.5 w-full space-y-1">
                      {msg.toolCalls.map((tc) => {
                        const open = Boolean(expandedTools[tc.id]);
                        const isModelSwitch = tc.call.startsWith('model:');
                        const isErr = Boolean(tc.isError);
                        return (
                          <div
                            key={tc.id}
                            className={`w-full rounded-lg border overflow-hidden transition-colors ${
                              isModelSwitch
                                ? 'bg-amber-50 border-amber-200 text-amber-900'
                                : isErr
                                  ? 'bg-[#fdf1ef] border-[#f5c7c2] text-[#a32218]'
                                  : 'bg-white border-[#e8e2da] text-[#66605a]'
                            }`}
                          >
                            <button
                              type="button"
                              aria-expanded={open}
                              onClick={() => toggleToolDetail(tc.id)}
                              className={`w-full text-left px-3 py-1.5 font-mono text-[11px] flex items-center justify-between gap-2 transition-colors ${
                                isModelSwitch
                                  ? 'hover:bg-amber-100/70'
                                  : isErr
                                    ? 'hover:bg-[#fae2de]/60'
                                    : 'hover:bg-[#f8f6f3]'
                              }`}
                            >
                              <span className="inline-flex items-center gap-1.5 truncate">
                                <Terminal
                                  className={`h-3 w-3 shrink-0 ${
                                    isModelSwitch
                                      ? 'text-amber-600'
                                      : isErr
                                        ? 'text-[#e2372a]'
                                        : 'text-[#8c847c]'
                                  }`}
                                />
                                <span className="truncate">{tc.call}</span>
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 font-medium shrink-0 ${
                                  isModelSwitch
                                    ? 'text-amber-900'
                                    : isErr
                                      ? 'text-[#a32218]'
                                      : 'text-[#1a1816]'
                                }`}
                              >
                                <span className="truncate max-w-[180px] sm:max-w-[260px]">
                                  → {tc.result.split('·')[0].trim()}
                                </span>
                                <ChevronDown
                                  className={`h-3 w-3 shrink-0 transition-transform ${
                                    isModelSwitch
                                      ? 'text-amber-600'
                                      : isErr
                                        ? 'text-[#e2372a]'
                                        : 'text-[#8c847c]'
                                  } ${open ? 'rotate-180' : ''}`}
                                />
                              </span>
                            </button>
                            {open && (
                              <div className="px-3 py-2 border-t border-current/10 bg-black/[0.02] font-mono text-[11px] space-y-2">
                                <div>
                                  <div className="text-[10px] font-semibold uppercase tracking-wide opacity-70 mb-0.5">
                                    Arguments
                                  </div>
                                  <pre className="whitespace-pre-wrap break-all text-[#1a1816]">
                                    {tc.args !== undefined
                                      ? JSON.stringify(tc.args, null, 2)
                                      : tc.call}
                                  </pre>
                                </div>
                                <div>
                                  <div className="text-[10px] font-semibold uppercase tracking-wide opacity-70 mb-0.5">
                                    Result
                                  </div>
                                  <pre className="whitespace-pre-wrap break-all max-h-48 overflow-y-auto text-[#1a1816]">
                                    {tc.rawResult !== undefined
                                      ? typeof tc.rawResult === 'string'
                                        ? tc.rawResult
                                        : JSON.stringify(tc.rawResult, null, 2)
                                      : tc.result}
                                  </pre>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Message bubble with streaming cursor */}
                  <div
                    className={`max-w-[90%] sm:max-w-[82%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[#e2372a] text-white rounded-br-sm'
                        : errorMsgIds[msg.id]
                          ? 'bg-[#fdf1ef] border border-[#f5c7c2] text-[#a32218] rounded-bl-sm'
                          : 'bg-white border border-[#e8e2da] text-[#1a1816] rounded-bl-sm'
                    }`}
                  >
                    {msg.text}
                    {msg.isStreaming && (
                      <span
                        className="inline-block w-1.5 h-4 ml-1 bg-[#e2372a] align-middle animate-pulse"
                        aria-hidden="true"
                      />
                    )}
                    {errorMsgIds[msg.id] && retryPayloads[msg.id] && (
                      <div className="mt-2">
                        <button
                          type="button"
                          disabled={streaming}
                          onClick={() => {
                            const retry = retryPayloads[msg.id];
                            if (!retry) return;
                            void handleSend(
                              retry.text,
                              retry.confirmAction,
                              msg.id,
                            );
                          }}
                          className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg bg-white border border-[#f5c7c2] text-[#a32218] hover:bg-[#fae2de] disabled:opacity-50 text-xs font-semibold transition-colors"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Retry
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Compact horizontal dish recommendations — capped at 3 distinct dishes */}
                  {msg.dishIds && msg.dishIds.length > 0 && (
                    <div className="mt-2.5 w-full space-y-2">
                      {(() => {
                        const seenIds = new Set<string>();
                        const seenNames = new Set<string>();
                        const uniqueIds: string[] = [];
                        for (const id of msg.dishIds) {
                          if (seenIds.has(id)) continue;
                          const cached = dishCache[id];
                          if (cached) {
                            const key = cached.name.trim().toLowerCase();
                            if (seenNames.has(key)) continue;
                            seenNames.add(key);
                          }
                          seenIds.add(id);
                          uniqueIds.push(id);
                          if (uniqueIds.length >= 3) break;
                        }
                        return uniqueIds;
                      })().map((dishId) => {
                        const dish = dishCache[dishId];
                        if (!dish) {
                          if (!hydratingIds[dishId]) return null;
                          return (
                            <div
                              key={dishId}
                              className="bg-white rounded-2xl border border-[#e8e2da] p-2.5 flex items-center gap-3"
                            >
                              <div className="h-16 w-20 rounded-xl bg-[#f2eee9] animate-pulse shrink-0" />
                              <div className="flex-1 space-y-2">
                                <div className="h-3 w-1/3 rounded bg-[#f2eee9] animate-pulse" />
                                <div className="h-4 w-2/3 rounded bg-[#f2eee9] animate-pulse" />
                              </div>
                            </div>
                          );
                        }
                        const qty =
                          cart.items.find((item) => item.dishId === dish.id)
                            ?.quantity ?? 0;
                        return (
                          <div
                            key={dish.id}
                            className="bg-white rounded-2xl border border-[#e8e2da] p-2.5 flex items-center gap-3"
                          >
                            <div className="h-16 w-20 rounded-xl overflow-hidden bg-[#f2eee9] shrink-0">
                              <DishImage
                                src={dish.imageUrl}
                                alt={dish.name}
                                className="w-full h-full"
                              />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-[11px] text-[#66605a] truncate">
                                {dish.restaurantName} ·{' '}
                                {formatVegTag(dish.veg_type, dish.jain_friendly)}
                              </p>
                              <p className="text-sm font-semibold text-[#1a1816] truncate">
                                {dish.name}
                              </p>
                              <div className="mt-1 flex items-center gap-2 text-[11px] text-[#66605a] tabular-nums">
                                <span className="inline-flex items-center gap-0.5 font-medium text-[#1a1816]">
                                  <Star className="h-3 w-3 fill-[#e2372a] text-[#e2372a]" />
                                  {dish.rating.toFixed(1)}
                                </span>
                                {dish.spice_level > 0 && (
                                  <span className="inline-flex items-center">
                                    {Array.from({
                                      length: Math.min(dish.spice_level, 5),
                                    }).map((_, i) => (
                                      <Flame
                                        key={i}
                                        className="h-3 w-3 fill-[#e2372a] text-[#e2372a]"
                                      />
                                    ))}
                                  </span>
                                )}
                                <span className="inline-flex items-center gap-0.5">
                                  <Clock className="h-3 w-3 text-[#8c847c]" />
                                  {dish.etaMinutes}m
                                </span>
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-1.5 shrink-0">
                              <span className="text-sm font-bold text-[#1a1816] tabular-nums">
                                {formatRupees(dish.price)}
                              </span>
                              {!dish.restaurantIsOpen ? (
                                <button
                                  type="button"
                                  disabled
                                  className="min-h-[30px] px-3 rounded-lg bg-[#f2eee9] text-[#8c847c] text-xs font-semibold"
                                >
                                  Closed
                                </button>
                              ) : qty > 0 ? (
                                <div className="inline-flex items-center gap-1 bg-[#fdf1ef] rounded-lg p-0.5">
                                  <button
                                    type="button"
                                    onClick={() => void onUpdateQty(dish.id, -1)}
                                    aria-label={`Remove one ${dish.name}`}
                                    className="h-6 w-6 rounded flex items-center justify-center text-[#e2372a] hover:bg-white transition-colors"
                                  >
                                    <Minus className="h-3 w-3" />
                                  </button>
                                  <span className="min-w-[18px] text-center text-xs font-bold text-[#e2372a] tabular-nums">
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => void onUpdateQty(dish.id, 1)}
                                    aria-label={`Add one more ${dish.name}`}
                                    className="h-6 w-6 rounded flex items-center justify-center text-[#e2372a] hover:bg-white transition-colors"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void onAddDish(dish)}
                                  className="min-h-[30px] px-3 rounded-lg bg-[#e2372a] hover:bg-[#c92d21] text-white text-xs font-semibold transition-colors"
                                >
                                  Add
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <span className="mt-1 text-[10px] text-[#8c847c] px-1">
                    {msg.timestamp}
                  </span>
                </div>
              ))
            )}
            <div ref={scrollEndRef} />
          </div>
        </div>

        {/* Bottom Dock: Pending confirm card + Suggested replies + Input */}
        <div className="shrink-0 bg-white border-t border-[#e8e2da] pb-[62px] md:pb-0">
          <div className="max-w-3xl mx-auto px-3 sm:px-6 pt-2 pb-2.5 space-y-2">
            {pendingConfirm && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#fdf1ef] border border-[#f5c7c2]">
                <div className="text-xs text-[#1a1816] min-w-0">
                  <span className="font-semibold">
                    {pendingConfirm.state === 'awaiting-second-yes'
                      ? 'High-value order — confirm again'
                      : 'Ready to place order'}
                  </span>
                  <span className="text-[#66605a] ml-2 tabular-nums">
                    {formatRupees(pendingConfirm.total)}
                    {pendingConfirm.eta > 0 ? ` · ETA ${pendingConfirm.eta} min` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={streaming}
                    onClick={() => void handleSend('cancel', 'cancel')}
                    className="min-h-[30px] px-3 rounded-lg bg-white border border-[#e8e2da] hover:bg-[#f8f6f3] text-xs font-semibold text-[#1a1816] disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={streaming}
                    onClick={() => void handleSend('yes', 'confirm')}
                    className="min-h-[30px] px-3 rounded-lg bg-[#e2372a] hover:bg-[#c92d21] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {pendingConfirm.state === 'awaiting-second-yes'
                      ? 'Confirm above ₹2,000'
                      : 'Confirm order'}
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {suggestedReplies.map((reply) => (
                <button
                  key={reply}
                  type="button"
                  disabled={streaming}
                  onClick={() => void handleSend(reply)}
                  className="min-h-[30px] px-3 rounded-full bg-[#f8f6f3] hover:bg-[#fdf1ef] hover:text-[#e2372a] disabled:opacity-50 text-xs font-medium text-[#1a1816] transition-colors whitespace-nowrap shrink-0"
                >
                  {reply}
                </button>
              ))}
            </div>

            {voiceError && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#fdf1ef] border border-[#f5c7c2] text-[#a32218] text-xs">
                <span className="truncate">{voiceError}</span>
                <button
                  type="button"
                  onClick={() => setVoiceError(null)}
                  aria-label="Dismiss voice error"
                  className="shrink-0 p-0.5 hover:opacity-70"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5 sm:gap-2 bg-[#f8f6f3] rounded-2xl px-2 py-1.5 border border-[#e8e2da] focus-within:border-[#e2372a] focus-within:bg-white transition-colors">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  recording
                    ? `Listening (${voiceLang})… tap stop to edit`
                    : orderConfirm !== 'none'
                      ? 'Type "yes" to confirm or "no" to cancel...'
                      : 'Ask Genie for dishes, prices, or place an order...'
                }
                aria-label="Message Genie"
                className="flex-1 resize-none max-h-24 px-2 py-1.5 bg-transparent text-sm text-[#1a1816] placeholder-[#8c847c] focus:outline-none min-w-0"
              />
              <div
                role="group"
                aria-label="Voice language"
                className="inline-flex items-center p-0.5 rounded-xl bg-white border border-[#e8e2da] shrink-0"
              >
                {(['en-IN', 'hi-IN'] as const).map((lang) => {
                  const active = voiceLang === lang;
                  return (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => handleSelectVoiceLang(lang)}
                      disabled={streaming}
                      aria-pressed={active}
                      aria-label={
                        lang === 'en-IN' ? 'English (India)' : 'Hindi (India)'
                      }
                      title={lang}
                      className={`h-8 px-2 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
                        active
                          ? 'bg-[#1a1816] text-white'
                          : 'text-[#66605a] hover:text-[#1a1816]'
                      }`}
                    >
                      {lang === 'en-IN' ? 'en-IN' : 'hi-IN'}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (recording) {
                    stopRecording();
                  } else {
                    startRecording();
                  }
                }}
                disabled={streaming}
                aria-label={
                  recording
                    ? 'Stop voice input'
                    : `Start voice input (${voiceLang})`
                }
                title={
                  recording
                    ? 'Stop listening'
                    : `Speak in ${voiceLang} (fills input)`
                }
                className={`h-9 w-9 rounded-xl flex items-center justify-center transition-colors shrink-0 disabled:opacity-50 ${
                  recording
                    ? 'bg-[#1a1816] text-white'
                    : 'bg-white border border-[#e8e2da] text-[#66605a] hover:text-[#e2372a] hover:border-[#f5c7c2]'
                }`}
              >
                {recording ? (
                  <Square className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleSend()}
                disabled={!input.trim() || streaming}
                aria-label="Send message"
                className="h-9 w-9 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] disabled:bg-[#d8d0c7] text-white flex items-center justify-center transition-colors shrink-0"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Live Cart Panel beside the Chat on Desktop */}
      <aside
        aria-label="Live cart"
        className="hidden lg:flex flex-col w-80 xl:w-[360px] h-full border-l border-[#e8e2da] bg-white shrink-0"
      >
        <div className="h-12 px-4 border-b border-[#e8e2da] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ShoppingBag className="h-4 w-4 text-[#e2372a] shrink-0" />
            <span className="font-display text-base font-semibold text-[#1a1816] truncate">
              Live cart
            </span>
            <span className="text-xs text-[#66605a] tabular-nums">
              ({cart.itemCount})
            </span>
          </div>
          {cart.itemCount > 0 && (
            <button
              type="button"
              onClick={() => void onClearCart()}
              aria-label="Clear cart"
              className="h-8 w-8 rounded-lg flex items-center justify-center text-[#8c847c] hover:bg-[#fdf1ef] hover:text-[#e2372a] transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <CartPanelContent
          cart={cart}
          user={user}
          compact
          onUpdateQty={(id, delta) => void onUpdateQty(id, delta)}
          onPlaceOrder={onPlaceOrder}
        />
      </aside>

      {/* Mobile Cart Bottom Sheet inside Chat */}
      {mobileCartOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-[#1a1816]/45 backdrop-blur-[2px]"
          onClick={() => setMobileCartOpen(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Live cart"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[82vh] bg-white rounded-t-3xl flex flex-col shadow-2xl overflow-hidden"
          >
            <div className="pt-2.5 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1 rounded-full bg-[#d8d0c7]" />
            </div>
            <div className="px-4 pb-3 border-b border-[#e8e2da] flex items-center justify-between">
              <span className="font-display text-lg font-semibold text-[#1a1816]">
                Cart · {cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'}
              </span>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                aria-label="Close cart"
                className="h-9 w-9 rounded-lg flex items-center justify-center text-[#66605a]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <CartPanelContent
              cart={cart}
              user={user}
              compact
              onUpdateQty={(id, delta) => void onUpdateQty(id, delta)}
              onPlaceOrder={async () => {
                await onPlaceOrder();
                setMobileCartOpen(false);
              }}
            />
          </aside>
        </div>
      )}

      {/* Collapsible Chat History Overlay Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-[#1a1816]/40 backdrop-blur-[2px]"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Chat history"
            onClick={(e) => e.stopPropagation()}
            className="w-[82%] max-w-xs h-full bg-white flex flex-col shadow-2xl"
          >
            <div className="px-4 py-3.5 border-b border-[#e8e2da] flex items-center justify-between">
              <span className="font-display text-lg font-semibold text-[#1a1816]">
                Chat history
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close chat history"
                className="h-9 w-9 rounded-lg flex items-center justify-center text-[#66605a] hover:bg-[#f8f6f3]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-3">
              <button
                type="button"
                onClick={() => {
                  void onNewThread();
                  setOrderConfirm('none');
                  setDrawerOpen(false);
                }}
                className="w-full min-h-[42px] rounded-xl bg-[#fdf1ef] hover:bg-[#fae2de] text-[#e2372a] text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="h-4 w-4" />
                <span>New chat</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-1">
              {threads.map((thread) => {
                const active = thread.id === activeThreadId;
                return (
                  <div
                    key={thread.id}
                    className={`flex items-center gap-1 px-2 py-1.5 rounded-xl transition-colors ${
                      active
                        ? 'bg-[#f8f6f3] text-[#1a1816]'
                        : 'text-[#66605a] hover:bg-[#f8f6f3]/60 hover:text-[#1a1816]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectThread(thread.id);
                        setOrderConfirm('none');
                        setDrawerOpen(false);
                      }}
                      className="flex-1 text-left px-1.5 py-1 min-w-0"
                    >
                      <div className="text-sm font-semibold truncate">
                        {thread.title}
                      </div>
                      <div className="text-xs text-[#8c847c] mt-0.5 tabular-nums">
                        {thread.updatedAt}
                      </div>
                    </button>
                    {threads.length > 1 && (
                      <button
                        type="button"
                        onClick={() => void onDeleteThread(thread.id)}
                        aria-label={`Delete ${thread.title}`}
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-[#8c847c] hover:text-[#e2372a] shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
