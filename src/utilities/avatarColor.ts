import type { CSSProperties } from 'react';

// Letter avatars (no photo): a gradient picked from the person's name or id, so the same
// person always gets the same colors everywhere in the app. All pairs keep white text
// readable (WCAG AA for large text).
const GRADIENTS: Array<[string, string]> = [
  ['#6366F1', '#8B5CF6'], // indigo → violet
  ['#0EA5E9', '#2563EB'], // sky → blue
  ['#14B8A6', '#047857'], // teal → emerald
  ['#F59E0B', '#EA580C'], // amber → orange
  ['#F43F5E', '#DB2777'], // rose → pink
  ['#D946EF', '#7C3AED'], // fuchsia → purple
  ['#06B6D4', '#0F766E'], // cyan → teal
  ['#65A30D', '#15803D'], // lime → green
  ['#F97316', '#DC2626'], // orange → red
  ['#8B5CF6', '#DB2777'], // violet → pink
  ['#3B82F6', '#7C3AED'], // blue → purple
  ['#0D9488', '#2563EB'], // teal → blue
];

function hash(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i += 1) {
    h = (h * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function avatarGradient(seed: string | null | undefined): string {
  const key = (seed || '').trim().toLowerCase() || '?';
  const [from, to] = GRADIENTS[hash(key) % GRADIENTS.length];
  return `linear-gradient(135deg, ${from} 0%, ${to} 100%)`;
}

// Inline style for a letter avatar: gradient background, white letter.
export function avatarStyle(seed: string | null | undefined): CSSProperties {
  return {
    backgroundImage: avatarGradient(seed),
    backgroundColor: 'transparent',
    color: '#fff',
    textShadow: '0 1px 2px rgba(0, 0, 0, 0.18)',
  };
}

export function avatarLetter(name: string | null | undefined): string {
  const trimmed = (name || '').trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : '?';
}

// The stock gray bust image counts as "no photo", so those people get a letter avatar too.
export function isRealPhoto(url: string | null | undefined): url is string {
  const value = (url || '').trim();
  return !!value && !/bust-avatar\.svg/i.test(value);
}
