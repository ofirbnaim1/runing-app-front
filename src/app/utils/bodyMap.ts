// S10-03: body map regions for the "something hurts" feedback. Pure module (no React) so the
// geometry, the region labels and the max-5 rule are unit-tested under `node --test`.
//
// Region codes are the API contract (closed list, validated by the backend). left/right ALWAYS mean
// the athlete's own side, in both views: in the front view the athlete's right is drawn on the left
// of the screen, in the back view on the right. The label comes from the code, never from the
// position on screen.
import { t, tk } from '../i18n/i18n.ts';
import type { AthletePainPointDto } from '../api/contracts';

export type BodyView = 'front' | 'back';
export type PainLevel = 1 | 2 | 3;

export const PAIN_POINTS_MAX = 5;
export const PAIN_LEVELS: readonly PainLevel[] = [1, 2, 3];

export const FRONT_REGION_CODES = [
  'head', 'neck', 'shoulder_r', 'shoulder_l', 'chest', 'abdomen', 'pelvis',
  'upper_arm_r', 'upper_arm_l', 'forearm_r', 'forearm_l', 'hand_r', 'hand_l',
  'quad_r', 'quad_l', 'knee_r', 'knee_l', 'shin_r', 'shin_l', 'ankle_r', 'ankle_l', 'foot_r', 'foot_l',
] as const;

export const BACK_REGION_CODES = [
  'nape', 'scapula_r', 'scapula_l', 'upper_back', 'lower_back', 'glute_r', 'glute_l',
  'triceps_r', 'triceps_l', 'forearm_r', 'forearm_l', 'hamstring_r', 'hamstring_l',
  'popliteal_r', 'popliteal_l', 'calf_r', 'calf_l', 'achilles_r', 'achilles_l', 'heel_r', 'heel_l',
] as const;

export type RegionCode = (typeof FRONT_REGION_CODES)[number] | (typeof BACK_REGION_CODES)[number];

/** Every distinct code (the back-view forearms reuse the front-view codes). */
export const ALL_REGION_CODES: readonly RegionCode[] = [
  ...FRONT_REGION_CODES,
  ...BACK_REGION_CODES.filter((code) => !(FRONT_REGION_CODES as readonly string[]).includes(code)),
];

// English source strings (the dictionary key); Hebrew lives in i18n/he/bodymap.ts.
export const REGION_LABELS: Record<RegionCode, string> = {
  head: tk('Head'),
  neck: tk('Neck'),
  shoulder_r: tk('Right shoulder'),
  shoulder_l: tk('Left shoulder'),
  chest: tk('Chest'),
  abdomen: tk('Abdomen'),
  pelvis: tk('Pelvis'),
  upper_arm_r: tk('Right upper arm'),
  upper_arm_l: tk('Left upper arm'),
  forearm_r: tk('Right forearm'),
  forearm_l: tk('Left forearm'),
  hand_r: tk('Right hand'),
  hand_l: tk('Left hand'),
  quad_r: tk('Right front thigh'),
  quad_l: tk('Left front thigh'),
  knee_r: tk('Right knee'),
  knee_l: tk('Left knee'),
  shin_r: tk('Right front shin'),
  shin_l: tk('Left front shin'),
  ankle_r: tk('Right ankle'),
  ankle_l: tk('Left ankle'),
  foot_r: tk('Right foot'),
  foot_l: tk('Left foot'),
  nape: tk('Nape'),
  scapula_r: tk('Right shoulder blade'),
  scapula_l: tk('Left shoulder blade'),
  upper_back: tk('Upper back'),
  lower_back: tk('Lower back'),
  glute_r: tk('Right glute'),
  glute_l: tk('Left glute'),
  triceps_r: tk('Right back of upper arm'),
  triceps_l: tk('Left back of upper arm'),
  hamstring_r: tk('Right hamstring'),
  hamstring_l: tk('Left hamstring'),
  popliteal_r: tk('Right back of knee'),
  popliteal_l: tk('Left back of knee'),
  calf_r: tk('Right calf'),
  calf_l: tk('Left calf'),
  achilles_r: tk('Right Achilles'),
  achilles_l: tk('Left Achilles'),
  heel_r: tk('Right heel'),
  heel_l: tk('Left heel'),
};

export const LEVEL_LABELS: Record<PainLevel, string> = {
  1: tk('Mild'),
  2: tk('Moderate'),
  3: tk('Strong'),
};

export function isRegionCode(value: unknown): value is RegionCode {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(REGION_LABELS, value);
}

export function isPainLevel(value: unknown): value is PainLevel {
  return value === 1 || value === 2 || value === 3;
}

/** The name of a region. A code this version does not know is shown as "Other area". */
export function regionLabel(code: string): string {
  return isRegionCode(code) ? t(REGION_LABELS[code]) : t('Other area');
}

export function levelLabel(level: number | null | undefined): string {
  return isPainLevel(level) ? t(LEVEL_LABELS[level]) : '';
}

/** "Left knee · Moderate" */
export function describePainPoint(point: AthletePainPointDto): string {
  const level = levelLabel(point.level);
  return level ? `${regionLabel(point.region)} · ${level}` : regionLabel(point.region);
}

