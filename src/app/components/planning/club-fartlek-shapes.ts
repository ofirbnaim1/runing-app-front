import { useEffect, useSyncExternalStore } from 'react';
import { createFartlekShape, getFartlekShapes, setFartlekShapeHidden, updateFartlekShape } from '../../api/coach';
import type { FartlekShapeDto, FartlekShapesResponse } from '../../api/planning-contracts';
import { setClubForms } from './workout-catalog-forms';
import { clubFartlekForm } from './workout-catalog-quality';
import type { ShapeSegment } from './fartlek-shapes';

// The club's fartlek shapes and the shapes hidden from the Library list. Loaded once per session (the Library and the
// assign flow share it); every change answers with the whole set, which replaces the club forms of the catalog.

type State = { shapes: FartlekShapeDto[]; hidden: ReadonlySet<string>; version: number; loaded: boolean };

let state: State = { shapes: [], hidden: new Set(), version: 0, loaded: false };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function apply(response: FartlekShapesResponse): void {
  const shapes = response.shapes ?? [];
  setClubForms(shapes.map((shape) => clubFartlekForm(shape)));
  state = { shapes, hidden: new Set(response.hiddenShapeIds ?? []), version: state.version + 1, loaded: true };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Loads the set once; a failed load leaves the catalog as it is and tries again next time. */
export function loadClubFartlekShapes(): Promise<void> {
  if (state.loaded) return Promise.resolve();
  loading ??= getFartlekShapes().then(apply).catch(() => undefined).finally(() => { loading = null; });
  return loading;
}

export function useClubFartlekShapes(): State {
  useEffect(() => { void loadClubFartlekShapes(); }, []);
  return useSyncExternalStore(subscribe, () => state, () => state);
}

export async function saveClubFartlekShape(shapeId: string | null, name: string, segments: ReadonlyArray<ShapeSegment>): Promise<FartlekShapeDto | null> {
  const before = new Set(state.shapes.map((shape) => shape.shapeId));
  const request = { name, segments: segments.map((one) => ({ ...one })) };
  apply(shapeId ? await updateFartlekShape(shapeId, request) : await createFartlekShape(request));
  return state.shapes.find((shape) => (shapeId ? shape.shapeId === shapeId : !before.has(shape.shapeId))) ?? null;
}

export async function hideClubFartlekShape(shapeId: string, hidden: boolean): Promise<void> {
  apply(await setFartlekShapeHidden(shapeId, hidden));
}
