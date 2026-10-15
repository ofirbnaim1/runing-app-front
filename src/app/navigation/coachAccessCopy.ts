// What a signed-in coach sees when the coach workspace cannot open. Plain words and a way out,
// never internal terms ("club context", "Planning access").

export type CoachAccessProblem = {
  title: string;
  description: string;
  /** A route to open, or a reload when `to` is null (the club may load on a second try). */
  action: { label: string; to: string | null };
};

export function describeCoachAccessProblem({ canReadPlanning, clubId }: { canReadPlanning: boolean; clubId: string }): CoachAccessProblem {
  if (!canReadPlanning) {
    return {
      title: "Coach tools aren't turned on for you",
      description: 'Ask your club owner to give you coach access. Your own settings still work in the meantime.',
      action: { label: 'Open settings', to: '/settings' },
    };
  }

  if (!clubId.trim()) {
    return {
      title: "You're not in a club yet",
      description: 'A club owner needs to add you before the coach tools open. Ask them to send you an invite.',
      action: { label: 'Open settings', to: '/settings' },
    };
  }

  return {
    title: "We couldn't load your club",
    description: 'Something went wrong on our side. Give it another try in a moment.',
    action: { label: 'Try again', to: null },
  };
}
