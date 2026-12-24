import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateAppState } from '../services/storageAdapter';
import { createInitialAppState } from '../data/seedData';
import {
  applyMigrationAndMerge,
  createEmptyCloudSnapshot,
  createEmptyTombstones,
  reconcileLiveRemoteUpdate,
} from './cloudSyncEngine';
import { newResearchItem, parseResearchText } from './research';

test('pasted text becomes a title and a safe link', () => {
  assert.deepEqual(parseResearchText('Living in Tbilisi: https://example.com/a.'), {
    title: 'Living in Tbilisi',
    url: 'https://example.com/a',
  });
  assert.deepEqual(parseResearchText('https://www.example.com/blog/living-in-tbilisi.html?x=1'), {
    title: 'living in tbilisi (example.com)',
    url: 'https://www.example.com/blog/living-in-tbilisi.html?x=1',
  });
  assert.equal(parseResearchText('https://youtu.be/abc').title, 'youtu.be');
  assert.deepEqual(parseResearchText('javascript:alert(1)'), { title: 'javascript:alert(1)', url: '' });
  assert.equal(parseResearchText('   ').title, '');
});

test('research survives old data, first sync and updates from another device', () => {
  const state = createInitialAppState();
  const { researchItems: _, ...old } = state;
  assert.deepEqual(migrateAppState(old).researchItems, []);

  state.researchItems = [newResearchItem({ title: 'Mine', country: 'Georgia', destinationId: 'x' })];
  const remote = createEmptyCloudSnapshot();
  const { mergedState, changesToPush, mergedSnapshot } = applyMigrationAndMerge(state, remote, {});
  assert.deepEqual(mergedState.researchItems, state.researchItems);
  assert.equal(changesToPush.researchItems.length, 1);

  const id = state.researchItems[0].id;
  mergedSnapshot.researchItems[id] = { ...mergedSnapshot.researchItems[id], country: '', destinationId: '' };
  const { nextState } = reconcileLiveRemoteUpdate(state, mergedSnapshot, new Set(), createEmptyTombstones());
  assert.equal(nextState.researchItems[0].country, '');
});
