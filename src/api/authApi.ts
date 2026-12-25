import type {
  AuthCredentialsPayload,
  SignupPayload,
  UserProfile,
} from '../../shared/types';
import { getDefaultArea } from './geo';
import {
  STORAGE_KEYS,
  readStorage,
  removeStorage,
  simulateLatency,
  writeStorage,
} from './dataStore';

/**
 * Shaped like future endpoints:
 * - POST /api/auth/signup
 * - POST /api/auth/login
 * - GET  /api/me
 * - PATCH /api/me
 */

export async function signup(payload: SignupPayload): Promise<UserProfile> {
  await simulateLatency(60);
  const area = getDefaultArea('Bengaluru');
  const user: UserProfile = {
    id: `user-${Date.now()}`,
    name: payload.name.trim(),
    email: payload.email.trim().toLowerCase(),
    city: 'Bengaluru',
    areaId: area.id,
    areaName: area.name,
    lat: area.lat,
    lng: area.lng,
    addressLine: '',
    diet: 'nonveg',
    allergens: [],
    defaultBudget: 600,
    onboardingComplete: false,
  };
  writeStorage(STORAGE_KEYS.user, user);
  return user;
}

export async function login(payload: AuthCredentialsPayload): Promise<UserProfile> {
  await simulateLatency(60);
  const existing = readStorage<UserProfile | null>(STORAGE_KEYS.user, null);
  const email = payload.email.trim().toLowerCase();
  if (existing && existing.email === email && existing.onboardingComplete) {
    return existing;
  }
  const derivedName = email
    .split('@')[0]
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
  const area = getDefaultArea('Bengaluru');
  const user: UserProfile = {
    id: `user-${Date.now()}`,
    name: derivedName || 'Guest',
    email,
    city: 'Bengaluru',
    areaId: area.id,
    areaName: area.name,
    lat: area.lat,
    lng: area.lng,
    addressLine: '',
    diet: 'nonveg',
    allergens: [],
    defaultBudget: 600,
    onboardingComplete: false,
  };
  writeStorage(STORAGE_KEYS.user, user);
  return user;
}

export async function getMe(): Promise<UserProfile | null> {
  await simulateLatency(20);
  return readStorage<UserProfile | null>(STORAGE_KEYS.user, null);
}

export async function updateMe(updates: Partial<UserProfile>): Promise<UserProfile> {
  await simulateLatency(40);
  const current = readStorage<UserProfile | null>(STORAGE_KEYS.user, null);
  const area = getDefaultArea(updates.city ?? current?.city ?? 'Bengaluru');
  const next: UserProfile = {
    id: current?.id ?? `user-${Date.now()}`,
    name: updates.name ?? current?.name ?? 'Guest',
    email: updates.email ?? current?.email ?? 'guest@twiggy.in',
    city: updates.city ?? current?.city ?? 'Bengaluru',
    areaId: updates.areaId ?? current?.areaId ?? area.id,
    areaName: updates.areaName ?? current?.areaName ?? area.name,
    lat: updates.lat ?? current?.lat ?? area.lat,
    lng: updates.lng ?? current?.lng ?? area.lng,
    addressLine: updates.addressLine ?? current?.addressLine ?? '',
    diet: updates.diet ?? current?.diet ?? 'nonveg',
    allergens: updates.allergens ?? current?.allergens ?? [],
    defaultBudget: updates.defaultBudget ?? current?.defaultBudget ?? 600,
    onboardingComplete: updates.onboardingComplete ?? current?.onboardingComplete ?? false,
  };
  writeStorage(STORAGE_KEYS.user, next);
  return next;
}

export async function logout(): Promise<void> {
  await simulateLatency(20);
  removeStorage(STORAGE_KEYS.user);
  removeStorage(STORAGE_KEYS.cart);
}
