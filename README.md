# Genie by Twiggy

A responsive food delivery web application built with **React**, **Vite**, **TypeScript**, and **Tailwind CSS v4**. This repository contains the frontend application reading the real Twiggy Genie dataset (`data/*.json`, 120 restaurants & 3,000 dishes across 6 Indian cities) through an endpoint-shaped async API layer in `src/api/`.

---

## Features

- **Auth & One-time Onboarding**: Login, signup, demo shortcut, city dropdown (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`), area dropdown with coordinates (`lat`/`lng`), typed address line, diet selector (`veg`, `jain`, `eggetarian`, `nonveg`), allergen toggles (`dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`), and default budget slider.
- **Home & Multi-Select Filtering**: Clean search bar with a filter modal supporting multiple cuisine checkboxes, multiple restaurant checkboxes, price range (min/max), minimum rating, maximum delivery time (ETA computed from `prep_minutes` + Haversine distance), veg-only, and open-now filters. Restaurant descriptions are **never displayed**.
- **Multi-Restaurant Cart**: Add dishes from multiple open restaurants in one cart, grouped by restaurant. Exact item total with **no delivery fee or tax**. Double confirmation is required for orders above `₹2,000`. Closed restaurants cannot be ordered from.
- **Strict Safety Guardrails**: Unsafe dishes breaking the user's diet or containing listed allergens are never surfaced. If a profile change or reorder includes conflicting dishes, a popup lists the exact dish name and conflict reason with only **Remove items**, **Edit profile**, or **Cancel**.
- **Streaming Chat**: Full-screen chat with collapsible history drawer, **streaming replies**, visible monospace tool-call lines, **live cart panel** beside the chat on desktop (bottom sheet on phones), and ordering blocked until an explicit `"yes"` (asked twice above `₹2,000`).
- **Automatic Orders Timeline**: Live orders advance automatically with elapsed time (`Placed` → `Accepted` → `Preparing` → `Out for delivery` → `Delivered`) with order cancellation available prior to dispatch and safe one-click reorder.

---

## Running Locally

```bash
npm install
npm run dev       # Start dev server on http://localhost:3000
npm run lint      # Type check (tsc --noEmit)
npm run build     # Production build to dist/
npm run preview   # Preview production build
```

---

## API Layer Mapping (`src/api/`)

All UI components fetch data exclusively through async functions in `src/api/`, structured to swap directly to HTTP endpoints later:

| Module | Function(s) | Future Endpoint |
| --- | --- | --- |
| `src/api/authApi.ts` | `signup`, `login`, `getMe`, `updateMe`, `logout` | `/api/auth/signup`, `/api/auth/login`, `/api/me` |
| `src/api/catalogApi.ts` | `listRestaurants`, `getRestaurantMenu`, `searchDishes`, `getDishById` | `/api/restaurants`, `/api/restaurants/:id/menu`, `/api/dishes` |
| `src/api/cartApi.ts` | `getCart`, `addCartItem`, `updateCartItemQuantity`, `removeCartItems`, `clearCart`, `checkItemsSafety` | `/api/cart`, `/api/cart/items` |
| `src/api/ordersApi.ts` | `previewOrder`, `listOrders`, `getOrder`, `createOrdersFromCart`, `cancelOrder` | `/api/orders/preview`, `/api/orders`, `/api/orders/:id`, `/api/orders/:id/cancel` |
| `src/api/chatApi.ts` | `streamChat`, `listChats`, `createChat`, `getChat`, `deleteChat`, `saveChatMessages` | `/api/chat`, `/api/chats` |

---

## Current Folder Structure (Frontend)

```text
twiggy-genie/
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── .env.example
├── metadata.json
├── README.md
├── public/
├── data/                          # Read-only dataset (untouched)
│   ├── restaurants.json           # 120 restaurants across 6 cities (R001–R120)
│   ├── dishes.json                # 3,000 dishes, 25 per restaurant (D0001–D3000)
│   ├── intents.json               # 40 evaluation intents
│   ├── assets/                    # Food photography mapped to dataset dishes
│   └── README.md
├── shared/
│   └── types.ts                   # Shared TypeScript types (frontend + future backend)
└── src/                           # Frontend application
    ├── main.tsx
    ├── App.tsx
    ├── index.css
    ├── api/                       # Endpoint-shaped async data & guardrail layer
    │   ├── index.ts
    │   ├── dataStore.ts           # Loads data/*.json & strips restaurant descriptions
    │   ├── geo.ts                 # 6-city areas (lat/lng) & Haversine ETA
    │   ├── guardrails.ts          # Diet/allergen conflict checks & status progression
    │   ├── authApi.ts
    │   ├── catalogApi.ts
    │   ├── cartApi.ts
    │   ├── ordersApi.ts
    │   └── chatApi.ts
    └── components/
        ├── layout/
        │   ├── NavShell.tsx
        │   └── DishImage.tsx
        ├── auth/
        │   └── AuthOnboarding.tsx
        ├── menu/
        │   ├── HomeView.tsx
        │   ├── DishCard.tsx
        │   └── FilterModal.tsx
        ├── cart/
        │   ├── CartDrawer.tsx
        │   └── CartPanelContent.tsx
        ├── chat/
        │   └── ChatView.tsx
        ├── orders/
        │   └── OrdersView.tsx
        └── profile/
            ├── ProfileView.tsx
            └── SafetyConflictModal.tsx
```

---

## Planned Full-Stack Target Structure (Future Backend)

Not yet created in this frontend-only build:

```text
├── ARCHITECTURE.md
├── server/                    # BACKEND (Node + TypeScript)
│   ├── index.ts               # starts API, /mcp and serves the frontend
│   ├── config.ts
│   ├── routes/                # HTTP endpoints matching src/api/
│   ├── services/              # search, cart, orders, ETA, guardrails
│   ├── mcp/                   # the 8 MCP tools
│   ├── agent/                 # Genie loop and prompt
│   └── db/                    # schema, seed, queries
├── evals/
│   └── run.ts
└── tests/
```
