/**
 * Shared TypeScript types for Twiggy Genie.
 * Designed to be imported by both the React frontend and a future Node/TS backend.
 */

export type CityName =
  | 'Bengaluru'
  | 'Mumbai'
  | 'Delhi'
  | 'Hyderabad'
  | 'Chennai'
  | 'Pune';

export type CuisineType =
  | 'Biryani'
  | 'Chinese'
  | 'Desserts'
  | 'Healthy'
  | 'North Indian'
  | 'Seafood'
  | 'South Indian'
  | 'Street Food';

export type VegType = 'veg' | 'egg' | 'nonveg';

export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type Allergen =
  | 'dairy'
  | 'gluten'
  | 'soy'
  | 'peanut'
  | 'tree_nut'
  | 'egg'
  | 'shellfish';

export type OrderStatus =
  | 'Placed'
  | 'Accepted'
  | 'Preparing'
  | 'Out for delivery'
  | 'Delivered'
  | 'Cancelled';

export type LiveOrderStatus =
  | 'Placed'
  | 'Accepted'
  | 'Preparing'
  | 'Out for delivery'
  | 'Delivered';

export interface AreaLocation {
  id: string;
  city: CityName;
  name: string;
  lat: number;
  lng: number;
}

/**
 * Public Restaurant model exposed to UI components.
 * Note: raw `description` from data/restaurants.json is intentionally omitted
 * to prevent untrusted text / prompt injection from ever reaching the UI.
 */
export interface Restaurant {
  id: string;
  name: string;
  city: CityName;
  cuisine: CuisineType;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: 1 | 2 | 3 | 4;
  etaMinutes?: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  price: number;
  prep_minutes: number;
  rating: number;
  /** Enriched by API layer for UI display */
  restaurantName: string;
  restaurantCity: CityName;
  cuisine: CuisineType;
  restaurantIsOpen: boolean;
  openHours: string;
  etaMinutes: number;
  imageUrl: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  city: CityName;
  areaId: string;
  areaName: string;
  lat: number;
  lng: number;
  addressLine: string;
  diet: DietType;
  allergens: Allergen[];
  defaultBudget: number;
  onboardingComplete: boolean;
}

export interface CartItem {
  dishId: string;
  quantity: number;
}

export interface CartRestaurantGroup {
  restaurant: Restaurant;
  items: {
    dish: Dish;
    quantity: number;
    lineTotal: number;
  }[];
  subtotal: number;
}

export interface CartSummary {
  items: CartItem[];
  groups: CartRestaurantGroup[];
  itemCount: number;
  /** Exact sum of price × quantity — no delivery fee or tax */
  total: number;
  hasClosedRestaurant: boolean;
  requiresDoubleConfirm: boolean;
}

export interface OrderPreview {
  groups: CartRestaurantGroup[];
  itemCount: number;
  total: number;
  hasClosedRestaurant: boolean;
  requiresDoubleConfirm: boolean;
  overBudgetBy: number;
  conflicts: UnsafeDishConflict[];
}

export interface OrderItemSnapshot {
  dishId: string;
  name: string;
  price: number;
  quantity: number;
}

export interface OrderRecord {
  id: string;
  restaurantId: string;
  restaurantName: string;
  city: CityName;
  items: OrderItemSnapshot[];
  total: number;
  status: OrderStatus;
  placedAtMs: number;
  placedAtLabel: string;
  deliveryAddress: string;
  estimatedMins: number;
  cancelledAtMs?: number;
}

export interface FilterState {
  cuisines: CuisineType[];
  restaurantIds: string[];
  minPrice: number;
  maxPrice: number;
  minRating: number;
  maxDeliveryTime: number;
  vegOnly: boolean;
  openOnly: boolean;
}

export interface UnsafeDishConflict {
  dishId: string;
  dishName: string;
  restaurantName: string;
  reasons: string[];
}

export interface ToolCallDetailItem {
  label: string;
  value: string;
}

export interface ToolCallDetail {
  filters?: ToolCallDetailItem[];
  results?: ToolCallDetailItem[];
  note?: string;
}

export interface ToolCallLog {
  id: string;
  call: string;
  result: string;
  status?: 'running' | 'done';
  name?: string;
  args?: Record<string, unknown>;
  rawResult?: unknown;
  isError?: boolean;
  detail?: ToolCallDetail;
}

export interface OrderNotification {
  id: string;
  orderId: string;
  restaurantName: string;
  status: CanonicalOrderStatus;
  statusLabel: string;
  etaMinutes: number;
  message: string;
  timestamp: string;
  read: boolean;
  chatId?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  toolCalls?: ToolCallLog[];
  dishIds?: string[];
  showCartPreview?: boolean;
  timestamp: string;
  isStreaming?: boolean;
}

export interface ChatConfirmPayload {
  confirmationId: string;
  total: number;
  eta: number;
  itemCount: number;
  requiresHighValueConfirmation: boolean;
  state: Exclude<ChatOrderConfirmState, 'none'>;
  expiresAt?: string;
}

export interface ChatThread {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
  pendingConfirmation?: ChatConfirmPayload | null;
  lastOrderId?: string | null;
}

export type ChatOrderConfirmState =
  | 'none'
  | 'awaiting-first-yes'
  | 'awaiting-second-yes';

