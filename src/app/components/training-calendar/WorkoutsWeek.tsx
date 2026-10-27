import { t } from '../../i18n/i18n.ts';
import type { NodeKind } from './workouts-screen-model.ts';

/** An empty, neutral status circle: the state is its outline and a small glyph, never a colour. */
export function StatusNode({ kind, size = 'md', label }: { kind: NodeKind; size?: 'md' | 'sm'; label?: string }) {
  return (
    <i
      className="g-node"
      data-kind={kind}
      data-size={size === 'sm' ? 'sm' : undefined}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-testid="status-node"
    />
  );
}

const NODE_LABEL: Record<NodeKind, string> = {
  done: 'Done',
  partial: 'Partial',
  missed: 'Missed',
  planned: 'Planned',
  today: 'Planned',
  unplanned: 'Unplanned',
  cancelled: 'Cancelled',
};

export function nodeLabel(kind: NodeKind): string {
  return t(NODE_LABEL[kind]);
}

