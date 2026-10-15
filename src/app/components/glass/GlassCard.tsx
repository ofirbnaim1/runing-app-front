import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../ui/utils';

export type GlassSurface = 'glass' | 'solid' | 'tile';
export type GlassPadding = 'none' | 'sm' | 'md' | 'lg';

export type GlassCardProps = HTMLAttributes<HTMLElement> & {
  /** glass = translucent blurred card (default), solid = opaque graphite, tile = small inner tile. */
  variant?: GlassSurface;
  /** none 0 · sm 14px · md 18px mobile / 22px desktop (default) · lg 22px / 28px. */
  padding?: GlassPadding;
  as?: 'div' | 'section' | 'article' | 'aside' | 'li';
  children?: ReactNode;
};

const SURFACE_CLASS: Record<GlassSurface, string> = {
  glass: 'g-glass g-card',
  solid: 'g-solid g-card',
  tile: 'g-tile',
};

export function GlassCard({ variant = 'glass', padding = 'md', as: Component = 'div', className, children, ...props }: GlassCardProps) {
  return (
    <Component
      data-glass-surface={variant}
      className={cn(SURFACE_CLASS[variant], `g-pad-${padding}`, className)}
      {...props}
    >
      {children}
    </Component>
  );
}
