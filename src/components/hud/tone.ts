import type { Tone } from '@/lib/palette';

/**
 * Status text colour for the Control Tower: a darker step of each hue on the light stage
 * and a lighter one on the dark stage, so small labels pass AA on the glass.
 * (The shared `Chip` keeps its original colours for the dashboards.)
 */
export const toneText = (tone: Tone) => `var(--tone-text-${tone})`;
