import { ShoppingBag, X } from 'lucide-react';

interface ReplaceCartModalProps {
  currentRestaurantNames: string[];
  nextRestaurantName: string;
  nextDishName: string;
  onCancel: () => void;
  onAddToCurrent: () => void;
  onConfirmReplace: () => void;
}

export function ReplaceCartModal({
  currentRestaurantNames,
  nextRestaurantName,
  nextDishName,
  onCancel,
  onAddToCurrent,
  onConfirmReplace,
}: ReplaceCartModalProps) {
  const currentSummary =
    currentRestaurantNames.length === 1
      ? currentRestaurantNames[0]
      : `${currentRestaurantNames.slice(0, -1).join(', ')} and ${currentRestaurantNames[currentRestaurantNames.length - 1]}`;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1a1816]/45 backdrop-blur-[2px] p-4"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add to cart or start fresh"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-7 soft-card-shadow"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="h-10 w-10 rounded-xl bg-[#fdf1ef] flex items-center justify-center text-[#e2372a] shrink-0">
            <ShoppingBag className="h-5 w-5" />
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="p-2 rounded-lg text-[#8c847c] hover:text-[#1a1816]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2 className="mt-4 font-display text-xl font-semibold text-[#1a1816]">
          Add to your current cart?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#66605a]">
          Your cart has dishes from{' '}
          <strong className="text-[#1a1816]">{currentSummary}</strong>. Would
          you like to add{' '}
          <strong className="text-[#1a1816]">{nextDishName}</strong> from{' '}
          <strong className="text-[#1a1816]">{nextRestaurantName}</strong> to
          the same cart, or start fresh?
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onAddToCurrent}
            className="w-full min-h-[46px] rounded-xl bg-[#e2372a] hover:bg-[#c92d21] text-white text-sm font-semibold transition-colors"
          >
            Add to current cart
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onConfirmReplace}
              className="flex-1 min-h-[44px] rounded-xl bg-[#f8f6f3] hover:bg-[#f2eee9] text-[#1a1816] text-sm font-semibold transition-colors"
            >
              Start fresh
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 min-h-[44px] rounded-xl border border-[#e8e2da] hover:bg-[#f8f6f3] text-[#66605a] text-sm font-semibold transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
