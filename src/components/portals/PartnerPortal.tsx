/**
 * The partner's side of the story. When a replayed request lands, a window opens over
 * the workspace showing that (fictional) partner's own system: its inbox, the request
 * opened by their staff, and their reply. The autopilot's panel stays docked on the
 * right, so the request leaving our platform and the reply coming back can be watched
 * side by side.
 *
 * It is a different company's software, so it has its own look (see brands.ts), a
 * browser frame with a reserved `.example` address, and a strip in the platform's own
 * style that says whose screen this is and that it is simulated. Read-only: the
 * partner's buttons are theirs, so they are shown, never pressable.
 */
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeftRight, ChevronLeft, ChevronRight, Lock, RotateCw, X } from 'lucide-react';

import { getScript } from '@/autopilot/controller';
import { shippingBillView } from '@/autopilot/integrations/shippingBill';
import { oceanView, roadView, type PortalKind } from '@/autopilot/portals';
import { useAutopilot, type OutboundRequest, type PortalPhase, type PortalView } from '@/autopilot/store';
import { useIsMobile } from '@/components/shell/layout';
import { PROVIDER_BY_ID } from '@/data/providers';
import { brandFor } from './brands';
import { CustomsPortal } from './CustomsPortal';
import { OceanPortal } from './OceanPortal';
import { RoadPortal } from './RoadPortal';

/** The two places in a portal the partner's own cursor visits. */
export type PartnerTarget = 'row' | 'action';
export type TargetRef = (name: PartnerTarget) => (el: HTMLElement | null) => void;

export function PartnerPortal() {
  const view = useAutopilot((s) => s.portal);
  return createPortal(<AnimatePresence>{view && <PortalWindow key={`${view.requestId}-${view.manual}`} view={view} />}</AnimatePresence>, document.body);
}

