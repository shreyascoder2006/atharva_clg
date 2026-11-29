import { Box, FileText, Link2, Radio, Send, ShieldCheck, Snowflake, Sparkles, Thermometer } from 'lucide-react';

import { FLEET } from '@/data/fleet';
import { ULIP } from '@/data/shipment';
import type { Role, ShipmentId } from '@/data/shipment';
import { formatDuration, formatKg, formatStamp, formatUsd } from '@/lib/format';
import { SURAT } from '@/lib/fleet';
import { batonAt, escrowStatus, milestoneStatuses, type Schedule } from '@/lib/schedule';
import { usePlanFor, useScheduleFor, useShipment, type ShipmentState } from '@/store/shipment';
import { shipmentDetails, type ActionSpec, type Kpi, type PanelModel } from './panelModel';
import { toneText } from './tone';

/**
 * Panel model for the two secondary shipments: each shipment's own parties, actions,
 * KPIs, documents and escrow, in the same shape as the flagship's.
 */
export function useFleetPanel(id: Exclude<ShipmentId, 'SHP-2611-0482'>, role: Role): PanelModel {
  const schedule = useScheduleFor(id);
  const plan = usePlanFor(id);
  const st = useShipment();
  const def = FLEET[id];
  const statuses = milestoneStatuses(schedule, st.nowH, st.nowH);
  const escrow = def.escrow.find((e) => e.id === role)!;
  const esc = escrowStatus(statuses[escrow.trigger]);
  const baton = batonAt(schedule, st.nowH, st.nowH);

  const roleKpis = kpisFor(id, role, schedule, st);
  const kpis: Kpi[] = [
    ...roleKpis.slice(0, 3),
    {
      key: 'escrow',
      label: `Escrow ${escrow.triggerLabel}`,
      value: `${escrow.amount} · ${esc === 'released' ? 'Released' : esc === 'blocked' ? 'Blocked' : 'Locked'}`,
      tone: esc === 'released' ? 'emerald' : esc === 'blocked' ? 'crimson' : undefined,
      mono: true,
    },
  ];
  const extra = roleKpis.slice(3).map((k) => ({ key: k.key, label: k.label, value: k.value, mono: k.mono }));

  const held = id === 'SHP-2611-0494' && st.hold0494 === 'active';
  const canAct = role === 'broker' || role === 'exporter';
  return {
    baton: { role: baton.role, task: baton.task, mine: baton.role === role },
    next: NEXT[id][role],
    alerts: held
      ? [
          {
            id: 'hold',
            tone: 'crimson',
            title: 'Customs hold · RMS examination at Mundra',
            detail: (
              <>
                Scanner density suggests textured yarn (5402.33) against the declared FDY (5402.47). Unanswered, the box misses the{' '}
                <span className="num">+{SURAT.cutoffH}h</span> cutoff and rolls <span className="num">{SURAT.nextSailingShiftH}h</span>.
              </>
            ),
            action: canAct
              ? { id: 'rms-brief', label: 'Answer the RMS query with an AI brief', icon: <Sparkles size={14} />, onClick: st.resolveHold0494, primary: true }
              : undefined,
          },
        ]
      : [],
    actions: actionsFor(id, role, st),
    kpis,
    details: shipmentDetails(def, schedule, plan, kpis, extra),
    note:
      id === 'SHP-2611-0519' ? (
        <span className="flex items-center gap-2">
          <Snowflake size={14} className="shrink-0" style={{ color: toneText('sky') }} />
          <span>
            Cold chain nominal · logger <span className="num">4.6 °C</span> in a <span className="num">2–8 °C</span> band, no excursions
          </span>
        </span>
      ) : undefined,
    docs: def.documents,
    mismatchDocs: [],
    xray: false,
  };
}

const NEXT: Record<Exclude<ShipmentId, 'SHP-2611-0482'>, Record<Role, string>> = {
  'SHP-2611-0519': {
    exporter: 'Release CAD documents on delivery at Mörfelden',
    forwarder: 'Pre-clear EU import before SKB 761 lands',
    broker: 'Export clearance is on file; nothing outstanding',
    transporter: 'Trip closed at the BLR cargo terminal',
  },
  'SHP-2611-0494': {
    exporter: 'Back the RMS query with the yarn datasheet',
    forwarder: 'Hold the 112E slot until LEO lands',
    broker: 'Answer the RMS query to lift the hold',
    transporter: 'Trip closed at Mundra MICT',
  },
};

