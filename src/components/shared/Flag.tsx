import React from 'react';
import { Globe2 } from 'lucide-react';
import { countryCode } from '../../utils/countries';

// Images, because Windows does not draw emoji flags. They ship with the app, so they work offline.
const FLAG_URLS = import.meta.glob<string>('/node_modules/country-flag-icons/3x2/*.svg', {
  eager: true,
  query: '?no-inline',
  import: 'default',
});

/** A country's flag. Decorative: always show the country's name beside it. */
export const Flag: React.FC<{ country: string; className?: string }> = ({ country, className = 'h-4 w-6' }) => {
  const url = FLAG_URLS[`/node_modules/country-flag-icons/3x2/${countryCode(country)}.svg`];
  return url ? (
    <img src={url} alt="" className={`${className} shrink-0 rounded-[3px] object-cover ring-1 ring-black/10 dark:ring-white/15`} />
  ) : (
    <Globe2 aria-hidden className="h-4 w-4 shrink-0 text-[#57534E] dark:text-[#A8A29E]" strokeWidth={1.5} />
  );
};
