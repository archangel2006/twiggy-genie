import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  Loader2,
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
  ToolCallDetail,
  ToolCallDetailItem,
  ToolCallLog,
  UserProfile,
} from '../../../shared/types';
import {
  formatDietLabel,
  formatRupees,
  formatVegTag,
  getDishesByIds,
  streamChat,
  transcribeAudio,
} from '../../api';
import { CartPanelContent } from '../cart/CartPanelContent';
import { DishImage } from '../layout/DishImage';

const MAX_RECORD_SECONDS = 30;
const RECORD_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

function isModelSwitchTrace(tc: ToolCallLog): boolean {
  return (
    tc.name === 'model_switch' ||
    tc.call.startsWith('model:') ||
    tc.call === 'Taking longer, switching model'
  );
}

function formatPlainValue(val: unknown): string {
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'string') return val.trim();
  return '';
}

function getLegacyPlainDetail(tc: ToolCallLog): ToolCallDetail {
  if (tc.detail && (tc.detail.filters?.length || tc.detail.results?.length || tc.detail.note)) {
    return tc.detail;
  }

  const filters: ToolCallDetailItem[] = [];
  const results: ToolCallDetailItem[] = [];
  const args = tc.args ?? {};
  const raw =
    tc.rawResult && typeof tc.rawResult === 'object'
      ? (tc.rawResult as Record<string, unknown>)
      : {};

  if (typeof args.cuisine === 'string' && args.cuisine.trim()) {
    filters.push({ label: 'Cuisine', value: args.cuisine.trim() });
  }
  if (typeof args.query === 'string' && args.query.trim()) {
    filters.push({ label: 'Search', value: args.query.trim() });
  }
  if (args.veg_only === true) {
    filters.push({ label: 'Diet', value: 'Veg only' });
  }
  if (typeof args.max_price === 'number' && args.max_price > 0) {
    filters.push({ label: 'Max price', value: `₹${args.max_price}` });
  }
  if (typeof args.min_rating === 'number' && args.min_rating > 0) {
    filters.push({ label: 'Rating', value: `${args.min_rating}+ stars` });
  }
  if (typeof args.max_eta === 'number' && args.max_eta > 0) {
    filters.push({ label: 'Delivery time', value: `Under ${args.max_eta} min` });
  }
  if (args.open_only === true) {
    filters.push({ label: 'Availability', value: 'Open now' });
  }
  if (typeof args.quantity === 'number' && args.quantity > 0) {
    filters.push({ label: 'Quantity', value: String(args.quantity) });
  }

  if (Array.isArray(raw.restaurants)) {
    for (const r of raw.restaurants.slice(0, 8)) {
      const rec = r as Record<string, unknown>;
      const name = formatPlainValue(rec.name ?? rec.restaurant_name);
      if (!name) continue;
      const meta: string[] = [];
      const cuisine = formatPlainValue(rec.cuisine);
      if (cuisine) meta.push(cuisine);
      if (typeof rec.eta_minutes === 'number') meta.push(`${rec.eta_minutes} min`);
      results.push({ label: name, value: meta.join(' · ') || 'Open' });
    }
  } else if (Array.isArray(raw.dishes)) {
    for (const d of raw.dishes.slice(0, 8)) {
      const rec = d as Record<string, unknown>;
      const name = formatPlainValue(rec.name);
      if (!name) continue;
      const price = typeof rec.price === 'number' ? `₹${rec.price}` : 'Available';
      results.push({ label: name, value: price });
    }
  } else if (Array.isArray(raw.orders)) {
    for (const o of raw.orders.slice(0, 5)) {
      const rec = o as Record<string, unknown>;
      const rName = formatPlainValue(rec.restaurant_name) || 'Order';
      const total = typeof rec.total === 'number' ? `₹${rec.total}` : 'Placed';
      results.push({ label: rName, value: total });
    }
  } else {
    const cartObj = (raw.cart && typeof raw.cart === 'object'
      ? (raw.cart as Record<string, unknown>)
      : raw) as Record<string, unknown>;
    if (Array.isArray(cartObj.items)) {
      for (const item of cartObj.items.slice(0, 8)) {
        const rec = item as Record<string, unknown>;
        const name = formatPlainValue(rec.name ?? rec.dish_name);
        if (!name) continue;
        const qty = typeof rec.quantity === 'number' ? rec.quantity : 1;
        const lineTotal =
          typeof rec.line_total === 'number'
            ? `₹${rec.line_total}`
            : typeof rec.price === 'number'
              ? `₹${rec.price}`
              : 'In cart';
        results.push({ label: `${qty} × ${name}`, value: lineTotal });
      }
    }
    if (typeof raw.total === 'number' && !Array.isArray(raw.items)) {
      results.push({ label: 'Total', value: `₹${raw.total}` });
    }
    if (typeof raw.eta === 'number' && raw.eta > 0) {
      results.push({ label: 'Estimated arrival', value: `${raw.eta} min` });
    }
  }

  return {
    ...(filters.length > 0 ? { filters } : {}),
    ...(results.length > 0 ? { results } : {}),
  };
}

