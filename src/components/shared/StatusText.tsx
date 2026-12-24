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
  {
    label: string;
    color: string;
    hex: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    group: 'accommodation' | 'work' | 'fitness' | 'essentials' | 'lifestyle';
  }
> = {
  apartment: { label: 'Apartment', color: 'text-[#2F5D50] dark:text-[#52947E]', hex: '#2F5D50', icon: Home, group: 'accommodation' },
  hotel: { label: 'Hotel', color: 'text-[#2F5D50] dark:text-[#52947E]', hex: '#3B6E5F', icon: Building2, group: 'accommodation' },
  hostel: { label: 'Hostel', color: 'text-[#2F5D50] dark:text-[#52947E]', hex: '#487E6E', icon: Bed, group: 'accommodation' },
  coliving: { label: 'Coliving', color: 'text-[#2F5D50] dark:text-[#52947E]', hex: '#2F5D50', icon: Users, group: 'accommodation' },
  coworking: { label: 'Coworking space', color: 'text-[#1C1917] dark:text-[#F5F2EB]', hex: '#57534E', icon: Briefcase, group: 'work' },
  gym: { label: 'Gym', color: 'text-[#B45309] dark:text-[#F59E0B]', hex: '#B45309', icon: Dumbbell, group: 'fitness' },
  swimming_pool: { label: 'Swimming pool', color: 'text-[#2F5D50] dark:text-[#52947E]', hex: '#2F5D50', icon: Waves, group: 'fitness' },
  yoga_studio: { label: 'Yoga studio', color: 'text-[#2F5D50] dark:text-[#52947E]', hex: '#52947E', icon: Sparkles, group: 'fitness' },
  cafe: { label: 'Café', color: 'text-[#B45309] dark:text-[#F59E0B]', hex: '#B45309', icon: Coffee, group: 'lifestyle' },
  restaurant: { label: 'Restaurant', color: 'text-[#C2410C] dark:text-[#EA580C]', hex: '#C2410C', icon: Utensils, group: 'lifestyle' },
  supermarket: { label: 'Supermarket', color: 'text-[#2F5D50] dark:text-[#52947E]', hex: '#3F6B54', icon: ShoppingCart, group: 'essentials' },
  pharmacy: { label: 'Pharmacy', color: 'text-[#B91C1C] dark:text-[#EF4444]', hex: '#B91C1C', icon: Pill, group: 'essentials' },
  hospital: { label: 'Hospital', color: 'text-[#B91C1C] dark:text-[#EF4444]', hex: '#B91C1C', icon: Hospital, group: 'essentials' },
  laundry: { label: 'Laundry', color: 'text-[#57534E] dark:text-[#A8A29E]', hex: '#57534E', icon: Shirt, group: 'essentials' },
  scooter_rental: { label: 'Scooter rental', color: 'text-[#57534E] dark:text-[#A8A29E]', hex: '#57534E', icon: Bike, group: 'essentials' },
  bicycle_rental: { label: 'Bicycle rental', color: 'text-[#57534E] dark:text-[#A8A29E]', hex: '#57534E', icon: Bike, group: 'essentials' },
  transport_station: { label: 'Transport station', color: 'text-[#1C1917] dark:text-[#F5F2EB]', hex: '#57534E', icon: Train, group: 'essentials' },
  beach: { label: 'Beach', color: 'text-[#2F5D50] dark:text-[#52947E]', hex: '#2F5D50', icon: Umbrella, group: 'lifestyle' },
  hiking_trail: { label: 'Hiking trail', color: 'text-[#2F5D50] dark:text-[#52947E]', hex: '#2F5D50', icon: Mountain, group: 'lifestyle' },
  tourist_attraction: { label: 'Attraction', color: 'text-[#B45309] dark:text-[#F59E0B]', hex: '#B45309', icon: Landmark, group: 'lifestyle' },
  bar: { label: 'Bar', color: 'text-[#C2410C] dark:text-[#EA580C]', hex: '#C2410C', icon: Wine, group: 'lifestyle' },
  social_venue: { label: 'Social venue', color: 'text-[#2F5D50] dark:text-[#52947E]', hex: '#2F5D50', icon: Users, group: 'lifestyle' },
  activity: { label: 'Activity', color: 'text-[#2F5D50] dark:text-[#52947E]', hex: '#2F5D50', icon: Compass, group: 'lifestyle' },
  custom: { label: 'Custom', color: 'text-[#57534E] dark:text-[#A8A29E]', hex: '#57534E', icon: MapPin, group: 'lifestyle' },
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
  green:
    'text-[#2F5D50] dark:text-[#52947E] bg-[#2F5D50]/12 dark:bg-[#52947E]/15 border-[#2F5D50]/25 dark:border-[#52947E]/35',
  teal:
    'text-[#2F5D50] dark:text-[#52947E] bg-[#2F5D50]/12 dark:bg-[#52947E]/15 border-[#2F5D50]/25 dark:border-[#52947E]/35',
  amber:
    'text-[#B45309] dark:text-[#F59E0B] bg-[#B45309]/10 dark:bg-[#F59E0B]/15 border-[#B45309]/25 dark:border-[#F59E0B]/35',
  red:
    'text-[#B91C1C] dark:text-[#EF4444] bg-[#B91C1C]/10 dark:bg-[#EF4444]/15 border-[#B91C1C]/25 dark:border-[#EF4444]/35',
  grey:
    'text-[#57534E] dark:text-[#A8A29E] bg-[#EFECE6] dark:bg-[#2A2723] border-[#E2DDD5] dark:border-[#332F2A]',
};

