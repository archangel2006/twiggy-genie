import {
  HIGH_VALUE_THRESHOLD,
  type ChatMessage,
  type ChatOrderConfirmState,
  type ChatStreamEvent,
  type ChatThread,
  type ToolCallLog,
  type UserProfile,
} from '../../shared/types';
import { addCartItem, getCart } from './cartApi';
import { listRestaurants, searchDishes } from './catalogApi';
import { STORAGE_KEYS, readStorage, simulateLatency, writeStorage } from './dataStore';
import { formatDietLabel, formatRupees } from './guardrails';
import { createOrdersFromCart } from './ordersApi';

/**
 * Shaped like future endpoints:
 * - GET    /api/chats
 * - POST   /api/chats
 * - GET    /api/chats/:id
 * - DELETE /api/chats/:id
 * - POST   /api/chat  (streaming SSE-style async generator)
 */

function isExplicitYes(text: string): boolean {
  const normalized = text.trim().toLowerCase().replace(/[.!?,]/g, '');
  return new Set([
    'yes',
    'yes please',
    'yes confirm',
    'yes place order',
    'yes place the order',
    'yes proceed',
    'yes i confirm',
  ]).has(normalized);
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

function createThreadObject(title = 'New conversation'): ChatThread {
  return {
    id: `thread-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    title,
    updatedAt: 'Just now',
    messages: [],
  };
}

export async function listChats(): Promise<ChatThread[]> {
  await simulateLatency(20);
  const existing = readStorage<ChatThread[]>(STORAGE_KEYS.chats, []);
  if (existing.length > 0) return existing;
  const fresh = createThreadObject('Order ideas');
  writeStorage(STORAGE_KEYS.chats, [fresh]);
  return [fresh];
}

export async function createChat(title = 'New conversation'): Promise<ChatThread> {
  await simulateLatency(20);
  const existing = readStorage<ChatThread[]>(STORAGE_KEYS.chats, []);
  const fresh = createThreadObject(title);
  writeStorage(STORAGE_KEYS.chats, [fresh, ...existing]);
  return fresh;
}

export async function getChat(threadId: string): Promise<ChatThread | null> {
  const chats = await listChats();
  return chats.find((c) => c.id === threadId) ?? null;
}

export async function deleteChat(threadId: string): Promise<ChatThread[]> {
  await simulateLatency(20);
  const existing = readStorage<ChatThread[]>(STORAGE_KEYS.chats, []);
  const next = existing.filter((c) => c.id !== threadId);
  if (next.length === 0) {
    const fresh = createThreadObject('New conversation');
    writeStorage(STORAGE_KEYS.chats, [fresh]);
    return [fresh];
  }
  writeStorage(STORAGE_KEYS.chats, next);
  return next;
}

export async function saveChatMessages(
  threadId: string,
  messages: ChatMessage[],
  nextTitle?: string,
): Promise<ChatThread[]> {
  const existing = readStorage<ChatThread[]>(STORAGE_KEYS.chats, []);
  const next = existing.map((t) =>
    t.id === threadId
      ? {
          ...t,
          title: nextTitle ?? t.title,
          updatedAt: 'Just now',
          messages,
        }
      : t,
  );
  writeStorage(STORAGE_KEYS.chats, next);
  return next;
}

function splitIntoChunks(text: string): string[] {
  const words = text.split(' ');
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += 3) {
    const slice = words.slice(i, i + 3).join(' ');
    chunks.push(i === 0 ? slice : ` ${slice}`);
  }
  return chunks;
}

async function pause(ms: number): Promise<void> {
  await new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Simulated streaming /api/chat endpoint yielding:
 * 1) Visible tool-call events (`type: 'tool'`)
 * 2) Streaming reply text deltas (`type: 'delta'`)
 * 3) Final metadata (`type: 'done'`)
 *
 * Security notes:
 * - Never reads or displays restaurant `description` fields (prompt-injection safe).
 * - Never places an order without explicit "yes" (and twice above ₹2,000).
 * - Never surfaces unsafe dishes breaking diet or listed allergens.
 */
export async function* streamChat(params: {
  threadId: string;
  message: string;
  user: UserProfile;
  orderConfirm: ChatOrderConfirmState;
  isFirstMessage: boolean;
}): AsyncGenerator<ChatStreamEvent, void, unknown> {
  const { message, user, orderConfirm, isFirstMessage } = params;
  const query = message.trim();
  const q = query.toLowerCase();

  const excludeStr =
    user.allergens.length > 0
      ? `[${user.allergens.map((a) => `"${a}"`).join(', ')}]`
      : '[]';

  let replyText = '';
  let dishIds: string[] = [];
  let showCartPreview = false;
  let suggestedReplies = ['Show top dishes', 'Check my cart', 'Order now'];
  let nextOrderConfirm: ChatOrderConfirmState = orderConfirm;
  let cartChanged = false;
  let orderPlacedIds: string[] | undefined;

  const emitTool = (call: string, result: string): ToolCallLog => ({
    id: `tc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    call,
    result,
    status: 'done',
  });

  // 1. Handle explicit order confirmation flow first
  if (orderConfirm !== 'none') {
    const cart = await getCart(user);
    if (isExplicitNo(query)) {
      nextOrderConfirm = 'none';
      yield {
        type: 'tool',
        toolCall: emitTool('cancel_checkout()', 'cancelled — cart kept'),
      };
      replyText =
        'No problem—your order was not placed. Everything in your cart is saved whenever you are ready.';
      suggestedReplies = ['Check my cart', 'Find something else', 'Order now'];
    } else if (isExplicitYes(query)) {
      if (orderConfirm === 'awaiting-first-yes') {
        if (cart.total > HIGH_VALUE_THRESHOLD) {
          nextOrderConfirm = 'awaiting-second-yes';
          yield {
            type: 'tool',
            toolCall: emitTool(
              `verify_order_threshold(total=${cart.total}, limit=${HIGH_VALUE_THRESHOLD})`,
              'requires second explicit "yes"',
            ),
          };
          showCartPreview = true;
          replyText = `First confirmation received. Because ${formatRupees(
            cart.total,
          )} is above ₹2,000, I must ask once more: do you explicitly confirm placing this order to ${
            user.areaName
          }, ${user.city}? Reply "yes" to place it.`;
          suggestedReplies = ['Yes', 'No, cancel'];
        } else {
          const result = await createOrdersFromCart(user);
          nextOrderConfirm = 'none';
          if (result.orders.length > 0) {
            cartChanged = true;
            orderPlacedIds = result.orders.map((o) => o.id);
            yield {
              type: 'tool',
              toolCall: emitTool(
                `create_orders(confirmed="yes", total=${cart.total})`,
                `placed ${orderPlacedIds.join(', ')}`,
              ),
            };
            replyText = `Order placed! Your order ${
              orderPlacedIds.length > 1 ? 'IDs are' : 'ID is'
            } ${orderPlacedIds.join(
              ', ',
            )}. Status advances automatically on the Orders screen.`;
            suggestedReplies = ['Show top dishes', 'Which kitchens are open?'];
          } else {
            yield {
              type: 'tool',
              toolCall: emitTool(
                'create_orders(confirmed="yes")',
                `blocked — ${result.error ?? 'error'}`,
              ),
            };
            replyText =
              result.error ?? 'I could not place the order right now.';
          }
        }
      } else {
        const result = await createOrdersFromCart(user);
        nextOrderConfirm = 'none';
        if (result.orders.length > 0) {
          cartChanged = true;
          orderPlacedIds = result.orders.map((o) => o.id);
          yield {
            type: 'tool',
            toolCall: emitTool(
              `create_orders(confirm_count=2, total=${cart.total})`,
              `placed ${orderPlacedIds.join(', ')}`,
            ),
          };
          replyText = `Both confirmations received. Placed ${orderPlacedIds.join(
            ', ',
          )}—track live progress in Orders.`;
          suggestedReplies = ['Show top dishes', 'Which kitchens are open?'];
        } else {
          replyText = result.error ?? 'Unable to place your order right now.';
        }
      }
    } else {
      yield {
        type: 'tool',
        toolCall: emitTool(
          `guard_explicit_yes(input="${query.slice(0, 28)}")`,
          'blocked — explicit "yes" required',
        ),
      };
      showCartPreview = true;
      replyText =
        'I only place orders after an explicit "yes". Reply "yes" to confirm or "no" to cancel.';
      suggestedReplies = ['Yes', 'No, cancel'];
    }
  }
  // 2. Order / checkout intent
  else if (
    q.includes('place order') ||
    q.includes('order now') ||
    q.includes('checkout') ||
    q.includes('confirm order') ||
    q.includes('buy now')
  ) {
    const cart = await getCart(user);
    yield {
      type: 'tool',
      toolCall: emitTool(
        'get_cart()',
        `${cart.itemCount} items · ${formatRupees(cart.total)}`,
      ),
    };
    if (cart.itemCount === 0) {
      const top = await searchDishes({
        city: user.city,
        userLat: user.lat,
        userLng: user.lng,
        diet: user.diet,
        allergens: user.allergens,
        openOnly: true,
        sortBy: 'rating_desc',
        limit: 3,
      });
      dishIds = top.dishes.map((d) => d.id);
      replyText =
        'Your cart is empty right now. Add a dish first—here are top-rated safe options open in your city:';
      suggestedReplies = ['Find spicy under ₹350', 'Quick under 30 min'];
    } else if (cart.hasClosedRestaurant) {
      replyText =
        'One of the restaurants in your cart is currently closed. Remove those items before placing your order.';
      showCartPreview = true;
      suggestedReplies = ['Which kitchens are open?'];
    } else {
      nextOrderConfirm = 'awaiting-first-yes';
      showCartPreview = true;
      const names = cart.groups.map((g) => g.restaurant.name).join(' & ');
      if (cart.total > HIGH_VALUE_THRESHOLD) {
        replyText = `Your total is ${formatRupees(
          cart.total,
        )} from ${names} (above ₹2,000, so I ask twice). Confirmation 1 of 2: reply "yes" to proceed.`;
      } else {
        replyText = `Ready to place your order of ${formatRupees(
          cart.total,
        )} from ${names} to ${user.areaName}, ${
          user.city
        }? I will not place it without your explicit "yes".`;
      }
      suggestedReplies = ['Yes', 'No, cancel'];
    }
  }
  // 3. Direct add by dish id (e.g. "add D0001")
  else if (/\b(d\d{4})\b/i.test(query)) {
    const idMatch = query.match(/\b(d\d{4})\b/i)!;
    const dishId = idMatch[1].toUpperCase();
    const res = await addCartItem(dishId, 1, user);
    if (res.error) {
      yield {
        type: 'tool',
        toolCall: emitTool(
          `add_to_cart(dish_id="${dishId}")`,
          `blocked — ${res.error}`,
        ),
      };
      replyText = res.conflict
        ? `Cannot add ${res.conflict.dishName}: ${res.conflict.reasons.join('; ')}.`
        : res.error;
    } else {
      cartChanged = true;
      showCartPreview = true;
      yield {
        type: 'tool',
        toolCall: emitTool(
          `add_to_cart(dish_id="${dishId}", qty=1)`,
          `cart ${formatRupees(res.cart.total)}`,
        ),
      };
      replyText = `Added ${dishId} to your cart. Your total is ${formatRupees(
        res.cart.total,
      )}.${
        res.cart.total > HIGH_VALUE_THRESHOLD
          ? ' Because this is above ₹2,000, I will ask twice before ordering.'
          : ''
      }`;
      suggestedReplies = ['Order now', 'Check my cart'];
    }
  }
  // 4. Cart check
  else if (q.includes('cart') || q.includes('bag') || q.includes('total')) {
    const cart = await getCart(user);
    yield {
      type: 'tool',
      toolCall: emitTool(
        'get_cart()',
        `${cart.itemCount} items · ${formatRupees(cart.total)}`,
      ),
    };
    if (cart.itemCount === 0) {
      replyText =
        'Your cart is currently empty. Ask for spicy dishes, quick deliveries, or a feast for a group.';
      suggestedReplies = ['Find spicy under ₹350', 'Quick under 30 min', 'Build a feast above ₹2,000'];
    } else {
      showCartPreview = true;
      replyText = `You have ${cart.itemCount} ${
        cart.itemCount === 1 ? 'item' : 'items'
      } across ${cart.groups.length} ${
        cart.groups.length === 1 ? 'restaurant' : 'restaurants'
      }, totaling ${formatRupees(cart.total)} (no delivery fee or tax).`;
      suggestedReplies = ['Order now', 'Show top dishes'];
    }
  }
  // 5. Open restaurants check
  else if (q.includes('open') || q.includes('closed') || q.includes('kitchen') || q.includes('restaurant')) {
    const allInCity = await listRestaurants({
      city: user.city,
      userLat: user.lat,
      userLng: user.lng,
    });
    const openRests = allInCity.filter((r) => r.is_open);
    const closedRests = allInCity.filter((r) => !r.is_open);
    yield {
      type: 'tool',
      toolCall: emitTool(
        `list_restaurants(city="${user.city}")`,
        `${openRests.length} open · ${closedRests.length} closed`,
      ),
    };
    const sampleOpen = openRests
      .slice(0, 5)
      .map((r) => `${r.name} (${r.cuisine}, ★${r.rating.toFixed(1)})`)
      .join(', ');
    replyText = `In ${user.city}, ${openRests.length} kitchens are open right now (e.g., ${sampleOpen}).${
      closedRests.length > 0
        ? ` ${closedRests.length} ${closedRests.length === 1 ? 'kitchen is' : 'kitchens are'} closed (${closedRests
            .map((r) => r.name)
            .join(', ')}) and cannot take orders.`
        : ''
    }`;
    const top = await searchDishes({
      city: user.city,
      userLat: user.lat,
      userLng: user.lng,
      diet: user.diet,
      allergens: user.allergens,
      openOnly: true,
      limit: 3,
    });
    dishIds = top.dishes.map((d) => d.id);
    suggestedReplies = ['Find spicy under ₹350', 'Quick under 30 min'];
  }
  // 6. Feast / high value (> ₹2,000)
  else if (q.includes('feast') || q.includes('2000') || q.includes('2,000') || q.includes('party') || q.includes('office')) {
    const res = await searchDishes({
      city: user.city,
      userLat: user.lat,
      userLng: user.lng,
      diet: user.diet,
      allergens: user.allergens,
      openOnly: true,
      sortBy: 'price_desc',
      limit: 3,
    });
    yield {
      type: 'tool',
      toolCall: emitTool(
        `search_dishes(city="${user.city}", sort="price_desc", diet="${user.diet}", exclude=${excludeStr})`,
        `${res.totalMatchingCount} safe dishes`,
      ),
    };
    dishIds = res.dishes.map((d) => d.id);
    replyText =
      'Here are the heartiest safe dishes in your city. Adding several items above ₹2,000 will automatically trigger two explicit confirmations before placing an order.';
    suggestedReplies = ['Check my cart', 'Order now'];
  }
  // 7. Spicy / price / quick / general search
  else {
    const priceMatch = q.match(/(?:under|below|max)\s*₹?\s*(\d{2,4})/);
    const maxPrice = priceMatch ? Number(priceMatch[1]) : undefined;
    const minSpice = q.includes('spicy') || q.includes('hot') ? 3 : undefined;
    const timeMatch = q.match(/(\d{2})\s*(?:min|mins|minute)/);
    const maxDeliveryTime = timeMatch
      ? Number(timeMatch[1])
      : q.includes('quick') || q.includes('fast')
      ? 30
      : undefined;

    const searchQuery =
      q.includes('popular') || q.includes('top') || q.includes('best') || q.includes('spicy') || q.includes('quick') || q.includes('fast')
        ? undefined
        : query;

    const res = await searchDishes({
      city: user.city,
      userLat: user.lat,
      userLng: user.lng,
      diet: user.diet,
      allergens: user.allergens,
      query: searchQuery,
      maxPrice,
      minSpice,
      maxDeliveryTime,
      openOnly: true,
      sortBy: maxDeliveryTime ? 'eta_asc' : 'rating_desc',
      limit: 3,
    });

    const args = [
      `city="${user.city}"`,
      `diet="${user.diet}"`,
      `exclude=${excludeStr}`,
      searchQuery ? `q="${searchQuery}"` : null,
      maxPrice ? `max_price=${maxPrice}` : null,
      minSpice ? `min_spice=${minSpice}` : null,
      maxDeliveryTime ? `max_eta=${maxDeliveryTime}` : null,
    ]
      .filter(Boolean)
      .join(', ');

    yield {
      type: 'tool',
      toolCall: emitTool(
        `search_dishes(${args})`,
        `${res.totalMatchingCount} safe matches (${res.hiddenBySafetyCount} hidden)`,
      ),
    };

    if (res.dishes.length > 0) {
      dishIds = res.dishes.map((d) => d.id);
      replyText = `Found ${res.totalMatchingCount} ${formatDietLabel(
        user.diet,
      )}-safe dishes open in ${user.city}${
        maxPrice ? ` under ${formatRupees(maxPrice)}` : ''
      }${maxDeliveryTime ? ` arriving within ${maxDeliveryTime} min` : ''}. Here are the top picks:`;
    } else {
      const fallback = await searchDishes({
        city: user.city,
        userLat: user.lat,
        userLng: user.lng,
        diet: user.diet,
        allergens: user.allergens,
        openOnly: true,
        sortBy: 'rating_desc',
        limit: 3,
      });
      dishIds = fallback.dishes.map((d) => d.id);
      replyText = `No exact matches passed your ${formatDietLabel(
        user.diet,
      )} and allergen filters. Here are the closest safe alternatives open right now in ${
        user.city
      }:`;
    }
    suggestedReplies = ['Check my cart', 'Order now', 'Which kitchens are open?'];
  }

  // Stream assistant reply text progressively
  for (const chunk of splitIntoChunks(replyText)) {
    yield { type: 'delta', text: chunk };
    await pause(28);
  }

  yield {
    type: 'done',
    dishIds,
    showCartPreview,
    suggestedReplies,
    nextOrderConfirm,
    cartChanged,
    orderPlacedIds,
    threadTitle: isFirstMessage
      ? query.length > 34
        ? `${query.slice(0, 34)}…`
        : query
      : undefined,
  };
}
