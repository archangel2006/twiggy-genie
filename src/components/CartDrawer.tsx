import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  CartItem,
  DISHES,
  Dish,
  FREE_DELIVERY_THRESHOLD,
  HIGH_VALUE_THRESHOLD,
  Restaurant,
  UserProfile,
  computeCartTotals,
  dietLabel,
  formatRupees,
  getDishById,
  getRestaurantById,
  isDishSafeForUser,
} from '../data/bengaluruData';
import { DishImage } from './DishImage';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  user: UserProfile;
  onAddDish: (dish: Dish) => void;
  onUpdateQty: (dishId: string, delta: number) => void;
  onClearCart: () => void;
  onPlaceOrder: () => void;
}

type ConfirmStage = 'idle' | 'first-check' | 'second-check';

interface GroupedRestaurantCart {
  restaurant: Restaurant;
  items: { item: CartItem; dish: Dish }[];
}

export function CartDrawer({
  isOpen,
  onClose,
  cart,
  user,
  onAddDish,
  onUpdateQty,
  onClearCart,
  onPlaceOrder,
}: CartDrawerProps) {
  const [confirmStage, setConfirmStage] = useState<ConfirmStage>('idle');

  const totals = computeCartTotals(cart);

  const groupedCart = useMemo<GroupedRestaurantCart[]>(() => {
    const map = new Map<string, GroupedRestaurantCart>();
    for (const item of cart) {
      const dish = getDishById(item.dishId);
      if (!dish) continue;
      const restaurant = getRestaurantById(dish.restaurantId);
      if (!restaurant) continue;
      const existing = map.get(restaurant.id);
      if (existing) {
        existing.items.push({ item, dish });
      } else {
        map.set(restaurant.id, { restaurant, items: [{ item, dish }] });
      }
    }
    return Array.from(map.values());
  }, [cart]);

  const hasClosedRestaurant = groupedCart.some((g) => !g.restaurant.isOpen);
  const isHighValue = totals.total > HIGH_VALUE_THRESHOLD;
  const isOverBudget = totals.total > user.defaultBudget;

  const headerSubtitle = useMemo(() => {
    const itemText = `${totals.itemCount} ${totals.itemCount === 1 ? 'item' : 'items'}`;
    if (groupedCart.length === 0) return itemText;
    if (groupedCart.length === 1) {
      return `${itemText} · ${groupedCart[0].restaurant.name}`;
    }
    return `${itemText} · ${groupedCart.length} restaurants`;
  }, [totals.itemCount, groupedCart]);

  const primaryRestaurant = groupedCart[0]?.restaurant;

  useEffect(() => {
    setConfirmStage('idle');
  }, [isOpen, totals.total]);

  if (!isOpen) return null;

  const handleCheckoutClick = () => {
    if (hasClosedRestaurant || cart.length === 0) return;

    if (isHighValue) {
      if (confirmStage === 'idle') {
        setConfirmStage('first-check');
        return;
      }
      if (confirmStage === 'first-check') {
        setConfirmStage('second-check');
        return;
      }
      onPlaceOrder();
      setConfirmStage('idle');
      return;
    }

    onPlaceOrder();
    setConfirmStage('idle');
  };

  const remainingForFreeDelivery = Math.max(
    0,
    FREE_DELIVERY_THRESHOLD - totals.subtotal,
  );

  // Quick-add suggestions from restaurants already in the cart
  const inCartIds = new Set(cart.map((item) => item.dishId));
  const cartRestIds = new Set(groupedCart.map((g) => g.restaurant.id));
  const suggestions = DISHES.filter(
    (d) =>
      cartRestIds.has(d.restaurantId) &&
      !inCartIds.has(d.id) &&
      (getRestaurantById(d.restaurantId)?.isOpen ?? false) &&
      isDishSafeForUser(d, user.diet, user.allergies),
  ).slice(0, 4);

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
        {/* Header */}
        <div className="px-6 py-5 border-b border-[#e8e2da] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold text-[#1a1816]">
              Your cart
            </h2>
            <p className="text-xs text-[#66605a] tabular-nums mt-0.5 truncate">
              {headerSubtitle}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {cart.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                aria-label="Clear cart"
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#8c847c] hover:bg-[#fdf1ef] hover:text-[#e2372a] transition-colors"
                title="Clear cart"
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

        {/* Body */}
        {cart.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
            <div className="h-14 w-14 rounded-2xl bg-[#f8f6f3] flex items-center justify-center text-[#8c847c]">
              <ShoppingBag className="h-6 w-6" strokeWidth={1.6} />
            </div>
            <h3 className="mt-4 font-display text-lg font-semibold text-[#1a1816]">
              Your cart is empty
            </h3>
            <p className="mt-1.5 text-sm text-[#66605a] max-w-xs">
              Add dishes from any open Bengaluru kitchen on Home or through Chat.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 min-h-[42px] px-5 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] text-white text-sm font-semibold transition-colors"
            >
              Explore dishes
            </button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {/* Delivery Address */}
              <div className="pb-4 border-b border-[#f2eee9] space-y-1">
                <p className="text-xs text-[#66605a] flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#8c847c] shrink-0" />
                  <span className="truncate">
                    Delivering to <strong className="text-[#1a1816]">{user.address}, {user.city}</strong>
                  </span>
                </p>
                {groupedCart.length > 1 && (
                  <p className="text-[11px] text-[#8c847c]">
                    Orders from multiple kitchens are placed and tracked separately.
                  </p>
                )}
              </div>

              {/* Free delivery hint */}
              {remainingForFreeDelivery > 0 && !hasClosedRestaurant && (
                <p className="text-xs text-[#66605a] bg-[#f8f6f3] rounded-xl px-3.5 py-2.5">
                  Add{' '}
                  <span className="font-semibold text-[#1a1816] tabular-nums">
                    {formatRupees(remainingForFreeDelivery)}
                  </span>{' '}
                  more for free delivery.
                </p>
              )}

              {/* Items grouped by restaurant */}
              <div className="space-y-5">
                {groupedCart.map(({ restaurant, items }) => (
                  <div key={restaurant.id} className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#1a1816]">
                        {restaurant.name}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          restaurant.isOpen ? 'text-[#66605a]' : 'text-[#e2372a]'
                        }`}
                      >
                        {restaurant.isOpen
                          ? `${restaurant.deliveryTimeMins} min`
                          : restaurant.hoursNote}
                      </span>
                    </div>

                    <ul className="divide-y divide-[#f2eee9]">
                      {items.map(({ item, dish }) => (
                        <li
                          key={item.dishId}
                          className="py-3 first:pt-0 flex items-center gap-3.5"
                        >
                          <div className="h-14 w-14 rounded-xl overflow-hidden bg-[#f2eee9] shrink-0">
                            <DishImage
                              src={dish.imageUrl}
                              alt={dish.name}
                              className="w-full h-full"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-[#1a1816] truncate">
                              {dish.name}
                            </p>
                            <p className="text-xs text-[#66605a] mt-0.5 tabular-nums">
                              {dietLabel(dish.diet)} · {formatRupees(dish.price)}
                            </p>
                          </div>
                          <div className="inline-flex items-center gap-1 bg-[#f8f6f3] rounded-xl p-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(dish.id, -1)}
                              aria-label={`Remove one ${dish.name}`}
                              className="h-7 w-7 rounded-lg flex items-center justify-center text-[#1a1816] hover:bg-white transition-colors"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="min-w-[20px] text-center text-xs font-bold tabular-nums">
                              {item.quantity}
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

              {/* Quick-add companion dishes */}
              {suggestions.length > 0 && (
                <div className="pt-4 border-t border-[#e8e2da] space-y-2.5">
                  <span className="block text-xs font-semibold text-[#1a1816]">
                    Pair with more from{' '}
                    {groupedCart.length === 1 && primaryRestaurant
                      ? primaryRestaurant.name
                      : 'your kitchens'}
                  </span>
                  <div className="space-y-2">
                    {suggestions.map((dish) => {
                      const rest = getRestaurantById(dish.restaurantId);
                      return (
                        <div
                          key={dish.id}
                          className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#f8f6f3]"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#1a1816] truncate">
                              {dish.name}
                            </p>
                            <p className="text-[11px] text-[#66605a] tabular-nums truncate">
                              {groupedCart.length > 1 && rest ? `${rest.name} · ` : ''}
                              {dietLabel(dish.diet)} · {formatRupees(dish.price)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onAddDish(dish)}
                            className="min-h-[32px] px-3 rounded-lg bg-white hover:bg-[#fdf1ef] text-[#e2372a] text-xs font-semibold inline-flex items-center gap-1 soft-card-shadow transition-colors shrink-0"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Add</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Bill Summary */}
              <div className="pt-4 border-t border-[#e8e2da] space-y-2.5 text-sm">
                <div className="flex justify-between text-[#66605a]">
                  <span>Item subtotal</span>
                  <span className="tabular-nums text-[#1a1816]">
                    {formatRupees(totals.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-[#66605a]">
                  <span>Delivery fee</span>
                  <span className="tabular-nums text-[#1a1816]">
                    {totals.deliveryFee === 0
                      ? 'Free'
                      : formatRupees(totals.deliveryFee)}
                  </span>
                </div>
                <div className="flex justify-between text-[#66605a]">
                  <span>Taxes (5% GST)</span>
                  <span className="tabular-nums text-[#1a1816]">
                    {formatRupees(totals.taxes)}
                  </span>
                </div>
                <div className="pt-3 border-t border-[#f2eee9] flex justify-between items-baseline">
                  <span className="font-semibold text-[#1a1816]">To pay</span>
                  <span className="font-display text-2xl font-semibold text-[#1a1816] tabular-nums">
                    {formatRupees(totals.total)}
                  </span>
                </div>
              </div>

              {isOverBudget && (
                <p className="text-xs text-[#66605a]">
                  Note: this is{' '}
                  <span className="font-semibold text-[#1a1816] tabular-nums">
                    {formatRupees(totals.total - user.defaultBudget)}
                  </span>{' '}
                  above your default budget of{' '}
                  <span className="tabular-nums">
                    {formatRupees(user.defaultBudget)}
                  </span>
                  .
                </p>
              )}

              {/* High-value double confirmation (> Rs 2,000) */}
              {isHighValue && confirmStage !== 'idle' && (
                <div
                  role="alert"
                  className="rounded-2xl bg-[#fdf1ef] border border-[#f5c7c2] p-4 space-y-2"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="h-4 w-4 text-[#e2372a] shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed text-[#1a1816]">
                      {confirmStage === 'first-check' ? (
                        <>
                          <p className="font-semibold text-[#e2372a]">
                            Confirmation 1 of 2 · Order above ₹2,000
                          </p>
                          <p className="mt-1 text-[#66605a]">
                            Your total is{' '}
                            <strong className="text-[#1a1816] tabular-nums">
                              {formatRupees(totals.total)}
                            </strong>
                            . Please confirm you want to proceed to the final
                            check.
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="font-semibold text-[#e2372a]">
                            Confirmation 2 of 2 · Final confirmation
                          </p>
                          <p className="mt-1 text-[#66605a]">
                            Place this{' '}
                            <strong className="text-[#1a1816] tabular-nums">
                              {formatRupees(totals.total)}
                            </strong>{' '}
                            order from{' '}
                            <strong className="text-[#1a1816]">
                              {groupedCart.map((g) => g.restaurant.name).join(' & ')}
                            </strong>{' '}
                            to {user.address}?
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer CTA */}
            <div className="p-6 border-t border-[#e8e2da] bg-white space-y-2.5">
              {confirmStage !== 'idle' && (
                <button
                  type="button"
                  onClick={() => setConfirmStage('idle')}
                  className="w-full min-h-[40px] rounded-xl bg-[#f8f6f3] text-[#66605a] hover:text-[#1a1816] text-xs font-semibold transition-colors"
                >
                  Cancel confirmation
                </button>
              )}

              <button
                type="button"
                disabled={hasClosedRestaurant}
                onClick={handleCheckoutClick}
                className={`w-full min-h-[50px] px-5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors tabular-nums ${
                  hasClosedRestaurant
                    ? 'bg-[#f2eee9] text-[#8c847c] cursor-not-allowed'
                    : 'bg-[#e2372a] hover:bg-[#c92d21] text-white'
                }`}
              >
                {hasClosedRestaurant ? (
                  <span>Remove closed restaurant items</span>
                ) : confirmStage === 'first-check' ? (
                  <>
                    <span>Yes, continue (1/2)</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                ) : confirmStage === 'second-check' ? (
                  <span>Yes, place order · {formatRupees(totals.total)}</span>
                ) : (
                  <>
                    <span>
                      {groupedCart.length > 1
                        ? `Place ${groupedCart.length} orders · ${formatRupees(totals.total)}`
                        : `Place order · ${formatRupees(totals.total)}`}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              {isHighValue && confirmStage === 'idle' && !hasClosedRestaurant && (
                <p className="text-center text-[11px] text-[#66605a]">
                  Orders above ₹2,000 ask you to confirm twice.
                </p>
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
