import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  Minus,
  PanelLeft,
  Plus,
  Send,
  ShoppingBag,
  SquarePen,
  Star,
  Terminal,
  X,
} from 'lucide-react';
import {
  CartItem,
  DISHES,
  Dish,
  HIGH_VALUE_THRESHOLD,
  RESTAURANTS,
  UserProfile,
  computeCartTotals,
  dietLabel,
  formatRupees,
  getDishById,
  getRestaurantById,
  isDishSafeForUser,
} from '../data/bengaluruData';
import { DishImage } from './DishImage';

export interface ToolCallLog {
  id: string;
  call: string;
  result: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  toolCalls?: ToolCallLog[];
  dishIds?: string[];
  showCartPreview?: boolean;
  timestamp: string;
}

export interface ChatThread {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

type OrderConfirmState = 'none' | 'awaiting-first-yes' | 'awaiting-second-yes';

interface ChatViewProps {
  user: UserProfile;
  cart: CartItem[];
  onAddDish: (dish: Dish) => { added: boolean; reason?: string };
  onUpdateQty: (dishId: string, delta: number) => void;
  onPlaceOrder: () => string | null;
  onOpenCart: () => void;
  threads: ChatThread[];
  activeThreadId: string;
  onSelectThread: (id: string) => void;
  onNewThread: () => void;
  onAppendMessages: (
    threadId: string,
    newMessages: ChatMessage[],
    nextTitle?: string,
  ) => void;
}

const STARTER_QUESTIONS = [
  'Find spicy dishes under ₹400',
  'What is quick under 28 min?',
  'Build a feast above ₹2,000',
  'Which kitchens are open now?',
];

function nowLabel(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function isExplicitYes(text: string): boolean {
  const normalized = text.trim().toLowerCase().replace(/[.!?,]/g, '');
  const allowed = new Set([
    'yes',
    'yes please',
    'yes confirm',
    'yes place order',
    'yes place the order',
    'yes proceed',
    'yes i confirm',
  ]);
  return allowed.has(normalized);
}

function isExplicitNo(text: string): boolean {
  const normalized = text.trim().toLowerCase().replace(/[.!?,]/g, '');
  return (
    normalized === 'no' ||
    normalized === 'cancel' ||
    normalized === 'no thanks' ||
    normalized === 'stop'
  );
}

export function ChatView({
  user,
  cart,
  onAddDish,
  onUpdateQty,
  onPlaceOrder,
  onOpenCart,
  threads,
  activeThreadId,
  onSelectThread,
  onNewThread,
  onAppendMessages,
}: ChatViewProps) {
  // Collapsed by default so the full screen belongs to the conversation
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [input, setInput] = useState('');
  const [orderConfirm, setOrderConfirm] = useState<OrderConfirmState>('none');
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [suggestedReplies, setSuggestedReplies] = useState<string[]>([
    'Show popular dishes',
    'Check my cart',
    'Order now',
  ]);

  const scrollEndRef = useRef<HTMLDivElement>(null);

  const activeThread =
    threads.find((thread) => thread.id === activeThreadId) ?? threads[0];

  const cartTotals = computeCartTotals(cart);
  const cartRestaurants = Array.from(
    new Map(
      cart
        .map((item) => {
          const dish = getDishById(item.dishId);
          const rest = dish ? getRestaurantById(dish.restaurantId) : undefined;
          return rest ? ([rest.id, rest] as const) : null;
        })
        .filter((entry): entry is readonly [string, NonNullable<ReturnType<typeof getRestaurantById>>] => entry !== null),
    ).values(),
  );
  const cartRestaurant = cartRestaurants[0];
  const closedCartRestaurant = cartRestaurants.find((r) => !r.isOpen);
  const cartRestSummary = cartRestaurants.map((r) => r.name).join(' & ');

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length]);

  useEffect(() => {
    if (cart.length === 0 && orderConfirm !== 'none') {
      setOrderConfirm('none');
    }
  }, [cart.length, orderConfirm]);

