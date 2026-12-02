// The strength waiver form: what is missing before it can be signed. Pure, no React.
import { nationalIdError } from './healthDeclaration.ts';

export type WaiverForm = { fullName: string; nationalId: string; signaturePng: string };
export type WaiverProblem = 'name' | 'nationalId' | 'signature';

export function waiverProblems(form: WaiverForm): WaiverProblem[] {
  const problems: WaiverProblem[] = [];
  if (form.fullName.trim().length < 2) problems.push('name');
  if (nationalIdError(form.nationalId)) problems.push('nationalId');
  if (!form.signaturePng) problems.push('signature');
  return problems;
}

// Signed once per text version; kept for the session so moving between strength screens does not ask again.
let signedVersion: string | null = null;

export function rememberWaiverSigned(version: string) {
  signedVersion = version;
}

export function isWaiverKnownSigned(): boolean {
  return signedVersion !== null;
}
