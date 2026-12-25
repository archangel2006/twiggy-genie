/**
 * Realistic Bengaluru mock data for Genie by Twiggy.
 * Kept cleanly isolated in a single module so a real API client can replace it later.
 */

export type DietType = 'veg' | 'jain' | 'eggetarian' | 'non-veg';

export type Allergen =
  | 'nuts'
  | 'dairy'
  | 'gluten'
  | 'soy'
  | 'shellfish'
  | 'eggs'
  | 'sesame';

export type DishCategory =
  | 'All'
  | 'South Indian'
  | 'Biryani'
  | 'North Indian'
  | 'Pizza'
  | 'Asian'
  | 'Desserts'
  | 'Beverages';

export type OrderStatus =
  | 'Placed'
  | 'Accepted'
  | 'Preparing'
  | 'Out for delivery'
  | 'Delivered';

export interface Restaurant {
  id: string;
  name: string;
  neighborhood: string;
  cuisines: string[];
  rating: number;
  deliveryTimeMins: number;
  isOpen: boolean;
  hoursNote: string;
  priceForTwo: number;
}

export interface Dish {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  price: number;
  category: Exclude<DishCategory, 'All'>;
  cuisine: string;
  diet: DietType;
  allergens: Allergen[];
  rating: number;
  spiceLevel: 0 | 1 | 2 | 3;
  deliveryTimeMins: number;
  imageUrl: string;
  servingNote?: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  address: string;
  city: string;
  diet: DietType;
  allergies: Allergen[];
  defaultBudget: number;
  onboardingComplete: boolean;
}

export interface CartItem {
  dishId: string;
  quantity: number;
}