  const toggleToolDetail = (id: string) => {
    setExpandedTools((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const generateAssistantResponse = (rawText: string) => {
    const query = rawText.trim();
    const q = query.toLowerCase();
    const ts = nowLabel();

    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text: query,
      timestamp: ts,
    };

    const safeDishes = DISHES.filter((d) =>
      isDishSafeForUser(d, user.diet, user.allergies),
    );
    const excludeSummary =
      user.allergies.length > 0
        ? `[${user.allergies.map((a) => `"${a}"`).join(', ')}]`
        : '[]';

    const toolCalls: ToolCallLog[] = [];
    let replyText = '';
    let matchedDishIds: string[] = [];
    let showCartPreview = false;
    let nextSuggestions: string[] = [
      'Show popular dishes',
      'Check my cart',
      'Order now',
    ];

    // 1. Handle explicit order confirmation stages first
    if (orderConfirm !== 'none') {
      if (isExplicitNo(query)) {
        setOrderConfirm('none');
        toolCalls.push({
          id: `tc-${Date.now()}-c`,
          call: 'cancel_checkout_prompt()',
          result: 'cancelled — cart kept intact',
        });
        replyText =
          'No problem—I have not placed your order. Your cart is still saved whenever you are ready.';
        nextSuggestions = ['Check my cart', 'Find something cheaper', 'Place order'];
      } else if (isExplicitYes(query)) {
        if (orderConfirm === 'awaiting-first-yes') {
          if (cartTotals.total > HIGH_VALUE_THRESHOLD) {
            setOrderConfirm('awaiting-second-yes');
            toolCalls.push({
              id: `tc-${Date.now()}-chk`,
              call: `verify_order_threshold(total=${cartTotals.total}, limit=${HIGH_VALUE_THRESHOLD})`,
              result: 'requires second explicit "yes"',
            });
            replyText = `Thank you for the first confirmation. Because ${formatRupees(
              cartTotals.total,
            )} is above ₹2,000, please confirm one more time: place this order from ${
              cartRestaurant?.name
            } to ${user.address}? Reply "yes" to place it.`;
            showCartPreview = true;
            nextSuggestions = ['Yes', 'No, cancel'];
          } else {
            const placedId = onPlaceOrder();
            setOrderConfirm('none');
            if (placedId) {
              toolCalls.push({
                id: `tc-${Date.now()}-ord`,
                call: `place_order(confirmed="yes", total=${cartTotals.total})`,
                result: `created ${placedId}`,
              });
              replyText = `Order confirmed and placed. Your order ID is ${placedId}—you can track live preparation on the Orders screen.`;
              nextSuggestions = ['Find desserts', 'What is open now?'];
            } else {
              replyText =
                'I could not place the order because the restaurant is closed or your cart is empty.';
            }
          }
        } else {
          const placedId = onPlaceOrder();
          setOrderConfirm('none');
          if (placedId) {
            toolCalls.push({
              id: `tc-${Date.now()}-ord2`,
              call: `place_order(confirm_count=2, confirmed="yes", total=${cartTotals.total})`,
              result: `created ${placedId}`,
            });
            replyText = `Both confirmations received. Your high-value order ${placedId} is now placed and heading to ${cartRestaurant?.name}.`;
            nextSuggestions = ['Show desserts', 'Start a new order'];
          } else {
            replyText = 'Unable to place the order right now. Please check your cart.';
          }
        }
      } else {
        toolCalls.push({
          id: `tc-${Date.now()}-guard`,
          call: `guard_explicit_yes(input="${query}")`,
          result: 'blocked — explicit "yes" required',
        });
        replyText =
          'To keep orders safe, I can only place your order when you reply with an explicit "yes" (or type "no" to cancel).';
        showCartPreview = true;
        nextSuggestions = ['Yes', 'No, cancel'];
      }
    }
    // 2. Request to place order / checkout
    else if (
      q.includes('place order') ||
      q.includes('order now') ||
      q.includes('checkout') ||
      q.includes('confirm order') ||
      q.includes('buy now')
    ) {
      if (cart.length === 0) {
        toolCalls.push({
          id: `tc-${Date.now()}-empty`,
          call: 'get_cart()',
          result: '0 items',
        });
        replyText =
          'Your cart is currently empty. Add a dish first—here are top-rated options that match your diet and allergies.';
        matchedDishIds = safeDishes
          .filter((d) => getRestaurantById(d.restaurantId)?.isOpen)
          .sort((a, b) => b.rating - a.rating)
          .slice(0, 3)
          .map((d) => d.id);
        nextSuggestions = [
          'Find spicy dishes under ₹400',
          'What is quick under 28 min?',
        ];
      } else if (closedCartRestaurant) {
        toolCalls.push({
          id: `tc-${Date.now()}-closed`,
          call: `check_restaurant_status(id="${closedCartRestaurant.id}")`,
          result: `closed (${closedCartRestaurant.hoursNote})`,
        });
        replyText = `${closedCartRestaurant.name} is currently closed, so I cannot place this order until it is removed.`;
        showCartPreview = true;
        nextSuggestions = ['Which kitchens are open now?'];
      } else {
        setOrderConfirm('awaiting-first-yes');
        showCartPreview = true;
        const overLimit = cartTotals.total > HIGH_VALUE_THRESHOLD;
        toolCalls.push({
          id: `tc-${Date.now()}-pre`,
          call: `get_cart(total=${cartTotals.total}, open=true)`,
          result: overLimit
            ? `${cartTotals.itemCount} items · exceeds ₹2,000 (2 confirmations)`
            : `${cartTotals.itemCount} items · ready`,
        });
        replyText = overLimit
          ? `Your cart total is ${formatRupees(
              cartTotals.total,
            )}, which is above ₹2,000. I will ask you twice. Confirmation 1 of 2: reply "yes" to continue.`
          : `Ready to place your order of ${formatRupees(
              cartTotals.total,
            )} from ${cartRestSummary} to ${
              user.address
            }? I will not place it without your explicit "yes".`;
        nextSuggestions = ['Yes', 'No, cancel'];
      }
    }
    // 3. Check cart
    else if (q.includes('cart') || q.includes('bag') || q.includes('subtotal')) {
      toolCalls.push({
        id: `tc-${Date.now()}-cart`,
        call: 'get_cart()',
        result: `${cartTotals.itemCount} items · ${formatRupees(cartTotals.total)}`,
      });
      if (cart.length === 0) {
        replyText =
          'Your cart is empty right now. Ask me for something spicy, quick, or a feast for the table.';
        nextSuggestions = STARTER_QUESTIONS.slice(0, 3);
      } else {
        showCartPreview = true;
        replyText = `Here is your current cart from ${cartRestSummary}. Total to pay is ${formatRupees(
          cartTotals.total,
        )}.${
          cartTotals.total > HIGH_VALUE_THRESHOLD
            ? ' Since this exceeds ₹2,000, I will ask you to confirm twice before placing it.'
            : ''
        }`;
        nextSuggestions = ['Order now', 'Find desserts', 'Show popular dishes'];
      }
    }
    // 4. Open restaurants query
    else if (q.includes('open') || q.includes('closed') || q.includes('kitchen')) {
      const openRests = RESTAURANTS.filter((r) => r.isOpen);
      const closedRests = RESTAURANTS.filter((r) => !r.isOpen);
      toolCalls.push({
        id: `tc-${Date.now()}-rest`,
        call: 'list_restaurants(city="Bengaluru")',
        result: `${openRests.length} open · ${closedRests.length} closed`,
      });
      replyText = `Right now ${openRests.length} kitchens are open: ${openRests
        .map((r) => `${r.name} (${r.neighborhood}, ${r.deliveryTimeMins} min)`)
        .join(', ')}. Closed and blocked from ordering: ${closedRests
        .map((r) => `${r.name} — ${r.hoursNote}`)
        .join('; ')}.`;
      matchedDishIds = safeDishes
        .filter((d) => getRestaurantById(d.restaurantId)?.isOpen)
        .slice(0, 3)
        .map((d) => d.id);
      nextSuggestions = [
        'Find spicy dishes under ₹400',
        'What is quick under 28 min?',
      ];
    }
    // 5. Feast / high-value (> Rs 2,000) query
    else if (
      q.includes('feast') ||
      q.includes('2,000') ||
      q.includes('2000') ||
      q.includes('party') ||
      q.includes('family')
    ) {
      const feasts = safeDishes
        .filter((d) => getRestaurantById(d.restaurantId)?.isOpen)
        .sort((a, b) => b.price - a.price)
        .slice(0, 3);
      toolCalls.push({
        id: `tc-${Date.now()}-feast`,
        call: `search_dishes(sort="price_desc", diet="${user.diet}", exclude=${excludeSummary}, open_only=true)`,
        result: `${feasts.length} large format dishes`,
      });
      if (feasts.length === 0) {
        replyText =
          'No family-sized dishes match your strict diet and allergen settings right now.';
      } else {
        matchedDishIds = feasts.map((d) => d.id);
        replyText =
          'Here are our largest shareable boxes matching your diet and allergy safety rules. Going above ₹2,000 triggers two confirmations before ordering.';
      }
      nextSuggestions = ['Check my cart', 'Order now', 'What is quick under 28 min?'];
    }
    // 6. Spicy query
    else if (q.includes('spicy') || q.includes('chilli') || q.includes('hot')) {
      const priceMatch = q.match(/(\d{3,4})/);
      const maxPrice = priceMatch ? Number(priceMatch[1]) : 1500;
      const spicy = safeDishes.filter(
        (d) =>
          d.spiceLevel >= 2 &&
          d.price <= maxPrice &&
          getRestaurantById(d.restaurantId)?.isOpen,
      );
      toolCalls.push({
        id: `tc-${Date.now()}-spice`,
        call: `search_dishes(min_spice=2, max_price=${maxPrice}, diet="${user.diet}", exclude=${excludeSummary})`,
        result: `${spicy.length} safe matches`,
      });
      if (spicy.length === 0) {
        replyText = `I couldn't find spicy dishes under ${formatRupees(
          maxPrice,
        )} that satisfy your ${dietLabel(user.diet)} and allergen settings.`;
      } else {
        matchedDishIds = spicy.slice(0, 3).map((d) => d.id);
        replyText = `Found ${spicy.length} spicy ${dietLabel(
          user.diet,
        )}-safe dishes from open kitchens${
          maxPrice < 1500 ? ` under ${formatRupees(maxPrice)}` : ''
        }:`;
      }
      nextSuggestions = ['Check my cart', 'What is quick under 28 min?', 'Order now'];
    }
    // 7. Quick / delivery time query
    else if (
      q.includes('quick') ||
      q.includes('fast') ||
      q.includes('min') ||
      q.includes('soon')
    ) {
      const timeMatch = q.match(/(\d{2})/);
      const maxTime = timeMatch ? Number(timeMatch[1]) : 28;
      const quick = safeDishes
        .filter(
          (d) =>
            d.deliveryTimeMins <= maxTime &&
            getRestaurantById(d.restaurantId)?.isOpen,
        )
        .sort((a, b) => a.deliveryTimeMins - b.deliveryTimeMins);
      toolCalls.push({
        id: `tc-${Date.now()}-time`,
        call: `search_dishes(max_delivery_min=${maxTime}, diet="${user.diet}", exclude=${excludeSummary}, open_only=true)`,
        result: `${quick.length} matches`,
      });
      if (quick.length === 0) {
        replyText = `No open-kitchen dishes under ${maxTime} min match your diet and allergies.`;
      } else {
        matchedDishIds = quick.slice(0, 3).map((d) => d.id);
        replyText = `These arrive in ${maxTime} minutes or less and match your safety filters:`;
      }
      nextSuggestions = ['Check my cart', 'Find spicy dishes under ₹400', 'Order now'];
    }
    // 8. Popular dishes shortcut
    else if (q.includes('popular') || q.includes('best') || q.includes('top')) {
      const top = safeDishes
        .filter((d) => getRestaurantById(d.restaurantId)?.isOpen)
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 3);
      toolCalls.push({
        id: `tc-${Date.now()}-top`,
        call: `search_dishes(sort="rating_desc", diet="${user.diet}", exclude=${excludeSummary})`,
        result: `${top.length} top dishes`,
      });
      matchedDishIds = top.map((d) => d.id);
      replyText = `Here are the highest-rated ${dietLabel(
        user.diet,
      )}-safe dishes open right now in Bengaluru:`;
      nextSuggestions = ['Check my cart', 'Order now', 'Find spicy dishes under ₹400'];
    }
    // 9. General keyword search over safe Bengaluru dishes
    else {
      const words = q.split(/\s+/).filter((w) => w.length > 2);
      const matches = safeDishes.filter((d) => {
        const rest = getRestaurantById(d.restaurantId);
        const hay = `${d.name} ${d.description} ${d.category} ${d.cuisine} ${rest?.name ?? ''}`.toLowerCase();
        return words.some((w) => hay.includes(w));
      });

      const openMatches = matches.filter(
        (d) => getRestaurantById(d.restaurantId)?.isOpen,
      );
      const closedMatch = matches.find(
        (d) => !getRestaurantById(d.restaurantId)?.isOpen,
      );

      toolCalls.push({
        id: `tc-${Date.now()}-gen`,
        call: `search_dishes(query="${query}", diet="${user.diet}", exclude=${excludeSummary})`,
        result: `${openMatches.length} open${closedMatch ? ', 1 closed' : ''}`,
      });

      if (openMatches.length > 0) {
        matchedDishIds = openMatches.slice(0, 3).map((d) => d.id);
        replyText = `Here are the best ${dietLabel(
          user.diet,
        )}-safe options from open kitchens matching "${query}":`;
      } else if (closedMatch) {
        const closedRest = getRestaurantById(closedMatch.restaurantId);
        replyText = `${closedRest?.name} serves "${closedMatch.name}", but they are currently closed (${closedRest?.hoursNote}) so I cannot add it to your cart.`;
      } else {
        const fallback = safeDishes
          .filter((d) => getRestaurantById(d.restaurantId)?.isOpen)
          .sort((a, b) => b.rating - a.rating)
          .slice(0, 3);
        matchedDishIds = fallback.map((d) => d.id);
        replyText = `No exact match for "${query}" within your diet and allergy filters. Here are top-rated safe dishes open right now:`;
      }
      nextSuggestions = [
        'Check my cart',
        'Order now',
        'Which kitchens are open now?',
      ];
    }

    const assistantMsg: ChatMessage = {
      id: `msg-a-${Date.now() + 1}`,
      role: 'assistant',
      text: replyText,
      toolCalls,
      dishIds: matchedDishIds,
      showCartPreview,
      timestamp: nowLabel(),
    };

    const nextTitle =
      activeThread && activeThread.messages.length === 0
        ? query.length > 34
          ? `${query.slice(0, 34)}…`
          : query
        : undefined;

    onAppendMessages(activeThreadId, [userMsg, assistantMsg], nextTitle);
    setSuggestedReplies(nextSuggestions);
  };

  const handleSend = (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content) return;
    setInput('');
    generateAssistantResponse(content);
  };

