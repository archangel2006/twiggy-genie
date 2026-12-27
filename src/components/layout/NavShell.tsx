import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Home,
  MessageSquare,
  ReceiptText,
  ShoppingBag,
  User,
  UtensilsCrossed,
} from 'lucide-react';
import type { OrderNotification } from '../../../shared/types';

export type AppTab = 'home' | 'menu' | 'chat' | 'orders' | 'profile';

interface NavShellProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  cartCount: number;
  onOpenCart: () => void;
  liveOrderCount: number;
  notifications?: OrderNotification[];
  onMarkAllRead?: () => void;
  onNotificationClick?: (notification: OrderNotification) => void;
}

const NAV_ITEMS: {
  id: AppTab;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'menu', label: 'Menu', icon: UtensilsCrossed },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'orders', label: 'Orders', icon: ReceiptText },
];

export function NavShell({
  activeTab,
  onSelectTab,
  cartCount,
  onOpenCart,
  liveOrderCount,
  notifications = [],
  onMarkAllRead,
  onNotificationClick,
}: NavShellProps) {
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!bellOpen) return;
    const onDocClick = (ev: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(ev.target as Node)) {
        setBellOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setBellOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [bellOpen]);

  return (
    <>
      <header className="sticky top-0 z-30 shrink-0 h-[56px] md:h-[64px] bg-white/95 backdrop-blur-md border-b border-[#e8e2da]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 md:gap-8">
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="font-display text-xl md:text-[1.35rem] font-semibold tracking-tight text-[#1a1816] whitespace-nowrap shrink-0"
          >
            Genie by Twiggy
          </button>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-8 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'text-[#e2372a] font-semibold'
                      : 'text-[#66605a] hover:text-[#1a1816]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'orders' && liveOrderCount > 0 && (
                    <span className="ml-1.5 text-xs tabular-nums text-[#e2372a]">
                      ({liveOrderCount})
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute left-0 right-0 -bottom-[20px] h-[2px] bg-[#e2372a] rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {/* Order updates notification bell */}
            <div ref={bellRef} className="relative">
              <button
                type="button"
                onClick={() => setBellOpen((open) => !open)}
                aria-label={`Order notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                className="relative h-10 w-10 rounded-xl bg-[#f8f6f3] hover:bg-[#f2eee9] text-[#1a1816] flex items-center justify-center transition-colors"
              >
                <Bell className="h-4 w-4" strokeWidth={2} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#e2372a] text-white text-[10px] font-bold tabular-nums flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div
                  role="dialog"
                  aria-label="Order updates"
                  className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl bg-white border border-[#e8e2da] shadow-xl overflow-hidden z-50"
                >
                  <div className="px-4 py-2.5 border-b border-[#e8e2da] flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#1a1816]">
                      Order updates
                    </span>
                    {unreadCount > 0 && onMarkAllRead && (
                      <button
                        type="button"
                        onClick={() => onMarkAllRead()}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#e2372a] hover:underline"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#f2eee9]">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-[#8c847c]">
                        No order updates yet.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            onNotificationClick?.(n);
                            setBellOpen(false);
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-[#f8f6f3] transition-colors ${
                            n.read ? 'bg-white' : 'bg-[#fdf1ef]/50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-[#1a1816] truncate">
                              {n.restaurantName} · {n.statusLabel}
                            </span>
                            <span className="text-[10px] text-[#8c847c] shrink-0 tabular-nums">
                              {n.timestamp}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-[#66605a] leading-snug">
                            {n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile icon button beside the bell */}
            <button
              type="button"
              onClick={() => onSelectTab('profile')}
              aria-label="Profile"
              aria-current={activeTab === 'profile' ? 'page' : undefined}
              title="Profile"
              className={`h-10 w-10 rounded-xl flex items-center justify-center transition-colors shrink-0 ${
                activeTab === 'profile'
                  ? 'bg-[#fdf1ef] text-[#e2372a]'
                  : 'bg-[#f8f6f3] hover:bg-[#f2eee9] text-[#1a1816]'
              }`}
            >
              <User className="h-4 w-4" strokeWidth={2} />
            </button>

            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Open cart with ${cartCount} items`}
              className="min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#1a1816] hover:bg-[#322e2b] text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="h-4 w-4" strokeWidth={2} />
              <span className="hidden sm:inline">Cart</span>
              <span
                className={`min-w-[20px] h-5 px-1.5 rounded-md text-xs font-semibold tabular-nums flex items-center justify-center ${
                  cartCount > 0
                    ? 'bg-[#e2372a] text-white'
                    : 'bg-white/15 text-white'
                }`}
              >
                {cartCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-[62px] bg-white/95 backdrop-blur-md border-t border-[#e8e2da] grid grid-cols-4 items-center px-1"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                isActive ? 'text-[#e2372a]' : 'text-[#66605a]'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={isActive ? 2.2 : 1.75} />
              <span className="text-[11px] font-medium whitespace-nowrap">
                {item.label}
              </span>
              {item.id === 'orders' && liveOrderCount > 0 && (
                <span className="absolute top-1.5 right-[24%] min-w-[16px] h-4 px-1 rounded-full bg-[#e2372a] text-white text-[10px] font-semibold tabular-nums flex items-center justify-center">
                  {liveOrderCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
}
