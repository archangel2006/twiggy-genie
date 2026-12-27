import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CanonicalOrderStatus,
  CartSummary,
  ChatThread,
  Dish,
  OrderNotification,
  OrderRecord,
  UnsafeDishConflict,
  UserProfile,
} from '../shared/types';
import {
  addCartItem,
  cancelOrder,
  checkCartItemsSafetyLocally,
  clearCart,
  createChat,
  createOrdersFromCart,
  deleteChat,
  getCart,
  getMe,
  getRestaurantMenu,
  listChats,
  listOrders,
  logout,
  subscribeOrderStream,
  updateCartItemQuantity,
  updateMe,
} from './api';
import { getAuthToken } from './api/httpClient';
import { AuthOnboarding } from './components/auth/AuthOnboarding';
import { CartDrawer } from './components/cart/CartDrawer';
import { ChatView } from './components/chat/ChatView';
import { NavShell, type AppTab } from './components/layout/NavShell';
import { LandingView } from './components/home/LandingView';
import { HomeView } from './components/menu/HomeView';
import { OrdersView } from './components/orders/OrdersView';
import { ProfileView } from './components/profile/ProfileView';
import { SafetyConflictModal } from './components/profile/SafetyConflictModal';

type PendingConflict =
  | {
      kind: 'profile';
      nextProfile: UserProfile;
      conflicts: UnsafeDishConflict[];
    }
  | {
      kind: 'reorder';
      order: OrderRecord;
      safeDishEntries: { dishId: string; quantity: number }[];
      conflicts: UnsafeDishConflict[];
    };

