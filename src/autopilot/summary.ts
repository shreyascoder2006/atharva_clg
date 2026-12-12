/**
 * What the Mission summary shows, computed from the run's records. Pure.
 */
import { PRIORITY_PRESETS, scoreBids, type Weights } from '@/data/partners';
import { PROVIDER_BY_ID } from '@/data/providers';
import { evaluate } from './compliance/engine';
import type { OutboundRequest, Workspace } from './store';
import type { Answers, GateId, ShipmentIntent } from './types';

export const GATE_LABEL: Record<GateId, string> = {
  first_mile: 'Transporters',
  export_customs: 'Export customs brokers',
  ocean: 'Forwarders and shipping lines',
  import_customs: 'Import customs brokers',
  on_carriage: 'On-carriage',
  warehousing: 'Warehouses',
};

export interface RankedQuote {
  request: OutboundRequest;
  score: number;
}

const BALANCED: Weights = PRIORITY_PRESETS.find((p) => p.id === 'balanced')?.weights ?? { cost: 1, speed: 1, carbon: 1, reliability: 1 };

/** Ocean replies with a price, ranked with the same scoring as the forwarder marketplace. */
export function rankOceanQuotes(outbound: OutboundRequest[], w: Weights = BALANCED): RankedQuote[] {
  const quoted = outbound.filter((o) => o.gate === 'ocean' && o.status === 'quoted' && o.reply?.priceUsd != null);
  if (!quoted.length) return [];
  const bids = quoted.map((o) => {
    const p = PROVIDER_BY_ID[o.providerId];
    return {
      priceUsd: o.reply!.priceUsd!,
      transitDays: o.reply?.transitDays ?? p?.transitDays ?? 30,
      customsHrs: p?.customsHrs ?? 24,
      gPerTkm: p?.gPerTkm ?? 10,
      otp: (p?.onTimePct ?? 85) / 100,
      demurrageRate: p?.demurrageRate ?? 100,
    };
  });
  return scoreBids(bids, w)
    .map(({ index, score }) => ({ request: quoted[index], score: Math.round(score) }))
    .sort((a, b) => b.score - a.score);
}

export interface GateSummary {
  gate: GateId;
  label: string;
  state: 'sent' | 'skipped' | 'not_reached';
  requests: OutboundRequest[];
  replied: number;
}

export function gateSummaries(gates: GateId[], outbound: OutboundRequest[], skipped: GateId[]): GateSummary[] {
  return gates.map((gate) => {
    const requests = outbound.filter((o) => o.gate === gate);
    return {
      gate,
      label: GATE_LABEL[gate],
      state: requests.length ? 'sent' : skipped.includes(gate) ? 'skipped' : 'not_reached',
      requests,
      replied: requests.filter((r) => r.status !== 'sent').length,
    };
  });
}

/** Compliance as it stands now: the profile, drafts and uploads in the workspace. */
export function currentCompliance(intent: ShipmentIntent, answers: Answers, ws: Pick<Workspace, 'profile' | 'drafted' | 'uploaded'>) {
  return evaluate(intent, answers, { profile: ws.profile, drafted: new Set(ws.drafted), uploaded: new Set(Object.keys(ws.uploaded)) });
}
