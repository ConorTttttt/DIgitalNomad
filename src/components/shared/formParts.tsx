import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { COUNTRY_NAMES } from '../../utils/countries';

export const MUTED = 'text-[#57534E] dark:text-[#A8A29E]';
export const STRONG = 'text-[#1C1917] dark:text-[#F5F2EB]';
export const SAGE = 'text-[#2F5D50] dark:text-[#52947E]';
export const DANGER = 'text-[#B91C1C] dark:text-[#EF4444]';
export const WARNING = 'text-[#B45309] dark:text-[#F59E0B]';
export const HEADING = `font-display text-base font-bold ${STRONG}`;
export const INPUT = 'we-input mt-1 w-full px-3 py-2 text-sm';
export const ICON_BUTTON = `rounded-[10px] p-1.5 ${MUTED} hover:bg-[#EFECE6] dark:hover:bg-[#2A2723]`;

export const Field: React.FC<{ label: string; className?: string; children: React.ReactNode }> = ({
  label,
  className = '',
  children,
}) => (
  <label className={`block text-xs font-medium ${MUTED} ${className}`}>
    {label}
    {children}
  </label>
);

export const CountrySelect: React.FC<{
  value: string;
  onChange: (country: string) => void;
  required?: boolean;
  emptyLabel?: string;
}> = ({ value, onChange, required, emptyLabel = 'Not set' }) => (
  <select required={required} value={value} onChange={(e) => onChange(e.target.value)} className={INPUT}>
    <option value="">{emptyLabel}</option>
    {/* Imported records can use a name that is not in the list */}
    {value && !COUNTRY_NAMES.includes(value) && <option>{value}</option>}
    {COUNTRY_NAMES.map((name) => (
      <option key={name}>{name}</option>
    ))}
  </select>
);

/** In a portal, so it can open above another dialog. */
export const Dialog: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({
  title,
  onClose,
  children,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[60] overflow-y-auto bg-[#161513]/65 p-4 backdrop-blur-xs"
    >
      <div className="we-card mx-auto my-6 w-full max-w-xl space-y-4 p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <h2 className={HEADING}>{title}</h2>
          <button type="button" autoFocus onClick={onClose} aria-label="Close" className={ICON_BUTTON}>
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
};
