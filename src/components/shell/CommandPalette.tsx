import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Earth, FileCheck2, Handshake, Leaf, MessagesSquare, Package, Search, Ship, Truck, Video, Wallet, type LucideIcon } from 'lucide-react';
import { create } from 'zustand';

import { FLEET } from '@/data/fleet';
import { LIVE_VIEWS } from '@/data/liveViews';
import { WATCHLIST } from '@/data/portfolio';
import { SHIPMENT_IDS } from '@/data/shipment';
import { VIEWS, type ViewId } from '@/lib/routes';
import { useShipment } from '@/store/shipment';

/** Open state, so the header's search field and the shortcut share one palette. */
export const usePalette = create<{ open: boolean; setOpen: (open: boolean) => void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

const VIEW_ICON: Record<ViewId, LucideIcon> = {
  tower: Earth,
  shipments: Package,
  documents: FileCheck2,
  partners: Handshake,
  comms: MessagesSquare,
  financials: Wallet,
  integrations: Leaf,
};

interface Item {
  id: string;
  group: 'Workspaces' | 'Shipments' | 'Live views';
  icon: LucideIcon;
  title: string;
  sub: string;
  keywords: string;
  run: () => void;
}

/** The search field that opens the palette, for page headers. */
export function SearchField({ className = '' }: { className?: string }) {
  const setOpen = usePalette((s) => s.setOpen);
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <button
      onClick={() => setOpen(true)}
      className={`glass flex h-10 w-[260px] items-center gap-2 rounded-xl px-3 text-left text-[12.5px] text-subtle transition-colors hover:text-ink max-xl:w-[200px] ${className}`}
      aria-label="Search shipments, workspaces and live views"
    >
      <Search size={14} aria-hidden />
      <span className="flex-1 truncate">Search shipments, ports…</span>
      <kbd className="num rounded-md px-1.5 py-px text-[10px] shadow-[inset_0_0_0_1px_var(--hud-ring)]">{mac ? '⌘K' : 'Ctrl K'}</kbd>
    </button>
  );
}

/**
 * ⌘K / Ctrl+K: jump to any workspace, shipment or live view by typing. Arrow keys move,
 * Enter opens, Esc closes. On the Control Tower itself ⌘K opens the shipment switcher, and
 * the palette is reached from the dashboards' search field or from a live view.
 */