function actionsFor(id: ShipmentId, role: Role, st: ShipmentState): ActionSpec[] {
  const toast = (title: string, body: string) => () => st.pushToast({ tone: 'cobalt', title, body });
  const held = st.hold0494 === 'active';
  if (id === 'SHP-2611-0519') {
    const common: Record<Role, ActionSpec[]> = {
      exporter: [
        { id: 'share', label: 'Share live tracking link with buyer', icon: <Link2 size={14} />, onClick: st.shareLink },
        { id: 'logger', label: 'Download cold-chain logger report', icon: <Thermometer size={14} />, onClick: toast('Logger report ready', 'TL-0519 · 4.6 °C mean, 0 excursions, 2–8 °C band.') },
      ],
      forwarder: [
        { id: 'uld', label: 'ULD built & screened', icon: <Box size={14} />, onClick: () => {}, done: 'ULD built & screened · 2 × PMC' },
        { id: 'ics2', label: 'Pre-alert EU import (ICS2 filing)', icon: <Send size={14} />, onClick: toast('ICS2 pre-alert filed', 'Entry summary lodged for SKB 761 · FRA.'), primary: true },
        { id: 'pulse', label: 'Watch flight & connector feeds', icon: <Radio size={14} />, onClick: () => st.setLens('ulip') },
      ],
      broker: [
        { id: 'leo', label: 'Air cargo LEO', icon: <ShieldCheck size={14} />, onClick: () => {}, done: 'Air cargo LEO granted · SB 5508371' },
        { id: 'copy', label: 'Download LEO copy', icon: <FileText size={14} />, onClick: toast('LEO copy downloaded', 'SB 5508371 · out of charge at BLR air cargo.') },
      ],
      transporter: [
        { id: 'gate', label: 'Gate-in', icon: <ShieldCheck size={14} />, onClick: () => {}, done: 'Gate-in confirmed at BLR cargo' },
        { id: 'pay', label: 'Escrow', icon: <ShieldCheck size={14} />, onClick: () => {}, done: 'Escrow released · ₹9,800' },
      ],
    };
    return common[role];
  }
  const surat: Record<Role, ActionSpec[]> = {
    exporter: [
      {
        id: 'datasheet',
        label: 'Send yarn datasheet to the CHA',
        icon: <FileText size={14} />,
        onClick: toast('Datasheet shared', 'FDY technical datasheet sent to Kutch Maritime for the RMS reply.'),
        disabled: !held && 'Hold already lifted',
      },
      { id: 'share', label: 'Share live tracking link with buyer', icon: <Link2 size={14} />, onClick: st.shareLink },
      { id: 'twin', label: 'Inspect 3D cargo twin', icon: <Box size={14} />, onClick: st.startDive },
    ],
    forwarder: [
      {
        id: 'slot',
        label: 'Hold the 112E slot until LEO',
        icon: <ShieldCheck size={14} />,
        onClick: toast('Slot held', 'MV Kutch Pioneer 112E slot held until cutoff.'),
        done: !held && 'Slot confirmed on 112E',
      },
      { id: 'twin', label: 'Inspect 3D cargo twin', icon: <Box size={14} />, onClick: st.startDive },
    ],
    broker: [
      {
        id: 'rms',
        label: 'Answer RMS query with AI classification brief',
        icon: <Sparkles size={14} />,
        onClick: st.resolveHold0494,
        primary: held,
        done: !held && 'RMS hold lifted · LEO granted',
      },
      { id: 'icegate', label: 'Open ICEGATE status (SB 5512094)', icon: <Radio size={14} />, onClick: () => st.setLens('ulip') },
    ],
    transporter: [
      { id: 'gate', label: 'Gate-in', icon: <ShieldCheck size={14} />, onClick: () => {}, done: 'Gate-in confirmed at Mundra MICT' },
      { id: 'pay', label: 'Escrow', icon: <ShieldCheck size={14} />, onClick: () => {}, done: 'Escrow released · ₹31,400' },
    ],
  };
  return surat[role];
}

