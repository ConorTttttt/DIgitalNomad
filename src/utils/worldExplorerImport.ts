import type { Contact, PackingList, VisitedPlace } from '../types/nomad';
import { countryId, countryNameFromCode } from './countries';

/** World Explorer's three-letter country codes, each written after its two-letter one. */
const CODES =
  'ADAND AEARE AFAFG AGATG AIAIA ALALB AMARM AOAGO AQATA ARARG ASASM ATAUT AUAUS AWABW AXALA AZAZE BABIH BBBRB BDBGD BEBEL BFBFA BGBGR BHBHR BIBDI BJBEN BLBLM BMBMU BNBRN BOBOL BQBES BRBRA BSBHS BTBTN BVBVT BWBWA BYBLR BZBLZ CACAN CCCCK CDCOD CFCAF CGCOG CHCHE CICIV CKCOK CLCHL CMCMR CNCHN COCOL CRCRI CUCUB CVCPV CWCUW CXCXR CYCYP CZCZE DEDEU DJDJI DKDNK DMDMA DODOM DZDZA ECECU EEEST EGEGY EHSAH ERERI ESESP ETETH FIFIN FJFJI FKFLK FMFSM FOFRO FRFRA GAGAB GBGBR GDGRD GEGEO GFGUF GGGGY GHGHA GIGIB GLGRL GMGMB GNGIN GPGLP GQGNQ GRGRC GSSGS GTGTM GUGUM GWGNB GYGUY HKHKG HMHMD HNHND HRHRV HTHTI HUHUN IDIDN IEIRL ILISR IMIMN ININD IOIOT IQIRQ IRIRN ISISL ITITA JEJEY JMJAM JOJOR JPJPN KEKEN KGKGZ KHKHM KIKIR KMCOM KNKNA KPPRK KRKOR KWKWT KYCYM KZKAZ LALAO LBLBN LCLCA LILIE LKLKA LRLBR LSLSO LTLTU LULUX LVLVA LYLBY MAMAR MCMCO MDMDA MEMNE MFMAF MGMDG MHMHL MKMKD MLMLI MMMMR MNMNG MOMAC MPMNP MQMTQ MRMRT MSMSR MTMLT MUMUS MVMDV MWMWI MXMEX MYMYS MZMOZ NANAM NCNCL NENER NFNFK NGNGA NINIC NLNLD NONOR NPNPL NRNRU NUNIU NZNZL OMOMN PAPAN PEPER PFPYF PGPNG PHPHL PKPAK PLPOL PMSPM PNPCN PRPRI PSPSX PTPRT PWPLW PYPRY QAQAT REREU ROROU RSSRB RURUS RWRWA SASAU SBSLB SCSYC SDSDN SESWE SGSGP SHSHN SISVN SJSJM SKSVK SLSLE SMSMR SNSEN SOSOM SRSUR SSSDS STSTP SVSLV SXSXM SYSYR SZSWZ TCTCA TDTCD TFATF TGTGO THTHA TJTJK TKTKL TLTLS TMTKM TNTUN TOTON TRTUR TTTTO TVTUV TWTWN TZTZA UAUKR UGUGA UMUMI USUSA UYURY UZUZB VAVAT VCVCT VEVEN VGVGB VIVIR VNVNM VUVUT WFWLF WSWSM XKKOS YEYEM YTMYT ZAZAF ZMZMB ZWZWE';
const ISO2_BY_CODE = new Map(CODES.split(' ').map((pair) => [pair.slice(2), pair.slice(0, 2)]));

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const text = (v: unknown, max = 200): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const countryName = (code: unknown, fallback?: unknown): string => {
  const iso2 = ISO2_BY_CODE.get(text(code));
  return iso2 ? countryNameFromCode(iso2) : text(fallback);
};

export interface WorldExplorerImport {
  visited: VisitedPlace[];
  /** Country names marked "want to go". */
  wanted: string[];
  contacts: Contact[];
  packingTemplates: PackingList[];
}

