/**
 * How approved requests leave the platform, and how replies come back.
 *
 * RequestTransport is the seam. SimulatedTransport is the demo network: seeded, so a run
 * replays the same way, and every reply is labelled as simulated. An ApiTransport that
 * posts to real partner APIs would implement the same two methods (see docs/autopilot.md).
 */
import { PROVIDER_BY_ID } from '@/data/providers';
import type { GateRequest } from './script';
import type { OutboundRequest, ReplyStatus } from './store';

export interface RequestTransport {
  readonly simulated: boolean;
  /** Send one approved request to each recipient. Returns the records, status "sent". */
  send(request: GateRequest): OutboundRequest[];
  /** Replies arrive through this callback, any time after send. */
  onReply(cb: (id: string, patch: Partial<OutboundRequest>) => void): () => void;
  dispose(): void;
}

/** Small, fast, seedable PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const SIMULATED_LABEL = 'Simulated partner response';

export class SimulatedTransport implements RequestTransport {
  readonly simulated = true;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private listeners = new Set<(id: string, patch: Partial<OutboundRequest>) => void>();
  private seq = 0;

  constructor(
    private seed: number,
    private speed: () => number,
    private now: () => number = () => Date.now(),
  ) {}

  onReply(cb: (id: string, patch: Partial<OutboundRequest>) => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  send(request: GateRequest): OutboundRequest[] {
    const sentAt = this.now();
    return request.recipients.map((r) => {
      const id = `rq-${request.gate}-${r.id}-${++this.seq}`;
      const rand = rng(this.seed ^ hashSeed(`${request.gate}:${r.id}`));
      const delay = (2000 + rand() * 10000) / Math.max(0.25, this.speed());
      const outcome = rand();
      const p = PROVIDER_BY_ID[r.id];
      const quoting = r.category === 'forwarder' || r.category === 'shipping_line' || r.category === 'warehouse' || r.category === 'barge';
      const status: ReplyStatus = outcome < 0.15 ? 'declined' : quoting ? 'quoted' : 'accepted';
      const reply: OutboundRequest['reply'] =
        status === 'declined'
          ? { note: `${SIMULATED_LABEL}: declined, no capacity for the dates.`, at: 0 }
          : status === 'quoted' && p
            ? {
                priceUsd: Math.round(p.price.low + rand() * (p.price.high - p.price.low)),
                transitDays: p.transitDays != null ? p.transitDays + Math.round(rand() * 2) : undefined,
                note: `${SIMULATED_LABEL}: quote per ${p.price.per}${request.licenceFlag ? ', subject to export licence' : ''}.`,
                at: 0,
              }
            : { note: `${SIMULATED_LABEL}: accepted${r.units ? ` for ${r.units} truck${r.units === 1 ? '' : 's'}` : ''}${request.licenceFlag ? ', subject to export licence' : ''}.`, at: 0 };
      const t = setTimeout(() => {
        this.timers.delete(t);
        this.listeners.forEach((l) => l(id, { status, reply: { ...reply!, at: this.now() } }));
      }, delay);
      this.timers.add(t);
      return { id, gate: request.gate, providerId: r.id, providerName: r.name, category: r.category, units: r.units, sentAt, status: 'sent', simulated: true };
    });
  }

  dispose() {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    this.listeners.clear();
  }
}
