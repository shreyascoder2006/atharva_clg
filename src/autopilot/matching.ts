/**
 * Provider matching: hard filters, then a weighted score, then a reason built only
 * from the provider's own (demo) data. Nothing here is invented at match time.
 */
import { CAPABILITY_LABEL, PROVIDERS, type Capability, type Provider } from '@/data/providers';
import type { ProviderCategory } from './types';

export interface MatchQuery {
  categories: ProviderCategory[];
  /** Every token must be covered: regions, LOCODEs or POL-POD lanes. */
  covers: string[];
  needs: Capability[];
  /** Nice to have: each one present adds to the score. */
  prefers?: Capability[];
  /** Warehouses: minimum tonnes. */
  minCapacity?: number;
  transporterKind?: 'fleet' | 'driver';
}

export interface Match {
  provider: Provider;
  score: number;
  why: string;
}

function covers(p: Provider, token: string): boolean {
  return p.serves.some((s) => s === token || (s.endsWith('-*') && token.startsWith(s.slice(0, -1))));
}

export const WEIGHTS = { onTime: 0.45, rating: 0.2, response: 0.2, prefers: 0.15 };

export function scoreProvider(p: Provider, prefers: Capability[] = []): number {
  const onTime = Math.min(1, Math.max(0, (p.onTimePct - 80) / 20));
  const rating = Math.min(1, Math.max(0, (p.rating - 3.5) / 1.5));
  const response = Math.min(1, Math.max(0, 1 - p.responseHrs / 12));
  const pref = prefers.length ? prefers.filter((c) => p.capabilities.includes(c)).length / prefers.length : 1;
  return Math.round(100 * (WEIGHTS.onTime * onTime + WEIGHTS.rating * rating + WEIGHTS.response * response + WEIGHTS.prefers * pref) * 10) / 10;
}

/** A sentence from the provider's own fields, in a fixed template. */
export function whyRecommended(p: Provider, q: MatchQuery): string {
  const parts: string[] = [];
  const caps = q.needs.concat(q.prefers ?? []).filter((c) => p.capabilities.includes(c));
  if (caps.length) parts.push(caps.map((c) => CAPABILITY_LABEL[c]).join(', '));
  parts.push(`${p.onTimePct}% on time (90 days, demo data)`);
  parts.push(`replies in about ${p.responseHrs < 1 ? `${Math.round(p.responseHrs * 60)} min` : `${p.responseHrs} h`}`);
  if (p.category === 'transporter') parts.push(p.kind === 'driver' ? `1 truck${p.vehicleNo ? `, ${p.vehicleNo}` : ''}` : `${p.capacity} trucks available`);
  if (p.category === 'warehouse') parts.push(`${p.capacity.toLocaleString('en-IN')} t space`);
  if (p.badges[0]) parts.push(p.badges[0]);
  return parts.join(' · ');
}

export function match(q: MatchQuery, pool: Provider[] = PROVIDERS): Match[] {
  return pool
    .filter(
      (p) =>
        q.categories.includes(p.category) &&
        q.covers.every((t) => covers(p, t)) &&
        q.needs.every((c) => p.capabilities.includes(c)) &&
        (q.minCapacity == null || p.capacity >= q.minCapacity) &&
        (q.transporterKind == null || p.kind === q.transporterKind),
    )
    .map((provider) => ({ provider, score: scoreProvider(provider, q.prefers), why: whyRecommended(provider, q) }))
    .sort((a, b) => b.score - a.score || a.provider.id.localeCompare(b.provider.id));
}

export interface Allocation {
  provider: Provider;
  units: number;
}

/**
 * Cover a number of trucks: fleets in score order first, then owner-drivers. The last
 * pick takes only what is still needed. Returns what was allocated, even if short.
 */
export function coverCapacity(matches: Match[], needed: number): { allocations: Allocation[]; covered: number; needed: number } {
  const ordered = [...matches.filter((m) => m.provider.kind !== 'driver'), ...matches.filter((m) => m.provider.kind === 'driver')];
  const allocations: Allocation[] = [];
  let left = needed;
  for (const m of ordered) {
    if (left <= 0) break;
    const units = Math.min(m.provider.capacity, left);
    if (units <= 0) continue;
    allocations.push({ provider: m.provider, units });
    left -= units;
  }
  return { allocations, covered: needed - Math.max(0, left), needed };
}

export function capacityLine(c: { covered: number; needed: number }): string {
  return `Selected capacity: ${c.covered} / ${c.needed} trucks`;
}