const visitKey = (v: Pick<VisitedPlace, 'country' | 'city'>) => `${countryId(v.country)}|${v.city.trim().toLowerCase()}`;
const contactKey = (c: Contact) => [c.name, c.metCountry, c.metCity].map((s) => s.trim().toLowerCase()).join('|');

/** Reads a World Explorer backup. Trips count as visits once they have started. */
export function parseWorldExplorerBackup(raw: string, today: string): WorldExplorerImport {
  const data: unknown = JSON.parse(raw);
  if (!isObj(data) || !Object.keys(data).some((k) => k.startsWith('we_'))) {
    throw new Error('This is not a World Explorer backup.');
  }
  const statuses = isObj(data.we_countries) ? data.we_countries : {};
  const visits = new Map<string, VisitedPlace>();
  const addVisit = (country: string, city: string, year?: number) => {
    if (!country) return;
    const key = visitKey({ country, city });
    const existing = visits.get(key);
    if (existing) existing.year ??= year;
    else visits.set(key, { id: `been-${crypto.randomUUID()}`, country, city, ...(year ? { year } : {}) });
  };

  for (const [code, status] of Object.entries(statuses)) {
    if (status === 'visited') addVisit(countryName(code), '');
  }
  for (const c of list(data.we_cities)) {
    if (c.status === 'visited') addVisit(countryName(c.countryCode, c.countryName), text(c.name));
  }
  for (const trip of list(data.we_trips)) {
    const start = text(trip.startDate) || text(trip.endDate);
    const status = text(trip.status);
    if (status ? status === 'planned' : !start || start > today) continue;
    for (const p of list(trip.places)) {
      if (statuses[text(p.countryCode)] === 'none') continue; // cleared by hand
      const date = text(p.date) || start;
      if (date > today) continue;
      addVisit(countryName(p.countryCode, p.countryName), p.type === 'city' ? text(p.label) : '', Number(date.slice(0, 4)) || undefined);
    }
  }

  const contacts = list(data.we_people).flatMap((p): Contact[] => {
    const name = text(p.name);
    if (!name) return [];
    return [
      {
        id: `contact-${crypto.randomUUID()}`,
        name,
        emoji: text(p.emoji, 16),
        nationality: text(p.nationality),
        metCountry: countryName(p.countryCode, p.countryName),
        metCity: text(p.city),
        livesInCountry: text(p.livesInCountry),
        livesInCity: text(p.livesInCity),
        notes: text(p.notes, 5000),
      },
    ];
  });

  const packingTemplates = list(data.we_packing_sublists).flatMap((l): PackingList[] => {
    const items = list(l.items).flatMap((i) => {
      const label = text(i.label);
      return label ? [{ id: `item-${crypto.randomUUID()}`, label, quantity: 1, packed: false }] : [];
    });
    return text(l.name) && items.length > 0
      ? [{ id: `packing-${crypto.randomUUID()}`, name: text(l.name), items }]
      : [];
  });

  return {
    visited: [...visits.values()],
    wanted: Object.entries(statuses).flatMap(([code, s]) => (s === 'want' && countryName(code) ? [countryName(code)] : [])),
    contacts,
    packingTemplates,
  };
}

/** Adds what is not already there, so importing the same file twice changes nothing. */
export function mergeWorldExplorerImport(
  existing: { visitedPlaces: VisitedPlace[]; contacts: Contact[]; packingTemplates: PackingList[] },
  incoming: WorldExplorerImport
) {
  const missing = <T,>(have: T[], next: T[], key: (x: T) => string) => {
    const seen = new Set(have.map(key));
    return next.filter((x) => !seen.has(key(x)) && seen.add(key(x)));
  };
  const templateKey = (l: PackingList) => l.name.trim().toLowerCase();
  return {
    visitedPlaces: missing(existing.visitedPlaces, incoming.visited, visitKey),
    contacts: missing(existing.contacts, incoming.contacts, contactKey),
    packingTemplates: missing(existing.packingTemplates, incoming.packingTemplates, templateKey),
  };
}
