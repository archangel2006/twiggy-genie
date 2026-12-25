import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
} from 'lucide-react';
import type { CartSummary, UserProfile } from '../../../shared/types';
import { formatRupees, formatVegTag } from '../../api';
import { DishImage } from '../layout/DishImage';

type ConfirmStage = 'idle' | 'first-check' | 'second-check';

interface CartPanelContentProps {
  cart: CartSummary;
  user: UserProfile;
  onUpdateQty: (dishId: string, delta: number) => void;
  onPlaceOrder: () => Promise<void>;
  compact?: boolean;
  onEmptyAction?: () => void;
}

/**
 * Shared grouped multi-restaurant cart body used inside both:
 * - CartDrawer (slide-in drawer)
 * - ChatView live side panel (desktop) & bottom sheet (mobile)
 *
 * Rules enforced:
 * - No delivery fee or tax
 * - Closed restaurants blocked from ordering
 * - Confirm twice above ₹2,000
 */
export function CartPanelContent({
  cart,
  user,
  onUpdateQty,
  onPlaceOrder,
  compact = false,
  onEmptyAction,
}: CartPanelContentProps) {
  const [confirmStage, setConfirmStage] = useState<ConfirmStage>('idle');
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    setConfirmStage('idle');
  }, [cart.total, cart.itemCount]);

  if (cart.groups.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <div className="h-12 w-12 rounded-2xl bg-[#f8f6f3] flex items-center justify-center text-[#8c847c]">
          <ShoppingBag className="h-5 w-5" strokeWidth={1.6} />
        </div>
        <h3 className="mt-3 font-display text-lg font-semibold text-[#1a1816]">
          Your cart is empty
        </h3>
        <p className="mt-1 text-xs sm:text-sm text-[#66605a] max-w-xs">
          Add dishes from any open kitchen. You can mix restaurants in one cart.
        </p>
        {onEmptyAction && (
          <button
            type="button"
            onClick={onEmptyAction}
            className="mt-5 min-h-[40px] px-5 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] text-white text-sm font-semibold transition-colors"
          >
            Explore dishes
          </button>
        )}
      </div>
    );
  }

  const isOverBudget = cart.total > user.defaultBudget;

  const handleCheckout = async () => {
    if (cart.hasClosedRestaurant || placing) return;
    if (cart.requiresDoubleConfirm) {
      if (confirmStage === 'idle') {
        setConfirmStage('first-check');
        return;
      }
      if (confirmStage === 'first-check') {
        setConfirmStage('second-check');
        return;
      }
    }
    setPlacing(true);
    try {
      await onPlaceOrder();
      setConfirmStage('idle');
    } finally {
      setPlacing(false);
    }
  };

  return (
    <>
      <div className={`flex-1 overflow-y-auto ${compact ? 'px-4 py-4' : 'px-6 py-5'} space-y-5`}>
        <div className="pb-3.5 border-b border-[#f2eee9] space-y-1">
          <p className="text-xs text-[#66605a] flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-[#8c847c] shrink-0" />
            <span className="truncate">
              {user.addressLine ? `${user.addressLine}, ` : ''}
              {user.areaName}, {user.city}
            </span>
          </p>
          {cart.groups.length > 1 && (
            <p className="text-[11px] text-[#8c847c]">
              {cart.groups.length} restaurants · separate tracked order per kitchen.
            </p>
          )}
        </div>

        {/* Items grouped by restaurant */}
        <div className="space-y-5">
          {cart.groups.map((group) => (
            <div key={group.restaurant.id} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#1a1816] truncate">
                  {group.restaurant.name}
                </span>
                <span
                  className={`text-xs font-medium shrink-0 tabular-nums ${
                    group.restaurant.is_open ? 'text-[#66605a]' : 'text-[#e2372a]'
                  }`}
                >
                  {group.restaurant.is_open
                    ? formatRupees(group.subtotal)
                    : 'Closed'}
                </span>
              </div>

              <ul className="divide-y divide-[#f2eee9]">
                {group.items.map(({ dish, quantity }) => (
                  <li
                    key={dish.id}
                    className="py-2.5 first:pt-0 flex items-center gap-3"
                  >
                    {!compact && (
                      <div className="h-14 w-14 rounded-xl overflow-hidden bg-[#f2eee9] shrink-0">
                        <DishImage
                          src={dish.imageUrl}
                          alt={dish.name}
                          className="w-full h-full"
                        />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-[#1a1816] truncate">
                        {dish.name}
                      </p>
                      <p className="text-[11px] text-[#66605a] mt-0.5 tabular-nums">
                        {formatVegTag(dish.veg_type, dish.jain_friendly)} ·{' '}
                        {formatRupees(dish.price)}
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-0.5 bg-[#f8f6f3] rounded-xl p-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(dish.id, -1)}
                        aria-label={`Remove one ${dish.name}`}
                        className="h-7 w-7 rounded-lg flex items-center justify-center text-[#1a1816] hover:bg-white transition-colors"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-[20px] text-center text-xs font-bold tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(dish.id, 1)}
                        aria-label={`Add one more ${dish.name}`}
                        className="h-7 w-7 rounded-lg flex items-center justify-center text-[#1a1816] hover:bg-white transition-colors"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Exact Total — No delivery fee or tax */}
        <div className="pt-4 border-t border-[#e8e2da] flex justify-between items-baseline">
          <span className="text-sm font-semibold text-[#1a1816]">Total</span>
          <span className="font-display text-2xl font-semibold text-[#1a1816] tabular-nums">
            {formatRupees(cart.total)}
          </span>
        </div>

        {isOverBudget && (
          <p className="text-xs text-[#66605a]">
            {formatRupees(cart.total - user.defaultBudget)} above your default
            budget of {formatRupees(user.defaultBudget)}.
          </p>
        )}

        {cart.requiresDoubleConfirm && confirmStage !== 'idle' && (
          <div
            role="alert"
            className="rounded-2xl bg-[#fdf1ef] border border-[#f5c7c2] p-3.5 flex items-start gap-2.5"
          >
            <AlertTriangle className="h-4 w-4 text-[#e2372a] shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed text-[#1a1816]">
              {confirmStage === 'first-check' ? (
                <>
                  <p className="font-semibold text-[#e2372a]">
                    Confirmation 1 of 2 · Above ₹2,000
                  </p>
                  <p className="mt-1 text-[#66605a]">
                    Total is{' '}
                    <strong className="text-[#1a1816] tabular-nums">
                      {formatRupees(cart.total)}
                    </strong>
                    . Continue to final confirmation?
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-[#e2372a]">
                    Confirmation 2 of 2 · Final check
                  </p>
                  <p className="mt-1 text-[#66605a]">
                    Place order for{' '}
                    <strong className="text-[#1a1816] tabular-nums">
                      {formatRupees(cart.total)}
                    </strong>{' '}
                    to {user.areaName}, {user.city}?
                  </p>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <div className={`${compact ? 'p-4' : 'p-6'} border-t border-[#e8e2da] bg-white space-y-2 shrink-0`}>
        {confirmStage !== 'idle' && (
          <button
            type="button"
            onClick={() => setConfirmStage('idle')}
            className="w-full min-h-[38px] rounded-xl bg-[#f8f6f3] text-[#66605a] hover:text-[#1a1816] text-xs font-semibold transition-colors"
          >
            Cancel confirmation
          </button>
        )}

        <button
          type="button"
          disabled={cart.hasClosedRestaurant || placing}
          onClick={handleCheckout}
          className={`w-full min-h-[48px] px-5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors tabular-nums ${
            cart.hasClosedRestaurant
              ? 'bg-[#f2eee9] text-[#8c847c] cursor-not-allowed'
              : 'bg-[#e2372a] hover:bg-[#c92d21] disabled:opacity-60 text-white'
          }`}
        >
          {cart.hasClosedRestaurant ? (
            <span>Remove closed restaurant items</span>
          ) : confirmStage === 'first-check' ? (
            <>
              <span>Yes, continue (1/2)</span>
              <ArrowRight className="h-4 w-4" />
            </>
          ) : confirmStage === 'second-check' ? (
            <span>Yes, place order · {formatRupees(cart.total)}</span>
          ) : (
            <>
              <span>
                {cart.groups.length > 1
                  ? `Place ${cart.groups.length} orders · ${formatRupees(cart.total)}`
                  : `Place order · ${formatRupees(cart.total)}`}
              </span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>

        {cart.requiresDoubleConfirm &&
          confirmStage === 'idle' &&
          !cart.hasClosedRestaurant && (
            <p className="text-center text-[11px] text-[#66605a]">
              Orders above ₹2,000 require two confirmations.
            </p>
          )}
      </div>
    </>
  );
}
