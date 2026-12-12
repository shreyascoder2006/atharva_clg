/**
 * Documents → Compliance: what this shipment needs before it can move, as guidance.
 *
 * Driven by the autopilot's brief. Profile fields and drafts can be filled here; licences
 * can only be uploaded, never generated, and stay "Upload pending" until they are.
 */
import { useMemo, useRef } from 'react';
import { AlertTriangle, BadgeCheck, CircleDashed, FileText, Lock, MessageSquareText, ShieldAlert, Upload } from 'lucide-react';
import clsx from 'clsx';

import { evaluate, GUIDANCE_LABEL, VERIFY_LABEL, type ComplianceItem, type Rag } from '@/autopilot/compliance/engine';
import { DEMO_EXPORTER } from '@/autopilot/compliance/rules';
import { describeUnits, plan as makePlan } from '@/autopilot/planner';
import { useAutopilotTarget } from '@/autopilot/registry';
import { useAutopilot } from '@/autopilot/store';
import { T } from '@/autopilot/targets';
import { Card, Pill } from '@/components/dash/kit';
import type { Tone } from '@/lib/palette';
import { invoiceMoney } from '@/autopilot/integrations/tally';
import { ghostBtn, TargetButton, TargetInput } from './fields';
import { TallyImport } from './TallyImport';

const RAG_TONE: Record<Rag, Tone> = { red: 'crimson', amber: 'amber', green: 'emerald' };
const RAG_LABEL: Record<Rag, string> = { red: 'Blocked: dispatch not allowed', amber: 'Open items, nothing blocking', green: 'Ready' };

const STATUS: Record<ComplianceItem['status'], { tone: Tone; label: string }> = {
  provided: { tone: 'emerald', label: 'Provided' },
  drafted: { tone: 'emerald', label: 'Draft ready' },
  uploaded: { tone: 'emerald', label: 'Uploaded' },
  pending: { tone: 'amber', label: 'Pending' },
  with_partner: { tone: 'slate', label: 'With partner' },
};

