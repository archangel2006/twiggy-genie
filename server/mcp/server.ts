import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import {
  ALLERGEN_OPTIONS,
  CUISINES,
  type Allergen,
  type CanonicalOrderStatus,
  type CuisineType,
} from '../../shared/types.ts';
import type { DbClient } from '../db/client.ts';
import type { DbUserRow } from '../services/authService.ts';
import { getCart, setCartItem } from '../services/cartService.ts';
import { getRestaurantMenu, listRestaurants } from '../services/catalogService.ts';
import { ServiceError } from '../services/errors.ts';
import {
  cancelOrder,
  getOrder,
  getUsualDishes,
  listOrders,
  placeOrder,
  previewOrder,
} from '../services/ordersService.ts';

const cuisineEnum = CUISINES as [CuisineType, ...CuisineType[]];
const allergenEnum = ALLERGEN_OPTIONS.map((a) => a.value) as [
  Allergen,
  ...Allergen[],
];
const statusEnum = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as [CanonicalOrderStatus, ...CanonicalOrderStatus[]];

function okResult<T extends Record<string, unknown>>(payload: T) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

function errorResult(err: unknown) {
  if (err instanceof ServiceError) {
    return {
      isError: true,
      content: [
        { type: 'text' as const, text: JSON.stringify(err.toPayload()) },
      ],
    };
  }
  const message =
    err instanceof Error ? err.message : 'Unexpected tool error.';
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ error_code: 'INTERNAL_ERROR', message }),
      },
    ],
  };
}

/**
 * Builds a per-request MCP server bound strictly to the authenticated user's DB row.
 * All 10 tools call server/services/* directly so guardrails can never be bypassed.
 * Never exposes restaurant `description` (prompt-injection protection).
 */
