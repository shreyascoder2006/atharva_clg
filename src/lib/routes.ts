/**
 * The seven workspaces and their URLs.
 *
 * Routing is a store field kept in step with the address bar by useRouteSync, so a
 * dashboard can be linked to or reloaded directly, and back/forward work. No router
 * library: there are no nested routes or params to justify one.
 */
export type ViewId = 'tower' | 'shipments' | 'documents' | 'partners' | 'comms' | 'financials' | 'integrations';

export type ViewGroup = 'Operations' | 'Trade & partners' | 'Money & impact';

export interface ViewMeta {
  id: ViewId;
  slug: string;
  label: string;
  title: string;
  /** Sidebar section and breadcrumb root. */
  group: ViewGroup;
  /** Who reaches for this workspace, and for what (the page's USE line). */
  use: string;
  /** The problem it takes away (the page's SOLVES line). */
  solves: string;
}

export const VIEWS: ViewMeta[] = [
  {
    id: 'tower',
    slug: '',
    label: 'Control Tower',
    title: 'Control Tower',
    group: 'Operations',
    use: 'Watch every corridor on one globe and drop into a live view of a port or road',
    solves: 'Nobody knowing where the box is, or who holds it',
  },
  {
    id: 'shipments',
    slug: 'shipments',
    label: 'Shipments',
    title: 'Shipments & Fleet Command',
    group: 'Operations',
    use: 'Book, price and track every shipment; open any one on the globe',
    solves: 'Status chased over phone calls and spreadsheets',
  },
  {
    id: 'documents',
    slug: 'documents',
    label: 'Documents',
    title: 'Document Vault & AI X-Ray Studio',
    group: 'Trade & partners',
    use: 'Check invoice, packing list and e-BL against each other before customs does',
    solves: 'Mismatches found at the port, after the cutoff',
  },
  {
    id: 'partners',
    slug: 'partners',
    label: 'Partners',
    title: 'Partner Marketplace & Quotes',
    group: 'Trade & partners',
    use: 'Compare forwarders, hauliers and CHAs on price, reliability and carbon; award the job',
    solves: 'Quotes over email with no way to compare like for like',
  },
  {
    id: 'comms',
    slug: 'comms',
    label: 'Comms',
    title: 'Unified Comms & Escalation Hub',
    group: 'Trade & partners',
    use: 'One thread per shipment for exporter, forwarder, CHA and driver',
    solves: 'Decisions lost across WhatsApp groups and inboxes',
  },
  {
    id: 'financials',
    slug: 'financials',
    label: 'Financials',
    title: 'Financials, Demurrage & Escrow',
    group: 'Money & impact',
    use: 'Landed cost, demurrage clocks and escrow release per shipment',
    solves: 'Detention and demurrage discovered on the invoice',
  },
  {
    id: 'integrations',
    slug: 'integrations',
    label: 'Sustainability & ULIP',
    title: 'Sustainability (Scope 3) & ULIP Hub',
    group: 'Money & impact',
    use: 'Scope 3 emissions per leg and every ULIP feed the platform listens to',
    solves: 'Carbon reports assembled by hand, from stale data',
  },
];

export const VIEW_GROUPS: ViewGroup[] = ['Operations', 'Trade & partners', 'Money & impact'];

export const VIEW_BY_ID = Object.fromEntries(VIEWS.map((v) => [v.id, v])) as Record<ViewId, ViewMeta>;

const base = () => (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');

export function pathForView(view: ViewId): string {
  return base() + VIEW_BY_ID[view].slug;
}

export function viewFromPath(pathname: string): ViewId {
  const b = base();
  const rest = (pathname.startsWith(b) ? pathname.slice(b.length) : pathname.replace(/^\//, '')).replace(/\/+$/, '');
  return VIEWS.find((v) => v.slug === rest)?.id ?? 'tower';
}
