import React, { useState } from 'react';
import {
  Building2,
  Briefcase,
  Dumbbell,
  Waves,
  Sparkles,
  Coffee,
  Utensils,
  ShoppingCart,
  Pill,
  Hospital,
  Shirt,
  Bike,
  Train,
  Umbrella,
  Mountain,
  Landmark,
  Wine,
  Users,
  Compass,
  MapPin,
  Bed,
  Home,
} from 'lucide-react';
import type {
  ClimateStatus,
  Destination,
  PlaceCategory,
  PlaceStatus,
  RatingLevel,
  RemoteWorkPermission,
  SafetyLevel,
} from '../../types/nomad';

export const PLACE_CATEGORY_META: Record<
  PlaceCategory,
  { label: string; color: string; hex: string; icon: React.ComponentType<{ className?: string }>; group: 'accommodation' | 'work' | 'fitness' | 'essentials' | 'lifestyle' }
> = {
  apartment: { label: 'Apartment', color: 'text-teal-700 dark:text-teal-300', hex: '#0D9488', icon: Home, group: 'accommodation' },
  hotel: { label: 'Hotel', color: 'text-teal-700 dark:text-teal-300', hex: '#0F766E', icon: Building2, group: 'accommodation' },
  hostel: { label: 'Hostel', color: 'text-cyan-700 dark:text-cyan-300', hex: '#0891B2', icon: Bed, group: 'accommodation' },
  coliving: { label: 'Coliving', color: 'text-emerald-700 dark:text-emerald-300', hex: '#059669', icon: Users, group: 'accommodation' },
  coworking: { label: 'Coworking space', color: 'text-indigo-700 dark:text-indigo-300', hex: '#4338CA', icon: Briefcase, group: 'work' },
  gym: { label: 'Gym', color: 'text-amber-700 dark:text-amber-300', hex: '#D97706', icon: Dumbbell, group: 'fitness' },
  swimming_pool: { label: 'Swimming pool', color: 'text-sky-700 dark:text-sky-300', hex: '#0284C7', icon: Waves, group: 'fitness' },
  yoga_studio: { label: 'Yoga studio', color: 'text-emerald-700 dark:text-emerald-300', hex: '#10B981', icon: Sparkles, group: 'fitness' },
  cafe: { label: 'Café', color: 'text-amber-800 dark:text-amber-300', hex: '#B45309', icon: Coffee, group: 'lifestyle' },
  restaurant: { label: 'Restaurant', color: 'text-orange-700 dark:text-orange-300', hex: '#EA580C', icon: Utensils, group: 'lifestyle' },
  supermarket: { label: 'Supermarket', color: 'text-lime-700 dark:text-lime-300', hex: '#4D7C0F', icon: ShoppingCart, group: 'essentials' },
  pharmacy: { label: 'Pharmacy', color: 'text-rose-700 dark:text-rose-300', hex: '#BE123C', icon: Pill, group: 'essentials' },
  hospital: { label: 'Hospital', color: 'text-red-700 dark:text-red-300', hex: '#DC2626', icon: Hospital, group: 'essentials' },
  laundry: { label: 'Laundry', color: 'text-slate-700 dark:text-slate-300', hex: '#475569', icon: Shirt, group: 'essentials' },
  scooter_rental: { label: 'Scooter rental', color: 'text-slate-700 dark:text-slate-300', hex: '#334155', icon: Bike, group: 'essentials' },
  bicycle_rental: { label: 'Bicycle rental', color: 'text-slate-700 dark:text-slate-300', hex: '#334155', icon: Bike, group: 'essentials' },
  transport_station: { label: 'Transport station', color: 'text-blue-700 dark:text-blue-300', hex: '#1D4ED8', icon: Train, group: 'essentials' },
  beach: { label: 'Beach', color: 'text-sky-700 dark:text-sky-300', hex: '#0369A1', icon: Umbrella, group: 'lifestyle' },
  hiking_trail: { label: 'Hiking trail', color: 'text-green-700 dark:text-green-300', hex: '#15803D', icon: Mountain, group: 'lifestyle' },
  tourist_attraction: { label: 'Attraction', color: 'text-violet-700 dark:text-violet-300', hex: '#6D28D9', icon: Landmark, group: 'lifestyle' },
  bar: { label: 'Bar', color: 'text-rose-700 dark:text-rose-300', hex: '#9F1239', icon: Wine, group: 'lifestyle' },
  social_venue: { label: 'Social venue', color: 'text-teal-700 dark:text-teal-300', hex: '#0F766E', icon: Users, group: 'lifestyle' },
  activity: { label: 'Activity', color: 'text-emerald-700 dark:text-emerald-300', hex: '#047857', icon: Compass, group: 'lifestyle' },
  custom: { label: 'Custom', color: 'text-slate-700 dark:text-slate-300', hex: '#475569', icon: MapPin, group: 'lifestyle' },
};

