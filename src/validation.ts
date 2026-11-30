// The same rules the server applies (server/src/validation.js), checked here first so mistakes show straight away.
// The server checks again whatever this says.

export const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]{3,32}$/;
export const USERNAME_MAX = 32;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const DISPLAY_NAME_MAX = 60;
export const DEFAULT_REPS_MIN = 1;
export const DEFAULT_REPS_MAX = 100;

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;

/** Why a username can't be used for a new account, or null if it's fine. */
export function usernameProblem(username: string): string | null {
  return USERNAME_PATTERN.test(username.trim()) ? null : 'Username must be 3-32 letters, numbers, dots, dashes or underscores';
}

/** Why a new password can't be used, or null if it's fine. */
export function passwordProblem(password: string, label = 'Password'): string | null {
  if (password.length < PASSWORD_MIN) return `${label} must be at least ${PASSWORD_MIN} characters`;
  if (password.length > PASSWORD_MAX) return `${label} must be at most ${PASSWORD_MAX} characters`;
  if (CONTROL_CHARS.test(password)) return `${label} can't contain control characters`;
  return null;
}
