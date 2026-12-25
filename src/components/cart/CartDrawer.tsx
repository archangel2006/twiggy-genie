import { Trash2, X } from 'lucide-react';
import type { CartSummary, UserProfile } from '../../../shared/types';
import { CartPanelContent } from './CartPanelContent';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartSummary;
  user: UserProfile;
  onUpdateQty: (dishId: string, delta: number) => void;
  onClearCart: () => void;
  onPlaceOrder: () => Promise<void>;
}

export function CartDrawer({
  isOpen,
  onClose,
  cart,
  user,
  onUpdateQty,
  onClearCart,
  onPlaceOrder,
}: CartDrawerProps) {
  if (!isOpen) return null;

  const subtitle =
    cart.groups.length === 0
      ? '0 items'
      : cart.groups.length === 1
      ? `${cart.itemCount} ${cart.itemCount === 1 ? 'item' : 'items'} · ${cart.groups[0].restaurant.name}`
      : `${cart.itemCount} ${cart.itemCount === 1 ? 'item' : 'items'} · ${cart.groups.length} restaurants`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1a1816]/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Your cart"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-full bg-white flex flex-col shadow-2xl"
      >
        <div className="px-6 py-5 border-b border-[#e8e2da] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold text-[#1a1816]">
              Your cart
            </h2>
            <p className="text-xs text-[#66605a] tabular-nums mt-0.5 truncate">
              {subtitle}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {cart.itemCount > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                aria-label="Clear cart"
                title="Clear cart"
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#8c847c] hover:bg-[#fdf1ef] hover:text-[#e2372a] transition-colors"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close cart"
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#66605a] hover:bg-[#f8f6f3] hover:text-[#1a1816] transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <CartPanelContent
          cart={cart}
          user={user}
          onUpdateQty={onUpdateQty}
          onPlaceOrder={onPlaceOrder}
          onEmptyAction={onClose}
        />
      </aside>
    </div>
  );
}
