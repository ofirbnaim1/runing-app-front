import type { Gender, PersonalRecordEntryDto, PersonalRecordSetDto, UpdateMyProfileRequestDto } from '../api/contracts';

// Fields the Profile screen edits. Other profile data (bio, preferredDistance, weeklyMileageKm,
// notes, maxPaceSecondsPerKm, coach-owned fields) is never sent from this screen, and
// PUT /api/profile/me keeps every field that is omitted from the request.
export type EditableProfilePayload = Pick<
  UpdateMyProfileRequestDto,
  'firstName' | 'lastName' | 'fullName' | 'email' | 'profileImageUrl' | 'dateOfBirth' | 'phone' | 'address'
> & Partial<Pick<
  UpdateMyProfileRequestDto,
  'workplaceName' | 'gender' | 'goalName' | 'goalDate' | 'goalTargetTime' | 'base10kPaceSeconds' | 'maxHr' | 'restingHr' | 'lthr' | 'personalRecords' | 'personalBests'
>>;

export type ProfileFormValues = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  workplaceName: string;
  dateOfBirth: string;
  goalName: string;
  goalDate: string;
  /** Redesign API-1: male / female / '' (unset). Omitted keeps the stored value. */
  gender?: Gender;
  /** Date of each personal record; omitted keeps the stored date. */
  pb5kDate?: string;
  pb10kDate?: string;
  pb15kDate?: string;
  pbHalfDate?: string;
  pbMarathonDate?: string;
};

export type ProfileParsedValues = {
  base10kPaceSeconds: number | null;
  maxHr: number | null;
  pb5k: number | null;
  pb10k: number | null;
  pb15k: number | null;
  pbHalf: number | null;
  pbMarathon: number | null;
  goalTargetTime: string;
  /** D5. Left undefined, the field is not part of the payload at all (older callers). */
  restingHr?: number | null;
  lthr?: number | null;
};

const EMPTY_RECORD = { date: '', eventLocation: '', notes: '' };

// The approval status is decided by the server, so it is never sent back with an edit.
function editableRecord(entry: Partial<PersonalRecordEntryDto> | undefined) {
  const { approvalStatus: _approvalStatus, ...rest } = entry ?? EMPTY_RECORD;
  return rest;
}

export function buildEditableProfilePayload(input: {
  values: ProfileFormValues;
  parsed: ProfileParsedValues;
  profileImageUrl: string;
  athleteMode: boolean;
  personalRecords?: PersonalRecordSetDto | null;
}): EditableProfilePayload {
  const { values, parsed, athleteMode, personalRecords } = input;
  const payload: EditableProfilePayload = {
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    fullName: `${values.firstName} ${values.lastName}`.trim(),
    email: values.email.trim().toLowerCase(),
    profileImageUrl: input.profileImageUrl.trim(),
    dateOfBirth: values.dateOfBirth,
    phone: values.phone.trim(),
    address: values.address.trim(),
  };

  if (!athleteMode) return payload;

  return {
    ...payload,
    workplaceName: values.workplaceName.trim(),
    ...(values.gender !== undefined ? { gender: values.gender } : {}),
    goalName: values.goalName.trim(),
    goalDate: values.goalDate.trim(),
    goalTargetTime: parsed.goalTargetTime,
    base10kPaceSeconds: parsed.base10kPaceSeconds,
    maxHr: parsed.maxHr,
    ...(parsed.restingHr !== undefined ? { restingHr: parsed.restingHr } : {}),
    ...(parsed.lthr !== undefined ? { lthr: parsed.lthr } : {}),
    personalRecords: {
      fiveKm: { ...editableRecord(personalRecords?.fiveKm), timeSeconds: parsed.pb5k, ...(values.pb5kDate !== undefined ? { date: values.pb5kDate } : {}) },
      tenKm: { ...editableRecord(personalRecords?.tenKm), timeSeconds: parsed.pb10k, ...(values.pb10kDate !== undefined ? { date: values.pb10kDate } : {}) },
      fifteenKm: { ...editableRecord(personalRecords?.fifteenKm), timeSeconds: parsed.pb15k, ...(values.pb15kDate !== undefined ? { date: values.pb15kDate } : {}) },
      halfMarathon: { ...editableRecord(personalRecords?.halfMarathon), timeSeconds: parsed.pbHalf, ...(values.pbHalfDate !== undefined ? { date: values.pbHalfDate } : {}) },
      marathon: { ...editableRecord(personalRecords?.marathon), timeSeconds: parsed.pbMarathon, ...(values.pbMarathonDate !== undefined ? { date: values.pbMarathonDate } : {}) },
    },
    personalBests: {
      fiveKm: parsed.pb5k,
      tenKm: parsed.pb10k,
      fifteenKm: parsed.pb15k,
      halfMarathon: parsed.pbHalf,
      marathon: parsed.pbMarathon,
    },
  };
}

// Returns only the fields whose value differs from the baseline captured when the profile was
// loaded. Without a baseline (profile never loaded) everything editable is sent.
export function changedProfileFields(
  baseline: EditableProfilePayload | null,
  next: EditableProfilePayload,
): Partial<EditableProfilePayload> {
  if (!baseline) return next;
  const changes: Partial<EditableProfilePayload> = {};
  for (const key of Object.keys(next) as Array<keyof EditableProfilePayload>) {
    if (JSON.stringify(baseline[key]) !== JSON.stringify(next[key])) {
      (changes as Record<string, unknown>)[key] = next[key];
    }
  }
  return changes;
}

export function hasGoalChanges(changes: Partial<EditableProfilePayload>) {
  return 'goalName' in changes || 'goalDate' in changes || 'goalTargetTime' in changes;
}
