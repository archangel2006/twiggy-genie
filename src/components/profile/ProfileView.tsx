import React, { useEffect, useState } from 'react';
import { Check, LogOut, ShieldAlert, X } from 'lucide-react';
import {
  ALLERGEN_OPTIONS,
  CITIES,
  DIET_OPTIONS,
  type Allergen,
  type CityName,
  type DietType,
  type SafetyEvent,
  type UserProfile,
} from '../../../shared/types';
import {
  formatRupees,
  getAreasForCity,
  getDefaultArea,
  getSafetyEvents,
  searchDishes,
} from '../../api';

interface ProfileViewProps {
  user: UserProfile;
  onSaveProfile: (updated: UserProfile) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function ProfileView({
  user,
  onSaveProfile,
  onSignOut,
}: ProfileViewProps) {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState<CityName>(user.city);
  const [areaId, setAreaId] = useState(user.areaId);
  const [addressLine, setAddressLine] = useState(user.addressLine);
  const [diet, setDiet] = useState<DietType>(user.diet);
  const [allergens, setAllergens] = useState<Allergen[]>(user.allergens);
  const [defaultBudget, setDefaultBudget] = useState(user.defaultBudget);
  const [safeCount, setSafeCount] = useState<number | null>(null);
  const [totalInCity, setTotalInCity] = useState<number | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [safetyEvents, setSafetyEvents] = useState<SafetyEvent[]>([]);
  const [safetyReloadKey, setSafetyReloadKey] = useState(0);
  const [safetyOpen, setSafetyOpen] = useState(false);

  const cityAreas = getAreasForCity(city);
  const selectedArea =
    cityAreas.find((a) => a.id === areaId) ?? getDefaultArea(city);

  // Sync local form if user prop updates externally
  useEffect(() => {
    setName(user.name);
    setCity(user.city);
    setAreaId(user.areaId);
    setAddressLine(user.addressLine);
    setDiet(user.diet);
    setAllergens(user.allergens);
    setDefaultBudget(user.defaultBudget);
  }, [user]);

  // Compute live safe-dish count through src/api/
  useEffect(() => {
    let active = true;
    searchDishes({
      city,
      userLat: selectedArea.lat,
      userLng: selectedArea.lng,
      diet,
      allergens,
      limit: 1,
    }).then((res) => {
      if (!active) return;
      setSafeCount(res.totalSafeCount);
      setTotalInCity(res.totalSafeCount + res.hiddenBySafetyCount);
    });
    return () => {
      active = false;
    };
  }, [city, selectedArea.lat, selectedArea.lng, diet, allergens]);

  useEffect(() => {
    let active = true;
    getSafetyEvents(50)
      .then((events) => {
        if (active) setSafetyEvents(events);
      })
      .catch(() => {
        if (active) setSafetyEvents([]);
      });
    return () => {
      active = false;
    };
  }, [user, safetyReloadKey]);

  useEffect(() => {
    if (!safetyOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSafetyOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [safetyOpen]);

  const handleCityChange = (nextCity: CityName) => {
    setSavedNotice(false);
    setCity(nextCity);
    setAreaId(getDefaultArea(nextCity).id);
  };

  const toggleAllergen = (allergen: Allergen) => {
    setSavedNotice(false);
    setAllergens((prev) =>
      prev.includes(allergen)
        ? prev.filter((item) => item !== allergen)
        : [...prev, allergen],
    );
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    await onSaveProfile({
      ...user,
      name: name.trim() || user.name,
      city,
      areaId: selectedArea.id,
      areaName: selectedArea.name,
      lat: selectedArea.lat,
      lng: selectedArea.lng,
      addressLine: addressLine.trim(),
      diet,
      allergens,
      defaultBudget,
    });
    setSafetyReloadKey((k) => k + 1);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 3000);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pt-10 md:pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-[2.25rem] font-semibold tracking-tight text-[#1a1816]">
            Profile
          </h1>
          <p className="mt-1.5 text-sm text-[#66605a] tabular-nums">
            {user.email}
            {safeCount !== null && totalInCity !== null
              ? ` · ${safeCount} of ${totalInCity} dishes in ${city} match your rules`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          <button
            type="button"
            onClick={() => setSafetyOpen(true)}
            className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-[#fdf1ef] text-[#1a1816] hover:text-[#e2372a] text-sm font-semibold inline-flex items-center gap-2 soft-card-shadow transition-colors whitespace-nowrap"
          >
            <ShieldAlert className="h-4 w-4 text-[#e2372a]" />
            <span>
              Safety history
              {safetyEvents.length > 0 ? ` (${safetyEvents.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-[#f2eee9] text-[#66605a] hover:text-[#1a1816] text-sm font-semibold inline-flex items-center gap-2 soft-card-shadow transition-colors whitespace-nowrap"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-7 bg-white rounded-3xl p-6 sm:p-9 soft-card-shadow space-y-6"
      >
        <div>
          <label
            htmlFor="profile-name"
            className="block text-xs font-semibold text-[#1a1816] mb-1.5"
          >
            Full name
          </label>
          <input
            id="profile-name"
            type="text"
            value={name}
            onChange={(e) => {
              setSavedNotice(false);
              setName(e.target.value);
            }}
            className="w-full h-11 px-4 rounded-xl bg-[#f8f6f3] text-[#1a1816] text-sm border border-[#e8e2da] focus:border-[#e2372a] focus:bg-white transition-colors"
          />
        </div>

        {/* City & Area dropdowns */}
        <div className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="profile-city"
                className="block text-xs font-semibold text-[#1a1816] mb-1.5"
              >
                City
              </label>
              <select
                id="profile-city"
                value={city}
                onChange={(e) => handleCityChange(e.target.value as CityName)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#f8f6f3] text-[#1a1816] text-sm border border-[#e8e2da] focus:border-[#e2372a] focus:bg-white transition-colors"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-area"
                className="block text-xs font-semibold text-[#1a1816] mb-1.5"
              >
                Area
              </label>
              <select
                id="profile-area"
                value={selectedArea.id}
                onChange={(e) => {
                  setSavedNotice(false);
                  setAreaId(e.target.value);
                }}
                className="w-full h-11 px-3.5 rounded-xl bg-[#f8f6f3] text-[#1a1816] text-sm border border-[#e8e2da] focus:border-[#e2372a] focus:bg-white transition-colors"
              >
                {cityAreas.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-[11px] text-[#8c847c] tabular-nums">
            Coordinates: {selectedArea.lat.toFixed(4)}, {selectedArea.lng.toFixed(4)}
          </p>
        </div>

        {/* Typed address line */}
        <div>
          <label
            htmlFor="profile-address"
            className="block text-xs font-semibold text-[#1a1816] mb-1.5"
          >
            Address line
          </label>
          <input
            id="profile-address"
            type="text"
            value={addressLine}
            onChange={(e) => {
              setSavedNotice(false);
              setAddressLine(e.target.value);
            }}
            placeholder="Flat / floor, building, street"
            className="w-full h-11 px-4 rounded-xl bg-[#f8f6f3] text-[#1a1816] placeholder-[#8c847c] text-sm border border-[#e8e2da] focus:border-[#e2372a] focus:bg-white transition-colors"
          />
        </div>

        {/* Diet Preference */}
        <div>
          <span className="block text-xs font-semibold text-[#1a1816] mb-2.5">
            Diet preference
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {DIET_OPTIONS.map((option) => {
              const active = diet === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    setSavedNotice(false);
                    setDiet(option.value);
                  }}
                  className={`text-left p-4 rounded-xl border transition-colors ${
                    active
                      ? 'border-[#e2372a] bg-[#fdf1ef]'
                      : 'border-[#e8e2da] bg-white hover:bg-[#f8f6f3]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm font-semibold ${
                        active ? 'text-[#e2372a]' : 'text-[#1a1816]'
                      }`}
                    >
                      {option.label}
                    </span>
                    {active && <Check className="h-4 w-4 text-[#e2372a]" />}
                  </div>
                  <p className="mt-1 text-xs text-[#66605a]">{option.detail}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Allergens */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-[#1a1816]">
              Allergens
            </span>
            <span className="text-xs text-[#8c847c]">
              {allergens.length === 0
                ? 'None excluded'
                : `Excluding ${allergens.join(', ')}`}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {ALLERGEN_OPTIONS.map((option) => {
              const selected = allergens.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => toggleAllergen(option.value)}
                  className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-[#e2372a] border-[#e2372a] text-white'
                      : 'bg-white border-[#e8e2da] text-[#1a1816] hover:bg-[#f8f6f3]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Budget Slider */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label
              htmlFor="profile-budget"
              className="text-xs font-semibold text-[#1a1816]"
            >
              Default budget per order
            </label>
            <span className="text-sm font-bold text-[#1a1816] tabular-nums">
              {formatRupees(defaultBudget)}
            </span>
          </div>
          <input
            id="profile-budget"
            type="range"
            min={200}
            max={3000}
            step={50}
            value={defaultBudget}
            onChange={(e) => {
              setSavedNotice(false);
              setDefaultBudget(Number(e.target.value));
            }}
            className="w-full accent-[#e2372a] cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[11px] text-[#8c847c] tabular-nums">
            <span>₹200</span>
            <span>₹1,500</span>
            <span>₹3,000</span>
          </div>
        </div>

        <div className="pt-5 border-t border-[#f2eee9] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-sm min-h-[20px]">
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 text-[#1f7a4c] font-semibold">
                <Check className="h-4 w-4" />
                Preferences saved.
              </span>
            )}
          </div>
          <button
            type="submit"
            className="min-h-[46px] px-7 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            Save changes
          </button>
        </div>
      </form>

      {/* Safety History Modal Pop-up */}
      {safetyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1a1816]/45 backdrop-blur-[2px]"
          onClick={() => setSafetyOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="safety-history-heading"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[82vh] bg-white rounded-3xl shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-6 py-5 border-b border-[#e8e2da] flex items-start justify-between gap-3 shrink-0">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-xl bg-[#fdf1ef] text-[#e2372a] flex items-center justify-center shrink-0">
                  <ShieldAlert className="h-4 w-4" />
                </div>
                <div>
                  <h2
                    id="safety-history-heading"
                    className="font-display text-lg font-semibold text-[#1a1816]"
                  >
                    Safety history
                  </h2>
                  <p className="mt-0.5 text-xs text-[#66605a]">
                    Allergen details are as listed by the restaurant.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSafetyOpen(false)}
                aria-label="Close safety history"
                className="h-9 w-9 rounded-lg flex items-center justify-center text-[#66605a] hover:bg-[#f8f6f3] transition-colors shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4">
              {safetyEvents.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#8c847c]">
                  No blocked items or restriction changes logged yet.
                </p>
              ) : (
                <ul className="divide-y divide-[#f2eee9]">
                  {safetyEvents.map((event) => (
                    <li
                      key={event.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-[#1a1816]">
                          {event.dishName || event.dishId || 'Profile update'}
                        </span>{' '}
                        <span className="text-[#66605a]">— {event.reason}</span>
                      </div>
                      <div className="text-[#8c847c] shrink-0 tabular-nums">
                        {event.action.replace('_', ' ')} · {event.source} ·{' '}
                        {new Date(event.createdAt).toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[#e8e2da] flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setSafetyOpen(false)}
                className="min-h-[40px] px-5 rounded-xl bg-[#1a1816] hover:bg-[#322e2b] text-white text-sm font-semibold transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
