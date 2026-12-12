import { sha256OfBytes } from '@/lib/hash';
import { MAX_DOC_BYTES } from './model';

/** Fingerprint a chosen file in the browser. Only the name, size and hash go to the server. */
export async function fingerprint(file: File): Promise<{ name: string; size: number; sha256: string } | { error: string }> {
  if (file.size === 0) return { error: 'That file is empty.' };
  if (file.size > MAX_DOC_BYTES) return { error: 'Files must be 25 MB or smaller.' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { name: file.name, size: file.size, sha256: await sha256OfBytes(bytes) };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function timeAgo(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return `${h} h ago`;
}

export const ROLE_COLOR: Record<string, string> = {
  exporter: 'var(--color-cobalt)',
  transporter: 'var(--color-violet)',
  broker: 'var(--color-emerald)',
  forwarder: 'var(--color-indigo)',
  warehouse: 'var(--color-amber)',
};
