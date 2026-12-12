/**
 * The provider directory's filters, as data: which capabilities each tab offers, which
 * fields it shows, and how the typed From/To text becomes a matching query.
 */
import type { Capability } from '@/data/providers';
import { findPlaces } from './gazetteer';
import type { MatchQuery } from './matching';
import type { ProviderCategory } from './types';

export const NEEDS: Record<ProviderCategory, Capability[]> = {
  transporter: ['container_20ft', 'container_40ft', 'odc_trailer', 'secure_escort', 'gps_sealed', 'imdg_class1'],
  customs_broker: ['export_clearance', 'import_clearance', 'defence_scomet', 'defence_import', 'aeo'],
  forwarder: ['restricted_cargo', 'imdg_class1', 'breakbulk_roro', 'container_20ft'],
  shipping_line: ['restricted_cargo', 'imdg_class1', 'breakbulk_roro', 'container_20ft'],
  barge: ['barge', 'secure', 'container_20ft'],
  warehouse: ['secure', 'bonded', 'climate'],
};

export const FIELDS: Record<ProviderCategory, { from?: string; to?: string; qty?: string }> = {
  transporter: { from: 'From', to: 'To', qty: 'Trucks needed' },
  customs_broker: { from: 'Port' },
  forwarder: { from: 'Port of loading', to: 'Port of discharge' },
  shipping_line: { from: 'Port of loading', to: 'Port of discharge' },
  barge: { from: 'From', to: 'To' },
  warehouse: { to: 'Region', qty: 'Tonnes to store' },
};

/** Resolve typed place text to the coverage tokens providers list. */
function resolve(text: string): { region: string | null; locode: string | null } {
  const hit = findPlaces(text)[0]?.place;
  if (!hit) return { region: null, locode: null };
  return { region: hit.regionCode, locode: hit.kind === 'port' ? hit.locode : (hit.ports?.assumed ?? null) };
}

export function queryFor(category: ProviderCategory, ws: { from: string; to: string; needs: Capability[]; quantity: string }): MatchQuery {
  const a = resolve(ws.from);
  const b = resolve(ws.to);
  const covers: string[] = [];
  if (category === 'transporter' || category === 'barge') [a.region, b.region].forEach((r) => r && covers.push(r));
  if (category === 'customs_broker' && a.locode) covers.push(a.locode);
  if ((category === 'forwarder' || category === 'shipping_line') && a.locode && b.locode) covers.push(`${a.locode}-${b.locode}`);
  if (category === 'warehouse' && b.region) covers.push(b.region);
  const qty = Number(ws.quantity.replace(/,/g, ''));
  return {
    categories: [category],
    covers,
    needs: ws.needs.filter((n) => NEEDS[category].includes(n)),
    minCapacity: category === 'warehouse' && qty > 0 ? qty : undefined,
  };
}

