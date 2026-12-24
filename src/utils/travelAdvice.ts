import { countryCode } from './countries';

const BASE = 'https://www.gov.uk/foreign-travel-advice';

/** Where gov.uk's address differs from the country's name. '' = no page of its own, so link to the full list. */
const SLUGS: Record<string, string> = {
  BA: 'bosnia-and-herzegovina',
  CD: 'democratic-republic-of-the-congo',
  CG: 'congo',
  CI: 'cote-d-ivoire',
  CZ: 'czech-republic',
  HK: 'hong-kong',
  MM: 'myanmar',
  MO: 'macao',
  PS: '',
  TR: 'turkey',
  US: 'usa',
};

/** The UK government's travel advice for a country, or null for the UK itself. */
export function travelAdviceUrl(country: string): string | null {
  const code = countryCode(country);
  if (code === 'GB') return null;
  const slug = !code
    ? ''
    : (SLUGS[code] ??
      country
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/&/g, 'and')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, ''));
  return slug ? `${BASE}/${slug}` : BASE;
}
