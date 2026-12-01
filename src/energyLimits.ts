import { households } from './data';
import type { HouseholdId } from './meterRegistry';

export type EnergyLimit = { target: number; warning: number };
export type EnergyLimits = Record<HouseholdId, EnergyLimit>;

export const defaultLimit: EnergyLimit = { target: 400, warning: 80 };
const valid = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

export function loadLimits(saved: unknown, legacyTarget?: unknown, legacyWarning?: unknown): EnergyLimits {
  const map = saved && typeof saved === 'object' ? saved as Partial<EnergyLimits> : {};
  const legacy = {
    target: valid(legacyTarget, 1, 100000) ? legacyTarget : defaultLimit.target,
    warning: valid(legacyWarning, 1, 100) && Number.isInteger(legacyWarning) ? legacyWarning : defaultLimit.warning,
  };
  function forHousehold(id: HouseholdId): EnergyLimit {
    const previous = map[id];
    return {
      target: valid(previous?.target, 1, 100000) ? previous.target : legacy.target,
      warning: valid(previous?.warning, 1, 100) && Number.isInteger(previous.warning) ? previous.warning : legacy.warning,
    };
  }
  return { '3A': forHousehold('3A'), '3B': forHousehold('3B'), '3C': forHousehold('3C') } satisfies Record<typeof households[number]['id'], EnergyLimit>;
}
