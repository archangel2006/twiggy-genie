import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  MessageSquare,
  ShieldCheck,
  UtensilsCrossed,
} from 'lucide-react';
import {
  CITIES,
  type CartItem,
  type Dish,
  type UserProfile,
} from '../../../shared/types';
import { formatDietLabel, searchDishes } from '../../api';
import { DishCard } from '../menu/DishCard';
import heroSpreadImg from '../../assets/images/home_hero_spread_1798367452586.jpg';
import safetyPrepImg from '../../assets/images/home_safety_prep_1798367451785.jpg';
import voiceDiningImg from '../../assets/images/home_voice_dining_1798367453266.jpg';
import eveningFeastImg from '../../assets/images/home_evening_feast_1798367453308.jpg';

interface LandingViewProps {
  user: UserProfile;
  cart: CartItem[];
  onAddDish: (dish: Dish) => void;
  onUpdateQty: (dishId: string, delta: number) => void;
  onOpenMenu: () => void;
  onOpenChat: () => void;
  onOpenOrders: () => void;
  onOpenProfile: () => void;
}

interface EditorialPhotoProps {
  src: string;
  alt: string;
  aspectClassName?: string;
  className?: string;
  children?: React.ReactNode;
}

function EditorialPhoto({
  src,
  alt,
  aspectClassName = 'aspect-[4/3]',
  className = '',
  children,
}: EditorialPhotoProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={`relative overflow-hidden rounded-3xl bg-[#ece6de] ${aspectClassName} ${className}`}
    >
      {failed ? (
        <div
          className="w-full h-full flex flex-col items-center justify-center bg-[#efe9e1] text-[#8c847c] p-6"
          role="img"
          aria-label={alt}
        >
          <UtensilsCrossed className="h-9 w-9 opacity-60" strokeWidth={1.4} />
          <span className="mt-3 text-xs font-medium text-[#66605a] text-center max-w-xs">
            {alt}
          </span>
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover transition-transform duration-500 ease-out hover:scale-[1.02]"
        />
      )}
      {children}
    </div>
  );
}

