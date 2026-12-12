import { FileCheck2 } from 'lucide-react';

import { formatBytes, ROLE_COLOR } from '@/collab/files';
import { PERSONAS, STATUS_LABEL, type CollabDoc, type PersonaRole, type TaskStatus } from '@/collab/model';
import type { LinkStatus } from '@/collab/store';

export function PersonaAvatar({ role, size = 32 }: { role: PersonaRole; size?: number }) {
  const c = ROLE_COLOR[role];
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold tracking-tight"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.38,
        color: c,
        background: `color-mix(in oklab, ${c} 14%, var(--color-paper))`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${c} 24%, transparent)`,
      }}
    >
      {PERSONAS[role].initials}
    </span>
  );
}

const STATUS_STYLE: Record<TaskStatus, string> = {
  assigned: 'bg-amber-soft text-[var(--tone-text-amber)]',
  accepted: 'bg-cobalt-soft text-[var(--tone-text-cobalt)]',
  in_progress: 'bg-cobalt-soft text-[var(--tone-text-cobalt)]',
  done: 'bg-emerald-soft text-[var(--tone-text-emerald)]',
  declined: 'bg-crimson-soft text-[var(--tone-text-crimson)]',
};

export function StatusPill({ status }: { status: TaskStatus }) {
  return <span className={`inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[11.5px] font-semibold ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function LinkDot({ link }: { link: LinkStatus }) {
  const label = link === 'live' ? 'Live' : link === 'connecting' ? 'Connecting…' : 'Offline';
  const color = link === 'live' ? 'var(--color-emerald)' : link === 'connecting' ? 'var(--color-amber)' : 'var(--color-crimson)';
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted" role="status">
      <span className={`h-2 w-2 rounded-full ${link === 'live' ? 'animate-pulse' : ''}`} style={{ background: color }} />
      {label}
    </span>
  );
}

export function DocList({ docs }: { docs: CollabDoc[] }) {
  if (!docs.length) return null;
  return (
    <ul className="mt-3 space-y-1.5">
      {docs.map((d) => (
        <li key={d.sha256 + d.at} className="flex items-center gap-2 rounded-lg bg-slate-900/[0.035] px-2.5 py-1.5 text-[12.5px]">
          <FileCheck2 size={14} className="shrink-0 text-emerald" />
          <span className="min-w-0 flex-1 truncate font-medium text-ink">{d.name}</span>
          <span className="shrink-0 text-muted">{formatBytes(d.size)}</span>
          <code className="shrink-0 font-mono text-[11px] text-subtle" title={`SHA-256 ${d.sha256}`}>
            {d.sha256.slice(0, 10)}…
          </code>
        </li>
      ))}
    </ul>
  );
}
