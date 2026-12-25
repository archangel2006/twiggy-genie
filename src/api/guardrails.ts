import type {
  Allergen,
  DietType,
  Dish,
  UnsafeDishConflict,
  VegType,
} from '../../shared/types';

export function formatAllergen(allergen: Allergen): string {
  switch (allergen) {
    case 'tree_nut':
      return 'tree nut';
    default:
      return allergen;
  }
}

export function formatDietLabel(diet: DietType): string {
  switch (diet) {
    case 'veg':
      return 'Veg';
    case 'jain':
      return 'Jain';
    case 'eggetarian':
      return 'Eggetarian';
    case 'nonveg':
      return 'Non-veg';
  }
}

export function formatVegTag(vegType: VegType, jainFriendly: boolean): string {
  if (jainFriendly && vegType === 'veg') return 'Jain';
  if (vegType === 'veg') return 'Veg';
  if (vegType === 'egg') return 'Egg';
  return 'Non-veg';
}

export function formatRupees(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function isDietCompatible(
  vegType: VegType,
  jainFriendly: boolean,
  userDiet: DietType,
): boolean {
  if (userDiet === 'jain') return vegType === 'veg' && jainFriendly;
  if (userDiet === 'veg') return vegType === 'veg';
  if (userDiet === 'eggetarian') return vegType === 'veg' || vegType === 'egg';
  return true;
}

export function getDishConflicts(
  dish: Pick<
    Dish,
    'id' | 'name' | 'restaurantName' | 'veg_type' | 'jain_friendly' | 'allergens'
  >,
  diet: DietType,
  allergens: Allergen[],
): UnsafeDishConflict | null {
  const reasons: string[] = [];

  if (!isDietCompatible(dish.veg_type, dish.jain_friendly, diet)) {
    if (diet === 'jain') {
      reasons.push(
        dish.veg_type !== 'veg'
          ? `contains ${dish.veg_type === 'egg' ? 'egg' : 'meat/seafood'} (not Jain)`
          : 'not Jain-friendly',
      );
    } else if (diet === 'veg') {
      reasons.push(
        `contains ${dish.veg_type === 'egg' ? 'egg' : 'meat/seafood'} (breaks Vegetarian diet)`,
      );
    } else if (diet === 'eggetarian') {
      reasons.push('contains meat/seafood (breaks Eggetarian diet)');
    }
  }

  const matchedAllergens = dish.allergens.filter((a) => allergens.includes(a));
  if (matchedAllergens.length > 0) {
    reasons.push(
      `contains listed allergen: ${matchedAllergens.map(formatAllergen).join(', ')}`,
    );
  }

  if (reasons.length === 0) return null;

  return {
    dishId: dish.id,
    dishName: dish.name,
    restaurantName: dish.restaurantName,
    reasons,
  };
}

export function isDishSafeForUser(
  dish: Pick<
    Dish,
    'id' | 'name' | 'restaurantName' | 'veg_type' | 'jain_friendly' | 'allergens'
  >,
  diet: DietType,
  allergens: Allergen[],
): boolean {
  return getDishConflicts(dish, diet, allergens) === null;
}

/**
 * Automatic time-based status progression (no manual advance button).
 * Timings are tuned for a responsive live demo:
 *  - 0–8s: Placed
 *  - 8–18s: Accepted
 *  - 18–32s: Preparing
 *  - 32–48s: Out for delivery
 *  - 48s+: Delivered
 */
export function computeLiveOrderStatus(
  placedAtMs: number,
  currentStatus: 'Placed' | 'Accepted' | 'Preparing' | 'Out for delivery' | 'Delivered' | 'Cancelled',
  nowMs: number = Date.now(),
): 'Placed' | 'Accepted' | 'Preparing' | 'Out for delivery' | 'Delivered' | 'Cancelled' {
  if (currentStatus === 'Cancelled' || currentStatus === 'Delivered') {
    return currentStatus;
  }
  const elapsedSec = Math.max(0, (nowMs - placedAtMs) / 1000);
  if (elapsedSec >= 48) return 'Delivered';
  if (elapsedSec >= 32) return 'Out for delivery';
  if (elapsedSec >= 18) return 'Preparing';
  if (elapsedSec >= 8) return 'Accepted';
  return 'Placed';
}
