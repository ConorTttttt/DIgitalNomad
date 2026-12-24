import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeState } from './mergeState';

const trip = (id: string, name = id, stays: object[] = []) => ({ id, name, stays });

test('mergeState keeps separate edits from both sides, including inside the same trip', () => {
  const base = { trips: [trip('a', 'A', [{ id: 's1', notes: '' }]), trip('b')], tags: ['x', 'y'] };
  const local = { trips: [trip('a', 'Renamed', [{ id: 's1', notes: '' }]), trip('b')], tags: ['y'] };
  const remote = {
    trips: [trip('a', 'A', [{ id: 's1', notes: 'hi' }, { id: 's2', notes: '' }]), trip('b'), trip('c')],
    tags: ['x', 'y', 'z'],
  };
  assert.deepEqual(mergeState<object>(base, local, remote), {
    trips: [trip('a', 'Renamed', [{ id: 's1', notes: 'hi' }, { id: 's2', notes: '' }]), trip('b'), trip('c')],
    tags: ['y', 'z'],
  });
});

test('mergeState applies deletions, but an edit beats a deletion', () => {
  const base = [trip('a'), trip('b')];
  assert.deepEqual(mergeState(base, [trip('b')], [trip('a'), trip('b'), trip('c')]), [trip('b'), trip('c')]);
  assert.deepEqual(mergeState(base, [trip('b')], [trip('a', 'edited'), trip('b')]), [trip('a', 'edited'), trip('b')]);
});

test('mergeState keeps a local reorder when the other side edits an item', () => {
  const merged = mergeState([trip('a'), trip('b')], [trip('b'), trip('a')], [trip('a', 'edited'), trip('b')]);
  assert.deepEqual(merged, [trip('b'), trip('a', 'edited')]);
});