/** Drops duplicates and anything over the limit. Unknown codes are kept (a newer app version wrote them). */
export function normalizePainPoints(points: readonly AthletePainPointDto[] | null | undefined): AthletePainPointDto[] {
  const seen = new Set<string>();
  const out: AthletePainPointDto[] = [];
  for (const point of points ?? []) {
    if (!point || typeof point.region !== 'string' || !point.region || seen.has(point.region)) continue;
    seen.add(point.region);
    out.push(isPainLevel(point.level) ? { region: point.region, level: point.level } : { region: point.region });
    if (out.length >= PAIN_POINTS_MAX) break;
  }
  return out;
}

export function canAddPainPoint(points: readonly AthletePainPointDto[]): boolean {
  return points.length < PAIN_POINTS_MAX;
}

/** Touch toggles: a selected region is removed, a new one is added unless five are already marked. */
export function togglePainPoint(points: readonly AthletePainPointDto[], region: string): AthletePainPointDto[] {
  if (points.some((point) => point.region === region)) return points.filter((point) => point.region !== region);
  if (!canAddPainPoint(points)) return [...points];
  return [...points, { region }];
}

export function setPainLevel(points: readonly AthletePainPointDto[], region: string, level: number | null): AthletePainPointDto[] {
  return points.map((point) => {
    if (point.region !== region) return point;
    return isPainLevel(level) ? { region, level } : { region };
  });
}

export type RegionShape =
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { kind: 'rect'; x: number; y: number; width: number; height: number; rx: number };

export type RegionGeometry = { code: RegionCode; shape: RegionShape };

export const BODY_VIEWBOX = { width: 200, height: 440 } as const;

const ell = (cx: number, cy: number, rx: number, ry: number): RegionShape => ({ kind: 'ellipse', cx, cy, rx, ry });
const rect = (x: number, y: number, width: number, height: number, rx: number): RegionShape => ({ kind: 'rect', x, y, width, height, rx });

/** The same shape mirrored across the vertical centre line (x = 100). */
function mirror(shape: RegionShape): RegionShape {
  return shape.kind === 'ellipse'
    ? { ...shape, cx: BODY_VIEWBOX.width - shape.cx }
    : { ...shape, x: BODY_VIEWBOX.width - shape.x - shape.width };
}

/**
 * A pair is drawn once on the screen-left half and mirrored. `leftOfScreen` says which side of the
 * athlete sits on the screen-left half: the athlete's right in the front view, their left in the back view.
 */
function pair(view: BodyView, base: string, shape: RegionShape): RegionGeometry[] {
  const screenLeft = view === 'front' ? 'r' : 'l';
  const screenRight = view === 'front' ? 'l' : 'r';
  return [
    { code: `${base}_${screenLeft}` as RegionCode, shape },
    { code: `${base}_${screenRight}` as RegionCode, shape: mirror(shape) },
  ];
}

export const FRONT_GEOMETRY: readonly RegionGeometry[] = [
  { code: 'head', shape: ell(100, 28, 18, 22) },
  { code: 'neck', shape: rect(92, 50, 16, 14, 5) },
  ...pair('front', 'shoulder', ell(68, 74, 16, 11)),
  { code: 'chest', shape: rect(78, 68, 44, 34, 10) },
  { code: 'abdomen', shape: rect(80, 104, 40, 34, 8) },
  { code: 'pelvis', shape: rect(78, 140, 44, 24, 8) },
  ...pair('front', 'upper_arm', rect(52, 86, 14, 46, 6)),
  ...pair('front', 'forearm', rect(46, 134, 13, 50, 6)),
  ...pair('front', 'hand', ell(50, 196, 8, 12)),
  ...pair('front', 'quad', rect(78, 166, 21, 86, 6)),
  ...pair('front', 'knee', ell(88, 262, 11, 11)),
  ...pair('front', 'shin', rect(79, 275, 19, 80, 6)),
  ...pair('front', 'ankle', ell(88, 362, 8, 7)),
  ...pair('front', 'foot', ell(87, 388, 10, 14)),
];

export const BACK_GEOMETRY: readonly RegionGeometry[] = [
  { code: 'nape', shape: rect(90, 46, 20, 18, 5) },
  ...pair('back', 'scapula', ell(68, 78, 16, 13)),
  { code: 'upper_back', shape: rect(80, 68, 40, 36, 10) },
  { code: 'lower_back', shape: rect(80, 106, 40, 32, 8) },
  ...pair('back', 'glute', rect(78, 140, 21, 26, 8)),
  ...pair('back', 'triceps', rect(52, 86, 14, 46, 6)),
  ...pair('back', 'forearm', rect(46, 134, 13, 50, 6)),
  ...pair('back', 'hamstring', rect(78, 168, 21, 84, 6)),
  ...pair('back', 'popliteal', ell(88, 262, 11, 11)),
  ...pair('back', 'calf', rect(79, 275, 19, 64, 6)),
  ...pair('back', 'achilles', rect(86, 341, 8, 26, 3)),
  ...pair('back', 'heel', ell(90, 382, 9, 10)),
];

export const BODY_GEOMETRY: Record<BodyView, readonly RegionGeometry[]> = { front: FRONT_GEOMETRY, back: BACK_GEOMETRY };

/** Which side of the athlete a code names: 'r', 'l', or null for the centre line. */
export function regionSide(code: string): 'r' | 'l' | null {
  if (code.endsWith('_r')) return 'r';
  if (code.endsWith('_l')) return 'l';
  return null;
}

/** The view a region is drawn in (forearms are in both; the front wins). */
export function viewOfRegion(code: string): BodyView {
  return (BACK_REGION_CODES as readonly string[]).includes(code) && !(FRONT_REGION_CODES as readonly string[]).includes(code) ? 'back' : 'front';
}
