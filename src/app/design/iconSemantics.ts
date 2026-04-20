export type IconSemantic =
  | 'action'
  | 'distance'
  | 'pace'
  | 'heartRate'
  | 'duration'
  | 'calories'
  | 'elevation'
  | 'date'
  | 'insight';

export const ICON_SEMANTIC_CLASS: Record<IconSemantic, string> = {
  action: 'icon-action',
  distance: 'icon-distance',
  pace: 'icon-pace',
  heartRate: 'icon-heart-rate',
  duration: 'icon-duration',
  calories: 'icon-calories',
  elevation: 'icon-elevation',
  date: 'icon-date',
  insight: 'icon-insight',
};

export function getIconSemanticClass(semantic: IconSemantic) {
  return ICON_SEMANTIC_CLASS[semantic];
}