export const PLACE_STATUS_LABELS: Record<PlaceStatus, { label: string; tone: 'green' | 'amber' | 'red' | 'grey' | 'teal' }> = {
  interested: { label: 'Interested', tone: 'grey' },
  shortlisted: { label: 'Shortlisted', tone: 'teal' },
  contacted: { label: 'Contacted', tone: 'amber' },
  booked: { label: 'Booked', tone: 'green' },
  visited: { label: 'Visited', tone: 'green' },
  favourite: { label: 'Favourite', tone: 'teal' },
  rejected: { label: 'Rejected', tone: 'red' },
};

export const TONE_CLASSES: Record<'green' | 'amber' | 'red' | 'grey' | 'teal', string> = {
  green: 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900',
  teal: 'text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-900',
  amber: 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900',
  red: 'text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900',
  grey: 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700',
};

export const SemanticLabel: React.FC<{
  tone: 'green' | 'amber' | 'red' | 'grey' | 'teal';
  children: React.ReactNode;
}> = ({ tone, children }) => (
  <span
    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[tone]}`}
  >
    {children}
  </span>
);

export function ratingTone(level: RatingLevel): { label: string; tone: 'green' | 'amber' | 'red' | 'grey' } {
  switch (level) {
    case 'excellent':
      return { label: 'Excellent', tone: 'green' };
    case 'good':
      return { label: 'Good', tone: 'green' };
    case 'moderate':
      return { label: 'Moderate', tone: 'amber' };
    case 'limited':
      return { label: 'Limited', tone: 'amber' };
    case 'poor':
      return { label: 'Poor', tone: 'red' };
    default:
      return { label: 'Unknown', tone: 'grey' };
  }
}

export function safetyTone(level: SafetyLevel): { label: string; tone: 'green' | 'amber' | 'red' | 'grey' } {
  switch (level) {
    case 'high':
      return { label: 'High safety', tone: 'green' };
    case 'moderate':
      return { label: 'Moderate safety', tone: 'amber' };
    case 'caution':
      return { label: 'Caution advised', tone: 'amber' };
    case 'high_risk':
      return { label: 'High risk', tone: 'red' };
    default:
      return { label: 'Unknown', tone: 'grey' };
  }
}

export function climateTone(status: ClimateStatus): { label: string; short: string; tone: 'green' | 'amber' | 'red' | 'grey' } {
  switch (status) {
    case 'recommended':
      return { label: 'Recommended', short: 'Rec', tone: 'green' };
    case 'good':
      return { label: 'Good', short: 'Good', tone: 'amber' };
    case 'less_favourable':
      return { label: 'Less favourable', short: 'Avoid', tone: 'red' };
    default:
      return { label: 'Unknown', short: 'Unk', tone: 'grey' };
  }
}

export function remoteWorkPermissionMeta(p: RemoteWorkPermission): {
  label: string;
  tone: 'green' | 'amber' | 'red' | 'grey';
} {
  switch (p) {
    case 'explicitly_permitted':
      return { label: 'Explicitly permitted', tone: 'green' };
    case 'dedicated_visa_required':
      return { label: 'Dedicated visa required', tone: 'amber' };
    case 'restricted':
      return { label: 'Restricted', tone: 'red' };
    case 'unclear':
      return { label: 'Unclear', tone: 'amber' };
    default:
      return { label: 'Not researched', tone: 'grey' };
  }
}

export const DestinationVisual: React.FC<{
  destination: Destination;
  className?: string;
}> = ({ destination, className = 'h-44' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (destination.imageUrl && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-slate-900 ${className}`}>
        <img
          src={destination.imageUrl}
          alt={`${destination.city}, ${destination.country}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0F1E36]/75 via-[#0F1E36]/20 to-transparent" />
        <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between text-white">
          <div>
            <p className="text-base font-bold leading-tight">{destination.city}</p>
            <p className="text-xs text-slate-200">{destination.country}</p>
          </div>
          <span className="font-mono text-[11px] text-slate-200">
            {destination.localCurrency}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden bg-gradient-to-br ${destination.accentGradient} p-4 text-white ${className}`}
    >
      <div className="flex items-center justify-between text-[11px] text-teal-200/90">
        <span>{destination.continent}</span>
        <span className="font-mono">{destination.localCurrency}</span>
      </div>
      <div>
        <p className="font-display text-lg font-bold tracking-tight text-white">{destination.city}</p>
        <p className="text-xs text-slate-300">{destination.country}</p>
      </div>
    </div>
  );
};
