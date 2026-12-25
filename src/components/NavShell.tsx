import React from 'react';
import {
  Home,
  MessageSquare,
  ReceiptText,
  ShoppingBag,
  User,
} from 'lucide-react';

export type AppTab = 'home' | 'chat' | 'orders' | 'profile';

interface NavShellProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  cartCount: number;
  onOpenCart: () => void;
  liveOrderCount: number;
}

const NAV_ITEMS: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'orders', label: 'Orders', icon: ReceiptText },
  { id: 'profile', label: 'Profile', icon: User },
];

export function NavShell({
  activeTab,
  onSelectTab,
  cartCount,
  onOpenCart,
  liveOrderCount,
}: NavShellProps) {
  return (
    <>
      {/* Slim Top Bar (Desktop 3-zone contract; compact mobile header) */}
      <header className="sticky top-0 z-30 shrink-0 h-[56px] md:h-[64px] bg-white/95 backdrop-blur-md border-b border-[#e8e2da]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="font-display text-xl md:text-[1.35rem] font-semibold tracking-tight text-[#1a1816] whitespace-nowrap shrink-0"
          >
            Genie by Twiggy
          </button>

          {/* Zone 2: Desktop single-line nav links */}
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

          {/* Zone 3: Single primary action — Cart button with count */}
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
      </header>

      {/* Bottom Tab Bar (Mobile only) */}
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
