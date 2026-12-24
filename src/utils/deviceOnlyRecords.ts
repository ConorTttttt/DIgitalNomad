import type { DeviceOnlyRecords } from '../types/nomad';

const records = <T>(value: unknown): T[] =>
  Array.isArray(value) ? value.filter((v) => typeof v === 'object' && v !== null && typeof v.id === 'string') : [];

/** The lists kept on this device and in backups only. Missing or damaged lists become empty. */
export function readDeviceOnlyRecords(source: Partial<DeviceOnlyRecords>): DeviceOnlyRecords {
  return {
    visitedPlaces: records(source.visitedPlaces),
    contacts: records(source.contacts),
    travelDocuments: records(source.travelDocuments),
    packingLists: records(source.packingLists),
    packingTemplates: records(source.packingTemplates),
  };
}