const EMPTY_CART: CartSummary = {
  items: [],
  groups: [],
  itemCount: 0,
  total: 0,
  hasClosedRestaurant: false,
  requiresDoubleConfirm: false,
};

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [cart, setCart] = useState<CartSummary>(EMPTY_CART);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>('');
  const [cartOpen, setCartOpen] = useState(false);
  const [pendingConflict, setPendingConflict] = useState<PendingConflict | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<OrderNotification[]>([]);
  const lastOrderStatusRef = useRef<Map<string, string>>(new Map());
  const orderChatMapRef = useRef<Map<string, string>>(new Map());
  const seenNotificationsRef = useRef<Set<string>>(new Set());
  const threadsRef = useRef<ChatThread[]>(threads);
  threadsRef.current = threads;

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Initial boot through src/api/ — run independent fetches in parallel when token exists
  useEffect(() => {
    let active = true;
    async function bootstrap() {
      const hasToken = Boolean(getAuthToken());
      if (!hasToken) {
        if (active) setBooting(false);
        return;
      }
      const [me, cartData, orderData, chatData] = await Promise.all([
        getMe(),
        getCart().catch(() => EMPTY_CART),
        listOrders().catch(() => []),
        listChats().catch(() => []),
      ]);
      if (!active) return;
      if (!me) {
        setUser(null);
        setBooting(false);
        return;
      }
      let resolvedChats = chatData;
      if (resolvedChats.length === 0) {
        const fresh = await createChat('Order ideas').catch(() => null);
        resolvedChats = fresh ? [fresh] : [];
      }
      setUser(me);
      setCart(cartData);
      setOrders(orderData);
      for (const ch of resolvedChats) {
        if (ch.lastOrderId) {
          orderChatMapRef.current.set(ch.lastOrderId, ch.id);
        }
      }
      setThreads(resolvedChats);
      setActiveThreadId(resolvedChats[0]?.id ?? '');
      setBooting(false);
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const refreshCart = useCallback(
    async (targetUser?: UserProfile | null) => {
      const summary = await getCart(targetUser ?? user);
      setCart(summary);
    },
    [user],
  );

  const refreshOrders = useCallback(async () => {
    const synced = await listOrders();
    setOrders(synced);
  }, []);

  // Automatically advance live order statuses over time (no manual button)
  const hasLiveOrders = orders.some(
    (o) => o.status !== 'Delivered' && o.status !== 'Cancelled',
  );

  useEffect(() => {
    if (!user || !hasLiveOrders) return;
    const statusLabel: Record<string, string> = {
      PLACED: 'Placed',
      ACCEPTED: 'Accepted',
      PREPARING: 'Preparing',
      OUT_FOR_DELIVERY: 'Out for delivery',
      DELIVERED: 'Delivered',
      CANCELLED: 'Cancelled',
    };
    const unsubscribe = subscribeOrderStream((event) => {
      void refreshOrders();
      const prev = lastOrderStatusRef.current.get(event.order_id);
      lastOrderStatusRef.current.set(event.order_id, event.status);
      if (prev && prev !== event.status) {
        const dedupeKey = `${event.order_id}:${event.status}`;
        if (seenNotificationsRef.current.has(dedupeKey)) return;
        seenNotificationsRef.current.add(dedupeKey);

        const label = statusLabel[event.status] ?? event.status;
        const statusLine = `Order ${event.order_id} from ${event.restaurant_name} is now ${label} (ETA ${event.eta_minutes} min).`;
        const nowTime = new Date().toLocaleTimeString('en-IN', {
          hour: 'numeric',
          minute: '2-digit',
        });

        // Scope the single live status line strictly to the chat that placed this order
        const placingChatId =
          orderChatMapRef.current.get(event.order_id) ??
          threadsRef.current.find((t) => t.lastOrderId === event.order_id)?.id;

        setNotifications((curr) => [
          {
            id: dedupeKey,
            orderId: event.order_id,
            restaurantName: event.restaurant_name,
            status: event.status as CanonicalOrderStatus,
            statusLabel: label,
            etaMinutes: event.eta_minutes,
            message: statusLine,
            timestamp: nowTime,
            read: false,
            chatId: placingChatId,
          },
          ...curr.slice(0, 29),
        ]);

        if (placingChatId) {
          const lineMsgId = `live-${event.order_id}`;
          setThreads((current) =>
            current.map((t) => {
              if (t.id !== placingChatId) return t;
              const existingIdx = t.messages.findIndex((m) => m.id === lineMsgId);
              const nextMsg = {
                id: lineMsgId,
                role: 'assistant' as const,
                text: `Live update: ${statusLine}`,
                timestamp: nowTime,
              };
              const nextMessages =
                existingIdx >= 0
                  ? t.messages.map((m, i) => (i === existingIdx ? nextMsg : m))
                  : [...t.messages, nextMsg];
              return {
                ...t,
                updatedAt: 'Just now',
                messages: nextMessages,
              };
            }),
          );
        }
      }
    });
    const timer = window.setInterval(() => {
      void refreshOrders();
    }, 15_000);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
    };
  }, [user, hasLiveOrders, refreshOrders]);

  const handleAuthComplete = async (completedUser: UserProfile) => {
    setUser(completedUser);
    const [updatedCart, orderData, chatData] = await Promise.all([
      getCart(completedUser).catch(() => EMPTY_CART),
      listOrders().catch(() => []),
      listChats().catch(() => []),
    ]);
    let resolvedChats = chatData;
    if (resolvedChats.length === 0) {
      const fresh = await createChat('Order ideas').catch(() => null);
      resolvedChats = fresh ? [fresh] : [];
    }
    setCart(updatedCart);
    setOrders(orderData);
    for (const ch of resolvedChats) {
      if (ch.lastOrderId) {
        orderChatMapRef.current.set(ch.lastOrderId, ch.id);
      }
    }
    setThreads(resolvedChats);
    setActiveThreadId(resolvedChats[0]?.id ?? '');
    setActiveTab('home');
  };

  const handleSaveProfile = async (nextProfile: UserProfile) => {
    if (cart.items.length > 0) {
      const conflicts = checkCartItemsSafetyLocally(
        cart,
        nextProfile.diet,
        nextProfile.allergens,
      );
      if (conflicts.length > 0) {
        setPendingConflict({
          kind: 'profile',
          nextProfile,
          conflicts,
        });
        return;
      }
    }

    const saved = await updateMe(nextProfile);
    setUser(saved);
    await refreshCart(saved);
    showToast('Preferences saved.');
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setCart(EMPTY_CART);
    setOrders([]);
    setThreads([]);
    setActiveThreadId('');
    setNotifications([]);
    lastOrderStatusRef.current.clear();
    orderChatMapRef.current.clear();
    seenNotificationsRef.current.clear();
    setCartOpen(false);
    setActiveTab('home');
  };

  const handleAddDish = async (dish: Dish) => {
    if (!user) return;
    const existingQty =
      cart.items.find((item) => item.dishId === dish.id)?.quantity ?? 0;
    const result = await addCartItem(dish.id, 1, user, existingQty);
    setCart(result.cart);
    if (result.error) {
      showToast(result.error);
      return;
    }
    showToast(`Added ${dish.name} to cart.`);
  };

  const handleUpdateQty = async (dishId: string, delta: number) => {
    const updated = await updateCartItemQuantity(dishId, delta, user);
    setCart(updated);
  };

  const handleClearCart = async () => {
    const updated = await clearCart(user);
    setCart(updated);
    showToast('Cart cleared.');
  };

  const handlePlaceOrder = async () => {
    if (!user) return;
    const result = await createOrdersFromCart(user, {
      confirmHighValue: cart.requiresDoubleConfirm,
    });
    if (result.conflicts && result.conflicts.length > 0) {
      setPendingConflict({
        kind: 'profile',
        nextProfile: user,
        conflicts: result.conflicts,
      });
      return;
    }
    if (result.error) {
      showToast(result.error);
      return;
    }
    await refreshCart(user);
    await refreshOrders();
    setCartOpen(false);
    setActiveTab('orders');
    showToast(
      result.orders.length > 1
        ? `Placed ${result.orders.length} kitchen orders.`
        : result.orders[0]
          ? `Order ${result.orders[0].id} placed.`
          : 'Order placed.',
    );
  };

  const handleCancelOrder = async (orderId: string) => {
    const res = await cancelOrder(orderId);
    if (res.error) {
      showToast(res.error);
      return;
    }
    await refreshOrders();
    showToast(`Order ${orderId} cancelled.`);
  };

  const handleReorder = async (order: OrderRecord) => {
    if (!user) return;
    let menu;
    try {
      menu = await getRestaurantMenu(order.restaurantId);
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : `${order.restaurantName} is unavailable in your city.`,
      );
      return;
    }
    if (!menu.restaurant || !menu.restaurant.is_open) {
      showToast(`${order.restaurantName} is currently closed and cannot take orders.`);
      return;
    }

    const safeDishIds = new Set(menu.dishes.map((d) => d.id));
    const conflicts: UnsafeDishConflict[] = order.items
      .filter((item) => !safeDishIds.has(item.dishId))
      .map((item) => ({
        dishId: item.dishId,
        dishName: item.name,
        restaurantName: order.restaurantName,
        reasons: ['Conflicts with your current diet or allergen rules'],
      }));
    const safeDishEntries = order.items
      .filter((item) => safeDishIds.has(item.dishId))
      .map((item) => ({ dishId: item.dishId, quantity: item.quantity }));

    if (conflicts.length > 0) {
      setPendingConflict({
        kind: 'reorder',
        order,
        safeDishEntries,
        conflicts,
      });
      return;
    }

    for (const entry of safeDishEntries) {
      const res = await addCartItem(entry.dishId, entry.quantity, user);
      if (res.error) {
        showToast(res.error);
      }
    }
    await refreshCart(user);
    setCartOpen(true);
    showToast(`Added ${order.restaurantName} items to your cart.`);
  };

  const handleConflictRemoveItems = async () => {
    if (!pendingConflict || !user) return;

    if (pendingConflict.kind === 'profile') {
      const saved = await updateMe({
        ...pendingConflict.nextProfile,
        removeConflicting: true,
      });
      setUser(saved);
      await refreshCart(saved);
      setPendingConflict(null);
      showToast('Unsafe items removed and profile saved.');
      return;
    }

    // Reorder: add only safe items, skip unsafe ones
    if (pendingConflict.safeDishEntries.length === 0) {
      setPendingConflict(null);
      showToast('No safe items remained from that order.');
      return;
    }

    for (const entry of pendingConflict.safeDishEntries) {
      await addCartItem(entry.dishId, entry.quantity, user);
    }
    await refreshCart(user);
    setPendingConflict(null);
    setCartOpen(true);
    showToast('Added safe items only to your cart.');
  };

  const handleConflictEditProfile = () => {
    setPendingConflict(null);
    setCartOpen(false);
    setActiveTab('profile');
  };

  const handleNewThread = async () => {
    const fresh = await createChat();
    const updated = await listChats();
    setThreads(updated);
    setActiveThreadId(fresh.id);
  };

  const handleDeleteThread = async (threadId: string) => {
    const updated = await deleteChat(threadId);
    setThreads(updated);
    if (activeThreadId === threadId) {
      setActiveThreadId(updated[0]?.id ?? '');
    }
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#f8f6f3] flex flex-col">
        <div className="h-14 px-4 sm:px-6 bg-white border-b border-[#e8e2da] flex items-center justify-between">
          <span className="font-display text-xl font-semibold text-[#1a1816]">
            Genie by Twiggy
          </span>
          <div className="flex items-center gap-2">
            <div className="h-8 w-20 rounded-lg bg-[#f2eee9] animate-pulse" />
            <div className="h-8 w-16 rounded-lg bg-[#f2eee9] animate-pulse" />
          </div>
        </div>
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
          <div className="h-10 w-full max-w-md rounded-xl bg-[#e8e2da]/70 animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-white rounded-2xl border border-[#e8e2da] p-3 space-y-3"
              >
                <div className="h-36 rounded-xl bg-[#f2eee9] animate-pulse" />
                <div className="h-4 w-3/4 rounded bg-[#f2eee9] animate-pulse" />
                <div className="h-3 w-1/2 rounded bg-[#f2eee9] animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!user || !user.onboardingComplete) {
    return (
      <AuthOnboarding
        pendingUser={user}
        onAuthComplete={(u) => void handleAuthComplete(u)}
      />
    );
  }

  const liveOrderCount = orders.filter(
    (o) => o.status !== 'Delivered' && o.status !== 'Cancelled',
  ).length;

  return (
    <div
      className={
        activeTab === 'chat'
          ? 'h-screen flex flex-col overflow-hidden bg-white text-[#1a1816]'
          : 'min-h-screen bg-[#f8f6f3] text-[#1a1816]'
      }
    >
      <NavShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        cartCount={cart.itemCount}
        onOpenCart={() => setCartOpen(true)}
        liveOrderCount={liveOrderCount}
        notifications={notifications}
        onMarkAllRead={() =>
          setNotifications((curr) => curr.map((n) => ({ ...n, read: true })))
        }
        onNotificationClick={(n) => {
          setNotifications((curr) =>
            curr.map((item) =>
              item.id === n.id ? { ...item, read: true } : item,
            ),
          );
          setActiveTab('orders');
        }}
      />

      <main className={activeTab === 'chat' ? 'flex-1 min-h-0 overflow-hidden' : ''}>
        {activeTab === 'home' && (
          <LandingView
            user={user}
            cart={cart.items}
            onAddDish={(dish) => void handleAddDish(dish)}
            onUpdateQty={(id, delta) => void handleUpdateQty(id, delta)}
            onOpenMenu={() => setActiveTab('menu')}
            onOpenChat={() => setActiveTab('chat')}
            onOpenOrders={() => setActiveTab('orders')}
            onOpenProfile={() => setActiveTab('profile')}
          />
        )}

        {activeTab === 'menu' && (
          <HomeView
            user={user}
            cart={cart.items}
            onAddDish={(dish) => void handleAddDish(dish)}
            onUpdateQty={(id, delta) => void handleUpdateQty(id, delta)}
            onOpenChat={() => setActiveTab('chat')}
          />
        )}

        {activeTab === 'chat' && (
          <ChatView
            user={user}
            cart={cart}
            onAddDish={handleAddDish}
            onUpdateQty={handleUpdateQty}
            onClearCart={handleClearCart}
            onPlaceOrder={handlePlaceOrder}
            onRefreshCart={() => refreshCart(user)}
            onRefreshOrders={refreshOrders}
            threads={threads}
            activeThreadId={activeThreadId}
            onSelectThread={setActiveThreadId}
            onNewThread={handleNewThread}
            onDeleteThread={handleDeleteThread}
            onThreadsChange={setThreads}
            onOrderPlaced={(chatId, orderIds) => {
              for (const oid of orderIds) {
                orderChatMapRef.current.set(oid, chatId);
              }
              if (orderIds[0]) {
                setThreads((curr) =>
                  curr.map((t) =>
                    t.id === chatId ? { ...t, lastOrderId: orderIds[0] } : t,
                  ),
                );
              }
            }}
          />
        )}

        {activeTab === 'orders' && (
          <OrdersView
            orders={orders}
            onCancelOrder={handleCancelOrder}
            onReorder={handleReorder}
            onBrowseMenu={() => setActiveTab('menu')}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            user={user}
            onSaveProfile={handleSaveProfile}
            onSignOut={handleSignOut}
          />
        )}
      </main>

      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        cart={cart}
        user={user}
        onUpdateQty={(id, delta) => void handleUpdateQty(id, delta)}
        onClearCart={() => void handleClearCart()}
        onPlaceOrder={handlePlaceOrder}
      />

      {pendingConflict && (
        <SafetyConflictModal
          title={
            pendingConflict.kind === 'profile'
              ? 'You added a new restriction'
              : 'Some dishes in this order are unsafe'
          }
          description={
            pendingConflict.kind === 'profile'
              ? 'Your cart includes dishes that break your updated diet or allergen rules. Choose how to proceed:'
              : `This reorder from ${pendingConflict.order.restaurantName} includes dishes that break your current diet or allergen rules:`
          }
          conflicts={pendingConflict.conflicts}
          onRemoveItems={() => void handleConflictRemoveItems()}
          onEditProfile={handleConflictEditProfile}
          onCancel={() => setPendingConflict(null)}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[76px] md:bottom-6 left-1/2 -translate-x-1/2 z-[80] max-w-[90vw] px-4 py-2.5 rounded-xl bg-[#1a1816] text-white text-xs font-medium shadow-lg text-center"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
