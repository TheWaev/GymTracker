// Checks and clean-up for usernames, passwords and display names, applied on the server whatever the client did.
// Values only ever reach SQL as bound parameters (see db.js); these rules keep the data itself sensible.

export const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]{3,32}$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
// Longest password we will hash when checking one, so a huge body can't make scrypt do pointless work.
// Generous because passwords set before PASSWORD_MAX existed had no upper limit.
const PASSWORD_CHECK_MAX = 1024;
const DISPLAY_NAME_MAX = 60;

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;

// Thrown for bad input; routes send its message back with a 400 (see errors.js).
export class ValidationError extends Error {}

// Username for a new account: 3-32 letters, numbers, dots, dashes or underscores.
export function parseNewUsername(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!USERNAME_PATTERN.test(name)) throw new ValidationError('Username must be 3-32 letters, numbers, dots, dashes or underscores');
  return name;
}

// Username typed at sign-in, or null when it can't belong to any account (so there is nothing to look up).
export function usernameForLookup(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  return USERNAME_PATTERN.test(name) ? name : null;
}

// Password being set: 8-128 characters, no control characters. Spaces and any other characters are fine.
export function parseNewPassword(value, label = 'Password') {
  if (typeof value !== 'string' || value.length < PASSWORD_MIN) throw new ValidationError(`${label} must be at least ${PASSWORD_MIN} characters`);
  if (value.length > PASSWORD_MAX) throw new ValidationError(`${label} must be at most ${PASSWORD_MAX} characters`);
  if (CONTROL_CHARS.test(value)) throw new ValidationError(`${label} can't contain control characters`);
  return value;
}

// Password typed to prove who you are, or null when it can't be anyone's password.
export function passwordForCheck(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= PASSWORD_CHECK_MAX ? value : null;
}

// "a/b///" -> "a/b" in one pass. Not a regex: /\/+$/ takes time proportional to the square of a long run of
// slashes that isn't at the end, which a request body can use to stall the server (ReDoS).
export function trimSlashes(value, { start = false } = {}) {
  let from = 0;
  let to = value.length;
  if (start) while (from < to && value.charCodeAt(from) === 47) from++;
  while (to > from && value.charCodeAt(to - 1) === 47) to--;
  return value.slice(from, to);
}

// Free text shown to people: drop control characters and angle brackets, trim, cap the length.
export const cleanText = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').trim().slice(0, max);

export function cleanDisplayName(value) {
  if (value !== undefined && value !== null && typeof value !== 'string') throw new ValidationError('Display name must be text');
  return cleanText(value, DISPLAY_NAME_MAX);
}
