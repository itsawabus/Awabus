// An organization's short code. It is shown in capitals on screens (e.g. "GRA")
// and, in lower case, becomes the ending of every username in that
// organization (e.g. "mcesselb.gra"). Codes are unique across the platform.
//
// Allowed: capital letters, digits and single hyphens, 2 to 30 characters,
// starting and ending with a letter or digit. Existing school codes made by the
// Platform page (e.g. "AWABUS-DEMO-SCHOOL") already fit this pattern.
export const ORG_CODE_MIN = 2;
export const ORG_CODE_MAX = 30;
export const ORG_CODE_PATTERN = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

export function normalizeOrgCode(input) {
  return String(input ?? '').trim().toUpperCase();
}

/** Returns null when the code is fine, otherwise a sentence saying what is wrong. */
export function orgCodeProblem(input) {
  const code = normalizeOrgCode(input);
  if (!code) return 'Enter a short code';
  if (code.length < ORG_CODE_MIN) return `The short code needs at least ${ORG_CODE_MIN} characters`;
  if (code.length > ORG_CODE_MAX) return `The short code can be at most ${ORG_CODE_MAX} characters`;
  if (!ORG_CODE_PATTERN.test(code)) {
    return 'Use only letters, numbers and single hyphens, starting and ending with a letter or number';
  }
  return null;
}

export const isValidOrgCode = (input) => orgCodeProblem(input) === null;

/** Turns a name into a valid code, e.g. "St. Mary's School" -> "ST-MARYS-SCHOOL". */
export function codeFromName(name) {
  const code = String(name ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
    .slice(0, ORG_CODE_MAX)
    .replace(/^-+|-+$/g, '');
  return code.length >= ORG_CODE_MIN ? code : `ORG-${code || 'X'}`;
}

/** The username ending for an organization code: "GRA" -> "gra". */
export const usernameEnding = (code) => normalizeOrgCode(code).toLowerCase();
