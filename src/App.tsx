import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CartSummary,
  ChatThread,
  Dish,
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
import { AuthOnboarding } from './components/auth/AuthOnboarding';
import { CartDrawer } from './components/cart/CartDrawer';
import { ChatView } from './components/chat/ChatView';
import { NavShell, type AppTab } from './components/layout/NavShell';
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
  const lastOrderStatusRef = useRef<Map<string, string>>(new Map());

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Initial boot through src/api/
  useEffect(() => {
    let active = true;
    async function bootstrap() {
      const me = await getMe();
      if (!active) return;
      setUser(me);
      if (me) {
        const [cartData, orderData, chatData] = await Promise.all([
          getCart(me).catch(() => EMPTY_CART),
          listOrders().catch(() => []),
          listChats().catch(() => []),
        ]);
        if (!active) return;
        let resolvedChats = chatData;
        if (resolvedChats.length === 0) {
          const fresh = await createChat('Order ideas').catch(() => null);
          resolvedChats = fresh ? [fresh] : [];
        }
        setCart(cartData);
        setOrders(orderData);
        setThreads(resolvedChats);
        setActiveThreadId(resolvedChats[0]?.id ?? '');
      }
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
        const label = statusLabel[event.status] ?? event.status;
        const msgText = `Order update: ${event.order_id} from ${event.restaurant_name} is now ${label} (ETA ${event.eta_minutes} min).`;
        showToast(msgText);
        setThreads((current) => {
          if (current.length === 0) return current;
          const targetId = activeThreadId || current[0].id;
          return current.map((t) =>
            t.id === targetId
              ? {
                  ...t,
                  updatedAt: 'Just now',
                  messages: [
                    ...t.messages,
                    {
                      id: `live-${event.order_id}-${event.status}-${Date.now()}`,
                      role: 'assistant',
                      text: msgText,
                      timestamp: new Date().toLocaleTimeString('en-IN', {
                        hour: 'numeric',
                        minute: '2-digit',
                      }),
                    },
                  ],
                }
              : t,
          );
        });
      }
    });
    const timer = window.setInterval(() => {
      void refreshOrders();
    }, 15_000);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
    };
  }, [user, hasLiveOrders, refreshOrders, activeThreadId, showToast]);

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
    lastOrderStatusRef.current.clear();
    setCartOpen(false);
    setActiveTab('home');
  };

  const handleAddDish = async (dish: Dish) => {
    if (!user) return;
    const result = await addCartItem(dish.id, 1, user);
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
        : `Order ${result.orders[0].id} placed.`,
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
      <div className="min-h-screen bg-[#f8f6f3] flex items-center justify-center">
        <span className="font-display text-2xl font-semibold text-[#1a1816]">
          Genie by Twiggy
        </span>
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
      />

      <main className={activeTab === 'chat' ? 'flex-1 min-h-0 overflow-hidden' : ''}>
        {activeTab === 'home' && (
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
          />
        )}

        {activeTab === 'orders' && (
          <OrdersView
            orders={orders}
            onCancelOrder={handleCancelOrder}
            onReorder={handleReorder}
            onBrowseMenu={() => setActiveTab('home')}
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
