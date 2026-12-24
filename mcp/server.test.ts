import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import firebaseConfig from '../firebase-applet-config.json';
import { saveCredentials } from '../server/mcpCredentials';
import { createInitialAppState } from '../src/data/seedData';
import { buildLocalCloudSnapshot } from '../src/utils/cloudSyncEngine';
import { resolveDestinations } from '../src/utils/resolveDestinations';
import { commitWrites, decodeValue, encodeValue, readCollection } from './firestoreClient';
import { loadState } from './plannerStore';

test('Firestore values survive a round trip', () => {
  const value = { a: 'x', n: 3, f: 1.5, b: false, z: null, list: [{ deep: [1, 'two'] }], empty: [], map: {} };
  assert.deepEqual(decodeValue(encodeValue(value)), value);
  assert.deepEqual(encodeValue(30), { integerValue: '30' }); // rules require `is int`
});

const { FIREBASE_AUTH_EMULATOR_HOST: authHost, FIRESTORE_EMULATOR_HOST: dbHost } = process.env;

/** Signs in the way the web app does, with a verified Google email. */
async function connectAs(email: string) {
  const res = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${firebaseConfig.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postBody: `providerId=google.com&id_token=${encodeURIComponent(JSON.stringify({ sub: email, email, email_verified: true }))}`,
        requestUri: 'http://localhost',
        returnSecureToken: true,
      }),
    }
  );
  const { localId: uid, refreshToken, idToken } = (await res.json()) as Record<string, string>;
  saveCredentials({ uid, refreshToken });
  return { uid, idToken };
}

