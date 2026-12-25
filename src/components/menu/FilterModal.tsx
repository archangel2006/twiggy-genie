import { useState } from 'react';
import { Search, X } from 'lucide-react';
import {
  CUISINES,
  DEFAULT_FILTERS,
  type CuisineType,
  type FilterState,
  type Restaurant,
} from '../../../shared/types';
import { formatRupees } from '../../api';

interface FilterModalProps {
  filters: FilterState;
  restaurants: Restaurant[];
  matchingCount: number;
  onChange: (next: FilterState) => void;
  onClose: () => void;
}

export function FilterModal({
  filters,
  restaurants,
  matchingCount,
  onChange,
  onClose,
}: FilterModalProps) {
  const [restQuery, setRestQuery] = useState('');

  const toggleCuisine = (cuisine: CuisineType) => {
    const exists = filters.cuisines.includes(cuisine);
    onChange({
      ...filters,
      cuisines: exists
        ? filters.cuisines.filter((c) => c !== cuisine)
        : [...filters.cuisines, cuisine],
    });
  };

  const toggleRestaurant = (id: string) => {
    const exists = filters.restaurantIds.includes(id);
    onChange({
      ...filters,
      restaurantIds: exists
        ? filters.restaurantIds.filter((r) => r !== id)
        : [...filters.restaurantIds, id],
    });
  };

  const visibleRestaurants = restaurants.filter((r) => {
    const q = restQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      r.name.toLowerCase().includes(q) ||
      r.cuisine.toLowerCase().includes(q) ||
      r.id.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1a1816]/45 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Filter dishes"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-3xl p-6 sm:p-7 soft-card-shadow max-h-[88vh] flex flex-col"
      >
        <div className="flex items-center justify-between pb-4 border-b border-[#e8e2da] shrink-0">
          <h2 className="font-display text-xl font-semibold text-[#1a1816]">
            Filter menu
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#66605a] hover:bg-[#f8f6f3] hover:text-[#1a1816]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-6 overflow-y-auto pr-1">
          {/* Multiple Cuisine Checkboxes */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold text-[#1a1816]">
                Cuisines
              </span>
              {filters.cuisines.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange({ ...filters, cuisines: [] })}
                  className="text-xs font-medium text-[#e2372a] hover:underline"
                >
                  Clear ({filters.cuisines.length})
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {CUISINES.map((cuisine) => {
                const checked = filters.cuisines.includes(cuisine);
                return (
                  <label
                    key={cuisine}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                      checked
                        ? 'border-[#e2372a] bg-[#fdf1ef] text-[#e2372a]'
                        : 'border-[#e8e2da] bg-white text-[#1a1816] hover:bg-[#f8f6f3]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCuisine(cuisine)}
                      className="accent-[#e2372a] h-4 w-4 shrink-0"
                    />
                    <span className="truncate">{cuisine}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Multiple Restaurant Checkboxes */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#1a1816]">
                Restaurants
              </span>
              {filters.restaurantIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange({ ...filters, restaurantIds: [] })}
                  className="text-xs font-medium text-[#e2372a] hover:underline"
                >
                  Clear ({filters.restaurantIds.length})
                </button>
              )}
            </div>
            <div className="relative mb-2">
              <Search className="h-3.5 w-3.5 text-[#8c847c] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={restQuery}
                onChange={(e) => setRestQuery(e.target.value)}
                placeholder="Filter restaurant list..."
                className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#f8f6f3] text-xs text-[#1a1816] placeholder-[#8c847c] border border-[#e8e2da] focus:border-[#e2372a] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-2xl border border-[#e8e2da] p-2 bg-[#fcfbf9]">
              {visibleRestaurants.map((rest) => {
                const checked = filters.restaurantIds.includes(rest.id);
                return (
                  <label
                    key={rest.id}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-[#fdf1ef] text-[#e2372a] font-semibold'
                        : 'hover:bg-white text-[#1a1816]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRestaurant(rest.id)}
                      className="accent-[#e2372a] h-4 w-4 shrink-0"
                    />
                    <span className="truncate flex-1">
                      {rest.name}
                    </span>
                    {!rest.is_open && (
                      <span className="text-[10px] font-semibold text-[#e2372a] shrink-0">
                        Closed
                      </span>
                    )}
                  </label>
                );
              })}
              {visibleRestaurants.length === 0 && (
                <p className="col-span-full py-3 text-center text-xs text-[#8c847c]">
                  No restaurants match &ldquo;{restQuery}&rdquo;.
                </p>
              )}
            </div>
          </div>

          {/* Veg only & Open now */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label
              className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                filters.vegOnly
                  ? 'border-[#e2372a] bg-[#fdf1ef]'
                  : 'border-[#e8e2da] bg-white hover:bg-[#f8f6f3]'
              }`}
            >
              <input
                type="checkbox"
                checked={filters.vegOnly}
                onChange={() =>
                  onChange({ ...filters, vegOnly: !filters.vegOnly })
                }
                className="accent-[#e2372a] h-4 w-4 shrink-0"
              />
              <div>
                <div className="text-sm font-semibold text-[#1a1816]">
                  Veg only
                </div>
                <div className="text-xs text-[#66605a]">
                  Hide egg &amp; non-veg dishes
                </div>
              </div>
            </label>

            <label
              className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                filters.openOnly
                  ? 'border-[#e2372a] bg-[#fdf1ef]'
                  : 'border-[#e8e2da] bg-white hover:bg-[#f8f6f3]'
              }`}
            >
              <input
                type="checkbox"
                checked={filters.openOnly}
                onChange={() =>
                  onChange({ ...filters, openOnly: !filters.openOnly })
                }
                className="accent-[#e2372a] h-4 w-4 shrink-0"
              />
              <div>
                <div className="text-sm font-semibold text-[#1a1816]">
                  Open now
                </div>
                <div className="text-xs text-[#66605a]">
                  Hide closed restaurants
                </div>
              </div>
            </label>
          </div>

          {/* Price Range (Min & Max) */}
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="filter-min-price"
                className="block text-xs font-semibold text-[#1a1816] mb-1.5"
              >
                Min price (₹)
              </label>
              <input
                id="filter-min-price"
                type="number"
                min={0}
                max={filters.maxPrice}
                step={25}
                value={filters.minPrice}
                onChange={(e) =>
                  onChange({
                    ...filters,
                    minPrice: Math.max(
                      0,
                      Math.min(Number(e.target.value) || 0, filters.maxPrice),
                    ),
                  })
                }
                className="w-full h-10 px-3 rounded-xl bg-[#f8f6f3] border border-[#e8e2da] text-sm text-[#1a1816] tabular-nums focus:border-[#e2372a] focus:bg-white"
              />
            </div>
            <div>
              <label
                htmlFor="filter-max-price"
                className="block text-xs font-semibold text-[#1a1816] mb-1.5"
              >
                Max price ({formatRupees(filters.maxPrice)})
              </label>
              <input
                id="filter-max-price"
                type="number"
                min={filters.minPrice}
                max={1500}
                step={25}
                value={filters.maxPrice}
                onChange={(e) =>
                  onChange({
                    ...filters,
                    maxPrice: Math.max(
                      filters.minPrice,
                      Number(e.target.value) || 800,
                    ),
                  })
                }
                className="w-full h-10 px-3 rounded-xl bg-[#f8f6f3] border border-[#e8e2da] text-sm text-[#1a1816] tabular-nums focus:border-[#e2372a] focus:bg-white"
              />
            </div>
          </div>

          {/* Minimum Rating */}
          <div>
            <span className="block text-xs font-semibold text-[#1a1816] mb-2">
              Minimum rating
            </span>
            <div className="flex gap-2">
              {[0, 3.5, 4.0, 4.5].map((rating) => {
                const active = filters.minRating === rating;
                return (
                  <button
                    key={rating}
                    type="button"
                    onClick={() => onChange({ ...filters, minRating: rating })}
                    className={`flex-1 min-h-[40px] rounded-xl text-xs font-semibold transition-colors tabular-nums ${
                      active
                        ? 'bg-[#e2372a] text-white'
                        : 'bg-[#f8f6f3] text-[#1a1816] hover:bg-[#f2eee9]'
                    }`}
                  >
                    {rating === 0 ? 'Any' : `${rating.toFixed(1)}+`}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Maximum Delivery Time */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label
                htmlFor="filter-eta"
                className="text-xs font-semibold text-[#1a1816]"
              >
                Maximum delivery time
              </label>
              <span className="text-sm font-semibold text-[#1a1816] tabular-nums">
                {filters.maxDeliveryTime >= 90
                  ? 'Any time'
                  : `Within ${filters.maxDeliveryTime} min`}
              </span>
            </div>
            <input
              id="filter-eta"
              type="range"
              min={20}
              max={90}
              step={5}
              value={filters.maxDeliveryTime}
              onChange={(e) =>
                onChange({
                  ...filters,
                  maxDeliveryTime: Number(e.target.value),
                })
              }
              className="w-full accent-[#e2372a] cursor-pointer"
            />
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-[#e8e2da] flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onChange(DEFAULT_FILTERS)}
            className="min-h-[46px] px-5 rounded-xl bg-[#f8f6f3] text-[#1a1816] text-sm font-semibold hover:bg-[#f2eee9] transition-colors"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[46px] rounded-xl bg-[#e2372a] hover:bg-[#c92d21] text-white text-sm font-semibold transition-colors tabular-nums"
          >
            Show {matchingCount} {matchingCount === 1 ? 'dish' : 'dishes'}
          </button>
        </div>
      </div>
    </div>
  );
}
