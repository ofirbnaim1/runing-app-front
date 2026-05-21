export interface PlanningSessionContext {
  clubId: string;
  coachEmail: string;
}

const PLANNING_CLUB_ID_KEY = 'runcompare_planning_club_id';
const PLANNING_COACH_EMAIL_KEY = 'runcompare_planning_coach_email';

const EMPTY_PLANNING_CONTEXT: PlanningSessionContext = {
  clubId: '',
  coachEmail: '',
};

export function getPlanningSession(): PlanningSessionContext {
  return {
    clubId: localStorage.getItem(PLANNING_CLUB_ID_KEY)?.trim() ?? '',
    coachEmail: localStorage.getItem(PLANNING_COACH_EMAIL_KEY)?.trim() ?? '',
  };
}

export function setPlanningSession(context: PlanningSessionContext) {
  const clubId = context.clubId.trim();
  const coachEmail = context.coachEmail.trim();

  if (clubId) {
    localStorage.setItem(PLANNING_CLUB_ID_KEY, clubId);
  } else {
    localStorage.removeItem(PLANNING_CLUB_ID_KEY);
  }

  if (coachEmail) {
    localStorage.setItem(PLANNING_COACH_EMAIL_KEY, coachEmail);
  } else {
    localStorage.removeItem(PLANNING_COACH_EMAIL_KEY);
  }
}

export function clearPlanningSession() {
  setPlanningSession(EMPTY_PLANNING_CONTEXT);
}
