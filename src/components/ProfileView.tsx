import React, { useMemo, useState } from 'react';
import { Check, LogOut, MapPin } from 'lucide-react';
import {
  ALLERGEN_OPTIONS,
  Allergen,
  BENGALURU_AREAS,
  DIET_OPTIONS,
  DISHES,
  DietType,
  UserProfile,
  formatRupees,
  isDishSafeForUser,
} from '../data/bengaluruData';

interface ProfileViewProps {
  user: UserProfile;
  onSaveProfile: (updated: UserProfile) => void;
  onSignOut: () => void;
}

export function ProfileView({
  user,
  onSaveProfile,
  onSignOut,
}: ProfileViewProps) {
  const [name, setName] = useState(user.name);
  const [address, setAddress] = useState(user.address);
  const [city, setCity] = useState(user.city);
  const [diet, setDiet] = useState<DietType>(user.diet);
  const [allergies, setAllergies] = useState<Allergen[]>(user.allergies);
  const [defaultBudget, setDefaultBudget] = useState(user.defaultBudget);
  const [savedNotice, setSavedNotice] = useState(false);

  const safeDishCount = useMemo(
    () =>
      DISHES.filter((dish) => isDishSafeForUser(dish, diet, allergies)).length,
    [diet, allergies],
  );

  const toggleAllergy = (allergen: Allergen) => {
    setSavedNotice(false);
    setAllergies((prev) =>
      prev.includes(allergen)
        ? prev.filter((item) => item !== allergen)
        : [...prev, allergen],
    );
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onSaveProfile({
      ...user,
      name: name.trim() || user.name,
      address: address.trim() || user.address,
      city: city.trim() || user.city,
      diet,
      allergies,
      defaultBudget,
    });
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
          <p className="mt-1.5 text-sm text-[#66605a]">
            {user.email} · {safeDishCount} of {DISHES.length} Bengaluru dishes
            match your settings
          </p>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-[#f2eee9] text-[#66605a] hover:text-[#1a1816] text-sm font-semibold inline-flex items-center gap-2 soft-card-shadow transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign out</span>
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-7 bg-white rounded-3xl p-6 sm:p-9 soft-card-shadow space-y-7"
      >
        {/* Name */}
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

        {/* Address & City */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label
                htmlFor="profile-address"
                className="block text-xs font-semibold text-[#1a1816] mb-1.5"
              >
                Delivery address
              </label>
              <div className="relative">
                <MapPin className="h-4 w-4 text-[#8c847c] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="profile-address"
                  type="text"
                  value={address}
                  onChange={(e) => {
                    setSavedNotice(false);
                    setAddress(e.target.value);
                  }}
                  className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#f8f6f3] text-[#1a1816] text-sm border border-[#e8e2da] focus:border-[#e2372a] focus:bg-white transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="profile-city"
                className="block text-xs font-semibold text-[#1a1816] mb-1.5"
              >
                City
              </label>
              <input
                id="profile-city"
                type="text"
                value={city}
                onChange={(e) => {
                  setSavedNotice(false);
                  setCity(e.target.value);
                }}
                className="w-full h-11 px-4 rounded-xl bg-[#f8f6f3] text-[#1a1816] text-sm border border-[#e8e2da] focus:border-[#e2372a] focus:bg-white transition-colors"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {BENGALURU_AREAS.map((area) => (
              <button
                key={area}
                type="button"
                onClick={() => {
                  setSavedNotice(false);
                  setAddress(area);
                  setCity('Bengaluru');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  address === area
                    ? 'bg-[#fdf1ef] text-[#e2372a]'
                    : 'bg-[#f8f6f3] text-[#66605a] hover:text-[#1a1816]'
                }`}
              >
                {area}
              </button>
            ))}
          </div>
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

        {/* Allergies */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-[#1a1816]">
              Listed allergies
            </span>
            <span className="text-xs text-[#8c847c]">
              {allergies.length === 0
                ? 'None excluded'
                : `Strictly hiding ${allergies.join(', ')}`}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {ALLERGEN_OPTIONS.map((option) => {
              const selected = allergies.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => toggleAllergy(option.value)}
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

        {/* Default Budget */}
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

        {/* Save row */}
        <div className="pt-5 border-t border-[#f2eee9] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-sm min-h-[20px]">
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 text-[#1f7a4c] font-semibold">
                <Check className="h-4 w-4" />
                Preferences saved and menu updated.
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
    </div>
  );
}