  const handleInlineAdd = (dish: Dish) => {
    const outcome = onAddDish(dish);
    const rest = getRestaurantById(dish.restaurantId);
    if (outcome.added) {
      const updatedTotal = computeCartTotals([
        ...cart.filter((i) => i.dishId !== dish.id),
        {
          dishId: dish.id,
          quantity: (cart.find((i) => i.dishId === dish.id)?.quantity ?? 0) + 1,
        },
      ]).total;
      const msg: ChatMessage = {
        id: `msg-a-add-${Date.now()}`,
        role: 'assistant',
        text: `Added ${dish.name} from ${rest?.name} to your cart.${
          updatedTotal > HIGH_VALUE_THRESHOLD
            ? ' Your cart is now above ₹2,000, so I will ask you twice before placing the order.'
            : ''
        }`,
        toolCalls: [
          {
            id: `tc-add-${Date.now()}`,
            call: `add_to_cart(dish_id="${dish.id}", price=${dish.price})`,
            result: `cart total ${formatRupees(updatedTotal)}`,
          },
        ],
        showCartPreview: true,
        timestamp: nowLabel(),
      };
      onAppendMessages(activeThreadId, [msg]);
      setSuggestedReplies(['Order now', 'Check my cart', 'Find desserts']);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="relative flex flex-col w-full h-full bg-white overflow-hidden">
      {/* Slim Full-Width Chat Bar (minimal vertical footprint) */}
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
              onNewThread();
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

        <button
          type="button"
          onClick={onOpenCart}
          className="h-8 px-3 rounded-lg bg-[#f8f6f3] hover:bg-[#f2eee9] text-[#1a1816] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums"
        >
          <ShoppingBag className="h-3.5 w-3.5 text-[#e2372a]" />
          <span>{formatRupees(cartTotals.total)}</span>
        </button>
      </div>

      {/* Full-Screen Scrollable Message Area */}
      <div className="flex-1 min-h-0 overflow-y-auto bg-[#fcfbf9]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5">
          {!activeThread || activeThread.messages.length === 0 ? (
            <div className="py-4 sm:py-10 text-center">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1a1816] [text-wrap:balance]">
                What can I order for you?
              </h1>
              <p className="mt-2 text-xs sm:text-sm text-[#66605a]">
                {dietLabel(user.diet)} filter
                {user.allergies.length > 0
                  ? ` · Excluding ${user.allergies.join(', ')}`
                  : ''}{' '}
                · Visible tool calls · Explicit &ldquo;yes&rdquo; to place orders
              </p>

              {/* Four starter questions in a 2x2 grid */}
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                {STARTER_QUESTIONS.map((question) => (
                  <button
                    key={question}
                    type="button"
                    onClick={() => handleSend(question)}
                    className="p-3.5 rounded-2xl bg-white hover:bg-[#fdf1ef] hover:text-[#e2372a] text-sm font-medium text-[#1a1816] border border-[#e8e2da] hover:border-[#f5c7c2] transition-colors flex items-center justify-between gap-3"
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
                {/* Visible tool-call lines */}
                {msg.toolCalls && msg.toolCalls.length > 0 && (
                  <div className="mb-1.5 w-full space-y-1">
                    {msg.toolCalls.map((tc) => {
                      const open = expandedTools[tc.id];
                      return (
                        <button
                          key={tc.id}
                          type="button"
                          onClick={() => toggleToolDetail(tc.id)}
                          className="w-full text-left px-3 py-1.5 rounded-lg bg-white border border-[#e8e2da] hover:bg-[#f8f6f3] font-mono text-[11px] text-[#66605a] flex items-center justify-between gap-2 transition-colors"
                        >
                          <span className="inline-flex items-center gap-1.5 truncate">
                            <Terminal className="h-3 w-3 text-[#8c847c] shrink-0" />
                            <span className="truncate">{tc.call}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 text-[#1a1816] font-medium shrink-0">
                            <span>
                              → {open ? tc.result : tc.result.split('·')[0].trim()}
                            </span>
                            <ChevronDown
                              className={`h-3 w-3 text-[#8c847c] transition-transform ${
                                open ? 'rotate-180' : ''
                              }`}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Message bubble */}
                <div
                  className={`max-w-[90%] sm:max-w-[82%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#e2372a] text-white rounded-br-sm'
                      : 'bg-white border border-[#e8e2da] text-[#1a1816] rounded-bl-sm'
                  }`}
                >
                  {msg.text}
                </div>

                {/* Compact horizontal dish recommendations so multiple cards fit cleanly on screen */}
                {msg.dishIds && msg.dishIds.length > 0 && (
                  <div className="mt-2.5 w-full space-y-2">
                    {msg.dishIds.map((dishId) => {
                      const dish = getDishById(dishId);
                      if (!dish) return null;
                      const rest = getRestaurantById(dish.restaurantId);
                      const qty =
                        cart.find((item) => item.dishId === dish.id)?.quantity ??
                        0;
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
                              {rest?.name} · {dietLabel(dish.diet)}
                            </p>
                            <p className="text-sm font-semibold text-[#1a1816] truncate">
                              {dish.name}
                            </p>
                            <div className="mt-1 flex items-center gap-2 text-[11px] text-[#66605a] tabular-nums">
                              <span className="inline-flex items-center gap-0.5 font-medium text-[#1a1816]">
                                <Star className="h-3 w-3 fill-[#e2372a] text-[#e2372a]" />
                                {dish.rating.toFixed(1)}
                              </span>
                              {dish.spiceLevel > 0 && (
                                <span className="inline-flex items-center">
                                  {Array.from({ length: dish.spiceLevel }).map(
                                    (_, i) => (
                                      <Flame
                                        key={i}
                                        className="h-3 w-3 fill-[#e2372a] text-[#e2372a]"
                                      />
                                    ),
                                  )}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-0.5">
                                <Clock className="h-3 w-3 text-[#8c847c]" />
                                {dish.deliveryTimeMins}m
                              </span>
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <span className="text-sm font-bold text-[#1a1816] tabular-nums">
                              {formatRupees(dish.price)}
                            </span>
                            {!rest?.isOpen ? (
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
                                  onClick={() => onUpdateQty(dish.id, -1)}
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
                                  onClick={() => onUpdateQty(dish.id, 1)}
                                  aria-label={`Add one more ${dish.name}`}
                                  className="h-6 w-6 rounded flex items-center justify-center text-[#e2372a] hover:bg-white transition-colors"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleInlineAdd(dish)}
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

                {/* Inline Cart Preview */}
                {msg.showCartPreview && cart.length > 0 && (
                  <div className="mt-2.5 w-full max-w-md rounded-2xl border border-[#e8e2da] bg-white p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#1a1816] truncate">
                        Cart preview · {cartRestSummary || cartRestaurant?.name}
                      </span>
                      <button
                        type="button"
                        onClick={onOpenCart}
                        className="font-semibold text-[#e2372a] hover:underline"
                      >
                        Open cart
                      </button>
                    </div>
                    <div className="space-y-1 text-xs text-[#66605a]">
                      {cart.map((item) => {
                        const dish = getDishById(item.dishId);
                        if (!dish) return null;
                        return (
                          <div
                            key={item.dishId}
                            className="flex justify-between gap-2 tabular-nums"
                          >
                            <span className="truncate">
                              {item.quantity}× {dish.name}
                            </span>
                            <span className="text-[#1a1816] font-medium shrink-0">
                              {formatRupees(dish.price * item.quantity)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="pt-2 border-t border-[#f2eee9] flex justify-between text-sm font-bold text-[#1a1816] tabular-nums">
                      <span>Total (incl. fees &amp; GST)</span>
                      <span>{formatRupees(cartTotals.total)}</span>
                    </div>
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

      {/* Bottom Dock: Suggested Replies + Slim Input */}
      <div className="shrink-0 bg-white border-t border-[#e8e2da] pb-[62px] md:pb-0">
        <div className="max-w-3xl mx-auto px-3 sm:px-6 pt-2 pb-2.5 space-y-2">
          {/* Suggested replies */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {suggestedReplies.map((reply) => (
              <button
                key={reply}
                type="button"
                onClick={() => handleSend(reply)}
                className="min-h-[30px] px-3 rounded-full bg-[#f8f6f3] hover:bg-[#fdf1ef] hover:text-[#e2372a] text-xs font-medium text-[#1a1816] transition-colors whitespace-nowrap shrink-0"
              >
                {reply}
              </button>
            ))}
          </div>

          {/* Input box */}
          <div className="flex items-center gap-2 bg-[#f8f6f3] rounded-2xl px-2 py-1.5 border border-[#e8e2da] focus-within:border-[#e2372a] focus-within:bg-white transition-colors">
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                orderConfirm !== 'none'
                  ? 'Type "yes" to confirm or "no" to cancel...'
                  : 'Ask Genie for dishes, prices, or place an order...'
              }
              aria-label="Message Genie"
              className="flex-1 resize-none max-h-24 px-2 py-1.5 bg-transparent text-sm text-[#1a1816] placeholder-[#8c847c] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => handleSend()}
              disabled={!input.trim()}
              aria-label="Send message"
              className="h-9 w-9 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] disabled:bg-[#d8d0c7] text-white flex items-center justify-center transition-colors shrink-0"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Chat History Overlay Drawer (works seamlessly on mobile & desktop) */}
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
                className="h-9 w-9 rounded-lg flex items-center justify-center text-[#66605a] hover:bg-[#f8f6f3] hover:text-[#1a1816]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-3">
              <button
                type="button"
                onClick={() => {
                  onNewThread();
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
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      onSelectThread(thread.id);
                      setOrderConfirm('none');
                      setDrawerOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors ${
                      active
                        ? 'bg-[#f8f6f3] text-[#1a1816]'
                        : 'text-[#66605a] hover:bg-[#f8f6f3]/60 hover:text-[#1a1816]'
                    }`}
                  >
                    <div className="text-sm font-semibold truncate">
                      {thread.title}
                    </div>
                    <div className="text-xs text-[#8c847c] mt-0.5 tabular-nums">
                      {thread.updatedAt}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
