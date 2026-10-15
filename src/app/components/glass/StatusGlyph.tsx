import { cn } from '../ui/utils';
import { getStatusTone } from '../../utils/statusTone.ts';
import type { GlassTone } from './glass-utils.ts';

export type StatusGlyphProps = {
  /** Any tone name; it is read by meaning (actual = good, missed = bad). */
  tone: GlassTone | string;
  /** Size in px (default 10). */
  size?: number;
  className?: string;
  /** Spoken text; omit to hide the glyph from screen readers (the label nearby says it). */
  title?: string;
};

/**
 * The shape that goes with a status colour, so status never depends on colour alone:
 * good ✓, partial ◐, bad ✕, planned ○, neutral –, brand ★.
 */
export function StatusGlyph({ tone, size = 10, className, title }: StatusGlyphProps) {
  const meta = getStatusTone(tone);
  const stroke = { stroke: meta.color, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  let shape;
  switch (meta.glyph) {
    case 'check':
      shape = <path d="M2.5 6.5 5 9l4.5-6" {...stroke} />;
      break;
    case 'half':
      shape = (
        <>
          <circle cx="6" cy="6" r="4.25" fill="none" stroke={meta.color} strokeWidth={1.5} />
          <path d="M6 1.75a4.25 4.25 0 0 0 0 8.5z" fill={meta.color} />
        </>
      );
      break;
    case 'cross':
      shape = <path d="M3 3l6 6M9 3 3 9" {...stroke} />;
      break;
    case 'ring':
      shape = <circle cx="6" cy="6" r="4" fill="none" stroke={meta.color} strokeWidth={1.75} />;
      break;
    case 'star':
      shape = <path d="M6 1.5 7.3 4.6l3.2.3-2.4 2.1.7 3.2L6 8.5 3.2 10.2l.7-3.2L1.5 4.9l3.2-.3z" fill={meta.color} />;
      break;
    default:
      shape = <path d="M3 6h6" {...stroke} />;
  }

  return (
    <svg
      className={cn('g-glyph', className)}
      width={size}
      height={size}
      viewBox="0 0 12 12"
      data-glyph={meta.glyph}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {shape}
    </svg>
  );
}
