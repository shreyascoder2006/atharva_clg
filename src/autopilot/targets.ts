/**
 * Every place the autopilot may act, by id. The UI registers handlers under these ids
 * (useAutopilotTarget); the script refers to them; the engine refuses anything else.
 */
import type { ViewId } from '@/lib/routes';

export const T = {
  nav: (v: ViewId) => `nav.${v}` as const,
  shipments: { newConsignment: 'shipments.newConsignment' },
  consignment: {
    commodity: 'consignment.commodity',
    category: 'consignment.category',
    tonnes: 'consignment.tonnes',
    units: 'consignment.units',
    origin: 'consignment.origin',
    destination: 'consignment.destination',
    create: 'consignment.create',
  },
  documents: { tab: 'documents.tab' },
  compliance: {
    iec: 'compliance.iec',
    gstin: 'compliance.gstin',
    adCode: 'compliance.adCode',
    lut: 'compliance.lut',
    tally: 'compliance.tally',
    drafts: 'compliance.drafts',
    summary: 'compliance.summary',
  },
  partners: {
    tab: 'partners.tab',
    from: 'partners.from',
    to: 'partners.to',
    need: 'partners.need',
    quantity: 'partners.quantity',
    onCarriageMode: 'partners.onCarriageMode',
    select: (providerId: string) => `partners.select.${providerId}` as const,
    review: 'partners.review',
    sailings: 'partners.sailings',
  },
  tower: { track: 'tower.track' },
  summary: { open: 'summary.open' },
} as const;
