import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { loadState, readStored, saveIfCurrent } from '../server/stateStore';
import { createInitialAppState } from '../src/data/seedData';
import { resolveDestinations } from '../src/utils/destinationOverrides';

test('MCP server plans, updates, rejects bad input and undoes', async (t) => {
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

  assert.match((await call('get_overview')).text, /No NomadHQ data yet/);
  assert.ok(await saveIfCurrent(createInitialAppState(), null));
  assert.equal((await call('get_overview')).json().trips.length, 1);

  const trip = (
    await call('create_trip', {
      name: 'Spring',
      stays: [{ destinationId: 'da-nang', arrivalDate: '2027-04-01', departureDate: '2027-04-20' }],
    })
  ).json();
  assert.equal(trip.stays[0].calendarDays, 20);
  assert.ok(trip.warnings.some((w: { category: string }) => w.category === 'visa'));

  const revision = readStored()!.revision;
  const bad = { tripId: trip.id, stayId: trip.stays[0].id };
  assert.ok((await call('update_stay', { ...bad, departureDate: '2027-03-01' })).error);
  assert.ok((await call('update_stay', { ...bad, departureDate: '2027-02-31' })).error);
  assert.ok((await call('update_stay', { ...bad, gymPlaceId: 'nope' })).error);
  assert.ok((await call('save_place', { name: 'X', category: 'cafe', city: 'Y', country: 'Z', website: 'javascript:alert(1)' })).error);
  assert.equal(readStored()!.revision, revision, 'failed edits must not write');

  const source = { label: 'Embassy', url: 'https://example.com/visa', checkedDate: '2026-12-24', confidence: 'high' };
  const update = await call('update_destination_info', {
    destinationIds: ['chiang-mai', 'bangkok'],
    source,
    immigration: { visaFreeDays: 30 },
    climate: [{ month: 1, status: 'good', reason: 'Haze' }],
  });
  assert.ok(!update.error, update.text);
  const chiangMai = () => resolveDestinations(loadState()).find((d) => d.id === 'chiang-mai')!;
  assert.equal(chiangMai().immigration.visaFreeDays, 30);
  assert.equal(chiangMai().immigration.lastVerifiedDate, '2026-12-24');
  assert.equal(chiangMai().monthlyClimate[0].status, 'good');
  assert.ok(chiangMai().immigration.extensionRules, 'other visa details are kept');

  // An edit made in the app afterwards must survive the undo.
  const now = readStored()!;
  now.state.preferences.name = 'Edited later';
  assert.ok(await saveIfCurrent(now.state, now.revision));
  assert.equal(await saveIfCurrent(now.state, 'stale'), null);
  await call('undo_last_change');
  assert.equal(chiangMai().immigration.visaFreeDays, 60);
  assert.equal(loadState().preferences.name, 'Edited later');
  assert.equal(loadState().trips.length, 2);
});
