import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FolderPlus,
  Link2,
  MapPin,
  Share2,
  Upload,
} from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { PlaceCategory, PlaceCoordinatesOrigin, SavedPlace } from '../../types/nomad';
import {
  attachProviderLinkToPlace,
  exportPlacesToGeoJSON,
  findPotentialDuplicates,
  hasValidCoordinates,
} from '../../utils/linkParser';
import {
  buildGoogleMapsShortlistExport,
  canPlotPlaceOnOpenStreetMap,
  exportPlacesToEnhancedCSV,
  exportPlacesToEnhancedKML,
  isValidGooglePlaceId,
  MAX_GOOGLE_MAPS_SHORTLIST_PLACE_IDS,
  parseEnhancedKMLString,
  parseGoogleTakeoutCsv,
  parseGoogleTakeoutSavedJson,
  parseGoogleTakeoutZip,
  type ImportItemAction,
  type TakeoutImportItem,
} from '../../utils/googleMapsIntegration';
import { buildGoogleMapsPlaceUrl } from '../../services/accommodationProviders';
import type { GooglePlaceResult } from '../../services/googlePlacesClient';
import { GooglePlacesSearchPanel } from '../shared/GooglePlacesSearchPanel';
import { PLACE_CATEGORY_META, SemanticLabel } from '../shared/StatusText';

interface GoogleMapsHubPanelProps {
  filteredPlaces: SavedPlace[];
  onOpenQuickSave: () => void;
}

const CREATE_COLLECTION_PREFIX = '__create__:';

