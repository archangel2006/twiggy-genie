import type { CuisineType, Dish } from '../../shared/types';
import asianNoodlesImg from '../../data/assets/asian_noodles.jpg';
import bhelPuriImg from '../../data/assets/bhel_puri.jpg';
import biryaniImg from '../../data/assets/biryani.jpg';
import chineseWokImg from '../../data/assets/chinese_wok.jpg';
import chocolateBrownieImg from '../../data/assets/chocolate_brownie.jpg';
import coastalSeafoodImg from '../../data/assets/coastal_seafood.jpg';
import dabeliImg from '../../data/assets/dabeli.jpg';
import healthyBowlImg from '../../data/assets/healthy_bowl.jpg';
import idliVadaImg from '../../data/assets/idli_vada.jpg';
import indianSweetsImg from '../../data/assets/indian_sweets.jpg';
import kathiRollImg from '../../data/assets/kathi_roll.jpg';
import masalaDosaImg from '../../data/assets/masala_dosa.jpg';
import northIndianCurryImg from '../../data/assets/north_indian_curry.jpg';
import paniPuriImg from '../../data/assets/pani_puri.jpg';
import pavBhajiImg from '../../data/assets/pav_bhaji.jpg';
import rasmalaiImg from '../../data/assets/rasmalai.jpg';
import vadaPavImg from '../../data/assets/vada_pav.jpg';

const CUISINE_IMAGE_MAP: Record<CuisineType, string> = {
  'South Indian': masalaDosaImg,
  Biryani: biryaniImg,
  'North Indian': northIndianCurryImg,
  'Street Food': pavBhajiImg,
  Chinese: chineseWokImg,
  Healthy: healthyBowlImg,
  Seafood: coastalSeafoodImg,
  Desserts: indianSweetsImg,
};

export function pickDishImage(cuisine: CuisineType, dishName: string): string {
  const lower = dishName.toLowerCase();

  if (lower.includes('biryani')) return biryaniImg;

  if (lower.includes('pani puri')) return paniPuriImg;
  if (lower.includes('vada pav')) return vadaPavImg;
  if (lower.includes('bhel puri')) return bhelPuriImg;
  if (lower.includes('kathi roll')) return kathiRollImg;
  if (lower.includes('dabeli')) return dabeliImg;
  if (lower.includes('pav bhaji')) return pavBhajiImg;

  if (lower.includes('rasmalai')) return rasmalaiImg;
  if (lower.includes('brownie') || lower.includes('chocolate')) return chocolateBrownieImg;
  if (
    lower.includes('gulab jamun') ||
    lower.includes('custard') ||
    lower.includes('chikki')
  ) {
    return indianSweetsImg;
  }

  if (lower.includes('dosa')) return masalaDosaImg;
  if (
    lower.includes('idli') ||
    lower.includes('vada') ||
    lower.includes('upma') ||
    lower.includes('lemon rice')
  ) {
    return idliVadaImg;
  }
  if (lower.includes('chettinad')) return northIndianCurryImg;

  if (lower.includes('noodle')) return asianNoodlesImg;
  if (
    lower.includes('manchurian') ||
    lower.includes('kung pao') ||
    lower.includes('chilli paneer') ||
    lower.includes('fried rice') ||
    lower.includes('schezwan')
  ) {
    return chineseWokImg;
  }

  if (
    lower.includes('salad') ||
    lower.includes('sprouts') ||
    lower.includes('quinoa') ||
    lower.includes('khichdi') ||
    lower.includes('grilled chicken bowl')
  ) {
    return healthyBowlImg;
  }

  if (lower.includes('veg thali')) return northIndianCurryImg;
  if (
    lower.includes('fish fry') ||
    lower.includes('crab') ||
    lower.includes('prawn')
  ) {
    return coastalSeafoodImg;
  }

  if (
    lower.includes('paneer') ||
    lower.includes('dal') ||
    lower.includes('chole') ||
    lower.includes('paratha') ||
    lower.includes('rogan josh') ||
    lower.includes('butter chicken') ||
    lower.includes('jeera rice')
  ) {
    return northIndianCurryImg;
  }

  return CUISINE_IMAGE_MAP[cuisine] ?? northIndianCurryImg;
}

export function attachDishImage(dish: Dish): Dish {
  return {
    ...dish,
    imageUrl: dish.imageUrl || pickDishImage(dish.cuisine, dish.name),
  };
}