function kpisFor(id: ShipmentId, role: Role, schedule: Schedule, st: ShipmentState): Kpi[] {
  const def = FLEET[id];
  const now = st.nowH;
  const eta = (h: number) => formatStamp(h, def.destTz).slice(0, 16);
  if (id === 'SHP-2611-0519') {
    const k: Record<Role, Kpi[]> = {
      exporter: [
        { key: 'value', label: 'Invoice value', value: formatUsd(def.valueUsd), mono: true },
        { key: 'eta', label: 'Buyer ETA', value: eta(schedule.deliveredH), mono: true },
        { key: 'co2', label: 'Scope 3 CO₂e', value: formatKg(schedule.co2Kg), mono: true },
        { key: 'incoterm', label: 'Incoterm', value: def.incoterm },
      ],
      forwarder: [
        { key: 'flight', label: 'Flight', value: def.carrier },
        { key: 'ata', label: 'Lands Frankfurt in', value: schedule.ataH > now ? formatDuration(schedule.ataH - now) : 'Landed', mono: true },
        { key: 'uld', label: 'ULDs', value: def.unit.equipment },
        { key: 'unit', label: 'HAWB', value: def.unit.ref, mono: true },
      ],
      broker: [
        { key: 'sb', label: 'Shipping Bill', value: 'SB 5508371', mono: true },
        { key: 'leo', label: 'LEO', value: 'Granted' },
        { key: 'rms', label: 'RMS lane', value: 'Facilitation' },
        { key: 'hs', label: 'HS code', value: def.hsCode, mono: true },
      ],
      transporter: [
        { key: 'truck', label: 'Truck', value: 'KA01 AR 7719', mono: true },
        { key: 'gate', label: 'Gate-in', value: 'Done' },
        { key: 'reefer', label: 'Reefer set-point', value: '5.0 °C', mono: true },
        { key: 'fastag', label: 'FASTag', value: `${ULIP[0].latencyMs}ms · live`, mono: true },
      ],
    };
    return k[role];
  }
  const held = st.hold0494 === 'active';
  const cutoffIn = SURAT.cutoffH - now;
  const k: Record<Role, Kpi[]> = {
    exporter: [
      { key: 'value', label: 'Invoice value', value: formatUsd(def.valueUsd), mono: true },
      { key: 'eta', label: 'Buyer ETA', value: eta(schedule.deliveredH), mono: true, tone: schedule.rolled ? 'amber' : undefined },
      { key: 'co2', label: 'Scope 3 CO₂e', value: formatKg(schedule.co2Kg), mono: true },
      { key: 'incoterm', label: 'Incoterm', value: def.incoterm },
    ],
    forwarder: [
      { key: 'vessel', label: 'Vessel', value: def.carrier },
      {
        key: 'cutoff',
        label: 'Cutoff in',
        value: schedule.rolled ? 'Rolls to next sailing' : formatDuration(Math.max(0, cutoffIn)),
        mono: true,
        tone: schedule.rolled ? 'crimson' : cutoffIn < 6 ? 'amber' : undefined,
      },
      { key: 'atd', label: 'ATD Mundra', value: formatStamp(schedule.byId.atd.plannedH).slice(4, 16), mono: true },
      { key: 'booking', label: 'Booking', value: 'AGL-112E-0494', mono: true },
    ],
    broker: [
      { key: 'sb', label: 'Shipping Bill', value: 'SB 5512094', mono: true },
      { key: 'rms', label: 'RMS lane', value: held ? 'Examination' : 'Cleared', tone: held ? 'crimson' : undefined },
      { key: 'leo', label: 'LEO', value: held ? 'Withheld' : 'Granted', tone: held ? 'crimson' : undefined },
      { key: 'hs', label: 'HS code', value: def.hsCode, mono: true },
    ],
    transporter: [
      { key: 'truck', label: 'Truck', value: 'GJ05 BX 2207', mono: true },
      { key: 'gate', label: 'Gate-in', value: 'Done' },
      { key: 'eway', label: 'e-Way Bill', value: 'Closed at gate' },
      { key: 'fastag', label: 'FASTag', value: `${ULIP[0].latencyMs}ms · live`, mono: true },
    ],
  };
  return k[role];
}