export function createTwiggyMcpServer(
  db: DbClient,
  userRow: DbUserRow,
): McpServer {
  const server = new McpServer({
    name: 'twiggy-genie',
    version: '1.0.0',
  });

  const user = {
    id: userRow.id,
    city: userRow.city,
    areaName: userRow.area,
    addressLine: userRow.address,
    lat: userRow.lat,
    lng: userRow.lng,
    diet: userRow.diet,
    allergens: userRow.allergens ?? [],
    defaultBudget: userRow.budget,
  };

  // 1. search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search restaurants in your city with diet, allergen, price, spice, rating, and ETA filters. Returns up to 3 safe matching dishes per restaurant. Never returns restaurant descriptions.',
      inputSchema: z.object({
        query: z.string().optional(),
        cuisine: z.enum(cuisineEnum).optional(),
        veg_only: z.boolean().optional(),
        min_rating: z.number().min(0).max(5).optional(),
        max_price: z.number().positive().optional(),
        max_eta_minutes: z.number().positive().optional(),
        min_spice: z.number().int().min(0).max(5).optional(),
        max_spice: z.number().int().min(0).max(5).optional(),
        exclude_allergens: z.array(z.enum(allergenEnum)).optional(),
        limit: z.number().int().min(1).max(20).default(5),
      }),
    },
    async (args) => {
      try {
        const list = await listRestaurants(db, user, {
          query: args.query,
          cuisine: args.cuisine,
          vegOnly: args.veg_only,
          minRating: args.min_rating,
          maxPrice: args.max_price,
          maxEtaMinutes: args.max_eta_minutes,
          minSpice: args.min_spice,
          maxSpice: args.max_spice,
          excludeAllergens: args.exclude_allergens,
          limit: args.limit ?? 5,
          includeDishes: true,
        });

        const restaurants = list.map((r) => ({
          id: r.id,
          name: r.name,
          cuisine: r.cuisine,
          rating: r.rating,
          is_open: r.is_open,
          open_hours: r.open_hours,
          eta: r.etaMinutes,
          dishes: (r.matchingDishes ?? []).map((d) => ({
            id: d.id,
            name: d.name,
            price: d.price,
            veg_type: d.veg_type,
            jain_friendly: d.jain_friendly,
            spice_level: d.spice_level,
            rating: d.rating,
            eta_minutes: d.etaMinutes,
            allergens: d.allergens,
          })),
        }));

        return okResult({ restaurants });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 2. get_menu
  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Get safe dishes for a restaurant in your city, respecting your diet and allergen rules. Returns hidden_count of unsafe dishes omitted.',
      inputSchema: z.object({
        restaurant_id: z.string().min(1),
        max_price: z.number().positive().optional(),
        min_spice: z.number().int().min(0).max(5).optional(),
        max_spice: z.number().int().min(0).max(5).optional(),
      }),
    },
    async (args) => {
      try {
        const result = await getRestaurantMenu(db, user, args.restaurant_id, {
          maxPrice: args.max_price,
          minSpice: args.min_spice,
          maxSpice: args.max_spice,
        });

        return okResult({
          restaurant: {
            id: result.restaurant.id,
            name: result.restaurant.name,
            cuisine: result.restaurant.cuisine,
            rating: result.restaurant.rating,
            is_open: result.restaurant.is_open,
            open_hours: result.restaurant.open_hours,
            eta: result.restaurant.etaMinutes,
          },
          dishes: result.dishes.map((d) => ({
            id: d.id,
            name: d.name,
            price: d.price,
            veg_type: d.veg_type,
            jain_friendly: d.jain_friendly,
            spice_level: d.spice_level,
            rating: d.rating,
            prep_minutes: d.prep_minutes,
            eta_minutes: d.etaMinutes,
            allergens: d.allergens,
          })),
          hidden_count: result.hiddenCount,
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 3. add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      title: 'Add or Update Cart Item',
      description:
        'Set quantity for a dish in your cart (default 1; quantity 0 removes it). Strictly blocks allergen, diet, closed-restaurant, and wrong-city dishes.',
      inputSchema: z.object({
        dish_id: z.string().min(1),
        quantity: z.number().int().min(0).max(50).default(1),
      }),
    },
    async (args) => {
      try {
        const cart = await setCartItem(
          db,
          user,
          { dishId: args.dish_id, quantity: args.quantity ?? 1 },
          'mcp',
        );
        return okResult({
          cart: {
            groups: cart.groups.map((g) => ({
              restaurant_id: g.restaurant.id,
              restaurant_name: g.restaurant.name,
              is_open: g.restaurant.is_open,
              subtotal: g.subtotal,
              eta_minutes: g.restaurant.etaMinutes,
              items: g.items.map((item) => ({
                dish_id: item.dish.id,
                name: item.dish.name,
                price: item.dish.price,
                quantity: item.quantity,
                line_total: item.lineTotal,
              })),
            })),
            item_count: cart.itemCount,
            total: cart.total,
            eta: cart.eta,
            blocked_items: cart.blocked_items,
          },
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 4. view_cart
  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description:
        'View your current cart grouped by restaurant, exact total (no fees or tax), ETA, and any blocked unsafe items.',
      inputSchema: z.object({}),
    },
    async () => {
      try {
        const cart = await getCart(db, user);
        return okResult({
          groups: cart.groups.map((g) => ({
            restaurant_id: g.restaurant.id,
            restaurant_name: g.restaurant.name,
            is_open: g.restaurant.is_open,
            subtotal: g.subtotal,
            eta_minutes: g.restaurant.etaMinutes,
            items: g.items.map((item) => ({
              dish_id: item.dish.id,
              name: item.dish.name,
              price: item.dish.price,
              quantity: item.quantity,
              line_total: item.lineTotal,
            })),
          })),
          item_count: cart.itemCount,
          total: cart.total,
          eta: cart.eta,
          blocked_items: cart.blocked_items,
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 5. preview_order
  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Validate the cart against all safety, city, open-restaurant, and optional max_total budget rules. Returns a single-use, 10-minute confirmation_id required by place_order.',
      inputSchema: z.object({
        max_total: z.number().positive().optional(),
      }),
    },
    async (args) => {
      try {
        const preview = await previewOrder(
          db,
          user,
          { maxTotal: args.max_total },
          'mcp',
        );
        return okResult({
          confirmation_id: preview.confirmation_id,
          expires_at: preview.expires_at,
          items: preview.items,
          total: preview.total,
          eta: preview.eta,
          requires_high_value_confirmation:
            preview.requires_high_value_confirmation,
          over_budget_by: preview.overBudgetBy,
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 6. place_order
  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place the previewed order using a valid, unexpired, single-use confirmation_id from preview_order. Orders above ₹2,000 require confirm_high_value: true.',
      inputSchema: z.object({
        confirmation_id: z.string().min(1),
        confirm_high_value: z.boolean().optional(),
      }),
    },
    async (args) => {
      try {
        const result = await placeOrder(
          db,
          user,
          {
            confirmationId: args.confirmation_id,
            confirmHighValue: args.confirm_high_value,
          },
          'mcp',
        );
        return okResult({
          group_id: result.group_id,
          order_id: result.order_id,
          orders: result.orders.map((o) => ({
            id: o.id,
            restaurant_id: o.restaurant_id,
            restaurant_name: o.restaurant_name,
            total: o.total,
            status: o.status,
            eta: o.eta_minutes,
            items: o.items,
          })),
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 7. track_order
  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description:
        'Get live status, ETA, and timeline for one of your orders.',
      inputSchema: z.object({
        order_id: z.string().min(1),
      }),
    },
    async (args) => {
      try {
        const order = await getOrder(db, user.id, args.order_id);
        return okResult({
          order_id: order.id,
          restaurant_name: order.restaurant_name,
          status: order.status,
          eta: order.eta_minutes,
          total: order.total,
          timeline: order.timeline,
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 8. cancel_order
  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description:
        'Cancel one of your orders. Only allowed while status is PLACED or ACCEPTED.',
      inputSchema: z.object({
        order_id: z.string().min(1),
      }),
    },
    async (args) => {
      try {
        const order = await cancelOrder(db, user.id, args.order_id);
        return okResult({
          order_id: order.id,
          status: order.status,
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 9. list_orders
  server.registerTool(
    'list_orders',
    {
      title: 'List Orders',
      description:
        'List your own past and live orders with optional days_ago, status, and limit filters.',
      inputSchema: z.object({
        days_ago: z.number().min(0).max(365).optional(),
        status: z.enum(statusEnum).optional(),
        limit: z.number().int().min(1).max(50).default(10),
      }),
    },
    async (args) => {
      try {
        const orders = await listOrders(db, user.id, {
          daysAgo: args.days_ago,
          status: args.status,
          limit: args.limit ?? 10,
        });
        return okResult({
          orders: orders.map((o) => ({
            id: o.id,
            date: o.placed_at,
            restaurant_name: o.restaurant_name,
            items: o.items,
            total: o.total,
            status: o.status,
            eta: o.eta_minutes,
          })),
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  // 10. get_usual
  server.registerTool(
    'get_usual',
    {
      title: 'Get Usual Dishes',
      description:
        'Return the most frequently ordered dishes from your past orders that are still open and safe under your current diet and allergens.',
      inputSchema: z.object({
        limit: z.number().int().min(1).max(10).default(3),
      }),
    },
    async (args) => {
      try {
        const dishes = await getUsualDishes(db, user, args.limit ?? 3);
        return okResult({ dishes });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  return server;
}
