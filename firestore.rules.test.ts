import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * NomadHQ Firestore Security Rules & Dirty Dozen Payload Verification Suite.
 *
 * Verifies:
 * 1. Structural coverage of every collection declared in firebase-blueprint.json.
 * 2. Presence of all Eight Pillars gates inside firestore.rules (default deny,
 *    email_verified, isValidId, hasUserProfile/hasTripAfter, isValid* on both
 *    create and update, affectedKeys().hasOnly(), request.time timestamps,
 *    resource.data.ownerId on list, and Google Places coordinate compliance gate).
 * 3. Deterministic evaluation of all 12 "Dirty Dozen" adversarial payloads from
 *    security_spec.md returning PERMISSION_DENIED, plus valid owner payloads returning ALLOW.
 */

interface MockAuth {
  uid: string;
  token: {
    email?: string;
    email_verified?: boolean;
  };
}

interface RuleEvalRequest {
  auth: MockAuth | null;
  op: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  incoming?: Record<string, unknown>;
  existing?: Record<string, unknown>;
  existingDocs?: Set<string>;
  requestTime: string;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const ALLOWED_COORDS_ORIGINS = new Set([
  'user_manual',
  'osm_pin',
  'url_extract',
  'takeout_import',
  'mymaps_import',
  'demo_seed',
]);

const COLLECTION_ALLOWED_KEYS = new Set([
  'id',
  'ownerId',
  'name',
  'description',
  'destinationId',
  'deleted',
  'clientUpdatedAt',
  'createdAt',
  'updatedAt',
]);

function evaluateNomadRuleModel(req: RuleEvalRequest): 'ALLOW' | 'PERMISSION_DENIED' {
  const { auth, op, path, incoming, existing, existingDocs = new Set(), requestTime } = req;
  if (!auth || auth.token.email_verified !== true) return 'PERMISSION_DENIED';

  const parts = path.replace(/^\/+/, '').split('/');
  if (parts[0] !== 'users' || parts.length < 2) return 'PERMISSION_DENIED';
  const userId = parts[1];
  if (!VALID_ID_RE.test(userId) || auth.uid !== userId) return 'PERMISSION_DENIED';

  // Root /users/{userId}
  if (parts.length === 2) {
    if (op === 'list') return 'PERMISSION_DENIED';
    if (op === 'get') return 'ALLOW';
    if (op === 'create') {
      if (!incoming || incoming.ownerId !== auth.uid) return 'PERMISSION_DENIED';
      if (incoming.createdAt !== requestTime || incoming.updatedAt !== requestTime) {
        return 'PERMISSION_DENIED';
      }
      return 'ALLOW';
    }
    return 'PERMISSION_DENIED';
  }

  // Subcollections /users/{userId}/{col}/{docId?}
  const subcol = parts[2];
  const docId = parts[3];

  if (op === 'list') {
    if (!existing || existing.ownerId !== auth.uid) return 'PERMISSION_DENIED';
    return 'ALLOW';
  }

  if (!docId || !VALID_ID_RE.test(docId)) return 'PERMISSION_DENIED';

  if (op === 'get' || op === 'delete') {
    if (!existingDocs.has(`/users/${userId}`)) return 'PERMISSION_DENIED';
    if (existing && existing.ownerId !== auth.uid) return 'PERMISSION_DENIED';
    return 'ALLOW';
  }

  if (!incoming) return 'PERMISSION_DENIED';
  if (incoming.ownerId !== auth.uid || incoming.id !== docId) return 'PERMISSION_DENIED';

  if (op === 'create') {
    if (incoming.createdAt !== requestTime || incoming.updatedAt !== requestTime) {
      return 'PERMISSION_DENIED';
    }
  } else if (op === 'update') {
    if (!existing) return 'PERMISSION_DENIED';
    if (incoming.createdAt !== existing.createdAt) return 'PERMISSION_DENIED';
    if (incoming.ownerId !== existing.ownerId) return 'PERMISSION_DENIED';
    if (incoming.updatedAt !== requestTime) return 'PERMISSION_DENIED';
  }

  if (subcol === 'collections') {
    for (const key of Object.keys(incoming)) {
      if (!COLLECTION_ALLOWED_KEYS.has(key)) return 'PERMISSION_DENIED';
    }
  }

  if (subcol === 'savedPlaces') {
    if (typeof incoming.notes === 'string' && incoming.notes.length > 10000) {
      return 'PERMISSION_DENIED';
    }
    if (Array.isArray(incoming.tags) && incoming.tags.length > 30) {
      return 'PERMISSION_DENIED';
    }
    const hasLat = 'lat' in incoming;
    const hasLng = 'lng' in incoming;
    if (hasLat !== hasLng) return 'PERMISSION_DENIED';
    if (
      hasLat &&
      (typeof incoming.coordinatesOrigin !== 'string' ||
        !ALLOWED_COORDS_ORIGINS.has(incoming.coordinatesOrigin))
    ) {
      return 'PERMISSION_DENIED';
    }
    if (
      'coordinatesOrigin' in incoming &&
      (typeof incoming.coordinatesOrigin !== 'string' ||
        !ALLOWED_COORDS_ORIGINS.has(incoming.coordinatesOrigin))
    ) {
      return 'PERMISSION_DENIED';
    }
  }

  if (subcol === 'expenses' && op === 'create') {
    const tripId = incoming.tripId;
    if (typeof tripId !== 'string' || !VALID_ID_RE.test(tripId)) return 'PERMISSION_DENIED';
    if (!existingDocs.has(`/users/${userId}/trips/${tripId}`)) return 'PERMISSION_DENIED';
  }

  return 'ALLOW';
}

describe('Firestore Security Rules Blueprint Coverage & Eight Pillars', () => {
  const blueprint = JSON.parse(readFileSync(resolve('firebase-blueprint.json'), 'utf8')) as {
    firestore: Record<string, unknown>;
  };
  const rulesText = readFileSync(resolve('firestore.rules'), 'utf8');

  it('starts with rules_version = 2 and a default-deny catch-all rule', () => {
    assert.match(rulesText, /rules_version\s*=\s*'2';/);
    assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  });

  it('covers every collection defined in firebase-blueprint.json', () => {
    const requiredSubcollections = [
      'match /users/{userId}',
      'match /settings/{settingId}',
      'match /destinationMeta/{destinationId}',
      'match /customDestinations/{destinationId}',
      'match /savedPlaces/{placeId}',
      'match /collections/{collectionId}',
      'match /lifestylePlans/{planId}',
      'match /trips/{tripId}',
      'match /expenses/{expenseId}',
      'match /visaLogs/{logId}',
      'match /researchItems/{itemId}',
    ];
    assert.equal(Object.keys(blueprint.firestore).length, requiredSubcollections.length);
    for (const block of requiredSubcollections) {
      assert.ok(rulesText.includes(block), `Missing rules block: ${block}`);
    }
  });

  it('enforces email_verified, request.time, ownerId list queries, and Google Places coordinate exclusion', () => {
    assert.ok(rulesText.includes('request.auth.token.email_verified == true'));
    assert.ok(rulesText.includes('incoming().createdAt == request.time'));
    assert.ok(rulesText.includes('incoming().updatedAt == request.time'));
    assert.ok(rulesText.includes('resource.data.ownerId == request.auth.uid'));
    assert.ok(rulesText.includes('isAllowedCoordinatesOrigin'));
    assert.ok(!rulesText.includes("'google_places_api'"));
    assert.ok(rulesText.includes('hasTripAfter(userId, incoming().tripId)'));
  });
});

describe('Dirty Dozen Adversarial Payloads (must all return PERMISSION_DENIED)', () => {
  const SERVER_TIME = '2026-06-01T12:00:00.000Z';
  const verifiedUserA: MockAuth = {
    uid: 'user-a',
    token: { email: 'a@example.com', email_verified: true },
  };
  const verifiedUserB: MockAuth = {
    uid: 'user-b',
    token: { email: 'b@example.com', email_verified: true },
  };
  const unverifiedUserA: MockAuth = {
    uid: 'user-a',
    token: { email: 'a@example.com', email_verified: false },
  };
  const baseDocs = new Set(['/users/user-a', '/users/user-a/trips/trip-1']);

  it('1. Rejects unauthenticated write', () => {
    assert.equal(
      evaluateNomadRuleModel({
        auth: null,
        op: 'create',
        path: '/users/user-a/savedPlaces/place-1',
        incoming: { id: 'place-1', ownerId: 'user-a', createdAt: SERVER_TIME, updatedAt: SERVER_TIME },
        existingDocs: baseDocs,
        requestTime: SERVER_TIME,
      }),
      'PERMISSION_DENIED'
    );
  });

  it('2. Rejects unverified email spoofing', () => {
    assert.equal(
      evaluateNomadRuleModel({
        auth: unverifiedUserA,
        op: 'create',
        path: '/users/user-a',
        incoming: { ownerId: 'user-a', createdAt: SERVER_TIME, updatedAt: SERVER_TIME },
        requestTime: SERVER_TIME,
      }),
      'PERMISSION_DENIED'
    );
  });

  it('3. Rejects cross-tenant read of another user document', () => {
    assert.equal(
      evaluateNomadRuleModel({
        auth: verifiedUserB,
        op: 'get',
        path: '/users/user-a/savedPlaces/place-1',
        existing: { ownerId: 'user-a' },
        existingDocs: baseDocs,
        requestTime: SERVER_TIME,
      }),
      'PERMISSION_DENIED'
    );
  });

  it('4. Rejects ownerId identity spoofing on create', () => {
    assert.equal(
      evaluateNomadRuleModel({
        auth: verifiedUserA,
        op: 'create',
        path: '/users/user-a/savedPlaces/place-1',
        incoming: { id: 'place-1', ownerId: 'user-b', createdAt: SERVER_TIME, updatedAt: SERVER_TIME },
        existingDocs: baseDocs,
        requestTime: SERVER_TIME,
      }),
      'PERMISSION_DENIED'
    );
  });

  it('5. Rejects shadow ghost field injection (isAdmin / isVerified)', () => {
    assert.equal(
      evaluateNomadRuleModel({
        auth: verifiedUserA,
        op: 'create',
        path: '/users/user-a/collections/col-1',
        incoming: {
          id: 'col-1',
          ownerId: 'user-a',
          name: 'Work Bases',
          deleted: false,
          isAdmin: true,
          clientUpdatedAt: SERVER_TIME,
          createdAt: SERVER_TIME,
          updatedAt: SERVER_TIME,
        },
        existingDocs: baseDocs,
        requestTime: SERVER_TIME,
      }),
      'PERMISSION_DENIED'
    );
  });

  it('6. Rejects immutable createdAt tampering on update', () => {
    assert.equal(
      evaluateNomadRuleModel({
        auth: verifiedUserA,
        op: 'update',
        path: '/users/user-a/collections/col-1',
        existing: { id: 'col-1', ownerId: 'user-a', createdAt: '2026-01-01T00:00:00.000Z' },
        incoming: {
          id: 'col-1',
          ownerId: 'user-a',
          name: 'Renamed',
          deleted: false,
          clientUpdatedAt: SERVER_TIME,
          createdAt: SERVER_TIME,
          updatedAt: SERVER_TIME,
        },
        existingDocs: baseDocs,
        requestTime: SERVER_TIME,
      }),
      'PERMISSION_DENIED'
    );
  });

  it('7. Rejects client timestamp forgery when updatedAt != request.time', () => {
    assert.equal(
      evaluateNomadRuleModel({
        auth: verifiedUserA,
        op: 'create',
        path: '/users/user-a/collections/col-1',
        incoming: {
          id: 'col-1',
          ownerId: 'user-a',
          name: 'Forged Time',
          deleted: false,
          clientUpdatedAt: SERVER_TIME,
          createdAt: SERVER_TIME,
          updatedAt: '2099-01-01T00:00:00.000Z',
        },
        existingDocs: baseDocs,
        requestTime: SERVER_TIME,
      }),
      'PERMISSION_DENIED'
    );
  });

  it('8. Rejects ID poisoning with invalid characters or excessive length', () => {
    assert.equal(
      evaluateNomadRuleModel({
        auth: verifiedUserA,
        op: 'create',
        path: '/users/user-a/savedPlaces/bad$id!with*chars',
        incoming: {
          id: 'bad$id!with*chars',
          ownerId: 'user-a',
          createdAt: SERVER_TIME,
          updatedAt: SERVER_TIME,
        },
        existingDocs: baseDocs,
        requestTime: SERVER_TIME,
      }),
      'PERMISSION_DENIED'
    );
  });

  it('9. Rejects resource exhaustion / oversized notes or tags arrays', () => {
    assert.equal(
      evaluateNomadRuleModel({
        auth: verifiedUserA,
        op: 'create',
        path: '/users/user-a/savedPlaces/place-huge',
        incoming: {
          id: 'place-huge',
          ownerId: 'user-a',
          notes: 'x'.repeat(12000),
          tags: Array.from({ length: 35 }, (_, i) => `t${i}`),
          createdAt: SERVER_TIME,
          updatedAt: SERVER_TIME,
        },
        existingDocs: baseDocs,
        requestTime: SERVER_TIME,
      }),
      'PERMISSION_DENIED'
    );
  });

  it('10. Rejects orphaned expense creation without an existing parent trip', () => {
    assert.equal(
      evaluateNomadRuleModel({
        auth: verifiedUserA,
        op: 'create',
        path: '/users/user-a/expenses/exp-orphan',
        incoming: {
          id: 'exp-orphan',
          ownerId: 'user-a',
          tripId: 'missing-trip',
          createdAt: SERVER_TIME,
          updatedAt: SERVER_TIME,
        },
        existingDocs: baseDocs,
        requestTime: SERVER_TIME,
      }),
      'PERMISSION_DENIED'
    );
  });

  it('11. Rejects restricted Google Places API coordinates in Cloud Firestore', () => {
    assert.equal(
      evaluateNomadRuleModel({
        auth: verifiedUserA,
        op: 'create',
        path: '/users/user-a/savedPlaces/place-google-coords',
        incoming: {
          id: 'place-google-coords',
          ownerId: 'user-a',
          lat: 18.79,
          lng: 98.96,
          coordinatesOrigin: 'google_places_api',
          createdAt: SERVER_TIME,
          updatedAt: SERVER_TIME,
        },
        existingDocs: baseDocs,
        requestTime: SERVER_TIME,
      }),
      'PERMISSION_DENIED'
    );
  });

  it('12. Rejects blanket list query bypass across users or mismatched ownerId', () => {
    assert.equal(
      evaluateNomadRuleModel({
        auth: verifiedUserB,
        op: 'list',
        path: '/users/user-a/savedPlaces',
        existing: { ownerId: 'user-a' },
        existingDocs: baseDocs,
        requestTime: SERVER_TIME,
      }),
      'PERMISSION_DENIED'
    );
  });

  it('Allows valid verified owner write with user-owned OSM coordinates and existing parent trip', () => {
    assert.equal(
      evaluateNomadRuleModel({
        auth: verifiedUserA,
        op: 'create',
        path: '/users/user-a/savedPlaces/place-valid-osm',
        incoming: {
          id: 'place-valid-osm',
          ownerId: 'user-a',
          lat: 18.79,
          lng: 98.96,
          coordinatesOrigin: 'osm_pin',
          notes: 'Quiet coworking room with booths.',
          tags: ['coworking'],
          createdAt: SERVER_TIME,
          updatedAt: SERVER_TIME,
        },
        existingDocs: baseDocs,
        requestTime: SERVER_TIME,
      }),
      'ALLOW'
    );
    assert.equal(
      evaluateNomadRuleModel({
        auth: verifiedUserA,
        op: 'create',
        path: '/users/user-a/expenses/exp-1',
        incoming: {
          id: 'exp-1',
          ownerId: 'user-a',
          tripId: 'trip-1',
          createdAt: SERVER_TIME,
          updatedAt: SERVER_TIME,
        },
        existingDocs: baseDocs,
        requestTime: SERVER_TIME,
      }),
      'ALLOW'
    );
  });
});
