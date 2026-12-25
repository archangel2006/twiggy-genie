import type {
  CanonicalOrderStatus,
  CityName,
  OrderItemSnapshot,
  OrderRecord,
  OrderStatus,
  PreviewOrderResponse,
  UnsafeDishConflict,
  UserProfile,
} from '../../shared/types';
import { attachDishImage } from './dishImages';
import { ApiClientError, apiRequest, getAuthToken } from './httpClient';

interface ServerOrderDto {
  id: string;
  group_id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  city: CityName;
  items: OrderItemSnapshot[];
  total: number;
  status: CanonicalOrderStatus;
  eta_minutes: number;
  prep_minutes: number;
  delivery_address: string;
  placed_at: string;
  cancelled_at: string | null;
}

const STATUS_LABEL_MAP: Record<CanonicalOrderStatus, OrderStatus> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

function mapServerOrder(dto: ServerOrderDto): OrderRecord {
  const placedAtMs = new Date(dto.placed_at).getTime();
  const placedAtLabel = new Date(placedAtMs).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  return {
    id: dto.id,
    restaurantId: dto.restaurant_id,
    restaurantName: dto.restaurant_name,
    city: dto.city,
    items: dto.items,
    total: dto.total,
    status: STATUS_LABEL_MAP[dto.status] ?? 'Placed',
    placedAtMs,
    placedAtLabel,
    deliveryAddress: dto.delivery_address,
    estimatedMins: dto.eta_minutes,
    cancelledAtMs: dto.cancelled_at
      ? new Date(dto.cancelled_at).getTime()
      : undefined,
  };
}

export async function previewOrder(maxTotal?: number): Promise<PreviewOrderResponse> {
  const res = await apiRequest<PreviewOrderResponse>('/api/orders/preview', {
    method: 'POST',
    body: maxTotal !== undefined ? { max_total: maxTotal } : {},
  });
  return {
    ...res,
    groups: res.groups.map((g) => ({
      ...g,
      items: g.items.map((item) => ({
        ...item,
        dish: attachDishImage(item.dish),
      })),
    })),
  };
}

export async function listOrders(): Promise<OrderRecord[]> {
  if (!getAuthToken()) return [];
  const res = await apiRequest<{ orders: ServerOrderDto[] }>('/api/orders');
  return res.orders.map(mapServerOrder);
}

export async function getOrder(orderId: string): Promise<OrderRecord | null> {
  try {
    const res = await apiRequest<{ order: ServerOrderDto }>(
      `/api/orders/${encodeURIComponent(orderId)}`,
    );
    return mapServerOrder(res.order);
  } catch {
    return null;
  }
}

export async function createOrdersFromCart(
  _user: UserProfile,
  options?: { confirmHighValue?: boolean },
): Promise<{
  orders: OrderRecord[];
  error?: string;
  conflicts?: UnsafeDishConflict[];
}> {
  try {
    const preview = await previewOrder();
    const res = await apiRequest<{
      group_id: string;
      order_id: string;
      orders: ServerOrderDto[];
    }>('/api/orders', {
      method: 'POST',
      body: {
        confirmation_id: preview.confirmation_id,
        confirm_high_value: options?.confirmHighValue ?? false,
      },
    });
    return { orders: res.orders.map(mapServerOrder) };
  } catch (err) {
    if (err instanceof ApiClientError) {
      return {
        orders: [],
        error: err.message,
        conflicts: err.conflicts,
      };
    }
    return { orders: [], error: 'Could not place order.' };
  }
}

export async function cancelOrder(
  orderId: string,
): Promise<{ order: OrderRecord | null; error?: string }> {
  try {
    const res = await apiRequest<{ order: ServerOrderDto }>(
      `/api/orders/${encodeURIComponent(orderId)}/cancel`,
      { method: 'POST' },
    );
    return { order: mapServerOrder(res.order) };
  } catch (err) {
    if (err instanceof ApiClientError) {
      return { order: null, error: err.message };
    }
    return { order: null, error: 'Could not cancel order.' };
  }
}

/**
 * Fetch-based SSE subscription to /api/orders/stream so Authorization: Bearer
 * can be sent (native EventSource does not support custom headers).
 */
export function subscribeOrderStream(
  onStatusEvent: (event: {
    order_id: string;
    status: CanonicalOrderStatus;
    eta_minutes: number;
    restaurant_name: string;
  }) => void,
): () => void {
  const token = getAuthToken();
  if (!token) return () => undefined;

  const controller = new AbortController();

  (async () => {
    try {
      const res = await fetch('/api/orders/stream', {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (!res.ok || !res.body) return;

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';
        for (const chunk of parts) {
          const dataLine = chunk
            .split('\n')
            .find((line) => line.startsWith('data:'));
          if (!dataLine) continue;
          try {
            const payload = JSON.parse(dataLine.slice(5).trim()) as {
              order_id: string;
              status: CanonicalOrderStatus;
              eta_minutes: number;
              restaurant_name: string;
            };
            onStatusEvent(payload);
          } catch {
            // ignore malformed chunk
          }
        }
      }
    } catch {
      // stream aborted or closed
    }
  })();

  return () => controller.abort();
}
