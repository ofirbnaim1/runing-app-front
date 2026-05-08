export interface PlanningSessionContext {
  clubId: string;
  coachEmail: string;
}

const DEFAULT_PLANNING_CONTEXT: PlanningSessionContext = {
  clubId: 'club-demo-001',
  coachEmail: 'coach@example.com',
};

export function getPlanningSession(): PlanningSessionContext {
  return DEFAULT_PLANNING_CONTEXT;
}
