import { households, load } from './data';

export type HouseholdId = typeof households[number]['id'];
export type MeterRecord = {
  serial: string;
  code: string;
  household: HouseholdId | null;
  issuedAt: number;
  expiresAt: number;
};

export const claimLifetime = 24 * 60 * 60 * 1000;
export const normalize = (value: string) => value.trim().toUpperCase();
export function isHousehold(value: unknown): value is HouseholdId {
  return households.some(home => home.id === value);
}

export function loadRegistry(): MeterRecord[] {
  const stored = load<unknown>('meter-registry', []);
  if (!Array.isArray(stored)) return [];
  return stored.filter((item): item is MeterRecord => item && typeof item.serial === 'string' &&
    typeof item.code === 'string' && Number.isFinite(item.issuedAt) && Number.isFinite(item.expiresAt) &&
    (item.household === null || isHousehold(item.household)));
}

export function provisionMeter(records: MeterRecord[], rawSerial: string, now: number, code: string) {
  const serial = normalize(rawSerial);
  if (!/^[A-Z0-9][A-Z0-9-]{2,31}$/.test(serial)) return { error: 'Use 3–32 letters, numbers, or hyphens.' } as const;
  if (households.some(home => 'AM-' + home.id === serial) || records.some(item => item.serial === serial)) {
    return { error: 'That serial already exists in the meter registry.' } as const;
  }
  const record: MeterRecord = { serial, code, household: null, issuedAt: now, expiresAt: now + claimLifetime };
  return { records: records.concat(record), record } as const;
}

export function claimMeter(records: MeterRecord[], rawSerial: string, rawCode: string, household: HouseholdId, now: number) {
  const serial = normalize(rawSerial);
  const code = normalize(rawCode);
  const record = records.find(item => item.serial === serial);
  if (!record || record.code !== code) return { error: 'Serial and claim code do not match.' } as const;
  if (record.household) return { error: 'This meter has already been claimed.' } as const;
  if (now >= record.expiresAt) return { error: 'This claim code has expired. Ask the pilot site manager for a new code.' } as const;
  return { records: records.map(item => item === record ? { ...item, household } : item) } as const;
}