export const GoogleMapsHubPanel: React.FC<GoogleMapsHubPanelProps> = ({
  filteredPlaces,
  onOpenQuickSave,
}) => {
  const { state, allDestinations, upsertSavedPlace, upsertCollection } = useNomad();

  // Unified preview state for Google Takeout & Google My Maps imports
  const [importItems, setImportItems] = useState<TakeoutImportItem[]>([]);
  const [importSummaryHeader, setImportSummaryHeader] = useState('');
  const [collectionMapping, setCollectionMapping] = useState<Record<string, string>>({});
  const [fallbackCollectionId, setFallbackCollectionId] = useState<string>(
    state.collections[0]?.id || ''
  );
  const [importError, setImportError] = useState('');
  const [importSuccess, setImportSuccess] = useState('');

  // Places Search save feedback
  const [placesCollectionId, setPlacesCollectionId] = useState<string>(
    state.collections[0]?.id || ''
  );
  const [placesNotice, setPlacesNotice] = useState('');

  // Shortlist Export state (up to 20 valid Place IDs)
  const [shortlistScope, setShortlistScope] = useState<'shortlisted' | 'verified' | 'filtered'>(
    'verified'
  );
  const [selectedShortlistIds, setSelectedShortlistIds] = useState<Record<string, boolean>>({});
  const [copyNotice, setCopyNotice] = useState('');
  const [exportNotice, setExportNotice] = useState('');

  const getItemCollectionNames = (item: TakeoutImportItem): string[] => {
    const names = item.suggestedCollectionNames?.length
      ? item.suggestedCollectionNames
      : item.suggestedCollectionName
        ? [item.suggestedCollectionName]
        : [];
    return Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
  };

  const initCollectionMapping = (items: TakeoutImportItem[]) => {
    const detected = Array.from(new Set(items.flatMap((i) => getItemCollectionNames(i))));
    const nextMap: Record<string, string> = {};
    for (const listName of detected) {
      const existingMatch = state.collections.find(
        (c) => c.name.trim().toLowerCase() === listName.trim().toLowerCase()
      );
      nextMap[listName] = existingMatch
        ? existingMatch.id
        : `${CREATE_COLLECTION_PREFIX}${listName}`;
    }
    setCollectionMapping(nextMap);
  };

  const handleTakeoutUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    setImportSuccess('');

    try {
      const lower = file.name.toLowerCase();
      let items: TakeoutImportItem[] = [];
      let summary = '';

      if (lower.endsWith('.zip')) {
        const result = await parseGoogleTakeoutZip(file, state.savedPlaces);
        items = result.items;
        summary = `Google Takeout archive (${result.processedFiles.length} list file${
          result.processedFiles.length === 1 ? '' : 's'
        } parsed)`;
      } else if (lower.endsWith('.json') || lower.endsWith('.geojson')) {
        const text = await file.text();
        items = parseGoogleTakeoutSavedJson(text, state.savedPlaces, file.name.replace(/\.(geo)?json$/i, ''));
        summary = `Google Takeout / GeoJSON (${file.name})`;
      } else if (lower.endsWith('.csv')) {
        const text = await file.text();
        items = parseGoogleTakeoutCsv(text, state.savedPlaces, file.name);
        summary = `Google Takeout Saved List CSV (${file.name})`;
      } else {
        throw new Error('Upload a Google Takeout .zip archive, Saved Places.json, or saved-list .csv file.');
      }

      if (items.length === 0) {
        setImportError(
          'No saved places were found in this file. Check that your Google Takeout export includes Saved/*.csv or Maps (your places)/Saved Places.json.'
        );
        setImportItems([]);
      } else {
        setImportItems(items);
        setImportSummaryHeader(summary);
        initCollectionMapping(items);
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to parse Google Takeout file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleMyMapsUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    setImportSuccess('');

    try {
      const lower = file.name.toLowerCase();
      let items: TakeoutImportItem[] = [];
      let summary = '';

      if (lower.endsWith('.kmz')) {
        const zip = await JSZip.loadAsync(file);
        const kmlEntry = Object.values(zip.files).find(
          (f) => !f.dir && f.name.toLowerCase().endsWith('.kml')
        );
        if (!kmlEntry) throw new Error('No .kml file found inside this .kmz archive.');
        const xml = await kmlEntry.async('string');
        items = parseEnhancedKMLString(xml, state.savedPlaces, file.name.replace(/\.kmz$/i, ''));
        summary = `Google My Maps KMZ (${file.name})`;
      } else if (lower.endsWith('.kml')) {
        const xml = await file.text();
        items = parseEnhancedKMLString(xml, state.savedPlaces, file.name.replace(/\.kml$/i, ''));
        summary = `Google My Maps KML (${file.name})`;
      } else if (lower.endsWith('.csv')) {
        const text = await file.text();
        items = parseGoogleTakeoutCsv(text, state.savedPlaces, file.name);
        summary = `Google My Maps CSV (${file.name})`;
      } else if (lower.endsWith('.geojson') || lower.endsWith('.json')) {
        const text = await file.text();
        items = parseGoogleTakeoutSavedJson(text, state.savedPlaces, file.name.replace(/\.(geo)?json$/i, ''));
        summary = `GeoJSON (${file.name})`;
      } else {
        throw new Error('Supported My Maps formats: .kml, .kmz, .csv, .geojson');
      }

      if (items.length === 0) {
        setImportError('No markers or places found in this Google My Maps file.');
        setImportItems([]);
      } else {
        setImportItems(items);
        setImportSummaryHeader(summary);
        initCollectionMapping(items);
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to parse My Maps file.');
    } finally {
      e.target.value = '';
    }
  };

  const detectedSourceLists = useMemo(
    () => Array.from(new Set(importItems.flatMap((item) => getItemCollectionNames(item)))),
    [importItems]
  );

  const handleConfirmImport = () => {
    const now = new Date().toISOString();
    const resolvedCollectionIds = new Map<string, string>();
    let createdCollectionsCount = 0;

    // 1. Resolve or create mapped collections first so every imported place preserves all list memberships
    for (const listName of detectedSourceLists) {
      const mappingVal = collectionMapping[listName];
      if (!mappingVal) continue;
      if (mappingVal.startsWith(CREATE_COLLECTION_PREFIX)) {
        const newName = mappingVal.slice(CREATE_COLLECTION_PREFIX.length).trim() || listName;
        const existingCol = state.collections.find(
          (c) => c.name.trim().toLowerCase() === newName.toLowerCase()
        );
        if (existingCol) {
          resolvedCollectionIds.set(listName, existingCol.id);
        } else {
          const newColId = `col-imp-${Date.now()}-${createdCollectionsCount++}`;
          upsertCollection({
            id: newColId,
            name: newName,
            description: `Imported from ${importSummaryHeader || 'Google Maps'}`,
            createdAt: now,
            updatedAt: now,
          });
          resolvedCollectionIds.set(listName, newColId);
        }
      } else {
        resolvedCollectionIds.set(listName, mappingVal);
      }
    }

    let importedCount = 0;
    let attachedCount = 0;
    let skippedCount = 0;

    for (const item of importItems) {
      if (item.action === 'skip') {
        skippedCount++;
        continue;
      }

      const mappedColIds = Array.from(
        new Set(
          getItemCollectionNames(item)
            .map((name) => resolvedCollectionIds.get(name))
            .filter((id): id is string => Boolean(id))
        )
      );
      const targetColIds =
        mappedColIds.length > 0
          ? mappedColIds
          : fallbackCollectionId
            ? [fallbackCollectionId]
            : [];

      const validItemPlaceId = isValidGooglePlaceId(item.googlePlaceId)
        ? item.googlePlaceId!.trim()
        : undefined;

      if (item.action === 'attach_link' && item.duplicatePlaceId) {
        const existingPlace = state.savedPlaces.find((p) => p.id === item.duplicatePlaceId);
        if (existingPlace) {
          let updatedPlace = existingPlace;
          let changed = false;

          if (item.originalUrl) {
            const { updated, added } = attachProviderLinkToPlace(
              updatedPlace,
              {
                provider: item.platform,
                url: item.originalUrl,
                externalId: validItemPlaceId,
                note: item.notes || undefined,
              },
              now
            );
            if (added) {
              updatedPlace = updated;
              changed = true;
            }
          }

          const missingCols = targetColIds.filter(
            (cid) => !updatedPlace.collectionIds.includes(cid)
          );
          if (missingCols.length > 0) {
            updatedPlace = {
              ...updatedPlace,
              collectionIds: [...updatedPlace.collectionIds, ...missingCols],
              updatedAt: now,
            };
            changed = true;
          }

          if (!updatedPlace.googlePlaceId && validItemPlaceId) {
            updatedPlace = {
              ...updatedPlace,
              googlePlaceId: validItemPlaceId,
              googleReference: {
                placeId: validItemPlaceId,
                googleMapsUri: item.originalUrl,
                verifiedVia: item.sourceLabel.toLowerCase().includes('my maps')
                  ? 'mymaps_import'
                  : 'takeout_import',
                linkedAt: now,
              },
              updatedAt: now,
            };
            changed = true;
          }

          if (changed) {
            upsertSavedPlace(updatedPlace);
            attachedCount++;
          } else {
            skippedCount++;
          }
          continue;
        }
      }

      const matchedDest = allDestinations.find(
        (d) => d.city.toLowerCase() === item.city.toLowerCase()
      );

      const isMyMapsSource =
        item.sourceLabel.toLowerCase().includes('my maps') ||
        item.sourceLabel.toLowerCase().includes('kml') ||
        importSummaryHeader.toLowerCase().includes('my maps');
      const coordinatesOrigin: PlaceCoordinatesOrigin | undefined = hasValidCoordinates(item)
        ? isMyMapsSource
          ? 'mymaps_import'
          : 'takeout_import'
        : undefined;

      const newPlace: SavedPlace = {
        id: `place-gm-${Date.now()}-${importedCount}`,
        name: item.name,
        category: item.category,
        country: item.country || matchedDest?.country || 'Unknown',
        city: item.city || 'Unknown',
        destinationId: matchedDest?.id,
        neighbourhood: item.neighbourhood,
        address: item.address,
        lat: item.lat,
        lng: item.lng,
        coordinatesOrigin,
        googlePlaceId: validItemPlaceId,
        googleReference: validItemPlaceId
          ? {
              placeId: validItemPlaceId,
              googleMapsUri: item.originalUrl,
              verifiedVia: isMyMapsSource ? 'mymaps_import' : 'takeout_import',
              linkedAt: now,
            }
          : undefined,
        website: item.originalUrl,
        providerLinks: item.originalUrl
          ? [
              {
                id: `link-gm-${Date.now()}-${importedCount}`,
                provider: item.platform,
                url: item.originalUrl,
                externalId: validItemPlaceId,
                notes: item.notes || undefined,
              },
            ]
          : [],
        photoUrls: [],
        notes: item.notes,
        priceCurrency: state.preferences.preferredCurrency,
        pricingFrequency: 'unknown',
        datePrices: [],
        tags: item.tags,
        source: item.sourceLabel,
        lastVerifiedDate: now.slice(0, 10),
        priority: 'medium',
        status: 'interested',
        collectionIds: targetColIds,
        tripIds: [],
        createdAt: now,
        updatedAt: now,
      };

      upsertSavedPlace(newPlace);
      importedCount++;
    }

    const parts = [
      `Imported ${importedCount} new place${importedCount === 1 ? '' : 's'}`,
      attachedCount > 0 ? `updated ${attachedCount} existing duplicate${attachedCount === 1 ? '' : 's'}` : null,
      createdCollectionsCount > 0
        ? `created ${createdCollectionsCount} collection${createdCollectionsCount === 1 ? '' : 's'}`
        : null,
      skippedCount > 0 ? `skipped ${skippedCount}` : null,
    ].filter(Boolean);

    setImportSuccess(`${parts.join(' · ')}.`);
    setImportItems([]);
    setImportSummaryHeader('');
  };

  const handleSaveFromPlacesSearch = (place: GooglePlaceResult) => {
    const now = new Date().toISOString();
    const googleMapsUrl =
      place.googleMapsUri ||
      buildGoogleMapsPlaceUrl({
        name: place.name,
        city: place.city,
        country: place.country,
        googlePlaceId: place.placeId,
      });

    // Duplicate check by durable Place ID or name/city/URL without overwriting user-owned data
    const existingByPlaceId = state.savedPlaces.find(
      (p) => p.googlePlaceId && p.googlePlaceId === place.placeId
    );
    const potentialDup =
      existingByPlaceId ||
      findPotentialDuplicates(
        {
          name: place.name,
          city: place.city,
          url: googleMapsUrl,
        },
        state.savedPlaces
      )[0];

    if (potentialDup) {
      const { updated } = attachProviderLinkToPlace(
        potentialDup,
        {
          provider: 'Google Maps',
          url: googleMapsUrl,
          externalId: place.placeId,
        },
        now
      );
      upsertSavedPlace({
        ...updated,
        googlePlaceId: place.placeId,
        googleReference: {
          placeId: place.placeId,
          googleMapsUri: googleMapsUrl,
          verifiedVia: 'places_api_new',
          linkedAt: now,
        },
        updatedAt: now,
      });
      setPlacesNotice(
        `Linked verified Google Place ID (${place.placeId}) to existing "${potentialDup.name}" without overwriting your personal notes, address, or OpenStreetMap pin.`
      );
      return;
    }

    const matchedDest = place.city
      ? allDestinations.find((d) => d.city.toLowerCase() === place.city!.toLowerCase())
      : undefined;

    upsertSavedPlace({
      id: `place-gp-${Date.now()}`,
      name: place.name,
      category: place.suggestedCategory,
      country: place.country || matchedDest?.country || 'Unknown',
      city: place.city || 'Unknown',
      destinationId: matchedDest?.id,
      neighbourhood: place.neighbourhood,
      // Compliance: do not permanently cache Google Places formattedAddress or coordinates on OpenStreetMap
      address: undefined,
      lat: undefined,
      lng: undefined,
      coordinatesOrigin: undefined,
      googlePlaceId: place.placeId,
      googleReference: {
        placeId: place.placeId,
        googleMapsUri: googleMapsUrl,
        verifiedVia: 'places_api_new',
        linkedAt: now,
      },
      website: googleMapsUrl,
      providerLinks: [
        {
          id: `link-gp-${Date.now()}`,
          provider: 'Google Maps',
          url: googleMapsUrl,
          externalId: place.placeId,
        },
      ],
      photoUrls: [],
      notes: '',
      priceCurrency: state.preferences.preferredCurrency,
      pricingFrequency: 'unknown',
      datePrices: [],
      tags: ['google-places-verified'],
      source: 'Google Places Reference',
      lastVerifiedDate: now.slice(0, 10),
      priority: 'medium',
      status: 'shortlisted',
      collectionIds: placesCollectionId ? [placesCollectionId] : [],
      tripIds: [],
      createdAt: now,
      updatedAt: now,
    });
    setPlacesNotice(
      `Saved "${place.name}" with durable Google Place ID (${place.placeId}). Open in Google Maps anytime, or drop a manual OpenStreetMap pin via Edit Place.`
    );
  };

  // Candidate pool for 20-Place-ID Shortlist Export
  const shortlistCandidates = useMemo(() => {
    if (shortlistScope === 'shortlisted') {
      return state.savedPlaces.filter(
        (p) => p.status === 'shortlisted' || p.status === 'favourite'
      );
    }
    if (shortlistScope === 'filtered') {
      return filteredPlaces;
    }
    return state.savedPlaces.filter((p) => isValidGooglePlaceId(p.googlePlaceId));
  }, [shortlistScope, state.savedPlaces, filteredPlaces]);

  const activeShortlistInput = useMemo(() => {
    const hasManualSelection = Object.values(selectedShortlistIds).some(Boolean);
    if (!hasManualSelection) return shortlistCandidates;
    return shortlistCandidates.filter((p) => selectedShortlistIds[p.id]);
  }, [shortlistCandidates, selectedShortlistIds]);

  const shortlistResult = useMemo(
    () => buildGoogleMapsShortlistExport(activeShortlistInput),
    [activeShortlistInput]
  );

  const triggerDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyShortlist = async () => {
    if (shortlistResult.includedPlaces.length === 0) return;
    try {
      await navigator.clipboard.writeText(shortlistResult.markdownSummary);
      setCopyNotice(
        `Copied ${shortlistResult.includedPlaces.length} verified Google Maps shortlist link(s).`
      );
      window.setTimeout(() => setCopyNotice(''), 3500);
    } catch {
      setCopyNotice('Clipboard access unavailable — use the CSV download instead.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Row 1: Google Takeout Importer + Google Places Search */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 1. Dedicated Google Takeout Saved-List Importer */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#111B2E]">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileArchive className="h-4 w-4 shrink-0 text-teal-600" />
                Google Takeout Saved-List Importer
              </h2>
              <SemanticLabel tone="teal">Local-only parsing</SemanticLabel>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Import your official Google Takeout <strong>.zip</strong> export,{' '}
              <strong>Saved Places.json</strong>, or saved-list <strong>.csv</strong> files (such as{' '}
              <em>Favourite places.csv</em> or <em>Want to go.csv</em>). Preserves original Google Maps
              links, personal notes, and list names as collections without inventing missing coordinates
              or Place IDs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-teal-600/60 bg-teal-50/50 px-4 py-2.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 dark:bg-teal-950/20 dark:text-teal-300">
              <Upload className="h-4 w-4" />
              Upload Takeout (.zip, .json, .csv)
              <input
                type="file"
                accept=".zip,.json,.geojson,.csv"
                onChange={handleTakeoutUpload}
                className="sr-only"
                aria-label="Upload Google Takeout saved list file"
              />
            </label>

            <select
              aria-label="Fallback collection for imported places"
              value={fallbackCollectionId}
              onChange={(e) => setFallbackCollectionId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="">Fallback: No collection</option>
              {state.collections.map((c) => (
                <option key={c.id} value={c.id}>
                  Fallback: {c.name}
                </option>
              ))}
            </select>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            How to export: visit <strong>takeout.google.com</strong> → select <strong>Saved</strong> and{' '}
            <strong>Maps (your places)</strong> → download and upload the archive or individual files here.
          </p>
        </section>

        {/* 2. Google Places Search & Autocomplete */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5 dark:border-slate-800 dark:bg-[#111B2E]">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-teal-600" />
                Google Places Search &amp; Autocomplete
              </h2>
              <select
                aria-label="Collection for places saved from Google Places Search"
                value={placesCollectionId}
                onChange={(e) => setPlacesCollectionId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">Save to: No collection</option>
                {state.collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    Save to: {c.name}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Search live places to store durable Google Place IDs and official Google Maps links
              locally without caching Google Places address or coordinate data on OpenStreetMap.
            </p>
          </div>

          <GooglePlacesSearchPanel
            onSelectPlace={handleSaveFromPlacesSearch}
            actionLabel="Save place"
            onManualFallback={onOpenQuickSave}
          />

          {placesNotice && (
            <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs font-medium text-teal-800 dark:bg-teal-950/40 dark:text-teal-300">
              {placesNotice}
            </p>
          )}
        </section>
      </div>

      {/* Shared Import Feedback & Rich Preview Table (Takeout or My Maps) */}
      {importError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {importError}
        </div>
      )}
      {importSuccess && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-teal-800 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-300">
          {importSuccess}
        </div>
      )}

      {importItems.length > 0 && (
        <section className="rounded-2xl border border-teal-300/70 bg-white p-5 space-y-4 shadow-xs dark:border-teal-800 dark:bg-[#111B2E]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Import Preview — {importSummaryHeader}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {importItems.length} place{importItems.length === 1 ? '' : 's'} detected ·{' '}
                {importItems.filter((i) => i.isDuplicate).length} potential duplicate
                {importItems.filter((i) => i.isDuplicate).length === 1 ? '' : 's'} ·{' '}
                {importItems.filter((i) => !hasValidCoordinates(i)).length} unpinned (coordinates not
                invented)
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setImportItems([])}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Discard preview
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
              >
                <Check className="h-3.5 w-3.5" />
                Confirm &amp; Import Selected
              </button>
            </div>
          </div>

          {/* Collection Mapping for Detected Lists / Folders */}
          {detectedSourceLists.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-slate-900/50">
              <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <FolderPlus className="h-3.5 w-3.5 text-teal-600" />
                Collection mapping (preserve list &amp; folder membership)
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {detectedSourceLists.map((listName) => (
                  <label
                    key={listName}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {listName}
                    </span>
                    <select
                      aria-label={`Map imported list ${listName} to collection`}
                      value={collectionMapping[listName] || ''}
                      onChange={(e) =>
                        setCollectionMapping((prev) => ({
                          ...prev,
                          [listName]: e.target.value,
                        }))
                      }
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value={`${CREATE_COLLECTION_PREFIX}${listName}`}>
                        + Create collection &ldquo;{listName}&rdquo;
                      </option>
                      <option value="">No collection</option>
                      {state.collections.map((c) => (
                        <option key={c.id} value={c.id}>
                          Existing: {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Row-by-row preview with category suggestion, duplicate action, notes & link check */}
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {importItems.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-wrap items-start justify-between gap-3 p-3 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-900 dark:text-white">{item.name}</span>
                    {!hasValidCoordinates(item) && <SemanticLabel tone="grey">Unpinned</SemanticLabel>}
                    {item.googlePlaceId && <SemanticLabel tone="green">Place ID</SemanticLabel>}
                    {item.isDuplicate && (
                      <SemanticLabel tone="amber">
                        Duplicate of {item.duplicatePlaceName}
                      </SemanticLabel>
                    )}
                    {item.duplicateWithinBatch && (
                      <SemanticLabel tone="amber">
                        Duplicate in archive — merged
                      </SemanticLabel>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.city}, {item.country}
                    {getItemCollectionNames(item).length > 0
                      ? ` · Lists: ${getItemCollectionNames(item).join(', ')}`
                      : ''}
                    {item.lat !== undefined && item.lng !== undefined
                      ? ` · ${item.lat.toFixed(4)}, ${item.lng.toFixed(4)}`
                      : ''}
                  </p>
                  {item.notes && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                      Note: {item.notes}
                    </p>
                  )}
                  {item.originalUrl && (
                    <a
                      href={item.originalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-teal-700 hover:underline dark:text-teal-400 truncate max-w-full"
                    >
                      <Link2 className="h-3 w-3 shrink-0" />
                      <span className="truncate">{item.originalUrl}</span>
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    aria-label={`Category for ${item.name}`}
                    value={item.category}
                    onChange={(e) =>
                      setImportItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, category: e.target.value as PlaceCategory } : row
                        )
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    {Object.entries(PLACE_CATEGORY_META).map(([k, meta]) => (
                      <option key={k} value={k}>
                        {meta.label}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={`Import action for ${item.name}`}
                    value={item.action}
                    onChange={(e) =>
                      setImportItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, action: e.target.value as ImportItemAction } : row
                        )
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="import">Import as new</option>
                    {item.isDuplicate && item.duplicatePlaceId && (
                      <option value="attach_link">Merge link/list into existing</option>
                    )}
                    <option value="skip">Skip</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Row 2: Google Maps Shortlist Export (up to 20 valid Place IDs) + Improved Google My Maps KML/KMZ/CSV */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 3. Google Maps Shortlist Export (up to 20 valid Place IDs) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#111B2E]">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-teal-600" />
                Google Maps Shortlist Export (Up to {MAX_GOOGLE_MAPS_SHORTLIST_PLACE_IDS} Place IDs)
              </h2>
              <SemanticLabel tone={shortlistResult.includedPlaces.length > 0 ? 'green' : 'grey'}>
                {shortlistResult.includedPlaces.length} / {MAX_GOOGLE_MAPS_SHORTLIST_PLACE_IDS} valid
              </SemanticLabel>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Export up to <strong>{MAX_GOOGLE_MAPS_SHORTLIST_PLACE_IDS}</strong> places that have
              verified Google Place IDs as official Google Maps links, multi-stop routes, or a Place-ID
              shortlist CSV. Places without a verified Place ID are never guessed.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['verified', 'All verified Place IDs'],
                ['shortlisted', 'Shortlisted & Favourites'],
                ['filtered', `Filtered (${filteredPlaces.length})`],
              ] as const
            ).map(([scope, label]) => (
              <button
                key={scope}
                type="button"
                onClick={() => {
                  setShortlistScope(scope);
                  setSelectedShortlistIds({});
                }}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                  shortlistScope === scope
                    ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {shortlistCandidates.length > 0 && (
            <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {shortlistCandidates.map((p) => {
                const validId = isValidGooglePlaceId(p.googlePlaceId);
                const checked = Boolean(selectedShortlistIds[p.id]);
                return (
                  <label
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900/50"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!validId}
                        onChange={(e) =>
                          setSelectedShortlistIds((prev) => ({
                            ...prev,
                            [p.id]: e.target.checked,
                          }))
                        }
                        className="accent-teal-600"
                      />
                      <span className="truncate font-medium text-slate-900 dark:text-white">
                        {p.name}
                      </span>
                      <span className="text-[11px] text-slate-400 truncate">({p.city})</span>
                    </span>
                    {validId ? (
                      <span className="font-mono text-[10px] text-teal-700 dark:text-teal-400 shrink-0">
                        Verified ID
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400 shrink-0">No Place ID</span>
                    )}
                  </label>
                );
              })}
            </div>
          )}

          {shortlistResult.includedPlaces.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
              No places in this selection currently have a verified Google Place ID. Use{' '}
              <strong>Google Places Search</strong> above (or import files containing Place IDs) to build
              a verified shortlist — NomadHQ never invents Place IDs.
            </div>
          ) : (
            <div className="space-y-3">
              {shortlistResult.truncatedPlaces.length > 0 && (
                <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Capped at {MAX_GOOGLE_MAPS_SHORTLIST_PLACE_IDS} Place IDs ({shortlistResult.truncatedPlaces.length} extra verified place
                  {shortlistResult.truncatedPlaces.length === 1 ? '' : 's'} omitted).
                </p>
              )}
              {shortlistResult.skippedMissingPlaceId.length > 0 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Skipped {shortlistResult.skippedMissingPlaceId.length} place
                  {shortlistResult.skippedMissingPlaceId.length === 1 ? '' : 's'} without a verified
                  Place ID.
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                {shortlistResult.routeUrls.map((route) => (
                  <a
                    key={route.url}
                    href={route.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    {route.label}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ))}
                <button
                  type="button"
                  onClick={() => void handleCopyShortlist()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Links &amp; Place IDs
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      shortlistResult.shortlistCsv,
                      'nomadhq-google-maps-shortlist.csv',
                      'text/csv'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5 text-teal-600" />
                  Export Shortlist CSV
                </button>
              </div>
              {copyNotice && (
                <p className="text-xs font-medium text-teal-700 dark:text-teal-400">{copyNotice}</p>
              )}
            </div>
          )}
        </section>

        {/* 4. Improved Google My Maps KML, KMZ & CSV Import / Export + PWA Web Share Target */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#111B2E]">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Google My Maps (KML / KMZ / CSV) Import &amp; Export
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Import <strong>.kml</strong>, <strong>.kmz</strong>, <strong>.csv</strong>, or{' '}
              <strong>.geojson</strong> files with folder-to-collection mapping and metadata preservation,
              or export your filtered places ({filteredPlaces.length}) grouped by collection.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <Upload className="h-3.5 w-3.5 text-teal-600" />
              Import My Maps (.kml, .kmz, .csv)
              <input
                type="file"
                accept=".kml,.kmz,.csv,.geojson,.json"
                onChange={handleMyMapsUpload}
                className="sr-only"
                aria-label="Import Google My Maps KML, KMZ, or CSV file"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                const { kml, exportedCount, skippedUnpinnedCount } = exportPlacesToEnhancedKML(
                  filteredPlaces,
                  state.collections,
                  'NomadHQ Places'
                );
                triggerDownload(
                  kml,
                  'nomadhq-my-maps.kml',
                  'application/vnd.google-earth.kml+xml'
                );
                setExportNotice(
                  skippedUnpinnedCount > 0
                    ? `Exported ${exportedCount} pinned place(s) to KML grouped by collection. ${skippedUnpinnedCount} unpinned place(s) omitted (pin them or use CSV export).`
                    : `Exported ${exportedCount} pinned place(s) to KML grouped by collection.`
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5 text-teal-600" />
              Export KML (Folders)
            </button>
            <button
              type="button"
              onClick={() => {
                triggerDownload(
                  exportPlacesToEnhancedCSV(filteredPlaces, state.collections),
                  'nomadhq-places.csv',
                  'text/csv'
                );
                setExportNotice(
                  `Exported all ${filteredPlaces.length} place(s) (including links, collections, and notes) to CSV.`
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5 text-teal-600" />
              Export CSV (Full)
            </button>
            <button
              type="button"
              onClick={() => {
                const exportable = filteredPlaces.filter(canPlotPlaceOnOpenStreetMap);
                triggerDownload(
                  exportPlacesToGeoJSON(exportable),
                  'nomadhq-places.geojson',
                  'application/geo+json'
                );
                setExportNotice(`Exported ${exportable.length} pinned place(s) to GeoJSON.`);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5 text-teal-600" />
              Export GeoJSON
            </button>
          </div>

          {exportNotice && (
            <p className="text-xs font-medium text-teal-700 dark:text-teal-400">{exportNotice}</p>
          )}

          {/* PWA Web Share Target + Manual Fallback + Sync Policy */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Share2 className="h-3.5 w-3.5 text-teal-600" />
                Mobile Share-to-NomadHQ (PWA Web Share Target)
              </p>
              <SemanticLabel tone="teal">Compatible PWAs</SemanticLabel>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Install NomadHQ as a PWA on supported devices (Android Chrome, Edge, or desktop PWAs) to
              share links straight from Google Maps into Quick Save. On unsupported browsers (including
              iOS Safari), copy the link and use the manual paste fallback:
            </p>
            <button
              type="button"
              onClick={onOpenQuickSave}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E36] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              <Link2 className="h-3.5 w-3.5" />
              Open Manual Paste-Link Fallback
            </button>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Compliance note: NomadHQ does not implement unsupported two-way Google Maps list
            synchronisation. An optional Google Data Portability API workflow is planned separately in{' '}
            <code className="text-[10px]">INTEGRATIONS.md</code>.
          </p>
        </section>
      </div>
    </div>
  );
};
