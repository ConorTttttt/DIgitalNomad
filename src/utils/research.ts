import type { ResearchItem } from '../types/nomad';
import { isSafeHttpUrl } from './linkParser';

/** Splits pasted text into a link and a title. The page itself is never fetched. */
export function parseResearchText(raw: string): { title: string; url: string } {
  const match = raw.match(/https?:\/\/[^\s"'<>]+/i)?.[0].replace(/[).,;!?]+$/, '') ?? '';
  const url = isSafeHttpUrl(match) ? new URL(match).href : '';
  let text = raw.replace(match, '').replace(/\s+/g, ' ').trim();
  if (match) text = text.replace(/[\s:.,–-]+$/, ''); // left over from "Title: https://…"
  return { title: (text || (url && titleFromUrl(url))).slice(0, 300), url };
}

/** The most readable part of the address, e.g. "living in tbilisi (example.com)". */
function titleFromUrl(url: string): string {
  const { hostname, pathname } = new URL(url);
  const host = hostname.replace(/^www\./, '');
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // Keep the encoded form
  }
  const words = path
    .split('/')
    .map((part) => part.replace(/\.\w{2,5}$/, '').replace(/[-_+]+/g, ' ').trim())
    .filter((part) => part.includes(' '))
    .at(-1);
  return words ? `${words} (${host})` : host;
}

export function newResearchItem(fields: Partial<ResearchItem> & { title: string }): ResearchItem {
  return {
    url: '',
    notes: '',
    country: '',
    destinationId: '',
    ...fields,
    id: `research-${crypto.randomUUID()}`,
    addedAt: new Date().toISOString(),
  };
}
