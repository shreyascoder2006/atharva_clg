/**
 * New consignment: a planned movement of any size, from a few tonnes to a project
 * cargo. Unlike "+ New Shipment" (one box on a lane template, 50–40,000 kg) it books
 * nothing: it creates a record in Fleet Command and on the globe that partners can be
 * asked to quote against. The autopilot fills it; a person can too.
 */
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { PackagePlus, X } from 'lucide-react';

import { describeUnits, unitsFor } from '@/autopilot/planner';
import { useAutopilot } from '@/autopilot/store';
import { T } from '@/autopilot/targets';
import { CARGO_CATEGORIES } from '@/autopilot/types';
import { useShipment } from '@/store/shipment';
import { ghostBtn, primaryBtn, TargetButton, TargetInput, TargetSelect } from './fields';

const CATEGORY_LABEL: Record<(typeof CARGO_CATEGORIES)[number], string> = {
  general: 'General cargo',
  defence_military: 'Defence / military (controlled)',
  explosives: 'Explosives (IMDG Class 1)',
  hazardous: 'Hazardous / dangerous goods',
  perishable: 'Perishable',
  pharma: 'Pharmaceuticals',
};

export function ConsignmentModal() {
  const open = useAutopilot((s) => s.ws.consignmentOpen);
  return createPortal(<AnimatePresence>{open && <Dialog />}</AnimatePresence>, document.body);
}

function Dialog() {
  const f = useAutopilot((s) => s.ws.consignment);
  const setWs = useAutopilot((s) => s.setWs);
  const create = useShipment((s) => s.createConsignment);
  const set = (p: Partial<typeof f>) => setWs((w) => ({ consignment: { ...w.consignment, ...p } }));
  const close = () => setWs({ consignmentOpen: false });
  const tonnes = Number(f.tonnes.replace(/,/g, ''));
  const units = unitsFor(Number.isFinite(tonnes) && tonnes > 0 ? tonnes : 0, f.units === 'breakbulk' ? 'out_of_gauge' : 'container');
  const valid = f.commodity.trim().length > 1 && tonnes > 0 && tonnes <= 100000 && f.origin.trim() && f.destination.trim();
  const controlled = f.category === 'defence_military' || f.category === 'explosives';

  const submit = () => {
    if (!valid) return;
    const id = create({
      cargo: f.commodity.trim(),
      category: f.category,
      tonnes,
      units: describeUnits(units),
      origin: f.origin.trim(),
      destination: f.destination.trim(),
      controlled,
    });
    setWs({ consignmentId: id, consignmentOpen: false });
  };

  return (
    <motion.div className="fixed inset-0 z-[60] grid place-items-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0 bg-[var(--color-studio)]/70 backdrop-blur-md" onClick={close} />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="New consignment"
        initial={{ y: 18, scale: 0.98, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={{ y: 10, opacity: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="glass-strong relative flex max-h-[calc(100vh-32px)] w-[640px] max-w-full flex-col overflow-hidden rounded-[24px]"
      >
        <div className="flex items-center gap-3 border-b border-hairline px-5 py-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-cobalt/12 text-cobalt">
            <PackagePlus size={17} />
          </span>
          <div className="flex-1 leading-tight">
            <div className="text-[15px] font-semibold text-ink">New consignment</div>
            <div className="text-[11.5px] text-muted">Plan a movement of any size. Nothing is booked until you choose partners.</div>
          </div>
          <button onClick={close} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-slate-900/5 hover:text-ink" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="scroll-quiet grid grid-cols-2 gap-3 overflow-y-auto px-5 py-4 max-sm:grid-cols-1">
          <TargetInput target={T.consignment.commodity} label="Commodity" value={f.commodity} onChange={(v) => set({ commodity: v })} placeholder="e.g. defence equipment" className="col-span-2 max-sm:col-span-1" />
          <TargetSelect
            target={T.consignment.category}
            label="Cargo category"
            value={f.category as (typeof CARGO_CATEGORIES)[number]}
            options={CARGO_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
            onChange={(v) => set({ category: v })}
          />
          <TargetInput target={T.consignment.tonnes} label="Quantity (tonnes)" value={f.tonnes} onChange={(v) => set({ tonnes: v })} inputMode="decimal" placeholder="1000" mono />
          <TargetSelect
            target={T.consignment.units}
            label="Units"
            value={f.units as 'container20' | 'breakbulk'}
            options={[
              { value: 'container20', label: tonnes > 0 ? `${describeUnits(unitsFor(tonnes, 'container'))} containers` : '20ft containers' },
              { value: 'breakbulk', label: 'Break-bulk / RoRo (out of gauge)' },
            ]}
            onChange={(v) => set({ units: v })}
          />
          <div className="flex items-end">
            <p className="text-[11px] text-subtle">{units.kind === 'container20' && tonnes > 0 ? `${units.count} units at up to 20 t each.` : 'Specialised trailers and a break-bulk or RoRo booking.'}</p>
          </div>
          <TargetInput target={T.consignment.origin} label="Origin" value={f.origin} onChange={(v) => set({ origin: v })} placeholder="Rajkot warehouse" />
          <TargetInput target={T.consignment.destination} label="Destination" value={f.destination} onChange={(v) => set({ destination: v })} placeholder="Paris via Le Havre" />
          {controlled && (
            <p className="col-span-2 rounded-xl bg-amber/10 px-3 py-2 text-[11.5px] text-ink max-sm:col-span-1">
              Controlled cargo. Partners can quote, but booking and dispatch stay disabled until the export licences are uploaded.
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-hairline px-5 py-3">
          <button onClick={close} className={ghostBtn}>
            Cancel
          </button>
          <TargetButton target={T.consignment.create} onPress={submit} disabled={!valid} className={primaryBtn}>
            Create consignment
          </TargetButton>
        </div>
      </motion.div>
    </motion.div>
  );
}
