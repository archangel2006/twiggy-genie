import { Clock, Flame, Minus, Plus, Star } from 'lucide-react';
import type { Dish } from '../../../shared/types';
import { formatRupees, formatVegTag } from '../../api';
import { DishImage } from '../layout/DishImage';

interface DishCardProps {
  dish: Dish;
  qty: number;
  onAdd: (dish: Dish) => void;
  onUpdateQty: (dishId: string, delta: number) => void;
}

export function DishCard({ dish, qty, onAdd, onUpdateQty }: DishCardProps) {
  const isOpen = dish.restaurantIsOpen;

  return (
    <article
      className={`group bg-white rounded-2xl overflow-hidden soft-card-shadow transition-shadow duration-200 flex flex-col ${
        isOpen ? 'hover:soft-card-shadow-hover' : 'opacity-80'
      }`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#f2eee9]">
        <DishImage
          src={dish.imageUrl}
          alt={dish.name}
          className={`w-full h-full transition-transform duration-300 ${
            isOpen ? 'group-hover:scale-[1.03]' : 'grayscale-[45%]'
          }`}
        />
      </div>

      <div className="p-5 flex-1 flex flex-col">
        {/* Restaurant name + cuisine + open/closed (never displays restaurant description) */}
        <div className="flex items-center justify-between gap-2 text-xs text-[#66605a]">
          <span className="truncate font-medium">
            {dish.restaurantName} · {dish.cuisine}
          </span>
          <span
            className={`shrink-0 font-semibold ${
              isOpen ? 'text-[#66605a]' : 'text-[#e2372a]'
            }`}
          >
            {isOpen ? formatVegTag(dish.veg_type, dish.jain_friendly) : 'Closed'}
          </span>
        </div>

        <h3 className="mt-2 font-display text-lg font-semibold leading-snug text-[#1a1816]">
          {dish.name}
        </h3>

        <div className="mt-1.5 text-xs text-[#8c847c] tabular-nums">
          {dish.id} · {dish.openHours}
        </div>

        <div className="mt-3.5 flex items-center flex-wrap gap-x-3 gap-y-1 text-xs text-[#66605a]">
          <span className="inline-flex items-center gap-1 font-semibold text-[#1a1816] tabular-nums">
            <Star className="h-3.5 w-3.5 fill-[#e2372a] text-[#e2372a]" />
            {dish.rating.toFixed(1)}
          </span>

          <span aria-hidden="true">·</span>

          <span
            className="inline-flex items-center gap-0.5"
            aria-label={`Spice level ${dish.spice_level} out of 5`}
            title={
              dish.spice_level === 0
                ? 'Mild'
                : `Spice level ${dish.spice_level} of 5`
            }
          >
            {dish.spice_level === 0 ? (
              <span className="text-[#8c847c]">Mild</span>
            ) : (
              Array.from({ length: Math.min(dish.spice_level, 5) }).map((_, i) => (
                <Flame
                  key={i}
                  className="h-3.5 w-3.5 fill-[#e2372a] text-[#e2372a]"
                />
              ))
            )}
          </span>

          <span aria-hidden="true">·</span>

          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock className="h-3.5 w-3.5 text-[#8c847c]" />
            {dish.etaMinutes} min
          </span>
        </div>

        <div className="mt-auto pt-4 flex items-center justify-between gap-3 border-t border-[#f2eee9]">
          <span className="text-[17px] font-bold text-[#1a1816] tabular-nums">
            {formatRupees(dish.price)}
          </span>

          {!isOpen ? (
            <button
              type="button"
              disabled
              className="min-h-[40px] px-3.5 rounded-xl bg-[#f2eee9] text-[#8c847c] text-xs font-semibold cursor-not-allowed whitespace-nowrap"
            >
              Closed
            </button>
          ) : qty > 0 ? (
            <div className="inline-flex items-center gap-1 bg-[#fdf1ef] rounded-xl p-1">
              <button
                type="button"
                onClick={() => onUpdateQty(dish.id, -1)}
                aria-label={`Remove one ${dish.name}`}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-[#e2372a] hover:bg-white transition-colors"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[24px] text-center text-sm font-bold text-[#e2372a] tabular-nums">
                {qty}
              </span>
              <button
                type="button"
                onClick={() => onUpdateQty(dish.id, 1)}
                aria-label={`Add one more ${dish.name}`}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-[#e2372a] hover:bg-white transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onAdd(dish)}
              className="min-h-[40px] px-4 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Add</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
