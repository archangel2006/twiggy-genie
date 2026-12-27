import React, { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import {
  ALLERGEN_OPTIONS,
  CITIES,
  DIET_OPTIONS,
  type Allergen,
  type CityName,
  type DietType,
  type UserProfile,
} from '../../../shared/types';
import {
  formatRupees,
  getAreasForCity,
  getDefaultArea,
  login,
  signup,
  updateMe,
} from '../../api';
import biryaniImg from '../../../data/assets/biryani.jpg';
import { DishImage } from '../layout/DishImage';

interface AuthOnboardingProps {
  pendingUser?: UserProfile | null;
  onAuthComplete: (user: UserProfile) => void;
}

type AuthStep = 'auth' | 'onboarding';

export function AuthOnboarding({
  pendingUser = null,
  onAuthComplete,
}: AuthOnboardingProps) {
  const [step, setStep] = useState<AuthStep>(
    pendingUser && !pendingUser.onboardingComplete ? 'onboarding' : 'auth',
  );
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState(pendingUser?.name ?? '');
  const [email, setEmail] = useState(pendingUser?.email ?? '');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');

  const initialCity: CityName = pendingUser?.city ?? 'Bengaluru';
  const initialArea =
    getAreasForCity(initialCity).find((a) => a.id === pendingUser?.areaId) ??
    getDefaultArea(initialCity);

  const [city, setCity] = useState<CityName>(initialCity);
  const [areaId, setAreaId] = useState<string>(initialArea.id);
  const [addressLine, setAddressLine] = useState<string>(
    pendingUser?.addressLine ?? '',
  );
  const [diet, setDiet] = useState<DietType>(pendingUser?.diet ?? 'nonveg');
  const [allergens, setAllergens] = useState<Allergen[]>(
    pendingUser?.allergens ?? [],
  );
  const [defaultBudget, setDefaultBudget] = useState<number>(
    pendingUser?.defaultBudget ?? 600,
  );
  const [onboardingError, setOnboardingError] = useState('');

  const cityAreas = getAreasForCity(city);
  const selectedArea =
    cityAreas.find((a) => a.id === areaId) ?? getDefaultArea(city);

  const handleCityChange = (nextCity: CityName) => {
    setCity(nextCity);
    const defaultArea = getDefaultArea(nextCity);
    setAreaId(defaultArea.id);
  };

  const handleAuthSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setAuthError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setAuthError('Enter a valid email address.');
      return;
    }
    if (password.trim().length < 4) {
      setAuthError('Password must be at least 4 characters.');
      return;
    }
    if (mode === 'signup' && name.trim().length < 2) {
      setAuthError('Enter your name to create an account.');
      return;
    }

    setSubmitting(true);
    try {
      const user =
        mode === 'signup'
          ? await signup({ name: name.trim(), email: trimmedEmail, password })
          : await login({ email: trimmedEmail, password });

      if (user.onboardingComplete) {
        onAuthComplete(user);
        return;
      }

      setName(user.name);
      setEmail(user.email);
      setCity(user.city);
      setAreaId(user.areaId);
      setStep('onboarding');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to authenticate. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemo = async () => {
    setSubmitting(true);
    setAuthError('');
    try {
      let user: UserProfile;
      try {
        user = await signup({
          name: 'Ananya Rao',
          email: 'ananya@twiggy.in',
          password: 'demo',
        });
      } catch {
        user = await login({
          email: 'ananya@twiggy.in',
          password: 'demo',
        });
      }
      if (user.onboardingComplete) {
        onAuthComplete(user);
        return;
      }
      setName(user.name);
      setEmail(user.email);
      setCity('Bengaluru');
      setAreaId(getDefaultArea('Bengaluru').id);
      setAddressLine('Flat 402, 12th Main');
      setDiet('veg');
      setAllergens(['peanut']);
      setDefaultBudget(600);
      setStep('onboarding');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Could not start demo account.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const toggleAllergen = (item: Allergen) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  };

  const handleOnboardingSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setOnboardingError('');

    if (addressLine.trim().length < 3) {
      setOnboardingError('Please enter your flat, street, or building line.');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await updateMe({
        name: name.trim() || 'Guest',
        email: email.trim().toLowerCase() || 'guest@twiggy.in',
        city,
        areaId: selectedArea.id,
        areaName: selectedArea.name,
        lat: selectedArea.lat,
        lng: selectedArea.lng,
        addressLine: addressLine.trim(),
        diet,
        allergens,
        defaultBudget,
        onboardingComplete: true,
      });
      onAuthComplete(updated);
    } catch (err) {
      setOnboardingError(
        err instanceof Error
          ? err.message
          : 'Could not save your preferences. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f6f3] text-[#1a1816] flex flex-col lg:flex-row">
      <aside className="hidden lg:flex lg:w-[44%] xl:w-[46%] relative flex-col justify-between bg-[#1a1816] text-white p-12 overflow-hidden">
        <div className="absolute inset-0">
          <DishImage
            src={biryaniImg}
            alt="Aromatic dum biryani"
            className="w-full h-full opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1a1816]/90 via-[#1a1816]/45 to-[#1a1816]/60" />
        </div>

        <div className="relative z-10">
          <span className="font-display text-2xl font-semibold tracking-tight text-white">
            Genie by Twiggy
          </span>
        </div>

        <div className="relative z-10 max-w-md">
          <h1 className="font-display text-4xl xl:text-[2.85rem] font-semibold leading-[1.12] tracking-tight text-white [text-wrap:balance]">
            120 kitchens across six cities, tailored to how you eat.
          </h1>
          <p className="mt-5 text-[15px] leading-relaxed text-white/80">
            Choose your city, neighborhood, diet, and allergens once. Browse and
            chat safely across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and
            Pune.
          </p>
          <div className="mt-8 flex items-center gap-3 text-xs text-white/75">
            <span>Diet-first filtering</span>
            <span aria-hidden="true">·</span>
            <span>Allergen protection</span>
            <span aria-hidden="true">·</span>
            <span>Explicit ordering</span>
          </div>
        </div>
      </aside>

      <main className="flex-1 flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-14 xl:px-20">
        <div className="w-full max-w-lg mx-auto">
          <div className="lg:hidden mb-8">
            <span className="font-display text-2xl font-semibold tracking-tight text-[#1a1816]">
              Genie by Twiggy
            </span>
          </div>

          {step === 'auth' ? (
            <div className="bg-white rounded-3xl p-7 sm:p-10 soft-card-shadow">
              <div className="flex items-center gap-1 p-1 bg-[#f2eee9] rounded-xl mb-7">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setAuthError('');
                  }}
                  className={`flex-1 py-2.5 px-4 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-white text-[#1a1816] soft-card-shadow'
                      : 'text-[#66605a] hover:text-[#1a1816]'
                  }`}
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setAuthError('');
                  }}
                  className={`flex-1 py-2.5 px-4 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    mode === 'signup'
                      ? 'bg-white text-[#1a1816] soft-card-shadow'
                      : 'text-[#66605a] hover:text-[#1a1816]'
                  }`}
                >
                  Sign up
                </button>
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1a1816]">
                {mode === 'login' ? 'Welcome back' : 'Create your account'}
              </h2>
              <p className="mt-2 text-sm text-[#66605a]">
                {mode === 'login'
                  ? 'Sign in to access menus across all six Twiggy cities.'
                  : 'Set your location and food preferences once after signing up.'}
              </p>

              <form onSubmit={handleAuthSubmit} className="mt-7 space-y-4">
                {mode === 'signup' && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-xs font-semibold text-[#1a1816] mb-1.5"
                    >
                      Full name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ananya Rao"
                      className="w-full h-12 px-4 rounded-xl bg-[#f8f6f3] text-[#1a1816] placeholder-[#8c847c] text-sm border border-[#e8e2da] focus:border-[#e2372a] focus:bg-white transition-colors"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-semibold text-[#1a1816] mb-1.5"
                  >
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-12 px-4 rounded-xl bg-[#f8f6f3] text-[#1a1816] placeholder-[#8c847c] text-sm border border-[#e8e2da] focus:border-[#e2372a] focus:bg-white transition-colors"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-[#1a1816] mb-1.5"
                  >
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter at least 4 characters"
                    className="w-full h-12 px-4 rounded-xl bg-[#f8f6f3] text-[#1a1816] placeholder-[#8c847c] text-sm border border-[#e8e2da] focus:border-[#e2372a] focus:bg-white transition-colors"
                  />
                </div>

                {authError && (
                  <p className="text-sm font-medium text-[#e2372a]" role="alert">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-12 mt-2 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{mode === 'login' ? 'Continue' : 'Create account'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              <div className="mt-6 pt-6 border-t border-[#e8e2da] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <span className="text-xs text-[#66605a]">
                  Want to jump in quickly with a sample profile?
                </span>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleQuickDemo}
                  className="text-sm font-semibold text-[#e2372a] hover:text-[#c92d21] transition-colors whitespace-nowrap self-start sm:self-auto"
                >
                  Try demo account
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-3xl p-7 sm:p-9 soft-card-shadow">
              <div className="flex items-center justify-between gap-4 mb-2">
                <span className="text-xs font-medium text-[#66605a]">
                  One-time setup
                </span>
                <button
                  type="button"
                  onClick={() => setStep('auth')}
                  className="text-xs font-semibold text-[#66605a] hover:text-[#1a1816]"
                >
                  Back
                </button>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1a1816]">
                Set your preferences
              </h2>
              <p className="mt-2 text-sm text-[#66605a]">
                Dishes that break your diet or contain any listed allergen are
                always hidden.
              </p>

              <form onSubmit={handleOnboardingSubmit} className="mt-6 space-y-5">
                {/* City & Area dropdowns */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="onboard-city"
                      className="block text-xs font-semibold text-[#1a1816] mb-1.5"
                    >
                      City
                    </label>
                    <select
                      id="onboard-city"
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
                      htmlFor="onboard-area"
                      className="block text-xs font-semibold text-[#1a1816] mb-1.5"
                    >
                      Area
                    </label>
                    <select
                      id="onboard-area"
                      value={selectedArea.id}
                      onChange={(e) => setAreaId(e.target.value)}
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

                <p className="text-[11px] text-[#8c847c] tabular-nums -mt-3">
                  Coordinates: {selectedArea.lat.toFixed(4)}, {selectedArea.lng.toFixed(4)}
                </p>

                {/* Typed address line */}
                <div>
                  <label
                    htmlFor="onboard-address"
                    className="block text-xs font-semibold text-[#1a1816] mb-1.5"
                  >
                    Address line
                  </label>
                  <input
                    id="onboard-address"
                    type="text"
                    value={addressLine}
                    onChange={(e) => setAddressLine(e.target.value)}
                    placeholder="Flat / floor, building, street"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#f8f6f3] text-[#1a1816] placeholder-[#8c847c] text-sm border border-[#e8e2da] focus:border-[#e2372a] focus:bg-white transition-colors"
                  />
                </div>

                {/* Diet selection */}
                <div>
                  <span className="block text-xs font-semibold text-[#1a1816] mb-2">
                    Diet preference
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {DIET_OPTIONS.map((option) => {
                      const active = diet === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => setDiet(option.value)}
                          className={`text-left p-3.5 rounded-xl border transition-colors ${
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
                            {active && (
                              <Check className="h-4 w-4 text-[#e2372a] shrink-0" />
                            )}
                          </div>
                          <p className="mt-1 text-xs text-[#66605a] leading-snug">
                            {option.detail}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Allergens */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-[#1a1816]">
                      Allergens to exclude
                    </span>
                    <span className="text-xs text-[#8c847c]">
                      {allergens.length === 0
                        ? 'None selected'
                        : `${allergens.length} excluded`}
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
                          className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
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

                {/* Budget slider */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label
                      htmlFor="onboard-budget"
                      className="text-xs font-semibold text-[#1a1816]"
                    >
                      Default budget per order
                    </label>
                    <span className="text-sm font-semibold text-[#1a1816] tabular-nums">
                      {formatRupees(defaultBudget)}
                    </span>
                  </div>
                  <input
                    id="onboard-budget"
                    type="range"
                    min={200}
                    max={3000}
                    step={50}
                    value={defaultBudget}
                    onChange={(e) => setDefaultBudget(Number(e.target.value))}
                    className="w-full accent-[#e2372a] cursor-pointer"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-[#8c847c] tabular-nums">
                    <span>₹200</span>
                    <span>₹1,500</span>
                    <span>₹3,000</span>
                  </div>
                </div>

                {onboardingError && (
                  <p className="text-sm font-medium text-[#e2372a]" role="alert">
                    {onboardingError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-12 rounded-xl bg-[#e2372a] hover:bg-[#c92d21] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <span>Start exploring {city}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
