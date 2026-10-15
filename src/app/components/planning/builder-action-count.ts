// Coach-speed budget for the workout builder: how many actions it takes to build
// 6 × (800 m run + 400 m recovery jog) in a new Library workout. The builder opens with one
// starter step (Run, 60 s); the counts start there and end when the steps are exactly the session.
//
// Cost model, used for both counts:
// - tap: press a button (1)
// - type: focus a field and enter a value (1)
// - choose: open a select and pick an option (2)

export type BuilderActionKind = 'tap' | 'type' | 'choose';

export type BuilderAction = {
  kind: BuilderActionKind;
  what: string;
};

export const BUILDER_ACTION_COST: Readonly<Record<BuilderActionKind, number>> = {
  tap: 1,
  type: 1,
  choose: 2,
};

/** Agreed ceiling for 6 × (800 m + 400 m jog) from a new builder. */
export const SIX_BY_800_ACTION_BUDGET = 9;

export function countBuilderActions(actions: ReadonlyArray<BuilderAction>): number {
  return actions.reduce((total, action) => total + BUILDER_ACTION_COST[action.kind], 0);
}

/** Before: "Add repeat block" made 2 × (Run 60 s), so every part of the block was built by hand. */
export const SIX_BY_800_BEFORE: ReadonlyArray<BuilderAction> = [
  { kind: 'tap', what: 'Add repeat block (2 × Run 60 s)' },
  { kind: 'type', what: 'Repeat count: 6' },
  { kind: 'choose', what: 'Step 2.1 duration kind: Distance' },
  { kind: 'type', what: 'Step 2.1 duration value: 800 (meters)' },
  { kind: 'tap', what: 'Add child' },
  { kind: 'choose', what: 'Step 2.2 step type: Recover' },
  { kind: 'choose', what: 'Step 2.2 duration kind: Distance' },
  { kind: 'type', what: 'Step 2.2 duration value: 400 (meters)' },
  { kind: 'tap', what: 'Delete the starter step' },
];

/** After: a new repeat block is already 6 × (800 m run + 400 m recovery). */
export const SIX_BY_800_AFTER: ReadonlyArray<BuilderAction> = [
  { kind: 'tap', what: 'Add repeat block (6 × 800 m run + 400 m recovery)' },
  { kind: 'tap', what: 'Delete the starter step' },
];

/** After, for a session that differs from the default in every number: 5 × (1000 m + 200 m). */
export const FIVE_BY_1000_AFTER: ReadonlyArray<BuilderAction> = [
  { kind: 'tap', what: 'Add repeat block' },
  { kind: 'type', what: 'Inline count: 5' },
  { kind: 'type', what: 'Inline run distance: 1000 m' },
  { kind: 'type', what: 'Inline recovery distance: 200 m' },
  { kind: 'tap', what: 'Delete the starter step' },
];