export interface OrderRecord {
  id: string;
  restaurantId: string;
  restaurantName: string;
  neighborhood: string;
  items: {
    dishId: string;
    name: string;
    price: number;
    quantity: number;
  }[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  status: OrderStatus;
  placedAt: string;
  deliveryAddress: string;
  estimatedMins: number;
}

export interface FilterState {
  cuisine: string;
  vegOnly: boolean;
  maxPrice: number;
  minRating: number;
  maxDeliveryTime: number;
  openOnly: boolean;
}

export const ORDER_STEPS: OrderStatus[] = [
  'Placed',
  'Accepted',
  'Preparing',
  'Out for delivery',
  'Delivered',
];

export const HIGH_VALUE_THRESHOLD = 2000;
export const FREE_DELIVERY_THRESHOLD = 499;
export const STANDARD_DELIVERY_FEE = 35;
export const TAX_RATE = 0.05;

export const DIET_OPTIONS: { value: DietType; label: string; detail: string }[] = [
  { value: 'veg', label: 'Vegetarian', detail: 'Plant & dairy dishes, no meat or eggs' },
  { value: 'jain', label: 'Jain', detail: 'Strict veg, no onion, garlic, or root vegetables' },
  { value: 'eggetarian', label: 'Eggetarian', detail: 'Vegetarian dishes plus egg-based meals' },
  { value: 'non-veg', label: 'Non-veg', detail: 'Full menu including poultry & seafood' },
];

export const ALLERGEN_OPTIONS: { value: Allergen; label: string }[] = [
  { value: 'nuts', label: 'Nuts' },
  { value: 'dairy', label: 'Dairy' },
  { value: 'gluten', label: 'Gluten' },
  { value: 'soy', label: 'Soy' },
  { value: 'shellfish', label: 'Shellfish' },
  { value: 'eggs', label: 'Eggs' },
  { value: 'sesame', label: 'Sesame' },
];

export const CATEGORIES: DishCategory[] = [
  'All',
  'South Indian',
  'Biryani',
  'North Indian',
  'Pizza',
  'Asian',
  'Desserts',
  'Beverages',
];

export const CUISINE_OPTIONS: string[] = [
  'All',
  'South Indian',
  'Andhra',
  'North Indian',
  'Italian',
  'Thai',
  'Pan-Asian',
  'Bakery',
  'Mughlai',
];

export const BENGALURU_AREAS: string[] = [
  '12th Main, Indiranagar',
  '4th Block, Koramangala',
  '3rd Block, Jayanagar',
  '8th Cross, Malleshwaram',
  'Sector 2, HSR Layout',
  'Church Street, CBD',
  'ITPL Main Road, Whitefield',
  '24th Main, JP Nagar',
];

export const DISH_IMAGES = {
  dosa: '/src/assets/images/dish_masala_dosa_1798186819662.jpg',
  biryani: '/src/assets/images/dish_biryani_1798186820574.jpg',
  northIndian: '/src/assets/images/dish_north_indian_1798186821377.jpg',
  pizza: '/src/assets/images/dish_pizza_1798186821277.jpg',
  asian: '/src/assets/images/dish_asian_bowl_1798186819688.jpg',
  dessert: '/src/assets/images/dish_dessert_1798186821639.jpg',
} as const;

export const RESTAURANTS: Restaurant[] = [
  {
    id: 'rest-mtr',
    name: 'MTR Heritage',
    neighborhood: 'Malleshwaram',
    cuisines: ['South Indian'],
    rating: 4.8,
    deliveryTimeMins: 24,
    isOpen: true,
    hoursNote: 'Open until 10:30 PM',
    priceForTwo: 450,
  },
  {
    id: 'rest-meghana',
    name: 'Meghana Spice House',
    neighborhood: 'Koramangala',
    cuisines: ['Andhra', 'Biryani'],
    rating: 4.7,
    deliveryTimeMins: 32,
    isOpen: true,
    hoursNote: 'Open until 11:30 PM',
    priceForTwo: 850,
  },
  {
    id: 'rest-truffle',
    name: 'Truffle & Basil',
    neighborhood: 'Indiranagar',
    cuisines: ['Italian'],
    rating: 4.6,
    deliveryTimeMins: 29,
    isOpen: true,
    hoursNote: 'Open until 11:00 PM',
    priceForTwo: 1100,
  },
  {
    id: 'rest-nandhini',
    name: 'Nandhini Royal Kitchen',
    neighborhood: 'Jayanagar',
    cuisines: ['North Indian'],
    rating: 4.5,
    deliveryTimeMins: 34,
    isOpen: true,
    hoursNote: 'Open until 11:00 PM',
    priceForTwo: 950,
  },
  {
    id: 'rest-wok',
    name: 'Wok & Lotus',
    neighborhood: 'HSR Layout',
    cuisines: ['Thai', 'Pan-Asian'],
    rating: 4.6,
    deliveryTimeMins: 36,
    isOpen: true,
    hoursNote: 'Open until 10:45 PM',
    priceForTwo: 980,
  },
  {
    id: 'rest-sweet',
    name: 'Sweet Theory Bakehouse',
    neighborhood: 'Church Street',
    cuisines: ['Bakery', 'South Indian'],
    rating: 4.8,
    deliveryTimeMins: 22,
    isOpen: true,
    hoursNote: 'Open until 10:00 PM',
    priceForTwo: 600,
  },
  {
    id: 'rest-koshys',
    name: "Koshy's Late Kitchen",
    neighborhood: 'St. Marks Road',
    cuisines: ['South Indian', 'Bakery'],
    rating: 4.4,
    deliveryTimeMins: 38,
    isOpen: false,
    hoursNote: 'Closed · Opens 8:00 AM',
    priceForTwo: 700,
  },
  {
    id: 'rest-saffron',
    name: 'Saffron Darbar',
    neighborhood: 'Whitefield',
    cuisines: ['Mughlai', 'North Indian'],
    rating: 4.3,
    deliveryTimeMins: 46,
    isOpen: false,
    hoursNote: 'Closed · Opens 12:00 PM',
    priceForTwo: 1200,
  },
];

export const DISHES: Dish[] = [
  // MTR Heritage (South Indian, Open)
  {
    id: 'dish-ghee-podi-dosa',
    restaurantId: 'rest-mtr',
    name: 'Ghee Podi Masala Dosa',
    description: 'Crisp fermented crepe roasted in cultured ghee with fiery lentil podi, potato palya, and sambar.',
    price: 210,
    category: 'South Indian',
    cuisine: 'South Indian',
    diet: 'veg',
    allergens: ['dairy'],
    rating: 4.9,
    spiceLevel: 2,
    deliveryTimeMins: 24,
    imageUrl: DISH_IMAGES.dosa,
    servingNote: 'Serves 1',
  },
  {
    id: 'dish-jain-rava-dosa',
    restaurantId: 'rest-mtr',
    name: 'Jain Plain Roast Dosa',
    description: 'Golden crisp semolina-rice roast served with fresh coconut chutney and no-onion tomato chutney.',
    price: 185,
    category: 'South Indian',
    cuisine: 'South Indian',
    diet: 'jain',
    allergens: [],
    rating: 4.7,
    spiceLevel: 1,
    deliveryTimeMins: 22,
    imageUrl: DISH_IMAGES.dosa,
    servingNote: 'No onion, no garlic',
  },
  {
    id: 'dish-filter-coffee-set',
    restaurantId: 'rest-mtr',
    name: 'Chikmagalur Filter Coffee Flask',
    description: 'Freshly brewed brass-filter decoction frothed with farm milk, packed hot for four cups.',
    price: 240,
    category: 'Beverages',
    cuisine: 'South Indian',
    diet: 'jain',
    allergens: ['dairy'],
    rating: 4.9,
    spiceLevel: 0,
    deliveryTimeMins: 19,
    imageUrl: DISH_IMAGES.dessert,
    servingNote: '500 ml flask',
  },
  {
    id: 'dish-tiffin-family-box',
    restaurantId: 'rest-mtr',
    name: 'MTR Family Tiffin Feast',
    description: 'Six ghee dosas, soft thatte idlis, uddin vadas, sweet kesari bath, chutneys, and a filter coffee flask.',
    price: 1180,
    category: 'South Indian',
    cuisine: 'South Indian',
    diet: 'veg',
    allergens: ['dairy', 'nuts'],
    rating: 4.8,
    spiceLevel: 1,
    deliveryTimeMins: 28,
    imageUrl: DISH_IMAGES.dosa,
    servingNote: 'Serves 4–5',
  },
  {
    id: 'dish-thatte-idli-sambar',
    restaurantId: 'rest-mtr',
    name: 'Steamed Thatte Idli & Vada',
    description: 'Two pillowy plate-sized idlis and one crisp uddin vada served with hot dip sambar and chutney.',
    price: 165,
    category: 'South Indian',
    cuisine: 'South Indian',
    diet: 'jain',
    allergens: [],
    rating: 4.8,
    spiceLevel: 1,
    deliveryTimeMins: 21,
    imageUrl: DISH_IMAGES.dosa,
    servingNote: 'Gluten-free · Dairy-free',
  },
  {
    id: 'dish-rava-idli-duo',
    restaurantId: 'rest-mtr',
    name: 'Heritage Rava Idli Duo',
    description: 'Signature roasted semolina idlis tempered with curry leaves, mustard seeds, and grated carrot.',
    price: 190,
    category: 'South Indian',
    cuisine: 'South Indian',
    diet: 'veg',
    allergens: ['dairy'],
    rating: 4.7,
    spiceLevel: 1,
    deliveryTimeMins: 23,
    imageUrl: DISH_IMAGES.dosa,
    servingNote: 'Serves 1',
  },

  // Meghana Spice House (Andhra & Biryani, Open)
  {
    id: 'dish-boneless-chicken-biryani',
    restaurantId: 'rest-meghana',
    name: 'Andhra Boneless Chicken Biryani',
    description: 'Fragrant saffron basmati layered with spiced boneless chicken, crispy shallots, and cooling raita.',
    price: 380,
    category: 'Biryani',
    cuisine: 'Andhra',
    diet: 'non-veg',
    allergens: ['dairy'],
    rating: 4.8,
    spiceLevel: 3,
    deliveryTimeMins: 31,
    imageUrl: DISH_IMAGES.biryani,
    servingNote: 'Serves 1–2',
  },
  {
    id: 'dish-paneer-dum-biryani',
    restaurantId: 'rest-meghana',
    name: 'Smoked Paneer Dum Biryani',
    description: 'Slow-steamed clay-pot biryani with char-grilled paneer cubes, mint, and toasted cashews.',
    price: 350,
    category: 'Biryani',
    cuisine: 'Andhra',
    diet: 'veg',
    allergens: ['dairy', 'nuts'],
    rating: 4.6,
    spiceLevel: 2,
    deliveryTimeMins: 30,
    imageUrl: DISH_IMAGES.biryani,
    servingNote: 'Serves 1–2',
  },
  {
    id: 'dish-egg-roast-biryani',
    restaurantId: 'rest-meghana',
    name: 'Guntur Egg Roast Biryani',
    description: 'Aromatic biryani rice crowned with peppered masala eggs and Guntur red-chilli gravy.',
    price: 310,
    category: 'Biryani',
    cuisine: 'Andhra',
    diet: 'eggetarian',
    allergens: ['eggs', 'dairy'],
    rating: 4.5,
    spiceLevel: 3,
    deliveryTimeMins: 29,
    imageUrl: DISH_IMAGES.biryani,
    servingNote: 'Serves 1',
  },
  {
    id: 'dish-grand-biryani-handi',
    restaurantId: 'rest-meghana',
    name: 'Grand Family Dum Handi',
    description: 'Sealed terracotta pot of signature biryani with mirchi ka salan, raita, and extra crispy onions.',
    price: 1290,
    category: 'Biryani',
    cuisine: 'Andhra',
    diet: 'non-veg',
    allergens: ['dairy', 'nuts'],
    rating: 4.9,
    spiceLevel: 3,
    deliveryTimeMins: 38,
    imageUrl: DISH_IMAGES.biryani,
    servingNote: 'Serves 4–5',
  },
  {
    id: 'dish-jain-herb-pulao',
    restaurantId: 'rest-meghana',
    name: 'Jain Saffron Veg Handi',
    description: 'Gentle whole-spice basmati rice tossed with green peas, paneer, mint, and pure cow ghee.',
    price: 340,
    category: 'Biryani',
    cuisine: 'Andhra',
    diet: 'jain',
    allergens: ['dairy'],
    rating: 4.4,
    spiceLevel: 1,
    deliveryTimeMins: 32,
    imageUrl: DISH_IMAGES.biryani,
    servingNote: 'No onion, no garlic',
  },
  {
    id: 'dish-veg-hyderabadi-biryani',
    restaurantId: 'rest-meghana',
    name: 'Garden Veg Dum Biryani',
    description: 'Layered saffron basmati with charred vegetables, fresh mint, green chillies, and cooling raita.',
    price: 295,
    category: 'Biryani',
    cuisine: 'Andhra',
    diet: 'veg',
    allergens: ['dairy'],
    rating: 4.6,
    spiceLevel: 2,
    deliveryTimeMins: 29,
    imageUrl: DISH_IMAGES.biryani,
    servingNote: 'Nut-free · Serves 1–2',
  },
  {
    id: 'dish-andhra-chilli-paneer',
    restaurantId: 'rest-meghana',
    name: 'Guntur Chilli Paneer Starter',
    description: 'Crisp paneer cubes tossed with roasted Guntur red chillies, garlic, and curry leaves.',
    price: 315,
    category: 'Biryani',
    cuisine: 'Andhra',
    diet: 'veg',
    allergens: ['dairy'],
    rating: 4.7,
    spiceLevel: 3,
    deliveryTimeMins: 28,
    imageUrl: DISH_IMAGES.biryani,
    servingNote: 'Ideal side · Serves 2',
  },
  {
    id: 'dish-meghana-buttermilk',
    restaurantId: 'rest-meghana',
    name: 'Spiced Masala Buttermilk',
    description: 'Chilled churned curd tempered with crushed cumin, ginger, green chilli, and fresh coriander.',
    price: 95,
    category: 'Beverages',
    cuisine: 'Andhra',
    diet: 'jain',
    allergens: ['dairy'],
    rating: 4.5,
    spiceLevel: 1,
    deliveryTimeMins: 25,
    imageUrl: DISH_IMAGES.dessert,
    servingNote: '300 ml chilled',
  },

  // Truffle & Basil (Italian, Open)
  {
    id: 'dish-margherita-neapolitan',
    restaurantId: 'rest-truffle',
    name: 'Wood-Fired Margherita',
    description: '48-hour sourdough crust with crushed San Marzano tomatoes, fior di latte, and sweet basil.',
    price: 460,
    category: 'Pizza',
    cuisine: 'Italian',
    diet: 'veg',
    allergens: ['gluten', 'dairy'],
    rating: 4.8,
    spiceLevel: 0,
    deliveryTimeMins: 27,
    imageUrl: DISH_IMAGES.pizza,
    servingNote: '11-inch sourdough',
  },
  {
    id: 'dish-jain-basil-pizza',
    restaurantId: 'rest-truffle',
    name: 'Jain Heirloom Tomato Pizza',
    description: 'Garlic-free crushed tomato base, fresh buffalo mozzarella, roasted bell peppers, and basil oil.',
    price: 495,
    category: 'Pizza',
    cuisine: 'Italian',
    diet: 'jain',
    allergens: ['gluten', 'dairy'],
    rating: 4.7,
    spiceLevel: 0,
    deliveryTimeMins: 28,
    imageUrl: DISH_IMAGES.pizza,
    servingNote: 'No onion, no garlic',
  },
  {
    id: 'dish-chilli-diavola-pizza',
    restaurantId: 'rest-truffle',
    name: 'Smoked Chicken Diavola',
    description: 'Charred sourdough topped with spiced chicken sausage, bird-eye chillies, and aged pecorino.',
    price: 590,
    category: 'Pizza',
    cuisine: 'Italian',
    diet: 'non-veg',
    allergens: ['gluten', 'dairy'],
    rating: 4.7,
    spiceLevel: 2,
    deliveryTimeMins: 31,
    imageUrl: DISH_IMAGES.pizza,
    servingNote: '11-inch sourdough',
  },
  {
    id: 'dish-pizza-party-platter',
    restaurantId: 'rest-truffle',
    name: 'Indiranagar Pizza Party Box',
    description: 'Three full wood-fired sourdough pizzas paired with chilli olive oil and marinated olives.',
    price: 1380,
    category: 'Pizza',
    cuisine: 'Italian',
    diet: 'veg',
    allergens: ['gluten', 'dairy'],
    rating: 4.8,
    spiceLevel: 1,
    deliveryTimeMins: 35,
    imageUrl: DISH_IMAGES.pizza,
    servingNote: 'Serves 5–6',
  },
  {
    id: 'dish-garlic-herb-knots',
    restaurantId: 'rest-truffle',
    name: 'Wood-Fired Herb Breadsticks',
    description: 'Warm sourdough knots brushed with extra-virgin olive oil, sea salt, and San Marzano dip.',
    price: 245,
    category: 'Pizza',
    cuisine: 'Italian',
    diet: 'veg',
    allergens: ['gluten'],
    rating: 4.6,
    spiceLevel: 0,
    deliveryTimeMins: 24,
    imageUrl: DISH_IMAGES.pizza,
    servingNote: '6 warm pieces',
  },
  {
    id: 'dish-arrabbiata-penne',
    restaurantId: 'rest-truffle',
    name: 'Jain Tomato Basil Pasta',
    description: 'Al dente penne tossed in slow-simmered heirloom tomato sauce, chilli flakes, and sweet basil.',
    price: 385,
    category: 'Pizza',
    cuisine: 'Italian',
    diet: 'jain',
    allergens: ['gluten'],
    rating: 4.5,
    spiceLevel: 1,
    deliveryTimeMins: 28,
    imageUrl: DISH_IMAGES.pizza,
    servingNote: 'No onion, no garlic',
  },

  // Nandhini Royal Kitchen (North Indian, Open)
  {
    id: 'dish-paneer-butter-masala',
    restaurantId: 'rest-nandhini',
    name: 'Paneer Butter Masala & Naan',
    description: 'Silky vine-tomato cashew gravy with house-churned paneer and two blistered butter naans.',
    price: 390,
    category: 'North Indian',
    cuisine: 'North Indian',
    diet: 'veg',
    allergens: ['dairy', 'gluten', 'nuts'],
    rating: 4.7,
    spiceLevel: 1,
    deliveryTimeMins: 33,
    imageUrl: DISH_IMAGES.northIndian,
    servingNote: 'Combo for 1',
  },
  {
    id: 'dish-jain-malai-kofta',
    restaurantId: 'rest-nandhini',
    name: 'Jain Shahi Paneer & Roti',
    description: 'Rich tomato-cream gravy scented with green cardamom and kasuri methi, paired with wheat rotis.',
    price: 375,
    category: 'North Indian',
    cuisine: 'North Indian',
    diet: 'jain',
    allergens: ['dairy', 'gluten'],
    rating: 4.6,
    spiceLevel: 0,
    deliveryTimeMins: 34,
    imageUrl: DISH_IMAGES.northIndian,
    servingNote: 'No onion, no garlic',
  },
  {
    id: 'dish-butter-chicken-feast',
    restaurantId: 'rest-nandhini',
    name: 'Royal North Indian Feast Box',
    description: 'Old Delhi butter chicken, smoky dal makhani, jeera rice, four garlic naans, and roasted papad.',
    price: 1450,
    category: 'North Indian',
    cuisine: 'North Indian',
    diet: 'non-veg',
    allergens: ['dairy', 'gluten', 'nuts'],
    rating: 4.8,
    spiceLevel: 2,
    deliveryTimeMins: 39,
    imageUrl: DISH_IMAGES.northIndian,
    servingNote: 'Serves 4',
  },
  {
    id: 'dish-dal-makhani-classic',
    restaurantId: 'rest-nandhini',
    name: 'Slow-Simmered Dal Makhani',
    description: 'Overnight-cooked black lentils finished with cultured butter, cream, and tandoori roti.',
    price: 310,
    category: 'North Indian',
    cuisine: 'North Indian',
    diet: 'veg',
    allergens: ['dairy', 'gluten'],
    rating: 4.8,
    spiceLevel: 1,
    deliveryTimeMins: 32,
    imageUrl: DISH_IMAGES.northIndian,
    servingNote: 'Nut-free · Serves 1–2',
  },
  {
    id: 'dish-jeera-rice-bowl',
    restaurantId: 'rest-nandhini',
    name: 'Ghee Jeera Basmati Rice',
    description: 'Long-grain aged basmati tempered with toasted cumin seeds and fresh coriander leaves.',
    price: 210,
    category: 'North Indian',
    cuisine: 'North Indian',
    diet: 'jain',
    allergens: ['dairy'],
    rating: 4.5,
    spiceLevel: 0,
    deliveryTimeMins: 29,
    imageUrl: DISH_IMAGES.northIndian,
    servingNote: 'Gluten-free · Nut-free',
  },
  {
    id: 'dish-tandoori-butter-naan',
    restaurantId: 'rest-nandhini',
    name: 'Tandoori Butter Naan Basket',
    description: 'Three blistered clay-oven naans brushed lightly with warm butter—made for dipping.',
    price: 155,
    category: 'North Indian',
    cuisine: 'North Indian',
    diet: 'veg',
    allergens: ['dairy', 'gluten'],
    rating: 4.6,
    spiceLevel: 0,
    deliveryTimeMins: 27,
    imageUrl: DISH_IMAGES.northIndian,
    servingNote: '3 pieces',
  },

  // Wok & Lotus (Thai & Pan-Asian, Open)
  {
    id: 'dish-thai-green-curry-bowl',
    restaurantId: 'rest-wok',
    name: 'Thai Green Curry Noodle Bowl',
    description: 'Lemongrass coconut curry with crispy tofu, broccoli, baby corn, flat noodles, and Thai basil.',
    price: 420,
    category: 'Asian',
    cuisine: 'Thai',
    diet: 'veg',
    allergens: ['soy', 'gluten', 'sesame'],
    rating: 4.7,
    spiceLevel: 2,
    deliveryTimeMins: 34,
    imageUrl: DISH_IMAGES.asian,
    servingNote: 'Dairy-free',
  },
  {
    id: 'dish-veg-pad-thai',
    restaurantId: 'rest-wok',
    name: 'Tamarind Veg Pad Thai',
    description: 'Flat rice noodles wok-tossed with bean sprouts, crisp tofu, sweet tamarind, and lime.',
    price: 375,
    category: 'Asian',
    cuisine: 'Thai',
    diet: 'veg',
    allergens: ['soy'],
    rating: 4.6,
    spiceLevel: 1,
    deliveryTimeMins: 32,
    imageUrl: DISH_IMAGES.asian,
    servingNote: 'Nut-free · Gluten-free',
  },
  {
    id: 'dish-crispy-lotus-stem',
    restaurantId: 'rest-wok',
    name: 'Honey Chilli Lotus Stem',
    description: 'Crackling sliced lotus stem glazed in mild chilli, lime zest, and toasted spring greens.',
    price: 290,
    category: 'Asian',
    cuisine: 'Pan-Asian',
    diet: 'veg',
    allergens: ['soy'],
    rating: 4.7,
    spiceLevel: 2,
    deliveryTimeMins: 29,
    imageUrl: DISH_IMAGES.asian,
    servingNote: 'Nut-free · Shareable',
  },
  {
    id: 'dish-lemongrass-iced-tea',
    restaurantId: 'rest-wok',
    name: 'Thai Lemongrass Iced Tea',
    description: 'Refreshing brewed Assam tea steeped with bruised lemongrass, ginger, and fresh lime.',
    price: 160,
    category: 'Beverages',
    cuisine: 'Thai',
    diet: 'jain',
    allergens: [],
    rating: 4.6,
    spiceLevel: 0,
    deliveryTimeMins: 24,
    imageUrl: DISH_IMAGES.dessert,
    servingNote: 'Allergen-free · Chilled',
  },
  {
    id: 'dish-prawn-laksa-bowl',
    restaurantId: 'rest-wok',
    name: 'Spicy Prawn Laksa Noodles',
    description: 'Velvety spiced coconut broth with wild tiger prawns, bean sprouts, lime, and toasted sesame.',
    price: 540,
    category: 'Asian',
    cuisine: 'Pan-Asian',
    diet: 'non-veg',
    allergens: ['shellfish', 'soy', 'gluten', 'sesame'],
    rating: 4.6,
    spiceLevel: 3,
    deliveryTimeMins: 37,
    imageUrl: DISH_IMAGES.asian,
    servingNote: 'Serves 1',
  },
  {
    id: 'dish-egg-chilli-noodles',
    restaurantId: 'rest-wok',
    name: 'Wok-Tossed Egg Garlic Noodles',
    description: 'Smoky flat noodles tossed with soft-scrambled eggs, scallions, red chillies, and dark soy.',
    price: 330,
    category: 'Asian',
    cuisine: 'Pan-Asian',
    diet: 'eggetarian',
    allergens: ['eggs', 'soy', 'gluten', 'sesame'],
    rating: 4.5,
    spiceLevel: 2,
    deliveryTimeMins: 31,
    imageUrl: DISH_IMAGES.asian,
    servingNote: 'Serves 1',
  },

  // Sweet Theory Bakehouse (Desserts & Beverages, Open)
  {
    id: 'dish-belgian-chocolate-cake',
    restaurantId: 'rest-sweet',
    name: 'Belgian Dark Chocolate Slice',
    description: 'Three-layer 70% dark chocolate sponge finished with silky sea-salt ganache.',
    price: 295,
    category: 'Desserts',
    cuisine: 'Bakery',
    diet: 'eggetarian',
    allergens: ['dairy', 'gluten', 'eggs'],
    rating: 4.9,
    spiceLevel: 0,
    deliveryTimeMins: 22,
    imageUrl: DISH_IMAGES.dessert,
    servingNote: 'Single slice',
  },
  {
    id: 'dish-eggless-mocha-torte',
    restaurantId: 'rest-sweet',
    name: 'Eggless Coorg Coffee Torte',
    description: 'Light espresso-soaked sponge layered with whipped mascarpone cream and cocoa nibs.',
    price: 280,
    category: 'Desserts',
    cuisine: 'Bakery',
    diet: 'jain',
    allergens: ['dairy', 'gluten'],
    rating: 4.7,
    spiceLevel: 0,
    deliveryTimeMins: 21,
    imageUrl: DISH_IMAGES.dessert,
    servingNote: 'Eggless · Jain-friendly',
  },
  {
    id: 'dish-iced-jaggery-latte',
    restaurantId: 'rest-sweet',
    name: 'Iced Jaggery Filter Latte',
    description: 'Single-estate Chikmagalur decoction over chilled oat milk and organic cane jaggery.',
    price: 215,
    category: 'Beverages',
    cuisine: 'South Indian',
    diet: 'jain',
    allergens: [],
    rating: 4.8,
    spiceLevel: 0,
    deliveryTimeMins: 18,
    imageUrl: DISH_IMAGES.dessert,
    servingNote: 'Dairy-free & gluten-free',
  },
  {
    id: 'dish-eggless-brownie-box',
    restaurantId: 'rest-sweet',
    name: 'Sea-Salt Dark Chocolate Brownie',
    description: 'Fudgy eggless couverture chocolate brownie baked crisp outside with flaky Maldon salt.',
    price: 225,
    category: 'Desserts',
    cuisine: 'Bakery',
    diet: 'jain',
    allergens: ['dairy', 'gluten'],
    rating: 4.8,
    spiceLevel: 0,
    deliveryTimeMins: 20,
    imageUrl: DISH_IMAGES.dessert,
    servingNote: 'Eggless · Nut-free',
  },
  {
    id: 'dish-cardamom-hot-cocoa',
    restaurantId: 'rest-sweet',
    name: 'Cardamom Single-Origin Hot Cocoa',
    description: 'Velvety melted dark chocolate whisked with green cardamom pods and steamed farm milk.',
    price: 195,
    category: 'Beverages',
    cuisine: 'Bakery',
    diet: 'jain',
    allergens: ['dairy'],
    rating: 4.7,
    spiceLevel: 0,
    deliveryTimeMins: 19,
    imageUrl: DISH_IMAGES.dessert,
    servingNote: 'Gluten-free · Nut-free',
  },

  // Closed restaurants (cannot be ordered from!)
  {
    id: 'dish-koshys-roast-dosa',
    restaurantId: 'rest-koshys',
    name: 'Classic Butter Roast Dosa',
    description: 'Old-school St. Marks Road crispy dosa with spiced potato and fresh coconut chutney.',
    price: 195,
    category: 'South Indian',
    cuisine: 'South Indian',
    diet: 'veg',
    allergens: ['dairy'],
    rating: 4.4,
    spiceLevel: 1,
    deliveryTimeMins: 38,
    imageUrl: DISH_IMAGES.dosa,
    servingNote: 'Available 8 AM onward',
  },
  {
    id: 'dish-saffron-galouti-platter',
    restaurantId: 'rest-saffron',
    name: 'Mughlai Galouti Feast',
    description: 'Melt-in-mouth saffron kebabs served with ulte tawe ka paratha and mint chutney.',
    price: 680,
    category: 'North Indian',
    cuisine: 'Mughlai',
    diet: 'non-veg',
    allergens: ['dairy', 'gluten', 'nuts'],
    rating: 4.3,
    spiceLevel: 2,
    deliveryTimeMins: 46,
    imageUrl: DISH_IMAGES.northIndian,
    servingNote: 'Available 12 PM onward',
  },
];

export const INITIAL_ORDERS: OrderRecord[] = [
  {
    id: 'TWG-2026-8419',
    restaurantId: 'rest-mtr',
    restaurantName: 'MTR Heritage',
    neighborhood: 'Malleshwaram',
    items: [
      {
        dishId: 'dish-ghee-podi-dosa',
        name: 'Ghee Podi Masala Dosa',
        price: 210,
        quantity: 2,
      },
      {
        dishId: 'dish-filter-coffee-set',
        name: 'Chikmagalur Filter Coffee Flask',
        price: 240,
        quantity: 1,
      },
    ],
    subtotal: 660,
    deliveryFee: 0,
    taxes: 33,
    total: 693,
    status: 'Preparing',
    placedAt: 'Today, 7:42 PM',
    deliveryAddress: '12th Main, Indiranagar, Bengaluru',
    estimatedMins: 24,
  },
  {
    id: 'TWG-2026-7932',
    restaurantId: 'rest-truffle',
    restaurantName: 'Truffle & Basil',
    neighborhood: 'Indiranagar',
    items: [
      {
        dishId: 'dish-margherita-neapolitan',
        name: 'Wood-Fired Margherita',
        price: 460,
        quantity: 1,
      },
    ],
    subtotal: 460,
    deliveryFee: 35,
    taxes: 23,
    total: 518,
    status: 'Delivered',
    placedAt: '21 Dec 2026, 8:15 PM',
    deliveryAddress: '12th Main, Indiranagar, Bengaluru',
    estimatedMins: 27,
  },
  {
    id: 'TWG-2026-7510',
    restaurantId: 'rest-sweet',
    restaurantName: 'Sweet Theory Bakehouse',
    neighborhood: 'Church Street',
    items: [
      {
        dishId: 'dish-iced-jaggery-latte',
        name: 'Iced Jaggery Filter Latte',
        price: 215,
        quantity: 2,
      },
      {
        dishId: 'dish-eggless-mocha-torte',
        name: 'Eggless Coorg Coffee Torte',
        price: 280,
        quantity: 1,
      },
    ],
    subtotal: 710,
    deliveryFee: 0,
    taxes: 36,
    total: 746,
    status: 'Delivered',
    placedAt: '16 Dec 2026, 4:20 PM',
    deliveryAddress: '12th Main, Indiranagar, Bengaluru',
    estimatedMins: 22,
  },
];

export const DEFAULT_FILTERS: FilterState = {
  cuisine: 'All',
  vegOnly: false,
  maxPrice: 1500,
  minRating: 0,
  maxDeliveryTime: 60,
  openOnly: false,
};

/**
 * Diet compatibility rule:
 * - jain: ONLY jain dishes
 * - veg: veg & jain dishes
 * - eggetarian: veg, jain, & eggetarian dishes
 * - non-veg: all dishes
 */
export function isDietCompatible(dishDiet: DietType, userDiet: DietType): boolean {
  if (userDiet === 'jain') return dishDiet === 'jain';
  if (userDiet === 'veg') return dishDiet === 'veg' || dishDiet === 'jain';
  if (userDiet === 'eggetarian') {
    return dishDiet === 'veg' || dishDiet === 'jain' || dishDiet === 'eggetarian';
  }
  return true;
}

/**
 * Strict safety filter: never returns dishes breaking user's diet or containing listed allergens.
 */
export function isDishSafeForUser(
  dish: Dish,
  diet: DietType,
  allergies: Allergen[],
): boolean {
  if (!isDietCompatible(dish.diet, diet)) return false;
  if (allergies.length === 0) return true;
  return !dish.allergens.some((allergen) => allergies.includes(allergen));
}

export function getRestaurantById(id: string): Restaurant | undefined {
  return RESTAURANTS.find((rest) => rest.id === id);
}

export function getDishById(id: string): Dish | undefined {
  return DISHES.find((dish) => dish.id === id);
}

export function computeCartTotals(items: CartItem[]): {
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
} {
  let itemCount = 0;
  let subtotal = 0;
  for (const item of items) {
    const dish = getDishById(item.dishId);
    if (!dish) continue;
    itemCount += item.quantity;
    subtotal += dish.price * item.quantity;
  }
  const deliveryFee =
    subtotal === 0 ? 0 : subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : STANDARD_DELIVERY_FEE;
  const taxes = Math.round(subtotal * TAX_RATE);
  const total = subtotal + deliveryFee + taxes;
  return { itemCount, subtotal, deliveryFee, taxes, total };
}

export function formatRupees(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function dietLabel(diet: DietType): string {
  switch (diet) {
    case 'veg':
      return 'Veg';
    case 'jain':
      return 'Jain';
    case 'eggetarian':
      return 'Egg';
    case 'non-veg':
      return 'Non-veg';
  }
}

export function generateOrderId(): string {
  const num = Math.floor(1000 + Math.random() * 8999);
  return `TWG-2026-${num}`;
}