export function CommandPalette() {
  const open = usePalette((s) => s.open);
  const setOpen = usePalette((s) => s.setOpen);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        // On the Control Tower the shortcut belongs to the shipment switcher.
        const s = useShipment.getState();
        if (s.view === 'tower' && !s.live) return;
        e.preventDefault();
        setOpen(!usePalette.getState().open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  return <AnimatePresence>{open && <Palette onClose={() => setOpen(false)} />}</AnimatePresence>;
}

/** The open palette. Mounted fresh each time, so the query and selection start empty. */
function Palette({ onClose }: { onClose: () => void }) {
  const setOpen = (o: boolean) => {
    if (!o) onClose();
  };
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);

  const items = useMemo<Item[]>(() => {
    const st = useShipment.getState;
    const go = (fn: () => void) => () => {
      if (st().live) st().exitLive();
      fn();
    };
    return [
      ...VIEWS.map((v) => ({
        id: `view:${v.id}`,
        group: 'Workspaces' as const,
        icon: VIEW_ICON[v.id],
        title: v.label,
        sub: v.title,
        keywords: `${v.label} ${v.title} ${v.group}`,
        run: go(() => st().setView(v.id)),
      })),
      ...SHIPMENT_IDS.map((id) => {
        const f = FLEET[id];
        return {
          id: `shp:${id}`,
          group: 'Shipments' as const,
          icon: Package,
          title: id,
          sub: `${f.origin} → ${f.destination} · ${f.cargo}`,
          keywords: `${id} ${f.origin} ${f.destination} ${f.cargo} ${f.unit.ref}`,
          run: go(() => st().trackShipment(id)),
        };
      }),
      ...WATCHLIST.map((w) => ({
        id: `shp:${w.id}`,
        group: 'Shipments' as const,
        icon: Package,
        title: w.id,
        sub: `${w.origin} → ${w.destination} · ${w.direction}`,
        keywords: `${w.id} ${w.origin} ${w.destination}`,
        run: go(() => st().trackShipment(w.id)),
      })),
      ...LIVE_VIEWS.map((v) => ({
        id: `live:${v.id}`,
        group: 'Live views' as const,
        icon: v.kind === 'port' ? Ship : Truck,
        title: v.name,
        sub: `${v.sub} · ${v.activity}`,
        keywords: `${v.name} ${v.sub} ${v.code ?? ''} live view 3d ${v.kind}`,
        run: () => st().enterLive(v.id),
      })),
    ];
  }, []);

  const shown = useMemo(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = items.filter((it) => terms.every((t) => it.keywords.toLowerCase().includes(t) || it.title.toLowerCase().includes(t)));
    if (terms.length) return hit.slice(0, 40);
    // Nothing typed: every workspace and live view, and the live shipments first.
    return [...items.filter((it) => it.group === 'Workspaces'), ...items.filter((it) => it.group === 'Shipments').slice(0, 5), ...items.filter((it) => it.group === 'Live views')];
  }, [items, q]);

  const run = (it: Item | undefined) => {
    if (!it) return;
    setOpen(false);
    it.run();
  };

  let lastGroup = '';
  return (
        <motion.div
          className="fixed inset-0 z-[80] flex items-start justify-center bg-[rgb(3_6_14/0.55)] px-4 pt-[12vh] backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <motion.div
            role="dialog"
            aria-label="Command palette"
            className="glass-strong w-full max-w-[620px] overflow-hidden rounded-2xl"
            initial={{ y: -8, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: -8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--color-hairline)] px-4">
              <Search size={16} className="text-subtle" aria-hidden />
              <input
                autoFocus
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSel(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSel((s) => Math.min(shown.length - 1, s + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSel((s) => Math.max(0, s - 1));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    run(shown[sel]);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpen(false);
                  }
                }}
                placeholder="Search a shipment, container, port or workspace…"
                className="h-13 flex-1 bg-transparent py-4 text-[14px] text-ink outline-none"
                aria-label="Search"
              />
              <kbd className="num rounded-md px-1.5 py-px text-[10px] text-subtle shadow-[inset_0_0_0_1px_var(--hud-ring)]">Esc</kbd>
            </div>
            <div className="scroll-quiet max-h-[52vh] overflow-y-auto p-1.5" role="listbox">
              {shown.length === 0 && <div className="px-3 py-6 text-center text-[12.5px] text-muted">Nothing matches “{q}”.</div>}
              {shown.map((it, i) => {
                const header: ReactNode = it.group !== lastGroup ? <div className="eyebrow px-2.5 pt-2.5 pb-1 text-[9.5px] text-subtle">{it.group}</div> : null;
                lastGroup = it.group;
                const Icon = it.group === 'Live views' ? Video : it.icon;
                return (
                  <div key={it.id}>
                    {header}
                    <button
                      role="option"
                      aria-selected={i === sel}
                      onMouseEnter={() => setSel(i)}
                      onClick={() => run(it)}
                      className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors ${i === sel ? 'bg-gold/[0.12] shadow-[inset_0_0_0_1px_rgb(232_181_74/0.25)]' : ''}`}
                    >
                      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${i === sel ? 'text-gold' : 'text-muted'} shadow-[inset_0_0_0_1px_var(--hud-ring)]`}>
                        <Icon size={15} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className={`block text-[13px] font-semibold text-ink ${it.group === 'Shipments' ? 'num' : ''}`}>{it.title}</span>
                        <span className="block truncate text-[11.5px] text-muted">{it.sub}</span>
                      </span>
                      {i === sel && <ArrowRight size={14} className="text-gold" aria-hidden />}
                    </button>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
  );
}
