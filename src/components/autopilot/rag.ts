import type { Rag } from '@/autopilot/compliance/engine';

export const RAG_STYLE: Record<Rag, { label: string; chip: string; dot: string }> = {
  red: { label: 'Red · blocking items open', chip: 'bg-crimson-soft text-crimson', dot: 'bg-crimson' },
  amber: { label: 'Amber · items pending', chip: 'bg-amber-soft text-amber', dot: 'bg-amber' },
  green: { label: 'Green', chip: 'bg-emerald-soft text-emerald', dot: 'bg-emerald' },
};