export type ChatStreamEvent =
  | { type: 'tool'; toolCall: ToolCallLog }
  | { type: 'delta'; text: string }
  | { type: 'text_reset' }
  | { type: 'cart'; cartChanged: true }
  | { type: 'confirm'; confirm: ChatConfirmPayload }
  | { type: 'error'; errorCode: string; message: string }
  | {
      type: 'done';
      dishIds: string[];
      showCartPreview: boolean;
      suggestedReplies: string[];
      nextOrderConfirm: ChatOrderConfirmState;
      cartChanged?: boolean;
      orderPlacedIds?: string[];
      threadTitle?: string;
      chatId?: string;
      confirm?: ChatConfirmPayload | null;
      model?: string;
    };

export const HIGH_VALUE_THRESHOLD = 2000;

export const ORDER_STEPS: LiveOrderStatus[] = [
  'Placed',
  'Accepted',
  'Preparing',
  'Out for delivery',
  'Delivered',
];

export const CITIES: CityName[] = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
];

export const CUISINES: CuisineType[] = [
  'Biryani',
  'Chinese',
  'Desserts',
  'Healthy',
  'North Indian',
  'Seafood',
  'South Indian',
  'Street Food',
];

export const DIET_OPTIONS: { value: DietType; label: string; detail: string }[] = [
  { value: 'veg', label: 'Vegetarian', detail: 'Plant & dairy dishes, no meat or eggs' },
  { value: 'jain', label: 'Jain', detail: 'Strict veg, jain-friendly dishes only' },
  { value: 'eggetarian', label: 'Eggetarian', detail: 'Vegetarian dishes plus egg-based meals' },
  { value: 'nonveg', label: 'Non-veg', detail: 'Full menu including meat & seafood' },
];

export const ALLERGEN_OPTIONS: { value: Allergen; label: string }[] = [
  { value: 'dairy', label: 'Dairy' },
  { value: 'gluten', label: 'Gluten' },
  { value: 'soy', label: 'Soy' },
  { value: 'peanut', label: 'Peanut' },
  { value: 'tree_nut', label: 'Tree nut' },
  { value: 'egg', label: 'Egg' },
  { value: 'shellfish', label: 'Shellfish' },
];

export const DEFAULT_FILTERS: FilterState = {
  cuisines: [],
  restaurantIds: [],
  minPrice: 0,
  maxPrice: 800,
  minRating: 0,
  maxDeliveryTime: 90,
  vegOnly: false,
  openOnly: false,
};

export interface AuthCredentialsPayload {
  email: string;
  password: string;
}

export interface SignupPayload extends AuthCredentialsPayload {
  name: string;
}

export interface DishSearchParams {
  city: CityName;
  userLat: number;
  userLng: number;
  diet: DietType;
  allergens: Allergen[];
  query?: string;
  cuisines?: CuisineType[];
  restaurantIds?: string[];
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  maxDeliveryTime?: number;
  vegOnly?: boolean;
  openOnly?: boolean;
  sortBy?: 'rating_desc' | 'price_asc' | 'price_desc' | 'eta_asc';
  minSpice?: number;
  limit?: number;
  offset?: number;
}

export interface DishSearchResponse {
  dishes: Dish[];
  totalSafeCount: number;
  totalMatchingCount: number;
  hiddenBySafetyCount: number;
}

export type CanonicalOrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type ApiErrorCode =
  | 'ALLERGEN_VIOLATION'
  | 'DIET_VIOLATION'
  | 'RESTAURANT_CLOSED'
  | 'WRONG_CITY'
  | 'CART_BLOCKED'
  | 'EMPTY_CART'
  | 'OVER_BUDGET'
  | 'CONFIRMATION_INVALID'
  | 'HIGH_VALUE_UNCONFIRMED'
  | 'CANNOT_CANCEL'
  | 'NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'VALIDATION_ERROR'
  | 'CONFLICT'
  | 'GEMINI_KEY_MISSING'
  | 'MODEL_RATE_LIMIT'
  | 'MODEL_ERROR'
  | 'MODEL_TIMEOUT'
  | 'RATE_LIMITED';

export type SafetyEventAction = 'blocked' | 'removed' | 'profile_changed';
export type SafetyEventSource = 'web' | 'genie' | 'mcp';

export interface SafetyEvent {
  id: string;
  userId: string;
  createdAt: string;
  dishId: string | null;
  dishName?: string | null;
  reason: string;
  action: SafetyEventAction;
  source: SafetyEventSource;
}

export interface ApiErrorPayload {
  error_code: ApiErrorCode;
  message: string;
  alternatives?: {
    id: string;
    name: string;
    restaurant_id: string;
    restaurant_name: string;
    price: number;
    spice_level: number;
    veg_type: VegType;
    jain_friendly: boolean;
    eta_minutes: number;
  }[];
  conflicts?: UnsafeDishConflict[];
}

export interface PreviewOrderResponse {
  confirmation_id: string;
  expires_at: string;
  items: {
    dish_id: string;
    restaurant_id: string;
    restaurant_name: string;
    name: string;
    price: number;
    quantity: number;
    line_total: number;
    eta_minutes: number;
  }[];
  groups: CartRestaurantGroup[];
  itemCount: number;
  total: number;
  eta: number;
  hasClosedRestaurant: boolean;
  requires_high_value_confirmation: boolean;
  requiresDoubleConfirm: boolean;
  overBudgetBy: number;
  conflicts: UnsafeDishConflict[];
}

export interface OrderTimelineStep {
  status: Exclude<CanonicalOrderStatus, 'CANCELLED'>;
  at: string;
  reached: boolean;
}