export const SemanticLabel: React.FC<{
  tone: 'green' | 'amber' | 'red' | 'grey' | 'teal';
  children: React.ReactNode;
}> = ({ tone, children }) => (
  <span
    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[tone]}`}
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
  matchScore?: number | null;
  cappedByRisk?: boolean;
  topLeftBadge?: React.ReactNode;
  tags?: string[];
  subtitle?: string;
}> = ({
  destination,
  className = 'h-48',
  matchScore = null,
  cappedByRisk = false,
  topLeftBadge,
  tags = [],
  subtitle,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const matchPill =
    matchScore !== null && matchScore !== undefined ? (
      <span
        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold backdrop-blur-md shadow-sm ${
          cappedByRisk
            ? 'border-[#F59E0B]/50 bg-[#161513]/65 text-[#FDE68A]'
            : 'border-white/25 bg-[#161513]/50 text-[#F5F2EB]'
        }`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            cappedByRisk ? 'bg-[#F59E0B]' : 'bg-[#52947E]'
          }`}
        />
        {matchScore}% match
      </span>
    ) : null;

  const overlayContent = (
    <>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#161513]/90 via-[#161513]/40 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#161513]/45 to-transparent" />

      <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">{topLeftBadge}</div>
        {matchPill}
      </div>

      <div className="absolute bottom-3.5 left-4 right-4 space-y-2 text-[#F5F2EB]">
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="font-display text-lg font-bold leading-tight tracking-tight text-white drop-shadow-xs">
              {destination.city}
            </p>
            <p className="text-xs text-[#F5F2EB]/85">
              {subtitle || `${destination.country} · ${destination.continent}`}
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-white/20 bg-[#161513]/45 px-2 py-0.5 font-mono text-[11px] font-medium text-[#F5F2EB] backdrop-blur-md">
            {destination.localCurrency}
          </span>
        </div>

        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-white/20 bg-white/12 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-md"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </>
  );

  if (destination.imageUrl && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-[#201E1B] ${className}`}>
        <img
          src={destination.imageUrl}
          alt={`${destination.city}, ${destination.country}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
        {overlayContent}
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-[#2F5D50] via-[#201E1B] to-[#161513] ${className}`}
    >
      {overlayContent}
    </div>
  );
};
