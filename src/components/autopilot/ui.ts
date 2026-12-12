import type { StageId } from '@/autopilot/types';

export const STAGE_TITLE: Record<StageId, string> = {
  understand: 'Understand the brief',
  consignment: 'New consignment',
  compliance: 'Documents and compliance',
  first_mile: 'First mile',
  export_customs: 'Export customs',
  ocean: 'Ocean freight',
  destination: 'Destination customs and on-carriage',
  warehousing: 'Warehousing',
  wrap_up: 'Wrap-up',
};

export function confirmStop(stop: () => void) {
  if (window.confirm('Stop the autopilot? Nothing else will be sent.')) stop();
}
