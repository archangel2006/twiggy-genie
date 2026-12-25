import { AlertTriangle, X } from 'lucide-react';
import type { UnsafeDishConflict } from '../../../shared/types';

interface SafetyConflictModalProps {
  title: string;
  description: string;
  conflicts: UnsafeDishConflict[];
  onRemoveItems: () => void;
  onEditProfile: () => void;
  onCancel: () => void;
}

/**
 * Safety conflict popup used on profile changes and reorders.
 * Intentionally offers ONLY: "Remove items", "Edit profile", or "Cancel".
 * Never offers to order unsafe items anyway.
 */
export function SafetyConflictModal({
  title,
  description,
  conflicts,
  onRemoveItems,
  onEditProfile,
  onCancel,
}: SafetyConflictModalProps) {
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#1a1816]/50 backdrop-blur-[2px] p-4"
      onClick={onCancel}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="safety-conflict-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white rounded-3xl p-6 sm:p-7 soft-card-shadow max-h-[85vh] flex flex-col"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="h-10 w-10 rounded-xl bg-[#fdf1ef] flex items-center justify-center text-[#e2372a] shrink-0">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="p-2 rounded-lg text-[#8c847c] hover:text-[#1a1816]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2
          id="safety-conflict-title"
          className="mt-4 font-display text-xl font-semibold text-[#1a1816]"
        >
          {title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#66605a]">
          {description}
        </p>

        <ul className="mt-4 flex-1 overflow-y-auto divide-y divide-[#f2eee9] rounded-2xl border border-[#f5c7c2] bg-[#fdf1ef]/60 px-4">
          {conflicts.map((conflict) => (
            <li key={conflict.dishId} className="py-3 text-sm">
              <div className="font-semibold text-[#1a1816]">
                {conflict.dishName}{' '}
                <span className="text-xs font-normal text-[#66605a]">
                  · {conflict.restaurantName}
                </span>
              </div>
              <p className="mt-0.5 text-xs font-medium text-[#e2372a]">
                {conflict.reasons.join(' · ')}
              </p>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onRemoveItems}
            className="w-full min-h-[46px] rounded-xl bg-[#e2372a] hover:bg-[#c92d21] text-white text-sm font-semibold transition-colors"
          >
            Remove items
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onEditProfile}
              className="flex-1 min-h-[44px] rounded-xl bg-[#f8f6f3] hover:bg-[#f2eee9] text-[#1a1816] text-sm font-semibold transition-colors"
            >
              Edit profile
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 min-h-[44px] rounded-xl border border-[#e8e2da] hover:bg-[#f8f6f3] text-[#66605a] text-sm font-semibold transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
