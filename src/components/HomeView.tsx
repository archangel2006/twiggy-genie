import { useMemo, useState } from 'react';
import {
  Clock,
  Flame,
  Minus,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  CUISINE_OPTIONS,
  CartItem,
  DEFAULT_FILTERS,
  Dish,
  DishCategory,
  FilterState,
  UserProfile,
  dietLabel,
  formatRupees,
  getRestaurantById,
  isDishSafeForUser,
  DISHES,
} from '../data/bengaluruData';
import { DishImage } from './DishImage';

interface HomeViewProps {
  user: UserProfile;
  cart: CartItem[];
  onAddDish: (dish: Dish) => void;
  onUpdateQty: (dishId: string, delta: number) => void;
  onOpenChat: () => void;
}

export function HomeView({
  user,
  cart,
  onAddDish,
  onUpdateQty,
  onOpenChat,
}: HomeViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<DishCategory>('All');
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sameRestaurantOnly, setSameRestaurantOnly] = useState(false);

  const activeCartDish = cart.length > 0 ? DISHES.find((d) => d.id === cart[0].dishId) : undefined;
  const activeCartRestaurant = activeCartDish
    ? getRestaurantById(activeCartDish.restaurantId)
    : undefined;

  // Strict diet & allergen safety layer — unsafe dishes are never returned
  const safeDishes = useMemo(
    () =>
      DISHES.filter((dish) =>
        isDishSafeForUser(dish, user.diet, user.allergies),
      ),
    [user.diet, user.allergies],
  );

  const hiddenCount = DISHES.length - safeDishes.length;

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.cuisine !== 'All') count++;
    if (filters.vegOnly) count++;
    if (filters.maxPrice < DEFAULT_FILTERS.maxPrice) count++;
    if (filters.minRating > 0) count++;
    if (filters.maxDeliveryTime < DEFAULT_FILTERS.maxDeliveryTime) count++;
    if (filters.openOnly) count++;
    return count;
  }, [filters]);

  const filteredDishes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return safeDishes.filter((dish) => {
      const rest = getRestaurantById(dish.restaurantId);
      if (selectedCategory !== 'All' && dish.category !== selectedCategory) {
        return false;
      }
      if (filters.cuisine !== 'All' && dish.cuisine !== filters.cuisine) {
        return false;
      }
      if (filters.vegOnly && dish.diet !== 'veg' && dish.diet !== 'jain') {
        return false;
      }
      if (dish.price > filters.maxPrice) return false;
      if (dish.rating < filters.minRating) return false;
      if (dish.deliveryTimeMins > filters.maxDeliveryTime) return false;
      if (filters.openOnly && !rest?.isOpen) return false;
      if (
        sameRestaurantOnly &&
        activeCartRestaurant &&
        dish.restaurantId !== activeCartRestaurant.id
      ) {
        return false;
      }

      if (q) {
        const hay = `${dish.name} ${dish.description} ${dish.cuisine} ${dish.category} ${rest?.name ?? ''} ${rest?.neighborhood ?? ''}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [
    safeDishes,
    selectedCategory,
    filters,
    searchQuery,
    sameRestaurantOnly,
    activeCartRestaurant,
  ]);

  const getQty = (dishId: string) =>
    cart.find((item) => item.dishId === dishId)?.quantity ?? 0;

  const resetAllFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setSelectedCategory('All');
    setSearchQuery('');
    setSameRestaurantOnly(false);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pt-10 md:pb-16">
      {/* Compact editorial header & central search */}
      <section className="max-w-3xl mx-auto text-center">
        <p className="text-xs font-medium text-[#66605a] flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>
            {user.address}, {user.city}
          </span>
          <span aria-hidden="true">·</span>
          <span>{dietLabel(user.diet)} menu</span>
          {user.allergies.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>No {user.allergies.join(', ')}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            Budget {formatRupees(user.defaultBudget)}
          </span>
        </p>

        <h1 className="mt-3 font-display text-[clamp(2rem,4vw,3rem)] font-semibold tracking-tight leading-[1.12] text-[#1a1816] [text-wrap:balance]">
          What are you craving today, {user.name.split(' ')[0]}?
        </h1>

        {/* Central search bar with filter icon on its right */}
        <div className="mt-6 flex items-center gap-2.5 bg-white rounded-2xl p-2 soft-card-shadow">
          <div className="flex-1 flex items-center gap-3 pl-3">
            <Search className="h-5 w-5 text-[#8c847c] shrink-0" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, cuisines, or Bengaluru neighborhoods..."
              aria-label="Search dishes"
              className="w-full h-11 bg-transparent text-sm sm:text-[15px] text-[#1a1816] placeholder-[#8c847c] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="p-2 text-[#8c847c] hover:text-[#1a1816]"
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
        </div>

        {/* Quiet note for safety filtering & Chat link */}
        <p className="mt-3 text-xs text-[#66605a]">
          {hiddenCount > 0
            ? `${hiddenCount} dishes hidden for your diet and allergies.`
            : 'All menu items match your saved preferences.'}{' '}
          <button
            type="button"
            onClick={onOpenChat}
            className="font-semibold text-[#e2372a] hover:underline"
          >
            Ask Genie instead
          </button>
        </p>
      </section>

      {/* Category Chips */}
      <section aria-label="Categories" className="mt-8 md:mt-10">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-2">
          {activeCartRestaurant && (
            <button
              type="button"
              onClick={() => setSameRestaurantOnly((v) => !v)}
              className={`min-h-[40px] px-4 py-2 rounded-full text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                sameRestaurantOnly
                  ? 'bg-[#e2372a] text-white'
                  : 'bg-[#fdf1ef] text-[#e2372a] hover:bg-[#fae2de]'
              }`}
            >
              More from {activeCartRestaurant.name}
            </button>
          )}
          {CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => {
                  setSelectedCategory(category);
                  if (category !== 'All') setSameRestaurantOnly(false);
                }}
                className={`min-h-[40px] px-4 py-2 rounded-full text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1a1816] text-white'
                    : 'bg-white text-[#66605a] hover:text-[#1a1816] soft-card-shadow'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      </section>

      {/* Results Header */}
      <div className="mt-6 mb-5 flex items-baseline justify-between gap-4">
        <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#1a1816]">
          {sameRestaurantOnly && activeCartRestaurant
            ? activeCartRestaurant.name
            : selectedCategory === 'All'
            ? 'Across Bengaluru'
            : selectedCategory}
        </h2>
        <div className="flex items-center gap-4 text-xs text-[#66605a]">
          <span className="tabular-nums">
            {filteredDishes.length}{' '}
            {filteredDishes.length === 1 ? 'dish' : 'dishes'}
          </span>
          {(activeFilterCount > 0 ||
            selectedCategory !== 'All' ||
            searchQuery ||
            sameRestaurantOnly) && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="font-semibold text-[#e2372a] hover:underline whitespace-nowrap"
            >
              Reset all
            </button>
          )}
        </div>
      </div>

      {/* Dish Card Grid */}
      {filteredDishes.length === 0 ? (
        <div className="bg-white rounded-3xl p-10 sm:p-14 text-center soft-card-shadow">
          <p className="font-display text-xl font-semibold text-[#1a1816]">
            No matching dishes found
          </p>
          <p className="mt-2 text-sm text-[#66605a] max-w-md mx-auto">
            Try clearing a filter or searching for another dish. Your diet and
            allergy safety filters remain active.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="mt-6 min-h-[44px] px-6 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] text-white text-sm font-semibold transition-colors"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-7">
          {filteredDishes.map((dish) => {
            const restaurant = getRestaurantById(dish.restaurantId);
            const isOpen = restaurant?.isOpen ?? false;
            const qty = getQty(dish.id);

            return (
              <article
                key={dish.id}
                className={`group bg-white rounded-2xl overflow-hidden soft-card-shadow transition-shadow duration-200 flex flex-col ${
                  isOpen ? 'hover:soft-card-shadow-hover' : 'opacity-80'
                }`}
              >
                {/* Large 4:3 Food Image */}
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#f2eee9]">
                  <DishImage
                    src={dish.imageUrl}
                    alt={dish.name}
                    className={`w-full h-full transition-transform duration-300 ${
                      isOpen ? 'group-hover:scale-[1.03]' : 'grayscale-[45%]'
                    }`}
                  />
                </div>

                {/* Card Body */}
                <div className="p-5 flex-1 flex flex-col">
                  {/* Unboxed restaurant & status line */}
                  <div className="flex items-center justify-between gap-2 text-xs text-[#66605a]">
                    <span className="truncate font-medium">
                      {restaurant?.name} · {restaurant?.neighborhood}
                    </span>
                    <span
                      className={`shrink-0 font-semibold ${
                        !isOpen
                          ? 'text-[#e2372a]'
                          : activeCartRestaurant?.id === dish.restaurantId &&
                            qty === 0
                          ? 'text-[#e2372a]'
                          : 'text-[#66605a]'
                      }`}
                    >
                      {!isOpen
                        ? 'Closed'
                        : activeCartRestaurant?.id === dish.restaurantId &&
                          qty === 0
                        ? 'Same kitchen'
                        : dietLabel(dish.diet)}
                    </span>
                  </div>

                  {/* Title & 2-line description */}
                  <h3 className="mt-2 font-display text-lg font-semibold leading-snug text-[#1a1816]">
                    {dish.name}
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-[#66605a] line-clamp-2">
                    {dish.description}
                  </p>

                  {/* Rating, chilli spice icons, delivery time */}
                  <div className="mt-4 flex items-center flex-wrap gap-x-3 gap-y-1 text-xs text-[#66605a]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#1a1816] tabular-nums">
                      <Star className="h-3.5 w-3.5 fill-[#e2372a] text-[#e2372a]" />
                      {dish.rating.toFixed(1)}
                    </span>

                    <span aria-hidden="true">·</span>

                    <span
                      className="inline-flex items-center gap-0.5"
                      aria-label={`Spice level ${dish.spiceLevel} out of 3`}
                      title={
                        dish.spiceLevel === 0
                          ? 'Mild / No spice'
                          : `Spice level ${dish.spiceLevel} of 3`
                      }
                    >
                      {dish.spiceLevel === 0 ? (
                        <span className="text-[#8c847c]">Mild</span>
                      ) : (
                        Array.from({ length: dish.spiceLevel }).map((_, i) => (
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
                      {dish.deliveryTimeMins} min
                    </span>
                  </div>

                  {/* Price & Add button aligned at bottom */}
                  <div className="mt-auto pt-4 flex items-center justify-between gap-3 border-t border-[#f2eee9]">
                    <div>
                      <span className="text-[17px] font-bold text-[#1a1816] tabular-nums">
                        {formatRupees(dish.price)}
                      </span>
                      {dish.servingNote && (
                        <span className="ml-2 text-xs text-[#8c847c]">
                          {dish.servingNote}
                        </span>
                      )}
                    </div>

                    {!isOpen ? (
                      <button
                        type="button"
                        disabled
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#f2eee9] text-[#8c847c] text-xs font-semibold cursor-not-allowed whitespace-nowrap"
                        title={restaurant?.hoursNote}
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
                        onClick={() => onAddDish(dish)}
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
          })}
        </div>
      )}

      {/* Filter Modal / Bottom Sheet */}
      {filtersOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1a1816]/45 backdrop-blur-[2px] p-0 sm:p-4"
          onClick={() => setFiltersOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Filter dishes"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl p-6 sm:p-7 soft-card-shadow max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#e8e2da]">
              <h2 className="font-display text-xl font-semibold text-[#1a1816]">
                Filter menu
              </h2>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                aria-label="Close filters"
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#66605a] hover:bg-[#f8f6f3] hover:text-[#1a1816]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-6">
              {/* Cuisine */}
              <div>
                <span className="block text-xs font-semibold text-[#1a1816] mb-2.5">
                  Cuisine
                </span>
                <div className="flex flex-wrap gap-2">
                  {CUISINE_OPTIONS.map((cuisine) => {
                    const active = filters.cuisine === cuisine;
                    return (
                      <button
                        key={cuisine}
                        type="button"
                        onClick={() => setFilters((f) => ({ ...f, cuisine }))}
                        className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#e2372a] text-white'
                            : 'bg-[#f8f6f3] text-[#1a1816] hover:bg-[#f2eee9]'
                        }`}
                      >
                        {cuisine}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Toggles: Veg only & Open now */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setFilters((f) => ({ ...f, vegOnly: !f.vegOnly }))
                  }
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    filters.vegOnly
                      ? 'border-[#e2372a] bg-[#fdf1ef]'
                      : 'border-[#e8e2da] bg-white hover:bg-[#f8f6f3]'
                  }`}
                >
                  <div className="text-sm font-semibold text-[#1a1816]">
                    Pure veg only
                  </div>
                  <div className="text-xs text-[#66605a] mt-0.5">
                    Veg &amp; Jain dishes
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setFilters((f) => ({ ...f, openOnly: !f.openOnly }))
                  }
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    filters.openOnly
                      ? 'border-[#e2372a] bg-[#fdf1ef]'
                      : 'border-[#e8e2da] bg-white hover:bg-[#f8f6f3]'
                  }`}
                >
                  <div className="text-sm font-semibold text-[#1a1816]">
                    Open right now
                  </div>
                  <div className="text-xs text-[#66605a] mt-0.5">
                    Hide closed kitchens
                  </div>
                </button>
              </div>

              {/* Max Price */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label
                    htmlFor="filter-price"
                    className="text-xs font-semibold text-[#1a1816]"
                  >
                    Maximum price
                  </label>
                  <span className="text-sm font-semibold text-[#1a1816] tabular-nums">
                    {filters.maxPrice >= 1500
                      ? 'Any price'
                      : `Up to ${formatRupees(filters.maxPrice)}`}
                  </span>
                </div>
                <input
                  id="filter-price"
                  type="range"
                  min={200}
                  max={1500}
                  step={50}
                  value={filters.maxPrice}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      maxPrice: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-[#e2372a] cursor-pointer"
                />
              </div>

              {/* Minimum Rating */}
              <div>
                <span className="block text-xs font-semibold text-[#1a1816] mb-2.5">
                  Minimum rating
                </span>
                <div className="flex gap-2">
                  {[0, 4.3, 4.5, 4.7].map((rating) => {
                    const active = filters.minRating === rating;
                    return (
                      <button
                        key={rating}
                        type="button"
                        onClick={() =>
                          setFilters((f) => ({ ...f, minRating: rating }))
                        }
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

              {/* Delivery time */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label
                    htmlFor="filter-time"
                    className="text-xs font-semibold text-[#1a1816]"
                  >
                    Maximum delivery time
                  </label>
                  <span className="text-sm font-semibold text-[#1a1816] tabular-nums">
                    {filters.maxDeliveryTime >= 60
                      ? 'Any time'
                      : `Within ${filters.maxDeliveryTime} min`}
                  </span>
                </div>
                <input
                  id="filter-time"
                  type="range"
                  min={20}
                  max={60}
                  step={5}
                  value={filters.maxDeliveryTime}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      maxDeliveryTime: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-[#e2372a] cursor-pointer"
                />
              </div>
            </div>

            <div className="mt-7 pt-5 border-t border-[#e8e2da] flex items-center gap-3">
              <button
                type="button"
                onClick={() => setFilters(DEFAULT_FILTERS)}
                className="min-h-[46px] px-5 rounded-xl bg-[#f8f6f3] text-[#1a1816] text-sm font-semibold hover:bg-[#f2eee9] transition-colors"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="flex-1 min-h-[46px] rounded-xl bg-[#e2372a] hover:bg-[#c92d21] text-white text-sm font-semibold transition-colors tabular-nums"
              >
                Show {filteredDishes.length}{' '}
                {filteredDishes.length === 1 ? 'dish' : 'dishes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
