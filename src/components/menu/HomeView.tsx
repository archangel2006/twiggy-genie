import { useEffect, useMemo, useState } from 'react';
import { MessageSquare, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  CUISINES,
  DEFAULT_FILTERS,
  type CartItem,
  type CuisineType,
  type Dish,
  type FilterState,
  type Restaurant,
  type UserProfile,
} from '../../../shared/types';
import { listRestaurants, searchDishes } from '../../api';
import { DishCard } from './DishCard';
import { FilterModal } from './FilterModal';

interface HomeViewProps {
  user: UserProfile;
  cart: CartItem[];
  onAddDish: (dish: Dish) => void;
  onUpdateQty: (dishId: string, delta: number) => void;
  onOpenChat: () => void;
}

const PAGE_SIZE = 24;

export function HomeView({
  user,
  cart,
  onAddDish,
  onUpdateQty,
  onOpenChat,
}: HomeViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [cityRestaurants, setCityRestaurants] = useState<Restaurant[]>([]);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [totalMatching, setTotalMatching] = useState(0);
  const [hiddenBySafety, setHiddenBySafety] = useState(0);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(true);

  // Load city restaurants through src/api/
  useEffect(() => {
    let active = true;
    listRestaurants({
      city: user.city,
      userLat: user.lat,
      userLng: user.lng,
    }).then((list) => {
      if (active) setCityRestaurants(list);
    });
    return () => {
      active = false;
    };
  }, [user.city, user.lat, user.lng]);

  // Reset pagination when filters/search/user change
  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [searchQuery, filters, user.city, user.diet, user.allergens]);

  // Fetch filtered safe dishes strictly through src/api/
  useEffect(() => {
    let active = true;
    setLoading(true);
    searchDishes({
      city: user.city,
      userLat: user.lat,
      userLng: user.lng,
      diet: user.diet,
      allergens: user.allergens,
      query: searchQuery,
      cuisines: filters.cuisines,
      restaurantIds: filters.restaurantIds,
      minPrice: filters.minPrice,
      maxPrice: filters.maxPrice,
      minRating: filters.minRating,
      maxDeliveryTime: filters.maxDeliveryTime,
      vegOnly: filters.vegOnly,
      openOnly: filters.openOnly,
      limit: visibleLimit,
    }).then((res) => {
      if (!active) return;
      setDishes(res.dishes);
      setTotalMatching(res.totalMatchingCount);
      setHiddenBySafety(res.hiddenBySafetyCount);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user, searchQuery, filters, visibleLimit]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.cuisines.length > 0) count += filters.cuisines.length;
    if (filters.restaurantIds.length > 0) count += filters.restaurantIds.length;
    if (filters.vegOnly) count++;
    if (filters.openOnly) count++;
    if (filters.minPrice > DEFAULT_FILTERS.minPrice) count++;
    if (filters.maxPrice < DEFAULT_FILTERS.maxPrice) count++;
    if (filters.minRating > 0) count++;
    if (filters.maxDeliveryTime < DEFAULT_FILTERS.maxDeliveryTime) count++;
    return count;
  }, [filters]);

  const getQty = (dishId: string) =>
    cart.find((item) => item.dishId === dishId)?.quantity ?? 0;

  const toggleCuisineChip = (cuisine: CuisineType) => {
    const exists = filters.cuisines.includes(cuisine);
    setFilters((prev) => ({
      ...prev,
      cuisines: exists
        ? prev.cuisines.filter((c) => c !== cuisine)
        : [...prev.cuisines, cuisine],
    }));
  };

  const resetAll = () => {
    setFilters(DEFAULT_FILTERS);
    setSearchQuery('');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pt-10 md:pb-16">
      {/* Menu heading and search */}
      <section className="max-w-3xl mx-auto text-center">
        <h1 className="font-display text-[clamp(2rem,4vw,3rem)] font-semibold tracking-tight leading-[1.12] text-[#1a1816] [text-wrap:balance]">
          Menu
        </h1>

        {/* Central search bar with filter and small chat button */}
        <div className="mt-6 flex items-center gap-2 bg-white rounded-2xl p-2 soft-card-shadow">
          <div className="flex-1 flex items-center gap-3 pl-3 min-w-0">
            <Search className="h-5 w-5 text-[#8c847c] shrink-0" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, cuisines, or restaurants..."
              aria-label="Search dishes"
              className="w-full h-11 bg-transparent text-sm sm:text-[15px] text-[#1a1816] placeholder-[#8c847c] focus:outline-none min-w-0"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="p-2 text-[#8c847c] hover:text-[#1a1816] shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            aria-label="Open filters"
            className={`relative min-h-[44px] min-w-[44px] px-3.5 rounded-xl flex items-center justify-center gap-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeFilterCount > 0
                ? 'bg-[#e2372a] text-white hover:bg-[#c92d21]'
                : 'bg-[#f8f6f3] text-[#1a1816] hover:bg-[#f2eee9]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span className="hidden sm:inline">Filter</span>
            {activeFilterCount > 0 && (
              <span className="tabular-nums text-xs">({activeFilterCount})</span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenChat}
            aria-label="Ask Genie in chat"
            title="Ask Genie"
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[#fdf1ef] hover:bg-[#fae2de] text-[#e2372a] flex items-center justify-center gap-1.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <MessageSquare className="h-4 w-4" />
            <span className="hidden sm:inline">Chat</span>
          </button>
        </div>

        <p className="mt-3 text-xs text-[#66605a]">
          {hiddenBySafety > 0
            ? `${hiddenBySafety} dishes hidden for your safety preferences.`
            : 'Showing dishes matching your preferences.'}
        </p>
      </section>

      {/* Category Chips (multi-select cuisine chips) */}
      <section aria-label="Cuisines" className="mt-8 md:mt-10">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-2">
          <button
            type="button"
            onClick={() => setFilters((prev) => ({ ...prev, cuisines: [] }))}
            className={`min-h-[40px] px-4 py-2 rounded-full text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              filters.cuisines.length === 0
                ? 'bg-[#1a1816] text-white'
                : 'bg-white text-[#66605a] hover:text-[#1a1816] soft-card-shadow'
            }`}
          >
            All
          </button>
          {CUISINES.map((cuisine) => {
            const active = filters.cuisines.includes(cuisine);
            return (
              <button
                key={cuisine}
                type="button"
                onClick={() => toggleCuisineChip(cuisine)}
                className={`min-h-[40px] px-4 py-2 rounded-full text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1a1816] text-white'
                    : 'bg-white text-[#66605a] hover:text-[#1a1816] soft-card-shadow'
                }`}
              >
                {cuisine}
              </button>
            );
          })}
        </div>
      </section>

      {/* Results Header */}
      <div className="mt-6 mb-5 flex items-baseline justify-between gap-4">
        <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#1a1816]">
          {filters.cuisines.length === 1
            ? filters.cuisines[0]
            : filters.cuisines.length > 1
            ? `${filters.cuisines.length} cuisines`
            : 'Popular dishes'}
        </h2>
        <div className="flex items-center gap-4 text-xs text-[#66605a]">
          <span className="tabular-nums">
            {totalMatching} {totalMatching === 1 ? 'dish' : 'dishes'}
          </span>
          {(activeFilterCount > 0 || searchQuery) && (
            <button
              type="button"
              onClick={resetAll}
              className="font-semibold text-[#e2372a] hover:underline whitespace-nowrap"
            >
              Reset all
            </button>
          )}
        </div>
      </div>

      {/* Dish Card Grid */}
      {loading && dishes.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-7">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl overflow-hidden soft-card-shadow h-[340px] animate-pulse"
            >
              <div className="aspect-[4/3] bg-[#f2eee9]" />
              <div className="p-5 space-y-3">
                <div className="h-3 w-1/2 bg-[#f2eee9] rounded" />
                <div className="h-5 w-3/4 bg-[#f2eee9] rounded" />
                <div className="h-3 w-1/3 bg-[#f2eee9] rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : dishes.length === 0 ? (
        <div className="bg-white rounded-3xl p-10 sm:p-14 text-center soft-card-shadow">
          <p className="font-display text-xl font-semibold text-[#1a1816]">
            No matching dishes found
          </p>
          <p className="mt-2 text-sm text-[#66605a] max-w-md mx-auto">
            Try clearing a filter or searching for another dish. Your diet and
            allergen safety filters remain active.
          </p>
          <button
            type="button"
            onClick={resetAll}
            className="mt-6 min-h-[44px] px-6 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] text-white text-sm font-semibold transition-colors"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-7">
            {dishes.map((dish) => (
              <DishCard
                key={dish.id}
                dish={dish}
                qty={getQty(dish.id)}
                onAdd={onAddDish}
                onUpdateQty={onUpdateQty}
              />
            ))}
          </div>

          {dishes.length < totalMatching && (
            <div className="mt-10 text-center">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                className="min-h-[44px] px-6 rounded-xl bg-white hover:bg-[#f2eee9] text-[#1a1816] text-sm font-semibold soft-card-shadow transition-colors tabular-nums"
              >
                Load more ({totalMatching - dishes.length} remaining)
              </button>
            </div>
          )}
        </>
      )}

      {filtersOpen && (
        <FilterModal
          filters={filters}
          restaurants={cityRestaurants}
          matchingCount={totalMatching}
          onChange={setFilters}
          onClose={() => setFiltersOpen(false)}
        />
      )}
    </div>
  );
}
