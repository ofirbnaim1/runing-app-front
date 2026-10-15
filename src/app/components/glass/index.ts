// Glass design system components. Styling lives in src/styles/glass.css (g-* classes);
// usage and layout rules are documented in docs/glass-design-system.md.
export { GlassCard } from './GlassCard';
export type { GlassCardProps, GlassPadding, GlassSurface } from './GlassCard';
export { PageHeader } from './PageHeader';
export type { PageHeaderProps } from './PageHeader';
export { StatTile } from './StatTile';
export type { StatTileProps, StatTone } from './StatTile';
export { StatusBadge, ToneBadge } from './StatusBadge';
export type { StatusBadgeProps, ToneBadgeProps } from './StatusBadge';
export { Ring } from './Ring';
export type { RingProps, RingTone } from './Ring';
export { ProgressBar } from './ProgressBar';
export type { ProgressBarProps, ProgressTone } from './ProgressBar';
export { SegmentedControl } from './SegmentedControl';
export type { SegmentOption, SegmentedControlProps } from './SegmentedControl';
export { ChipDock } from './ChipDock';
export type { ChipDockItem, ChipDockProps } from './ChipDock';
export { HrZoneBar } from './HrZoneBar';
export type { HrZoneBarProps } from './HrZoneBar';
export { GlassAvatar } from './GlassAvatar';
export type { GlassAvatarProps } from './GlassAvatar';
export { KeyValueRow } from './KeyValueRow';
export type { KeyValueRowProps } from './KeyValueRow';
export { GlassEmptyState, GlassLoadingState } from './GlassStates';
export type { GlassEmptyStateProps, GlassLoadingStateProps } from './GlassStates';
export {
  EXECUTION_STATUS_TONES,
  HR_ZONE_NAMES,
  computeRingGeometry,
  computeZoneShares,
  formatZoneDuration,
  getBadgeToneClass,
  getExecutionStatusTone,
  getFirstName,
  getInitials,
  getRovingIndex,
  toFraction,
  toPercent,
} from './glass-utils';
export type { GlassTone, HrZoneShare, RingGeometry } from './glass-utils';