/** Creates the profile record that turning on Cloud Sync in the app creates. */
async function createProfile({ uid, idToken }: { uid: string; idToken: string }) {
  const root = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
  const res = await fetch(`http://${dbHost}/v1/${root}:commit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: `${root}/users/${uid}`,
            fields: {
              ownerId: { stringValue: uid },
              schemaVersion: { integerValue: '1' },
              syncEnabled: { booleanValue: true },
            },
          },
          updateTransforms: ['createdAt', 'updatedAt'].map((fieldPath) => ({
            fieldPath,
            setToServerValue: 'REQUEST_TIME',
          })),
        },
      ],
    }),
  });
  assert.ok(res.ok, await res.text());
}

test(
  'MCP tools work through the real security rules',
  { skip: !(authHost && dbHost) && 'needs the Firebase emulators; see docs/MCP.md' },
  async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nomadhq-'));
    process.env.NOMADHQ_DATA_DIR = dir;
    const client = new Client({ name: 'test', version: '1' });
    t.after(async () => {
      await client.close();
      fs.rmSync(dir, { recursive: true });
    });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ['--import', 'tsx', fileURLToPath(new URL('./server.ts', import.meta.url))],
        env: { ...process.env, NOMADHQ_DATA_DIR: dir } as Record<string, string>,
      })
    );
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const res = await client.callTool({ name, arguments: args });
      const text = (res.content as { text: string }[])[0].text;
      return { error: Boolean(res.isError), text, json: () => JSON.parse(text) };
    };
    const ok = async (name: string, args: Record<string, unknown> = {}) => {
      const res = await call(name, args);
      assert.ok(!res.error, `${name}: ${res.text}`);
      return res.json();
    };

    assert.match((await call('get_overview')).text, /not connected/);
    const owner = await connectAs(`owner-${Date.now()}@example.com`);
    assert.match((await call('get_overview')).text, /Cloud Sync has not been turned on/);

    // Upload the demo planner as the app's migration does.
    await createProfile(owner);
    const { snapshot } = buildLocalCloudSnapshot(createInitialAppState());
    await commitWrites(
      (['destinationMeta', 'savedPlaces', 'collections', 'lifestylePlans', 'trips', 'expenses', 'visaLogs'] as const)
        .flatMap((c) => Object.values(snapshot[c]).map((r) => ({ path: `${c}/${r.id}`, fields: { ...r }, updateTime: null })))
        .concat([{ path: 'settings/preferences', fields: { ...snapshot.settings }, updateTime: null } as never])
    );
    assert.equal((await ok('get_overview')).trips.length, 1);

    const trip = await ok('create_trip', {
      name: 'Spring',
      stays: [{ destinationId: 'da-nang', arrivalDate: '2027-04-01', departureDate: '2027-04-20' }],
    });
    const ids = { tripId: trip.id, stayId: trip.stays[0].id };
    assert.equal(trip.stays[0].calendarDays, 20);
    await ok('update_stay', { ...ids, transportBooked: true, checklist: { insurance_arranged: true } });
    await ok('add_expense', { ...ids, description: 'Flight', category: 'Transport', amount: 120.5, currency: 'GBP' });
    const place = await ok('save_place', { name: 'Desk', category: 'coworking', city: 'Da Nang', country: 'Vietnam', lat: 16.05, lng: 108.2, price: 80 });
    await ok('save_place', { placeId: place.id, notes: 'Quiet' });
    assert.equal((await ok('list_saved_places', { city: 'Da Nang' })).find((p: { id: string }) => p.id === place.id).notes, 'Quiet');

    for (const bad of [{ departureDate: '2027-03-01' }, { departureDate: '2027-02-31' }, { gymPlaceId: 'nope' }]) {
      assert.ok((await call('update_stay', { ...ids, ...bad })).error);
    }
    const unsafe = { name: 'X', category: 'cafe', city: 'Y', country: 'Z', website: 'javascript:alert(1)' };
    assert.ok((await call('save_place', unsafe)).error);
    const saved = (await loadState()).trips.find((x) => x.id === trip.id)!;
    assert.equal(saved.stays[0].departureDate, '2027-04-20');
    assert.equal(saved.expenses[0].amount, 120.5);

    // Destination corrections: both cities in one edit, other details kept.
    const find = async (id: string) => resolveDestinations(await loadState()).find((d) => d.id === id)!;
    const count = resolveDestinations(await loadState()).length;
    await ok('update_destination_info', {
      destinationIds: ['chiang-mai', 'bangkok'],
      source: { label: 'Embassy', url: 'https://example.com/visa', checkedDate: '2026-12-24', confidence: 'high' },
      immigration: { visaFreeDays: 30 },
      climate: [{ month: 1, status: 'good', reason: 'Haze' }],
    });
    const chiangMai = await find('chiang-mai');
    assert.equal(chiangMai.immigration.visaFreeDays, 30);
    assert.equal(chiangMai.immigration.lastVerifiedDate, '2026-12-24');
    assert.equal(chiangMai.monthlyClimate[0].status, 'good');
    assert.ok(chiangMai.immigration.extensionRules);
    assert.equal(resolveDestinations(await loadState()).length, count, 'corrections replace, not duplicate');
    await ok('undo_last_change');
    assert.equal((await find('chiang-mai')).immigration.visaFreeDays, 60);

    // A later edit from another device survives an undo; a stale write is refused.
    await ok('update_stay', { ...ids, notes: 'From AI' });
    const doc = (await readCollection('trips')).get(trip.id)!;
    const rename = { path: `trips/${trip.id}`, fields: { name: 'Renamed on phone' }, updateTime: doc.updateTime };
    await commitWrites([rename]);
    await assert.rejects(commitWrites([rename]), /changed at the same time/);
    await ok('undo_last_change');
    const after = (await loadState()).trips.find((x) => x.id === trip.id)!;
    assert.equal(after.name, 'Renamed on phone');
    assert.equal(after.stays[0].notes, '');

    // Research a country with no trip planned.
    const newCity = { city: 'Tbilisi', country: 'Georgia', timeZone: 'Asia/Tbilisi', localCurrency: 'USD' };
    const added = await ok('add_destination', newCity);
    assert.ok((await call('add_destination', newCity)).error, 'no duplicates');
    const georgia = await ok('get_country', { country: 'georgia' });
    assert.deepEqual(georgia.cities.map((c: { id: string }) => c.id), [added.id]);
    await ok('undo_last_change');
    assert.equal((await ok('get_country', { country: 'Georgia' })).cities.length, 0);

    // Research inbox: save unsorted, then sort into a city.
    const idea = await ok('save_research', { title: 'Best cafés', url: 'https://example.com/a?b=1' });
    assert.equal((await ok('list_research', { unsortedOnly: true })).length, 1);
    await ok('save_research', { researchId: idea.id, destinationId: 'bangkok' });
    assert.equal((await ok('list_research', { unsortedOnly: true })).length, 0);
    assert.equal((await ok('get_country', { country: 'Thailand' })).research[0].title, 'Best cafés');
    await ok('save_research', { researchId: idea.id, country: 'Thailand' });
    assert.equal((await loadState()).researchItems[0].destinationId, '');
    assert.ok((await call('save_research', { title: 'x', country: 'Japan', destinationId: 'bangkok' })).error);
    const { deleted: _d, clientUpdatedAt: _u, ...valid } = (await readCollection('researchItems')).get(idea.id)!.fields;
    for (const bad of [{ url: 'javascript:alert(1)' }, { title: '' }, { notes: 'x'.repeat(5001) }, { extra: 1 }]) {
      const fields = { ...valid, id: 'bad', deleted: false, clientUpdatedAt: new Date().toISOString(), ...bad };
      for (const key of ['ownerId', 'createdAt', 'updatedAt'] as const) delete (fields as Record<string, unknown>)[key];
      await assert.rejects(commitWrites([{ path: 'researchItems/bad', fields, updateTime: null }]), /refused/);
    }

    // Someone else signing in sees none of it.
    await createProfile(await connectAs(`other-${Date.now()}@example.com`));
    assert.equal((await loadState()).trips.length, 0);
    assert.equal((await loadState()).researchItems.length, 0);
    assert.match((await call('undo_last_change')).text, /different account/);
  }
);
