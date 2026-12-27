import { ArrowRight, MessageSquare, ShieldCheck, UtensilsCrossed } from 'lucide-react';
import { CITIES, type UserProfile } from '../../../shared/types';

interface LandingViewProps {
  user: UserProfile;
  onOpenMenu: () => void;
  onOpenChat: () => void;
  onOpenOrders: () => void;
}

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: 'Safety enforced before checkout',
    detail:
      'Your diet and allergen exclusions run automatically across search, cart, and order placement.',
  },
  {
    icon: MessageSquare,
    title: 'Plain English or Hinglish',
    detail:
      'Ask Genie to find dishes, adjust spice levels, edit quantities, or reorder your usual by text or voice.',
  },
  {
    icon: UtensilsCrossed,
    title: 'Confirmed orders with live status',
    detail:
      'Review exact item totals and say yes before placing an order, with live updates scoped to your chat and bell.',
  },
];

export function LandingView({
  user,
  onOpenMenu,
  onOpenChat,
  onOpenOrders,
}: LandingViewProps) {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-28 md:pt-20 md:pb-20">
      {/* Simple Editorial Hero */}
      <section className="max-w-2xl mx-auto text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#e2372a]">
          Genie by Twiggy
        </p>
        <h1 className="mt-4 font-display text-[clamp(2.25rem,5vw,3.5rem)] font-semibold tracking-tight leading-[1.08] text-[#1a1816] [text-wrap:balance]">
          Food ordering that respects your diet and allergies.
        </h1>
        <p className="mt-5 text-[15px] sm:text-base leading-relaxed text-[#66605a] max-w-xl mx-auto">
          Browse safe menus or order in conversation across 6 Indian cities.
          Active rules for {user.city} apply automatically.
        </p>

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenMenu}
            className="w-full sm:w-auto min-h-[48px] px-7 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <span>Browse menu</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenChat}
            className="w-full sm:w-auto min-h-[48px] px-7 rounded-xl bg-white hover:bg-[#f2eee9] text-[#1a1816] text-sm font-semibold border border-[#e8e2da] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <MessageSquare className="h-4 w-4 text-[#e2372a]" />
            <span>Order with Genie</span>
          </button>
        </div>
      </section>

      {/* Quiet Three-Column Feature Overview */}
      <section
        aria-label="How Genie works"
        className="mt-16 md:mt-24 pt-10 border-t border-[#e8e2da] grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10"
      >
        {HIGHLIGHTS.map(({ icon: Icon, title, detail }) => (
          <div key={title} className="space-y-2.5">
            <Icon className="h-5 w-5 text-[#e2372a]" strokeWidth={1.9} />
            <h2 className="font-display text-lg font-semibold text-[#1a1816]">
              {title}
            </h2>
            <p className="text-sm leading-relaxed text-[#66605a]">{detail}</p>
          </div>
        ))}
      </section>

      {/* Cities & Quick Navigation */}
      <section
        aria-label="Available cities"
        className="mt-16 pt-8 border-t border-[#e8e2da] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-xs text-[#66605a]"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="font-semibold text-[#1a1816]">Serving 6 cities:</span>
          {CITIES.map((city) => (
            <span
              key={city}
              className={
                city === user.city
                  ? 'font-semibold text-[#e2372a]'
                  : 'text-[#66605a]'
              }
            >
              {city}
            </span>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenOrders}
          className="font-semibold text-[#1a1816] hover:text-[#e2372a] transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          View recent orders
        </button>
      </section>
    </div>
  );
}