export function ComplianceTab() {
  const intent = useAutopilot((s) => s.brief.intent);
  const answers = useAutopilot((s) => s.brief.answers);
  const ws = useAutopilot((s) => s.ws);
  const setWs = useAutopilot((s) => s.setWs);
  const setChatOpen = useAutopilot((s) => s.setChatOpen);

  const report = useMemo(
    () => (intent ? evaluate(intent, answers, { profile: ws.profile, drafted: new Set(ws.drafted), uploaded: new Set(Object.keys(ws.uploaded)) }) : null),
    [intent, answers, ws.profile, ws.drafted, ws.uploaded],
  );
  const summaryRef = useAutopilotTarget<HTMLDivElement>(T.compliance.summary, {});

  if (!intent || !report)
    return (
      <Card className="grid place-items-center py-14 text-center">
        <ShieldAlert size={26} className="text-subtle" />
        <h2 className="mt-3 text-[15px] font-semibold text-ink">No shipment described yet</h2>
        <p className="mt-1 max-w-[440px] text-[12.5px] text-muted">Describe a shipment to the autopilot in plain English. This tab then lists the licences, registrations and documents it needs, and which of them block dispatch.</p>
        <button onClick={() => setChatOpen(true)} className={clsx(ghostBtn, 'mt-4')}>
          <MessageSquareText size={15} /> Describe a shipment
        </button>
      </Card>
    );

  const setProfile = (k: keyof typeof ws.profile) => (v: string) => setWs((w) => ({ profile: { ...w.profile, [k]: v } }));
  const p = makePlan(intent, answers);
  const inv = ws.invoice;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_340px] gap-4 max-[1180px]:grid-cols-1">
      <div className="flex min-w-0 flex-col gap-4">
        <Card title="Exporter profile" eyebrow="Fictional demo exporter. Values are visibly demo data, not real registrations." action={<span className="text-[11px] text-subtle">{DEMO_EXPORTER.name}</span>}>
          <div className="grid grid-cols-4 gap-3 max-lg:grid-cols-2 max-sm:grid-cols-1">
            <TargetInput target={T.compliance.iec} label="IEC" value={ws.profile.iec} onChange={setProfile('iec')} placeholder="Importer-Exporter Code" mono />
            <TargetInput target={T.compliance.gstin} label="GSTIN" value={ws.profile.gstin} onChange={setProfile('gstin')} placeholder="15 characters" mono />
            <TargetInput target={T.compliance.adCode} label="AD code" value={ws.profile.adCode} onChange={setProfile('adCode')} placeholder="Bank AD code" mono />
            <TargetInput target={T.compliance.lut} label="LUT" value={ws.profile.lut} onChange={setProfile('lut')} placeholder="LUT reference" mono />
          </div>
        </Card>

        <TallyImport />

        <Card
          title="Draft documents"
          eyebrow={inv ? 'Generated from the brief and the Tally invoice.' : 'Generated from the brief. Import the invoice from Tally to fill the buyer and value.'}
          action={
            <TargetButton target={T.compliance.drafts} onPress={() => setWs({ drafted: ['invoice', 'packing'] })} className={ghostBtn}>
              <FileText size={15} /> Generate drafts
            </TargetButton>
          }
        >
          {ws.drafted.length ? (
            <div className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
              <DraftDoc
                title={inv ? 'Commercial invoice (from Tally)' : 'Commercial invoice (draft)'}
                rows={[
                  ['Exporter', `${DEMO_EXPORTER.name}`],
                  inv ? ['Invoice', `${inv.voucherNo} · ${inv.date}`] : ['Goods', intent.commodity],
                  ['Quantity', inv ? `${inv.lines.reduce((a, l) => a + l.quantity, 0).toLocaleString('en-IN')} ${inv.lines[0]?.unit ?? ''} · ${inv.lines.length} lines` : `${p.tonnes.toLocaleString('en-IN')} t`],
                  ['Buyer', inv?.buyer ?? 'To be completed'],
                  ['Value', inv ? `${invoiceMoney(inv, inv.total)} ${inv.currency}` : 'To be completed'],
                  ['Incoterm', answers.incoterm ?? 'To be completed'],
                ]}
              />
              <DraftDoc
                title="Packing list (draft)"
                rows={[
                  ['Units', describeUnits(p.units)],
                  ['Gross weight', `${p.tonnes.toLocaleString('en-IN')} t`],
                  ['Per unit', p.units.kind === 'container20' ? `up to ${p.units.perUnitT} t` : 'Per piece, to be completed'],
                  ['Marks', 'To be completed'],
                  ['From', intent.origin?.name ?? '—'],
                  ['Port of loading', intent.exportPort?.name ?? '—'],
                ]}
              />
            </div>
          ) : (
            <p className="text-[12px] text-muted">No drafts yet.</p>
          )}
        </Card>

        <Card title="Checklist" eyebrow={GUIDANCE_LABEL}>
          <ul className="divide-y divide-[var(--color-hairline)]">
            {report.items.map((item) => (
              <ChecklistRow key={item.rule.id} item={item} onUpload={(name) => setWs((w) => ({ uploaded: { ...w.uploaded, [item.rule.id]: name } }))} />
            ))}
          </ul>
        </Card>
      </div>

      <div ref={summaryRef} className="min-w-0">
        <Card className="sticky top-4">
          <div className="eyebrow text-subtle">Compliance summary</div>
          <div className="mt-2 flex items-center gap-2">
            <span className="h-3 w-3 rounded-full" style={{ background: `var(--color-${RAG_TONE[report.rag]})` }} aria-hidden />
            <span className="text-[15px] font-semibold text-ink">{report.rag.toUpperCase()}</span>
            <span className="text-[12px] text-muted">{RAG_LABEL[report.rag]}</span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <Count n={report.items.filter((i) => ['provided', 'drafted', 'uploaded'].includes(i.status)).length} label="Done" tone="emerald" />
            <Count n={report.items.filter((i) => !i.blocksDispatch && (i.status === 'pending' || i.status === 'with_partner')).length} label="Open" tone="amber" />
            <Count n={report.blocking.length} label="Blocking" tone="crimson" />
          </div>
          {report.blocking.length > 0 && (
            <div className="mt-3 rounded-xl bg-crimson/[0.07] p-3">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-ink">
                <Lock size={13} /> Booking and dispatch disabled
              </div>
              <ul className="mt-1.5 list-disc pl-4 text-[11.5px] text-muted">
                {report.blocking.map((b) => (
                  <li key={b.rule.id}>
                    {b.rule.title}: {b.display}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-subtle">Partners can still quote, flagged “Subject to export licence”.</p>
            </div>
          )}
          <p className="mt-3 text-[11px] text-subtle">{GUIDANCE_LABEL}.</p>
        </Card>
      </div>
    </div>
  );
}

function Count({ n, label, tone }: { n: number; label: string; tone: Tone }) {
  return (
    <div className="rounded-xl bg-slate-900/[0.04] py-2">
      <div className="num text-[18px] font-semibold" style={{ color: `var(--color-${tone})` }}>
        {n}
      </div>
      <div className="text-[10.5px] text-muted">{label}</div>
    </div>
  );
}

function DraftDoc({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div className="rounded-2xl bg-paper p-3 shadow-[inset_0_0_0_1px_var(--hud-ring)]">
      <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
        <FileText size={14} className="text-cobalt" /> {title}
      </div>
      <dl className="mt-2 grid grid-cols-[96px_1fr] gap-x-2 gap-y-1 text-[11.5px]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-subtle">{k}</dt>
            <dd className={clsx('min-w-0 truncate', v.startsWith('To be') ? 'text-amber' : 'text-ink')}>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ChecklistRow({ item, onUpload }: { item: ComplianceItem; onUpload: (name: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const st = STATUS[item.status];
  const Icon = item.status === 'pending' ? CircleDashed : item.blocksDispatch ? AlertTriangle : BadgeCheck;
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1.5 py-2.5">
      <Icon size={15} className={clsx('mt-0.5 shrink-0', item.blocksDispatch ? 'text-crimson' : item.status === 'pending' ? 'text-amber' : 'text-emerald')} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold text-ink">
          {item.rule.title}
          {item.rule.blocking && <span className="rounded-md bg-crimson/10 px-1.5 py-px text-[10px] font-semibold text-crimson">Blocks dispatch</span>}
        </div>
        <div className="text-[11px] text-muted">
          {item.rule.authority} · {item.rule.note}
          {item.rule.verify && <span className="text-subtle"> · {VERIFY_LABEL}</span>}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className={clsx('num text-[11.5px]', item.display === 'Upload pending' ? 'text-amber' : 'text-muted')}>{item.display}</span>
        <Pill tone={st.tone}>{st.label}</Pill>
        {item.rule.document?.kind === 'upload' && item.status !== 'uploaded' && (
          <>
            <input ref={file} type="file" className="hidden" onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0].name)} />
            <button onClick={() => file.current?.click()} className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-muted shadow-[inset_0_0_0_1px_var(--hud-ring)] hover:text-ink">
              <Upload size={12} /> Upload
            </button>
          </>
        )}
      </div>
    </li>
  );
}