export function LandingView({
  user,
  cart,
  onAddDish,
  onUpdateQty,
  onOpenMenu,
  onOpenChat,
  onOpenOrders,
  onOpenProfile,
}: LandingViewProps) {
  const [featured, setFeatured] = useState<Dish[]>([]);
  const [totalSafe, setTotalSafe] = useState<number | null>(null);
  const [loadingFeatured, setLoadingFeatured] = useState(true);

  useEffect(() => {
    let active = true;
    setLoadingFeatured(true);
    searchDishes({
      city: user.city,
      userLat: user.lat,
      userLng: user.lng,
      diet: user.diet,
      allergens: user.allergens,
      openOnly: true,
      limit: 12,
    })
      .then((res) => {
        if (!active) return;
        // Show 3 distinct dishes from open kitchens matching user rules
        const seenNames = new Set<string>();
        const unique: Dish[] = [];
        for (const dish of res.dishes) {
          const key = dish.name.trim().toLowerCase();
          if (seenNames.has(key)) continue;
          seenNames.add(key);
          unique.push(dish);
          if (unique.length >= 3) break;
        }
        setFeatured(unique);
        setTotalSafe(res.totalSafeCount);
        setLoadingFeatured(false);
      })
      .catch(() => {
        if (!active) return;
        setFeatured([]);
        setLoadingFeatured(false);
      });
    return () => {
      active = false;
    };
  }, [user.city, user.lat, user.lng, user.diet, user.allergens]);

  const getQty = (dishId: string) =>
    cart.find((item) => item.dishId === dishId)?.quantity ?? 0;

  const allergenSummary =
    user.allergens.length > 0
      ? `Excluding ${user.allergens.join(', ')}`
      : 'No allergen exclusions set';

  return (
    <div className="w-full pb-24 md:pb-12">
      {/* 1. Split Editorial Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-14 md:pt-10 md:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-between py-2 lg:py-4">
            <div>
              <p className="text-xs font-medium text-[#66605a] tracking-wide">
                {user.city}
                <span aria-hidden="true" className="mx-2 text-[#c9c0b5]">
                  ·
                </span>
                {formatDietLabel(user.diet)}
                <span aria-hidden="true" className="mx-2 text-[#c9c0b5]">
                  ·
                </span>
                {user.allergens.length > 0
                  ? `${user.allergens.length} excluded`
                  : 'All ingredients'}
              </p>

              <h1 className="mt-5 font-display text-[clamp(2.35rem,4.4vw,3.65rem)] font-semibold tracking-tight leading-[1.06] text-[#1a1816] [text-wrap:balance]">
                Every dish checked before it hits your cart.
              </h1>

              <p className="mt-5 text-[15px] sm:text-base leading-relaxed text-[#66605a] max-w-md">
                Order from 120 kitchens across 6 Indian cities in plain English
                or Hinglish. Your diet, allergen, and budget rules are enforced
                in server code on every search and checkout.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenMenu}
                  className="min-h-[48px] px-7 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Browse menu</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenChat}
                  className="min-h-[48px] px-6 rounded-xl bg-white hover:bg-[#f2eee9] text-[#1a1816] text-sm font-semibold border border-[#e8e2da] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <MessageSquare className="h-4 w-4 text-[#e2372a]" />
                  <span>Order with Genie</span>
                </button>
              </div>
            </div>

            {/* Quiet key figures */}
            <dl className="mt-10 pt-6 border-t border-[#e8e2da] grid grid-cols-3 gap-4 max-w-md">
              <div>
                <dt className="text-xs text-[#66605a]">Cities</dt>
                <dd className="mt-1 font-display text-2xl font-semibold text-[#1a1816] tabular-nums">
                  6
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#66605a]">Kitchens</dt>
                <dd className="mt-1 font-display text-2xl font-semibold text-[#1a1816] tabular-nums">
                  120
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#66605a]">Dishes</dt>
                <dd className="mt-1 font-display text-2xl font-semibold text-[#1a1816] tabular-nums">
                  3,000
                </dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-7 flex">
            <EditorialPhoto
              src={heroSpreadImg}
              alt="Curated Indian dining spread with saffron biryani, paneer curry, and warm garlic naan"
              aspectClassName="aspect-[16/10] lg:aspect-auto lg:min-h-[500px] w-full"
              className="soft-card-shadow"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#1a1816]/75 via-[#1a1816]/30 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 text-white">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white/85 flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>Active filter for {user.city}</span>
                  </p>
                  <p className="mt-1 text-sm sm:text-[15px] font-semibold truncate">
                    {formatDietLabel(user.diet)}
                    <span aria-hidden="true" className="mx-2 text-white/50">
                      ·
                    </span>
                    {allergenSummary}
                  </p>
                </div>
                {totalSafe !== null && (
                  <p className="text-xs text-white/85 tabular-nums whitespace-nowrap shrink-0">
                    {totalSafe} safe dishes ready
                  </p>
                )}
              </div>
            </EditorialPhoto>
          </div>
        </div>
      </section>

      {/* 2. Live Safe Picks from User's City */}
      <section
        aria-labelledby="featured-heading"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 md:py-20 border-t border-[#e8e2da]"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2
              id="featured-heading"
              className="font-display text-[clamp(1.6rem,2.6vw,2.2rem)] font-semibold tracking-tight text-[#1a1816] [text-wrap:balance]"
            >
              Safe picks in {user.city}
            </h2>
            <p className="mt-1.5 text-sm text-[#66605a]">
              Open kitchens right now, filtered for your diet and allergies.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenMenu}
            className="min-h-[40px] inline-flex items-center gap-1.5 text-sm font-semibold text-[#1a1816] hover:text-[#e2372a] transition-colors self-start sm:self-auto whitespace-nowrap shrink-0"
          >
            <span>See full menu</span>
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>

        {loadingFeatured ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-7">
            {Array.from({ length: 3 }).map((_, idx) => (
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
        ) : featured.length === 0 ? (
          <div className="rounded-3xl bg-white p-10 text-center soft-card-shadow">
            <p className="font-display text-lg font-semibold text-[#1a1816]">
              No open kitchens matched right now
            </p>
            <p className="mt-1.5 text-sm text-[#66605a]">
              Explore the full menu or update your preferences to see more options.
            </p>
            <button
              type="button"
              onClick={onOpenMenu}
              className="mt-5 min-h-[42px] px-5 rounded-xl bg-[#1a1816] hover:bg-[#322e2b] text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              Open menu
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-7">
            {featured.map((dish) => (
              <DishCard
                key={dish.id}
                dish={dish}
                qty={getQty(dish.id)}
                onAdd={onAddDish}
                onUpdateQty={onUpdateQty}
              />
            ))}
          </div>
        )}
      </section>

      {/* 3. Alternating Editorial Story Rows */}
      <section
        aria-label="How Genie protects your order"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 md:py-20 border-t border-[#e8e2da] space-y-16 md:space-y-24"
      >
        {/* Row 01 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
          <div className="lg:col-span-6">
            <EditorialPhoto
              src={safetyPrepImg}
              alt="Fresh Indian spices, herbs, cherry tomatoes, and paneer separated in clean ceramic bowls"
              className="soft-card-shadow"
            />
          </div>
          <div className="lg:col-span-6 lg:pl-4 max-w-lg">
            <p className="text-xs font-semibold text-[#e2372a] tabular-nums">
              01. Safety enforced in code
            </p>
            <h2 className="mt-3 font-display text-[clamp(1.65rem,2.8vw,2.35rem)] font-semibold tracking-tight leading-[1.14] text-[#1a1816] [text-wrap:balance]">
              Strict diet and allergen rules, never guesswork.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-[#66605a]">
              Seven allergen checks and your active diet filter run on the
              server across search, menu, cart, preview, and checkout. If an
              unsafe dish is requested by button or chat, it is blocked
              immediately and recorded in your Safety history.
            </p>
            <button
              type="button"
              onClick={onOpenProfile}
              className="mt-6 min-h-[42px] inline-flex items-center gap-1.5 text-sm font-semibold text-[#1a1816] hover:text-[#e2372a] transition-colors whitespace-nowrap"
            >
              <span>Review your diet and allergens</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Row 02 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
          <div className="lg:col-span-6 order-2 lg:order-1 lg:pr-4 max-w-lg">
            <p className="text-xs font-semibold text-[#e2372a] tabular-nums">
              02. Natural conversation &amp; voice
            </p>
            <h2 className="mt-3 font-display text-[clamp(1.65rem,2.8vw,2.35rem)] font-semibold tracking-tight leading-[1.14] text-[#1a1816] [text-wrap:balance]">
              Type or speak in English and Hinglish.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-[#66605a]">
              Ask for spicy dishes under ₹350, swap paneer for something milder,
              or double your cart in a quick follow-up. The built-in mic
              supports en-IN and hi-IN and fills your message box so you can
              review before sending.
            </p>
            <button
              type="button"
              onClick={onOpenChat}
              className="mt-6 min-h-[42px] inline-flex items-center gap-1.5 text-sm font-semibold text-[#1a1816] hover:text-[#e2372a] transition-colors whitespace-nowrap"
            >
              <span>Open Genie chat</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
          <div className="lg:col-span-6 order-1 lg:order-2">
            <EditorialPhoto
              src={voiceDiningImg}
              alt="Crisp golden masala dosa with chutneys and steaming filter coffee on a sunlit wooden table"
              className="soft-card-shadow"
            />
          </div>
        </div>
      </section>

      {/* 4. Full-Width Evening Feature Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12">
        <EditorialPhoto
          src={eveningFeastImg}
          alt="Warm Indian dinner spread with tandoori platter, black dal, parathas, and raita"
          aspectClassName="aspect-[16/11] sm:aspect-[16/8] lg:aspect-[21/9]"
          className="soft-card-shadow"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1a1816]/85 via-[#1a1816]/45 to-[#1a1816]/10"
          />
          <div className="absolute inset-0 flex flex-col justify-end p-6 sm:p-10 lg:p-14">
            <div className="max-w-xl">
              <p className="text-xs font-medium text-white/80 tabular-nums">
                03. Transparent checkout
              </p>
              <h2 className="mt-2.5 font-display text-[clamp(1.6rem,3vw,2.6rem)] font-semibold tracking-tight leading-[1.1] text-white [text-wrap:balance]">
                Confirm once, or twice above ₹2,000.
              </h2>
              <p className="mt-3 text-sm sm:text-[15px] leading-relaxed text-white/85">
                Every order shows exact item totals and estimated delivery times
                before placement. Live status updates arrive in your
                notification bell and the chat that placed the order.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onOpenChat}
                  className="min-h-[44px] px-6 rounded-xl bg-white hover:bg-[#f8f6f3] text-[#1a1816] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Start an order</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenOrders}
                  className="min-h-[44px] text-sm font-semibold text-white hover:text-white/80 underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  Track recent orders
                </button>
              </div>
            </div>
          </div>
        </EditorialPhoto>
      </section>

      {/* 5. Quiet Editorial Footer */}
      <footer className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-14 pt-10 border-t border-[#e8e2da]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <p className="font-display text-lg font-semibold text-[#1a1816]">
              Genie by Twiggy
            </p>
            <p className="mt-1 text-xs text-[#66605a]">
              Allergen details are as listed by the restaurant.
            </p>
          </div>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium text-[#66605a]"
          >
            <button
              type="button"
              onClick={onOpenMenu}
              className="hover:text-[#1a1816] transition-colors whitespace-nowrap"
            >
              Menu
            </button>
            <button
              type="button"
              onClick={onOpenChat}
              className="hover:text-[#1a1816] transition-colors whitespace-nowrap"
            >
              Chat
            </button>
            <button
              type="button"
              onClick={onOpenOrders}
              className="hover:text-[#1a1816] transition-colors whitespace-nowrap"
            >
              Orders
            </button>
            <button
              type="button"
              onClick={onOpenProfile}
              className="hover:text-[#1a1816] transition-colors whitespace-nowrap"
            >
              Profile
            </button>
          </nav>
        </div>

        <div className="mt-8 pt-6 border-t border-[#ece6de] flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#66605a]">
          <span className="font-semibold text-[#1a1816]">Serving 6 cities:</span>
          {CITIES.map((city, idx) => (
            <span key={city} className="inline-flex items-center gap-3">
              <span
                className={
                  city === user.city
                    ? 'font-semibold text-[#e2372a]'
                    : 'text-[#66605a]'
                }
              >
                {city}
              </span>
              {idx < CITIES.length - 1 && (
                <span aria-hidden="true" className="text-[#c9c0b5]">
                  ·
                </span>
              )}
            </span>
          ))}
        </div>
      </footer>
    </div>
  );
}
