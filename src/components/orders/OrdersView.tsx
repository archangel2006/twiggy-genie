import { CheckCircle2, Clock, MapPin, RotateCcw, XCircle } from 'lucide-react';
import { ORDER_STEPS, type OrderRecord } from '../../../shared/types';
import { formatRupees } from '../../api';

interface OrdersViewProps {
  orders: OrderRecord[];
  onCancelOrder: (orderId: string) => Promise<void>;
  onReorder: (order: OrderRecord) => Promise<void>;
  onBrowseMenu: () => void;
}

/**
 * Orders view with automatic time-based status progression (no manual advance button):
 * Placed -> Accepted -> Preparing -> Out for delivery -> Delivered
 */
export function OrdersView({
  orders,
  onCancelOrder,
  onReorder,
  onBrowseMenu,
}: OrdersViewProps) {
  const liveOrders = orders.filter(
    (order) => order.status !== 'Delivered' && order.status !== 'Cancelled',
  );
  const pastOrders = orders.filter(
    (order) => order.status === 'Delivered' || order.status === 'Cancelled',
  );

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pt-10 md:pb-16 space-y-10">
      <header>
        <h1 className="font-display text-3xl sm:text-[2.25rem] font-semibold tracking-tight text-[#1a1816]">
          Orders
        </h1>
        <p className="mt-1.5 text-sm text-[#66605a]">
          Live order statuses advance automatically over time.
        </p>
      </header>

      {/* Live Orders Section */}
      <section aria-labelledby="live-orders-heading" className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2
            id="live-orders-heading"
            className="font-display text-xl font-semibold text-[#1a1816]"
          >
            Live orders
          </h2>
          <span className="text-xs text-[#66605a] tabular-nums">
            {liveOrders.length} active
          </span>
        </div>

        {liveOrders.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center soft-card-shadow">
            <p className="text-sm font-medium text-[#1a1816]">
              No active orders right now.
            </p>
            <p className="mt-1 text-xs text-[#66605a]">
              Place an order from Menu or Chat to follow its automatic progress.
            </p>
            <button
              type="button"
              onClick={onBrowseMenu}
              className="mt-5 min-h-[42px] px-5 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] text-white text-sm font-semibold transition-colors"
            >
              Browse dishes
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {liveOrders.map((order) => {
              const stepIdx = ORDER_STEPS.indexOf(
                order.status as (typeof ORDER_STEPS)[number],
              );
              const canCancel =
                order.status === 'Placed' || order.status === 'Accepted';

              return (
                <article
                  key={order.id}
                  className="bg-white rounded-3xl p-6 sm:p-7 soft-card-shadow"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-5 border-b border-[#f2eee9]">
                    <div>
                      <div className="flex items-center flex-wrap gap-2 text-xs text-[#66605a]">
                        <span className="font-mono font-medium text-[#1a1816]">
                          {order.id}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{order.placedAtLabel}</span>
                      </div>
                      <h3 className="mt-1.5 font-display text-xl font-semibold text-[#1a1816]">
                        {order.restaurantName}
                      </h3>
                      <p className="mt-1 text-xs text-[#66605a] flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-[#8c847c] shrink-0" />
                        <span>{order.deliveryAddress}</span>
                      </p>
                    </div>

                    <div className="sm:text-right shrink-0">
                      <span className="text-sm font-semibold text-[#e2372a]">
                        {order.status}
                      </span>
                      <div className="mt-1 text-xs text-[#66605a] flex sm:justify-end items-center gap-1 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-[#8c847c]" />
                        <span>ETA {order.estimatedMins} min</span>
                      </div>
                    </div>
                  </div>

                  {/* 5-step Automatic Live Progress */}
                  <div className="mt-6">
                    <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                      {ORDER_STEPS.map((step, idx) => {
                        const completed = idx <= stepIdx;
                        const current = idx === stepIdx;
                        return (
                          <div key={step} className="flex flex-col items-center">
                            <div
                              className={`w-full h-1.5 rounded-full transition-colors duration-300 ${
                                completed ? 'bg-[#e2372a]' : 'bg-[#f2eee9]'
                              }`}
                            />
                            <span
                              className={`mt-2 text-[10px] sm:text-xs text-center leading-tight ${
                                current
                                  ? 'font-semibold text-[#e2372a]'
                                  : completed
                                  ? 'font-medium text-[#1a1816]'
                                  : 'text-[#8c847c]'
                              }`}
                            >
                              {step}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-6 pt-5 border-t border-[#f2eee9] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="space-y-1 text-sm text-[#66605a]">
                      {order.items.map((item) => (
                        <div key={item.dishId} className="tabular-nums">
                          <span className="font-semibold text-[#1a1816]">
                            {item.quantity}×
                          </span>{' '}
                          {item.name}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <span className="text-lg font-bold text-[#1a1816] tabular-nums">
                        {formatRupees(order.total)}
                      </span>
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => void onCancelOrder(order.id)}
                          className="min-h-[38px] px-3.5 rounded-xl bg-[#f8f6f3] hover:bg-[#fdf1ef] text-[#66605a] hover:text-[#e2372a] text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          Cancel order
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Past Orders Section */}
      <section aria-labelledby="past-orders-heading" className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2
            id="past-orders-heading"
            className="font-display text-xl font-semibold text-[#1a1816]"
          >
            Past orders
          </h2>
          <span className="text-xs text-[#66605a] tabular-nums">
            {pastOrders.length} total
          </span>
        </div>

        {pastOrders.length === 0 ? (
          <div className="bg-white rounded-2xl p-6 text-center soft-card-shadow">
            <p className="text-sm text-[#66605a]">No past orders yet.</p>
          </div>
        ) : (
        <div className="bg-white rounded-3xl overflow-hidden soft-card-shadow divide-y divide-[#f2eee9]">
          {pastOrders.map((order) => (
            <article
              key={order.id}
              className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="flex items-center flex-wrap gap-2 text-xs text-[#66605a]">
                  <span className="font-mono font-medium text-[#1a1816]">
                    {order.id}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{order.placedAtLabel}</span>
                  <span aria-hidden="true">·</span>
                  {order.status === 'Cancelled' ? (
                    <span className="inline-flex items-center gap-1 text-[#e2372a] font-medium">
                      <XCircle className="h-3.5 w-3.5" />
                      Cancelled
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[#1a1816] font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#1f7a4c]" />
                      Delivered
                    </span>
                  )}
                </div>
                <h3 className="mt-1.5 font-display text-lg font-semibold text-[#1a1816]">
                  {order.restaurantName}
                </h3>
                <p className="mt-1 text-sm text-[#66605a] truncate">
                  {order.items
                    .map((item) => `${item.quantity}× ${item.name}`)
                    .join(', ')}
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-5 shrink-0">
                <span className="text-base font-bold text-[#1a1816] tabular-nums">
                  {formatRupees(order.total)}
                </span>
                <button
                  type="button"
                  onClick={() => void onReorder(order)}
                  className="min-h-[40px] px-4 rounded-xl bg-[#fdf1ef] hover:bg-[#fae2de] text-[#e2372a] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reorder</span>
                </button>
              </div>
            </article>
          ))}
        </div>
        )}
      </section>
    </div>
  );
}
