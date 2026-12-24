import test from 'node:test';
import assert from 'node:assert/strict';
import { withoutImmutableFields } from './firestoreSyncService';

test('updates send a changed city, but never fields the rules lock', () => {
  assert.deepEqual(withoutImmutableFields('researchItems', { id: 'r', destinationId: 'x' }), { destinationId: 'x' });
  assert.deepEqual(withoutImmutableFields('destinationMeta', { id: 'x', destinationId: 'x', saved: true }), { saved: true });
  assert.deepEqual(withoutImmutableFields('expenses', { id: 'e', tripId: 't', amount: 1 }), { amount: 1 });
});
