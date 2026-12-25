import { useEffect, useState } from 'react';
import {
  CartItem,
  Dish,
  INITIAL_ORDERS,
  ORDER_STEPS,
  OrderRecord,
  UserProfile,
  computeCartTotals,
  generateOrderId,
  getDishById,
  getRestaurantById,
  isDishSafeForUser,
} from './data/bengaluruData';
import { AuthOnboarding } from './components/AuthOnboarding';
import { AppTab, NavShell } from './components/NavShell';
import { HomeView } from './components/HomeView';
import { ChatThread, ChatView, ChatMessage } from './components/ChatView';
import { OrdersView } from './components/OrdersView';
import { ProfileView } from './components/ProfileView';
import { CartDrawer } from './components/CartDrawer';
import { ReplaceCartModal } from './components/ReplaceCartModal';

const STORAGE_KEYS = {
  user: 'twiggy_genie_user_v1',
  cart: 'twiggy_genie_cart_v1',
  orders: 'twiggy_genie_orders_v1',
  threads: 'twiggy_genie_threads_v1',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function createEmptyThread(): ChatThread {
  return {
    id: `thread-${Date.now()}`,
    title: 'New conversation',
    updatedAt: 'Just now',
    messages: [],
  };
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() =>
    readJson<UserProfile | null>(STORAGE_KEYS.user, null),
  );
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [cart, setCart] = useState<CartItem[]>(() =>
    readJson<CartItem[]>(STORAGE_KEYS.cart, []),
  );
  const [orders, setOrders] = useState<OrderRecord[]>(() =>
    readJson<OrderRecord[]>(STORAGE_KEYS.orders, INITIAL_ORDERS),
  );
  const [threads, setThreads] = useState<ChatThread[]>(() => {
    const saved = readJson<ChatThread[]>(STORAGE_KEYS.threads, []);
    if (saved.length > 0) return saved;
    return [
      {
        id: 'thread-welcome',
        title: 'Spicy dinner ideas',
        updatedAt: 'Today',
        messages: [],
      },
    ];
  });
  const [activeThreadId, setActiveThreadId] = useState<string>(
    () => threads[0]?.id ?? 'thread-welcome',
  );
  const [cartOpen, setCartOpen] = useState(false);
  const [pendingReplaceDish, setPendingReplaceDish] = useState<Dish | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (message: string) => {
    setToast(message);
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Persist app state cleanly in localStorage
  useEffect(() => {
    try {
      if (user) {
        window.localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
      } else {
        window.localStorage.removeItem(STORAGE_KEYS.user);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [user]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders));
    } catch {
      // ignore
    }
  }, [orders]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.threads, JSON.stringify(threads));
    } catch {
      // ignore
    }
  }, [threads]);

  // Enforce diet & allergen rule if profile changes while cart has items
  const sanitizeCartForUser = (nextUser: UserProfile) => {
    setCart((prev) => {
      const safe = prev.filter((item) => {
        const dish = getDishById(item.dishId);
        return dish
          ? isDishSafeForUser(dish, nextUser.diet, nextUser.allergies)
          : false;
      });
      if (safe.length < prev.length) {
        const removed = prev.length - safe.length;
        showToast(
          `Removed ${removed} cart ${removed === 1 ? 'item' : 'items'} that no longer match your diet or allergies.`,
        );
      }
      return safe;
    });
  };

  const handleAuthComplete = (completedUser: UserProfile) => {
    setUser(completedUser);
    sanitizeCartForUser(completedUser);
    setActiveTab('home');
  };

  const handleSaveProfile = (updated: UserProfile) => {
    setUser(updated);
    sanitizeCartForUser(updated);
    showToast('Preferences saved.');
  };

  const handleSignOut = () => {
    setUser(null);
    setCart([]);
    setCartOpen(false);
    setActiveTab('home');
  };

  const handleAddDish = (dish: Dish): { added: boolean; reason?: string } => {
    if (!user) return { added: false, reason: 'no-user' };

    if (!isDishSafeForUser(dish, user.diet, user.allergies)) {
      showToast('This dish breaks your diet or allergen rules.');
      return { added: false, reason: 'unsafe' };
    }

    const rest = getRestaurantById(dish.restaurantId);
    if (!rest || !rest.isOpen) {
      showToast(`${rest?.name ?? 'Restaurant'} is currently closed.`);
      return { added: false, reason: 'closed' };
    }

    // Ask whether to add alongside existing restaurant or start fresh
    if (cart.length > 0) {
      const existingRestIds = new Set(
        cart
          .map((item) => getDishById(item.dishId)?.restaurantId)
          .filter((id): id is string => Boolean(id)),
      );
      if (existingRestIds.size > 0 && !existingRestIds.has(dish.restaurantId)) {
        setPendingReplaceDish(dish);
        return { added: false, reason: 'different-restaurant' };
      }
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.dishId === dish.id);
      if (existing) {
        return prev.map((item) =>
          item.dishId === dish.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }
      return [...prev, { dishId: dish.id, quantity: 1 }];
    });

    showToast(`Added ${dish.name} to cart.`);
    return { added: true };
  };

  const handleConfirmAddToCurrent = () => {
    if (!pendingReplaceDish) return;
    setCart((prev) => {
      const existing = prev.find((item) => item.dishId === pendingReplaceDish.id);
      if (existing) {
        return prev.map((item) =>
          item.dishId === pendingReplaceDish.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }
      return [...prev, { dishId: pendingReplaceDish.id, quantity: 1 }];
    });
    showToast(`Added ${pendingReplaceDish.name} to your current cart.`);
    setPendingReplaceDish(null);
  };

  const handleConfirmReplaceCart = () => {
    if (!pendingReplaceDish) return;
    setCart([{ dishId: pendingReplaceDish.id, quantity: 1 }]);
    showToast(`Started fresh with ${pendingReplaceDish.name}.`);
    setPendingReplaceDish(null);
  };

  const handleUpdateQty = (dishId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.dishId === dishId
            ? { ...item, quantity: item.quantity + delta }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const handleClearCart = () => {
    setCart([]);
    showToast('Cart cleared.');
  };

  const handlePlaceOrder = (): string | null => {
    if (!user || cart.length === 0) return null;

    // Group items by restaurant so multi-restaurant carts create separate tracked deliveries
    const byRestaurant = new Map<string, CartItem[]>();
    for (const item of cart) {
      const dish = getDishById(item.dishId);
      if (!dish) continue;
      const rest = getRestaurantById(dish.restaurantId);
      if (!rest || !rest.isOpen) {
        showToast('Cannot place order from a closed restaurant.');
        return null;
      }
      const bucket = byRestaurant.get(rest.id) ?? [];
      bucket.push(item);
      byRestaurant.set(rest.id, bucket);
    }

    if (byRestaurant.size === 0) return null;

    const nowTime = `Today, ${new Date().toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
    })}`;

    const createdOrders: OrderRecord[] = [];
    for (const [restId, restItems] of byRestaurant.entries()) {
      const restaurant = getRestaurantById(restId);
      if (!restaurant) continue;
      const totals = computeCartTotals(restItems);
      const orderId = generateOrderId();
      const orderItems = restItems
        .map((item) => {
          const dish = getDishById(item.dishId);
          if (!dish) return null;
          return {
            dishId: dish.id,
            name: dish.name,
            price: dish.price,
            quantity: item.quantity,
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

      createdOrders.push({
        id: orderId,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        neighborhood: restaurant.neighborhood,
        items: orderItems,
        subtotal: totals.subtotal,
        deliveryFee: totals.deliveryFee,
        taxes: totals.taxes,
        total: totals.total,
        status: 'Placed',
        placedAt: nowTime,
        deliveryAddress: `${user.address}, ${user.city}`,
        estimatedMins: restaurant.deliveryTimeMins,
      });
    }

    setOrders((prev) => [...createdOrders, ...prev]);
    setCart([]);
    setCartOpen(false);
    setActiveTab('orders');
    showToast(
      createdOrders.length > 1
        ? `Placed ${createdOrders.length} kitchen orders.`
        : `Order ${createdOrders[0].id} placed.`,
    );
    return createdOrders.map((o) => o.id).join(', ');
  };

  const handleAdvanceOrderStatus = (orderId: string) => {
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const idx = ORDER_STEPS.indexOf(order.status);
        if (idx < 0 || idx >= ORDER_STEPS.length - 1) return order;
        return { ...order, status: ORDER_STEPS[idx + 1] };
      }),
    );
  };

  const handleReorder = (order: OrderRecord) => {
    if (!user) return;
    const rest = getRestaurantById(order.restaurantId);
    if (!rest || !rest.isOpen) {
      showToast(`${order.restaurantName} is currently closed.`);
      return;
    }

    const safeItems = order.items.filter((item) => {
      const dish = getDishById(item.dishId);
      return dish
        ? isDishSafeForUser(dish, user.diet, user.allergies)
        : false;
    });

    if (safeItems.length === 0) {
      showToast(
        'None of the dishes from this order match your current diet or allergies.',
      );
      return;
    }

    setCart(
      safeItems.map((item) => ({
        dishId: item.dishId,
        quantity: item.quantity,
      })),
    );
    setCartOpen(true);
    if (safeItems.length < order.items.length) {
      showToast('Added safe items only—excluded items matching your restrictions.');
    } else {
      showToast(`Added ${order.restaurantName} items to your cart.`);
    }
  };

  const handleNewThread = () => {
    const fresh = createEmptyThread();
    setThreads((prev) => [fresh, ...prev]);
    setActiveThreadId(fresh.id);
  };

  const handleAppendMessages = (
    threadId: string,
    newMessages: ChatMessage[],
    nextTitle?: string,
  ) => {
    setThreads((prev) =>
      prev.map((thread) =>
        thread.id === threadId
          ? {
              ...thread,
              title: nextTitle ?? thread.title,
              updatedAt: 'Just now',
              messages: [...thread.messages, ...newMessages],
            }
          : thread,
      ),
    );
  };

  if (!user || !user.onboardingComplete) {
    return (
      <AuthOnboarding
        pendingUser={user}
        onAuthComplete={handleAuthComplete}
      />
    );
  }

  const cartTotals = computeCartTotals(cart);
  const liveOrderCount = orders.filter((o) => o.status !== 'Delivered').length;

  const currentCartRestaurantNames = Array.from(
    new Set(
      cart
        .map((item) => {
          const dish = getDishById(item.dishId);
          return dish ? getRestaurantById(dish.restaurantId)?.name : undefined;
        })
        .filter((name): name is string => Boolean(name)),
    ),
  );
  const pendingNextRestaurant = pendingReplaceDish
    ? getRestaurantById(pendingReplaceDish.restaurantId)
    : undefined;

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
        cartCount={cartTotals.itemCount}
        onOpenCart={() => setCartOpen(true)}
        liveOrderCount={liveOrderCount}
      />

      <main className={activeTab === 'chat' ? 'flex-1 min-h-0 overflow-hidden' : ''}>
        {activeTab === 'home' && (
          <HomeView
            user={user}
            cart={cart}
            onAddDish={(dish) => {
              handleAddDish(dish);
            }}
            onUpdateQty={handleUpdateQty}
            onOpenChat={() => setActiveTab('chat')}
          />
        )}

        {activeTab === 'chat' && (
          <ChatView
            user={user}
            cart={cart}
            onAddDish={handleAddDish}
            onUpdateQty={handleUpdateQty}
            onPlaceOrder={handlePlaceOrder}
            onOpenCart={() => setCartOpen(true)}
            threads={threads}
            activeThreadId={activeThreadId}
            onSelectThread={setActiveThreadId}
            onNewThread={handleNewThread}
            onAppendMessages={handleAppendMessages}
          />
        )}

        {activeTab === 'orders' && (
          <OrdersView
            orders={orders}
            onAdvanceOrderStatus={handleAdvanceOrderStatus}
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
        onAddDish={(dish) => {
          handleAddDish(dish);
        }}
        onUpdateQty={handleUpdateQty}
        onClearCart={handleClearCart}
        onPlaceOrder={() => {
          handlePlaceOrder();
        }}
      />

      {pendingReplaceDish &&
        currentCartRestaurantNames.length > 0 &&
        pendingNextRestaurant && (
          <ReplaceCartModal
            currentRestaurantNames={currentCartRestaurantNames}
            nextRestaurantName={pendingNextRestaurant.name}
            nextDishName={pendingReplaceDish.name}
            onCancel={() => setPendingReplaceDish(null)}
            onAddToCurrent={handleConfirmAddToCurrent}
            onConfirmReplace={handleConfirmReplaceCart}
          />
        )}

      {/* Subtle transient feedback toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[76px] md:bottom-6 left-1/2 -translate-x-1/2 z-[70] max-w-[90vw] px-4 py-2.5 rounded-xl bg-[#1a1816] text-white text-xs font-medium shadow-lg text-center"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
