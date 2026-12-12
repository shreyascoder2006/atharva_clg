/**
 * The commercial invoice, imported from Tally rather than typed again. Tally exports a
 * sales voucher as XML (UTF-16 by default); the file is read here in the browser and
 * nothing is uploaded. "Import demo voucher" reads a fictional voucher in the same XML
 * shape, built from the brief, which is what the autopilot uses in the replay.
 */
import { useRef } from 'react';
import { AlertTriangle, FileUp, Lock, ReceiptText, X } from 'lucide-react';
import clsx from 'clsx';

import { DEMO_FX, invoiceMoney, parseTallyXml, sampleTallyXml, TallyParseError, type ImportedInvoice } from '@/autopilot/integrations/tally';
import { decodeBytes } from '@/autopilot/integrations/xml';
import { useAutopilot } from '@/autopilot/store';
import { T } from '@/autopilot/targets';
import { Card } from '@/components/dash/kit';
import { ghostBtn, TargetButton } from './fields';

const MAX_BYTES = 2_000_000;

export function TallyImport() {
  const intent = useAutopilot((s) => s.brief.intent);
  const answers = useAutopilot((s) => s.brief.answers);
  const invoice = useAutopilot((s) => s.ws.invoice);
  const error = useAutopilot((s) => s.ws.invoiceError);
  const setWs = useAutopilot((s) => s.setWs);
  const file = useRef<HTMLInputElement>(null);

  const read = (xml: string, name: string) => {
    try {
      setWs({ invoice: parseTallyXml(xml, name), invoiceError: null });
    } catch (e) {
      setWs({ invoiceError: e instanceof TallyParseError ? e.message : 'This file could not be read as a Tally XML export.' });
    }
  };

  const demo = () => {
    if (!intent) return;
    const { xml, fileName } = sampleTallyXml(intent, answers);
    read(xml, fileName);
  };

  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_BYTES) return setWs({ invoiceError: 'That file is over 2 MB. Export a single sales voucher from Tally.' });
    read(decodeBytes(await f.arrayBuffer()), f.name);
  };

  return (
    <Card title="Invoice from Tally" eyebrow="Read in your browser from a Tally XML export. Nothing is uploaded.">
      <div className="flex flex-wrap gap-2">
        <TargetButton target={T.compliance.tally} onPress={demo} className={ghostBtn} disabled={!intent}>
          <ReceiptText size={15} /> Import demo voucher
        </TargetButton>
        <button onClick={() => file.current?.click()} className={ghostBtn}>
          <FileUp size={15} /> Upload XML
        </button>
        <input
          ref={file}
          type="file"
          accept=".xml,text/xml,application/xml"
          className="hidden"
          aria-label="Tally XML file"
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {error && (
        <div role="alert" className="mt-3 flex items-start gap-2 rounded-xl bg-crimson/[0.07] px-3 py-2 text-[12px] text-ink">
          <AlertTriangle size={14} className="mt-px shrink-0 text-crimson" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setWs({ invoiceError: null })} aria-label="Dismiss" className="text-subtle hover:text-ink">
            <X size={13} />
          </button>
        </div>
      )}
      <div className="mt-3">{invoice ? <InvoicePreview inv={invoice} /> : <p className="text-[12px] text-muted">No invoice yet. In Tally: open the sales voucher, Export, format XML. Then upload it here.</p>}</div>
    </Card>
  );
}

function InvoicePreview({ inv }: { inv: ImportedInvoice }) {
  return (
    <div data-testid="tally-invoice">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px]">
        <span className="rounded-full bg-emerald/12 px-2 py-0.5 text-[11px] font-semibold text-emerald">From Tally</span>
        <span className="font-semibold text-ink">
          {inv.voucherType} {inv.voucherNo}
        </span>
        <span className="text-muted">{inv.date}</span>
      </div>
      <div className="mt-1 truncate text-[11.5px] text-muted">
        Buyer <span className="text-ink">{inv.buyer}</span>
        {inv.buyerCountry ? `, ${inv.buyerCountry}` : ''} · <span title={inv.fileName}>{inv.fileName}</span>
      </div>
      <ul className="mt-2.5 divide-y divide-[var(--color-hairline)] rounded-xl shadow-[inset_0_0_0_1px_var(--hud-ring)]">
        {inv.lines.map((l) => (
          <li key={l.name} className="px-3 py-1.5 text-[11.5px]">
            <div className="flex items-baseline gap-3">
              <span className="min-w-0 flex-1 truncate text-ink" title={l.name}>
                {l.name}
              </span>
              <span className="num shrink-0 font-semibold text-ink">{invoiceMoney(inv, l.amount)}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap gap-x-3 text-[11px] text-subtle">
              <span className={clsx(!l.hsn && 'text-amber')}>HSN {l.hsn ?? 'missing'}</span>
              <span className="num">
                {l.quantity.toLocaleString('en-IN')} {l.unit} × {invoiceMoney(inv, l.rate)}
              </span>
            </div>
          </li>
        ))}
        <li className="flex items-baseline gap-3 px-3 py-1.5 text-[12px] font-semibold">
          <span className="flex-1 text-ink">Total {inv.currency}</span>
          <span className="num text-right text-ink">
            {invoiceMoney(inv, inv.total)}
            {inv.totalInr != null && inv.currency !== 'INR' && (
              <span className="block text-[10.5px] font-normal text-subtle">
                ₹{inv.totalInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                {inv.fxToInr ? ` at ₹${inv.fxToInr.toFixed(2)}${inv.fxToInr === DEMO_FX ? ' (demo rate)' : ''}` : ''}
              </span>
            )}
          </span>
        </li>
      </ul>
      <div className="mt-2 space-y-1 text-[11.5px]">
        {inv.missing.length > 0 && (
          <p className="flex items-start gap-1 text-amber">
            <AlertTriangle size={12} className="mt-0.5 shrink-0" /> Not in the voucher: {inv.missing.join(', ')}. The customs broker confirms it.
          </p>
        )}
        <p className="flex items-start gap-1 text-subtle">
          <Lock size={11} className="mt-0.5 shrink-0" /> Value and buyer go only to the appointed customs broker; transporters and carriers see quantities.
        </p>
      </div>
    </div>
  );
}