function PortalWindow({ view }: { view: PortalView }) {
  const record = useAutopilot((s) => s.outbound.find((o) => o.id === view.requestId));
  const intent = useAutopilot((s) => s.brief.intent);
  const answers = useAutopilot((s) => s.brief.answers);
  const invoice = useAutopilot((s) => s.ws.invoice);
  const mobile = useIsMobile();
  const bodyRef = useRef<HTMLDivElement>(null);
  const targets = useRef<Partial<Record<PartnerTarget, HTMLElement | null>>>({});
  const target: TargetRef = (name) => (el) => {
    targets.current[name] = el;
  };
  if (!record) return null;

  const request = getScript()?.requests[view.gate] ?? null;
  const provider = PROVIDER_BY_ID[record.providerId];
  const brand = brandFor(provider, view.kind, record.providerName);
  const road = view.kind === 'road' ? roadView(record, request, view.phase) : null;
  const ocean = view.kind === 'ocean' ? oceanView(record, request, intent, view.phase) : null;
  const customs = view.kind === 'customs' && intent ? shippingBillView({ record, request, intent, answers, invoice, phase: view.phase, now: record.reply?.at ?? record.sentAt }) : null;
  const ref = road?.ref ?? ocean?.ref ?? customs?.ref ?? '';
  const section = PATH[view.kind];
  const path = view.phase === 'inbox' ? `/${section[0]}` : `/${section[1]}/${ref}`;
  const close = () => useAutopilot.getState().setPortal(null);

  return (
    <motion.section
      data-autopilot-ui
      data-testid="partner-portal"
      data-kind={view.kind}
      data-phase={view.phase}
      aria-label={`${record.providerName}: their own system (simulated)`}
      className={
        mobile
          ? 'fixed inset-0 z-[72] flex flex-col overflow-hidden bg-[#0b1120]'
          : 'fixed top-3 bottom-[calc(var(--navb,0px)+12px)] z-[72] flex flex-col overflow-hidden rounded-[16px] bg-[#0b1120] shadow-[0_30px_80px_-24px_rgb(2_6_23/0.75),0_0_0_1px_rgb(255_255_255/0.08)]'
      }
      style={mobile ? undefined : { right: 'calc(var(--ap-w, 0px) + 12px)', width: 'min(880px, calc(100vw - var(--rail, 0px) - var(--ap-w, 0px) - 36px))' }}
      initial={{ opacity: 0, x: mobile ? 0 : 40, y: mobile ? 30 : 0 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      exit={{ opacity: 0, x: mobile ? 0 : 30, y: mobile ? 20 : 0 }}
      transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
    >
      <Strip view={view} record={record} onClose={close} />
      <BrowserBar host={brand.host} path={path} />
      <div ref={bodyRef} className="relative min-h-0 flex-1 overflow-hidden" style={{ ...brand.vars, fontFamily: 'var(--pt-font)', color: 'var(--pt-ink)' }}>
        {road && <RoadPortal view={road} phase={view.phase} brand={brand} record={record} target={target} />}
        {ocean && <OceanPortal view={ocean} phase={view.phase} brand={brand} record={record} target={target} />}
        {customs && <CustomsPortal view={customs} phase={view.phase} brand={brand} record={record} target={target} />}
        {!view.manual && <PartnerCursor bodyRef={bodyRef} targets={targets} phase={view.phase} kind={view.kind} />}
      </div>
    </motion.section>
  );
}

/** The address bar's path: the inbox, then the opened request. */
const PATH: Record<PortalKind, [inbox: string, item: string]> = { road: ['inbox', 'requests'], customs: ['jobs', 'jobs'], ocean: ['quotes', 'quotes'] };

/* --- The strip in the platform's own style: whose screen this is --------------------- */

const DESK: Record<PortalKind, string> = { road: 'dispatch desk', customs: 'clearance desk', ocean: 'booking portal' };
const OPENS: Record<PortalKind, string> = {
  road: 'Their dispatcher opens it and checks the load',
  customs: 'Their broker opens the shipping bill draft and checks it',
  ocean: 'Their sales desk opens it and prices the lane',
};

function caption(view: PortalView, record: OutboundRequest): string {
  const who = record.providerName;
  const desk = DESK[view.kind];
  if (view.manual) return `${who}'s ${desk}, as it stands now`;
  if (view.phase === 'inbox') return view.kind === 'customs' ? `The shipping bill draft lands on ${who}'s ${desk}` : `Your request lands in ${who}'s ${desk}`;
  if (view.phase === 'detail') return OPENS[view.kind];
  if (record.status === 'sent') return 'Still reviewing: their reply will appear in your mission log';
  const verb = record.status === 'declined' ? 'They decline' : record.status === 'quoted' ? 'They send a quote' : 'They accept';
  return `${verb}. The reply flows back to your mission log`;
}

function Strip({ view, record, onClose }: { view: PortalView; record: OutboundRequest; onClose: () => void }) {
  return (
    <div className="flex items-center gap-2.5 border-b border-white/10 px-3.5 py-2 text-[11.5px] text-slate-200">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-gold/15 text-gold">
        <ArrowLeftRight size={12} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="eyebrow text-[9.5px] text-slate-400">Partner&apos;s side · their own system</div>
        <motion.div key={caption(view, record)} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} className="truncate font-medium text-slate-100">
          {caption(view, record)}
          {view.phase === 'reply' && record.status !== 'sent' && !view.manual && <span className="ml-1 text-gold">→</span>}
        </motion.div>
      </div>
      <span className="hidden shrink-0 rounded-full border border-violet/40 bg-violet/15 px-2 py-0.5 text-[10.5px] font-medium text-violet-200 sm:inline">Simulated · fictional company</span>
      <button onClick={onClose} aria-label="Close partner portal" className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white">
        <X size={14} />
      </button>
    </div>
  );
}

function BrowserBar({ host, path }: { host: string; path: string }) {
  return (
    <div className="flex items-center gap-2 bg-[#e7ebef] px-3 py-1.5 text-[11.5px] text-slate-600" aria-hidden>
      <span className="flex gap-1.5">
        <i className="h-2.5 w-2.5 rounded-full bg-[#f2675f]" />
        <i className="h-2.5 w-2.5 rounded-full bg-[#f5bd4f]" />
        <i className="h-2.5 w-2.5 rounded-full bg-[#5ccc5a]" />
      </span>
      <span className="ml-1 hidden items-center gap-1 text-slate-400 sm:flex">
        <ChevronLeft size={14} />
        <ChevronRight size={14} />
        <RotateCw size={12} />
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md bg-white px-2.5 py-1 shadow-[inset_0_0_0_1px_rgb(15_23_42/0.08)]">
        <Lock size={11} className="shrink-0 text-slate-500" />
        <span className="truncate">
          <span className="text-slate-400">https://</span>
          <span className="text-slate-800">{host}</span>
          <span className="text-slate-400">{path}</span>
        </span>
      </span>
    </div>
  );
}

/* --- The partner's own cursor --------------------------------------------------------- */

const CURSOR_LABEL: Record<PortalKind, string> = { road: 'Dispatcher (simulated)', customs: 'Broker (simulated)', ocean: 'Sales desk (simulated)' };

/**
 * A second, smaller cursor in the portal's accent colour: the partner's staff, not the
 * autopilot. It walks to the new request, clicks it open, then hovers the reply button
 * and clicks it when the reply goes out. Each phase change is one click.
 */
/** Width the cursor's label needs to the right of the pointer, in px. */
const LABEL_ROOM = 170;

function PartnerCursor({
  bodyRef,
  targets,
  phase,
  kind,
}: {
  bodyRef: RefObject<HTMLDivElement | null>;
  targets: RefObject<Partial<Record<PartnerTarget, HTMLElement | null>>>;
  phase: PortalPhase;
  kind: PortalKind;
}) {
  const reduced = useReducedMotion();
  const [pos, setPos] = useState<{ x: number; y: number; flip: boolean } | null>(null);
  const [clicks, setClicks] = useState(0);
  const started = useRef(false);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const place = () => {
      const el = targets.current?.[phase === 'inbox' ? 'row' : 'action'];
      if (!el) return;
      const b = body.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const x = r.left - b.left + Math.min(r.width / 2, 140);
      // Near the right edge the label goes to the left of the pointer, so it stays inside.
      setPos({ x, y: r.top - b.top + r.height / 2, flip: x > body.clientWidth - LABEL_ROOM });
    };
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (!started.current) {
      started.current = true;
      timers.push(setTimeout(() => setPos({ x: body.clientWidth * 0.78, y: body.clientHeight * 0.86, flip: body.clientWidth * 0.22 < LABEL_ROOM }), 0));
      timers.push(setTimeout(place, 380));
    } else {
      // The click that moved the story on happens where the cursor already is.
      timers.push(setTimeout(() => setClicks((c) => c + 1), 0));
      if (phase !== 'reply') timers.push(setTimeout(place, 480));
    }
    return () => timers.forEach(clearTimeout);
  }, [phase, bodyRef, targets]);

  if (!pos) return null;
  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 z-20"
      initial={false}
      animate={{ x: pos.x, y: pos.y }}
      transition={{ duration: reduced ? 0 : 0.75, ease: [0.45, 0, 0.2, 1] }}
    >
      {clicks > 0 && (
        <motion.span
          key={clicks}
          className="absolute -top-[16px] -left-[16px] h-8 w-8 rounded-full border-2 border-[var(--pt-accent)]"
          initial={{ scale: 0.3, opacity: 0.9 }}
          animate={{ scale: reduced ? 1 : 1.6, opacity: 0 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
        />
      )}
      <svg width={30} height={30} viewBox="0 0 32 32" className="-translate-x-[4px] -translate-y-[3px] drop-shadow-[0_4px_10px_rgb(15_23_42/0.35)]">
        <path d="M6 3.5 L26 15.2 L16.6 17.4 L12.4 27 Z" fill="var(--pt-accent)" stroke="var(--pt-ink)" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
      <span className={`absolute top-[2px] ${pos.flip ? 'right-[30px]' : 'left-[24px]'} rounded-full bg-[var(--pt-ink)] px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap text-white shadow-[0_6px_14px_-6px_rgb(0_0_0/0.5)]`}>
        {CURSOR_LABEL[kind]}
      </span>
    </motion.div>
  );
}