function formatPlainToolLine(tc: ToolCallLog): string {
  // Already formatted plain trace from server
  if (
    !tc.call.includes('(') &&
    !tc.call.includes('_') &&
    !tc.result.includes('_') &&
    !/\b[A-Z]{2,}_[A-Z0-9_]+\b/.test(tc.result)
  ) {
    const cleanResult = tc.result.trim();
    return cleanResult ? `${tc.call}: ${cleanResult}` : tc.call;
  }

  // Fallback for legacy persisted chat_messages rows
  const detail = getLegacyPlainDetail(tc);
  const name = tc.name ?? tc.call.split('(')[0].trim();
  const labelMap: Record<string, string> = {
    search_restaurants: 'Searched restaurants',
    get_menu: 'Checked menu',
    add_to_cart: 'Updated cart',
    view_cart: 'Checked cart',
    preview_order: 'Prepared order preview',
    place_order: 'Placed order',
    track_order: 'Checked order status',
    cancel_order: 'Cancelled order',
    list_orders: 'Checked order history',
    get_usual: 'Checked usual dishes',
  };
  const prefix = labelMap[name] ?? 'Checked details';
  if (name === 'search_restaurants' && detail.filters && detail.filters.length > 0) {
    const filterSummary = detail.filters
      .slice(0, 3)
      .map((f) =>
        f.label === 'Max price'
          ? `under ${f.value}`
          : f.label === 'Diet'
            ? 'veg'
            : f.value.toLowerCase(),
      )
      .join(', ');
    const count = detail.results?.length ?? 0;
    return `Searched ${filterSummary}${count > 0 ? `: ${count} ${count === 1 ? 'restaurant' : 'restaurants'}` : ''}`;
  }
  const cleanResult = tc.result
    .replace(/\b[A-Z][A-Z0-9_]{3,}\b(?:\s*[:·-]\s*)?/g, '')
    .replace(/\b[RDO]\d{3,}\b/g, '')
    .replace(/\s*\(s\)/g, 's')
    .replace(/\s*\(es\)/g, 'es')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleanResult ? `${prefix}: ${cleanResult}` : prefix;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result ?? '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function formatRecordTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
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
  onThreadsChange: React.Dispatch<React.SetStateAction<ChatThread[]>>;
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
  const [transcribing, setTranscribing] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [switchingModel, setSwitchingModel] = useState(false);

  const scrollEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sendingRef = useRef(false);
  const sendEpochRef = useRef(0);
  const requestedDishIdsRef = useRef<Set<string>>(new Set());
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const cancelRecordingRef = useRef(false);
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

  const cleanupRecorderMedia = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const stream = mediaStreamRef.current;
    mediaStreamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
  };

  const stopRecording = (discard = false) => {
    cancelRecordingRef.current = discard;
    const rec = mediaRecorderRef.current;
    setRecording(false);
    setRecordSeconds(0);
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        cleanupRecorderMedia();
      }
    } else {
      cleanupRecorderMedia();
    }
  };

  useEffect(() => {
    return () => {
      cancelRecordingRef.current = true;
      const rec = mediaRecorderRef.current;
      mediaRecorderRef.current = null;
      if (rec && rec.state !== 'inactive') {
        try {
          rec.stop();
        } catch {
          // Ignore stop errors on unmount
        }
      }
      cleanupRecorderMedia();
    };
  }, []);

  const startRecording = async () => {
    if (recording || transcribing || streaming) return;
    setVoiceError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setVoiceError(
        'Voice recording is not supported in this browser. Try a recent version of Chrome, Edge, or Safari.',
      );
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setVoiceError(
          'Microphone access was denied. Allow mic permission to record.',
        );
      } else if (name === 'NotFoundError') {
        setVoiceError('No microphone was found on this device.');
      } else {
        setVoiceError('Could not access your microphone. Please try again.');
      }
      return;
    }

    const supportedMime = RECORD_MIME_CANDIDATES.find((m) => {
      try {
        return MediaRecorder.isTypeSupported(m);
      } catch {
        return false;
      }
    });

    let recorder: MediaRecorder;
    try {
      recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);
    } catch {
      for (const track of stream.getTracks()) track.stop();
      setVoiceError('Could not start audio recording on this device.');
      return;
    }

    cancelRecordingRef.current = false;
    audioChunksRef.current = [];
    mediaStreamRef.current = stream;
    mediaRecorderRef.current = recorder;
    const captureEpoch = sendEpochRef.current;

    recorder.ondataavailable = (ev: BlobEvent) => {
      if (ev.data && ev.data.size > 0) {
        audioChunksRef.current.push(ev.data);
      }
    };

    recorder.onerror = () => {
      cleanupRecorderMedia();
      mediaRecorderRef.current = null;
      setRecording(false);
      setRecordSeconds(0);
      setVoiceError('Recording stopped unexpectedly. Please try again.');
    };

    recorder.onstop = () => {
      const chunks = audioChunksRef.current;
      audioChunksRef.current = [];
      const effectiveMime =
        recorder.mimeType || supportedMime || 'audio/webm';
      mediaRecorderRef.current = null;
      cleanupRecorderMedia();
      setRecording(false);
      setRecordSeconds(0);

      if (cancelRecordingRef.current) return;
      if (chunks.length === 0) {
        setVoiceError('No audio was captured. Please try again.');
        return;
      }

      const blob = new Blob(chunks, { type: effectiveMime });
      if (blob.size < 200) {
        setVoiceError('Recording was too short. Please hold a moment and speak.');
        return;
      }

      void (async () => {
        setTranscribing(true);
        try {
          const b64 = await blobToBase64(blob);
          const transcript = (await transcribeAudio(b64, effectiveMime)).trim();
          // Guard against late transcripts re-inserting text after user sent a message
          if (sendEpochRef.current !== captureEpoch) return;
          if (!transcript) {
            setVoiceError('Could not catch any speech. Please try again.');
            return;
          }
          // Fill the input box only — never auto-send
          setInput((prev) => {
            const existing = prev.trim();
            return existing ? `${existing} ${transcript}` : transcript;
          });
          textareaRef.current?.focus();
        } catch (err) {
          if (sendEpochRef.current !== captureEpoch) return;
          const msg =
            err instanceof Error
              ? err.message
              : 'Voice transcription failed. Please try again.';
          setVoiceError(msg);
        } finally {
          setTranscribing(false);
        }
      })();
    };

    try {
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      const startedAt = Date.now();
      recordTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setRecordSeconds(elapsed);
        if (elapsed >= MAX_RECORD_SECONDS) {
          stopRecording(false);
        }
      }, 500);
    } catch {
      cleanupRecorderMedia();
      mediaRecorderRef.current = null;
      setRecording(false);
      setVoiceError('Could not start audio recording. Please try again.');
    }
  };

  const handleSend = async (
    rawText?: string,
    confirmAction?: 'confirm' | 'cancel',
    replaceErrorMsgId?: string,
  ) => {
    const isManualInputSend =
      rawText === undefined && !confirmAction && !replaceErrorMsgId;
    const content = (
      rawText ??
      (confirmAction === 'confirm'
        ? 'yes'
        : confirmAction === 'cancel'
          ? 'cancel'
          : input)
    ).trim();
    if (!content || sendingRef.current || streaming || !activeThread) return;

    if (recording) stopRecording(true);

    // Synchronous single-flight lock prevents double sends before React re-renders
    sendingRef.current = true;
    if (isManualInputSend) {
      sendEpochRef.current += 1;
      setInput('');
      if (textareaRef.current) {
        textareaRef.current.value = '';
        textareaRef.current.style.height = 'auto';
      }
    }
    setSwitchingModel(false);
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
      const snapshot = workingMessages;
      onThreadsChange((currentThreads) =>
        currentThreads.map((t) => {
          if (t.id !== activeThread.id) return t;
          // Preserve any live order status lines appended by SSE during the turn
          const liveOrderMsgs = t.messages.filter(
            (m) => m.id.startsWith('live-') && !snapshot.some((s) => s.id === m.id),
          );
          return {
            ...t,
            title: nextTitle ?? t.title,
            updatedAt: 'Just now',
            messages: [...snapshot, ...liveOrderMsgs],
          };
        }),
      );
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
          if (isModelSwitchTrace(event.toolCall)) {
            setSwitchingModel(true);
            continue;
          }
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
      setSwitchingModel(false);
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
                  {/* Plain-language expandable trace rows (legacy model-switch entries hidden) */}
                  {(() => {
                    const visibleTools = (msg.toolCalls ?? []).filter(
                      (tc) => !isModelSwitchTrace(tc),
                    );
                    if (visibleTools.length === 0) return null;
                    return (
                      <div className="mb-1.5 w-full space-y-1">
                        {visibleTools.map((tc) => {
                          const open = Boolean(expandedTools[tc.id]);
                          const isErr = Boolean(tc.isError);
                          const plainLine = formatPlainToolLine(tc);
                          const detail = getLegacyPlainDetail(tc);
                          const hasDetail = Boolean(
                            detail.filters?.length ||
                              detail.results?.length ||
                              detail.note,
                          );
                          return (
                            <div
                              key={tc.id}
                              className={`w-full rounded-xl border overflow-hidden transition-colors ${
                                isErr
                                  ? 'bg-[#fdf1ef] border-[#f5c7c2] text-[#a32218]'
                                  : 'bg-white border-[#e8e2da] text-[#66605a]'
                              }`}
                            >
                              <button
                                type="button"
                                aria-expanded={open}
                                onClick={() => toggleToolDetail(tc.id)}
                                className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors ${
                                  isErr
                                    ? 'hover:bg-[#fae2de]/60'
                                    : 'hover:bg-[#f8f6f3]'
                                }`}
                              >
                                <span className="truncate font-medium text-[#1a1816]">
                                  {plainLine}
                                </span>
                                <ChevronDown
                                  className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                                    isErr ? 'text-[#e2372a]' : 'text-[#8c847c]'
                                  } ${open ? 'rotate-180' : ''}`}
                                />
                              </button>
                              {open && (
                                <div className="px-3 py-2.5 border-t border-current/10 bg-[#fcfbf9] text-xs space-y-2.5">
                                  {detail.filters && detail.filters.length > 0 && (
                                    <div>
                                      <p className="text-[11px] font-semibold text-[#66605a] mb-1">
                                        Filters
                                      </p>
                                      <dl className="space-y-1">
                                        {detail.filters.map((item, idx) => (
                                          <div
                                            key={`${item.label}-${idx}`}
                                            className="flex items-baseline justify-between gap-3"
                                          >
                                            <dt className="text-[#66605a] shrink-0">
                                              {item.label}
                                            </dt>
                                            <dd className="text-[#1a1816] font-medium text-right">
                                              {item.value}
                                            </dd>
                                          </div>
                                        ))}
                                      </dl>
                                    </div>
                                  )}
                                  {detail.results && detail.results.length > 0 && (
                                    <div>
                                      <p className="text-[11px] font-semibold text-[#66605a] mb-1">
                                        Results
                                      </p>
                                      <dl className="space-y-1 max-h-48 overflow-y-auto">
                                        {detail.results.map((item, idx) => (
                                          <div
                                            key={`${item.label}-${idx}`}
                                            className="flex items-baseline justify-between gap-3"
                                          >
                                            <dt className="text-[#1a1816] font-medium truncate">
                                              {item.label}
                                            </dt>
                                            <dd className="text-[#66605a] text-right shrink-0 tabular-nums">
                                              {item.value}
                                            </dd>
                                          </div>
                                        ))}
                                      </dl>
                                    </div>
                                  )}
                                  {detail.note && (
                                    <p className="text-[#a32218] font-medium">
                                      {detail.note}
                                    </p>
                                  )}
                                  {!hasDetail && (
                                    <p className="text-[#66605a]">
                                      {plainLine}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {/* Transient notice shown only while switching models during an active turn */}
                  {msg.isStreaming && streaming && switchingModel && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium"
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600 shrink-0" />
                      <span>Taking longer, switching model…</span>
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

            <div className="flex items-end gap-2 bg-[#f8f6f3] rounded-2xl p-2 border border-[#e8e2da] focus-within:border-[#e2372a] focus-within:bg-white transition-colors">
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  const el = e.target;
                  el.style.height = 'auto';
                  el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
                }}
                onKeyDown={handleKeyDown}
                placeholder={
                  recording
                    ? `Recording ${formatRecordTime(recordSeconds)}… tap stop`
                    : transcribing
                      ? 'Transcribing voice…'
                      : orderConfirm !== 'none'
                        ? 'Type "yes" to confirm or "no" to cancel…'
                        : 'Ask Genie for dishes or place an order…'
                }
                aria-label="Message Genie"
                className="flex-1 resize-none min-h-[42px] max-h-28 px-3 py-2 bg-transparent text-base sm:text-sm leading-snug text-[#1a1816] placeholder-[#8c847c] focus:outline-none min-w-0"
              />
              <button
                type="button"
                onClick={() => {
                  if (recording) {
                    stopRecording(false);
                  } else {
                    void startRecording();
                  }
                }}
                disabled={streaming || transcribing}
                aria-label={
                  recording
                    ? 'Stop voice recording'
                    : transcribing
                      ? 'Transcribing voice'
                      : 'Record voice message'
                }
                title={
                  recording
                    ? `Stop (${formatRecordTime(recordSeconds)})`
                    : transcribing
                      ? 'Transcribing…'
                      : 'Record voice (fills input)'
                }
                className={`h-10 w-10 rounded-xl flex items-center justify-center transition-colors shrink-0 disabled:opacity-50 ${
                  recording
                    ? 'bg-[#1a1816] text-white'
                    : 'bg-white border border-[#e8e2da] text-[#66605a] hover:text-[#e2372a] hover:border-[#f5c7c2]'
                }`}
              >
                {transcribing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : recording ? (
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
                className="h-10 w-10 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] disabled:bg-[#d8d0c7] text-white flex items-center justify-center transition-colors shrink-0"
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
