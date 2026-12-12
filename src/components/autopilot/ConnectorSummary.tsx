/**
 * The mission summary's "Connectors" section: each outside system the run touched, what
 * it gave, and how real it is (a live API, a file import, an official format drafted
 * for a licensed filer, or simulated). Rows with a window reopen it.
 */
import { AppWindow } from 'lucide-react';
import clsx from 'clsx';

import { getScript } from '@/autopilot/controller';
import { roadChecksFor } from '@/autopilot/integrations/connectorData';
import { sailingDay } from '@/autopilot/integrations/sailings';
import { shippingBillView } from '@/autopilot/integrations/shippingBill';
import { invoiceMoney } from '@/autopilot/integrations/tally';
import { useAutopilot, type ConnectorView, type PortalView } from '@/autopilot/store';

type Kind = 'live' | 'file' | 'official' | 'claude' | 'simulated' | 'sample' | 'offline';

const BADGE: Record<Kind, { label: string; cls: string }> = {
  live: { label: 'Live API', cls: 'bg-emerald/12 text-emerald' },
  file: { label: 'File import', cls: 'bg-cobalt/10 text-cobalt' },
  official: { label: 'Official format · draft', cls: 'bg-cobalt/10 text-cobalt' },
  claude: { label: 'Claude', cls: 'bg-emerald/12 text-emerald' },
  simulated: { label: 'Simulated', cls: 'bg-violet/12 text-violet' },
  sample: { label: 'Sample data', cls: 'bg-amber/15 text-amber' },
  offline: { label: 'Offline reader', cls: 'bg-amber/15 text-amber' },
};

interface Row {
  name: string;
  kinds: Kind[];
  detail: string;
  open?: () => void;
}

export function ConnectorSummary() {
  const s = useAutopilot();
  const script = getScript();
  const intent = s.brief.intent ?? script?.intent;
  if (!intent || !script) return null;
  const { ws, outbound } = s;
  const licence = (gate: keyof typeof script.requests) => !!script.requests[gate]?.licenceFlag;
  const openConnector = (c: Omit<ConnectorView, 'phase' | 'manual'>) => {
    s.setSummaryOpen(false);
    s.setConnector({ ...c, phase: 'done', manual: true });
  };
  const openPortal = (p: Omit<PortalView, 'phase' | 'manual'>) => {
    s.setSummaryOpen(false);
    s.setPortal({ ...p, phase: 'reply', manual: true });
  };

  const rows: Row[] = [];
  const inv = ws.invoice;
  rows.push({ name: 'Invoice · Tally', kinds: ['file'], detail: inv ? `${inv.voucherNo}, ${inv.lines.length} lines, ${invoiceMoney(inv, inv.total)} ${inv.currency}` : 'Not imported' });

  const truck = outbound.find((o) => o.gate === 'first_mile' && o.category === 'transporter' && (o.status === 'accepted' || o.status === 'quoted'));
  if (truck) {
    const { vehicles, eway } = roadChecksFor(truck, intent, inv, licence('first_mile'));
    const watch = vehicles.reduce((n, v) => n + v.checks.filter((c) => c.state !== 'ok').length, 0);
    rows.push({
      name: 'Vehicle checks · ULIP VAHAN',
      kinds: ['simulated'],
      detail: `${vehicles.length} of ${truck.providerName}'s trucks, ${watch ? `${watch} to watch` : 'all valid'}`,
      open: () => openConnector({ id: 'road_checks', requestId: truck.id, licenceHeld: licence('first_mile') }),
    });
    rows.push({ name: 'E-way bill', kinds: ['official'], detail: eway.number ? `Generated ${eway.number} (simulated)` : `Part A ready.${eway.heldReason ? ` ${eway.heldReason}` : ''}` });
  }

  const broker = outbound.find((o) => o.gate === 'export_customs' && o.category === 'customs_broker' && o.status === 'accepted');
  if (broker) {
    const sb = shippingBillView({ record: broker, request: script.requests.export_customs ?? null, intent, answers: s.brief.answers, invoice: inv, phase: 'reply', now: broker.reply?.at ?? broker.sentAt });
    rows.push({
      name: 'Shipping bill · to the broker',
      kinds: ['official', 'simulated'],
      detail: sb.filing === 'filed' ? `Filed ${sb.sbNumber} (simulated) by ${sb.broker}` : `Draft ${sb.ref} with ${sb.broker}; filing held`,
      open: () => openPortal({ kind: 'customs', requestId: broker.id, gate: 'export_customs' }),
    });
  }

  if (ws.sailings) {
    const next = ws.sailings.sailings[0];
    rows.push({
      name: `Sailings · ${ws.sailings.carrier}`,
      kinds: [ws.sailings.source === 'live' ? 'live' : 'sample'],
      detail: next ? `${ws.sailings.sailings.length} sailings ${ws.sailings.from} → ${ws.sailings.to}; next ${next.vessel}, ${sailingDay(next.etd)}` : 'No sailings published',
    });
  }

  if (ws.inbox?.outcome) {
    const b = ws.inbox.outcome.booking;
    const line = outbound.find((o) => o.id === ws.inbox?.requestId);
    rows.push({
      name: 'Booking email',
      kinds: [ws.inbox.outcome.source === 'claude' ? 'claude' : 'offline'],
      detail: `${b.bookingRef ?? 'No ref'}, ${b.cutoffs.length} cut-offs added${line ? ` · ${line.providerName}` : ''}`,
      open: line ? () => openConnector({ id: 'email', requestId: line.id, licenceHeld: licence('ocean') }) : undefined,
    });
  }

  return (
    <section data-testid="connector-summary">
      <h3 className="eyebrow mb-2 text-[10px] text-subtle">Connectors</h3>
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.name} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl px-3 py-1.5 text-[12px] shadow-[inset_0_0_0_1px_var(--hud-ring)]">
            <span className="font-semibold text-ink">{r.name}</span>
            {r.kinds.map((k) => (
              <span key={k} className={clsx('rounded-full px-1.5 py-px text-[10px] font-semibold', BADGE[k].cls)}>
                {BADGE[k].label}
              </span>
            ))}
            <span className="min-w-0 flex-1 basis-[200px] text-muted max-sm:basis-full sm:truncate sm:text-right" title={r.detail}>
              {r.detail}
            </span>
            {r.open && (
              <button onClick={r.open} className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold text-cobalt hover:bg-cobalt-soft">
                <AppWindow size={11} /> Open
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
