import { ApiError } from '@/lib/api';

// A form's rejected answers, by field key, each with a plain message from
// the server (services/intakeSubmission.ts). part says which half of the
// registration form they belong to.
export type FieldErrors = Record<string, string>;

export function fieldErrorsOf(err: unknown): { part: 'person' | 'fields'; errors: FieldErrors } | null {
  if (!(err instanceof ApiError) || err.code !== 'VALIDATION_ERROR') return null;
  const d = err.details as { part?: string; fieldErrors?: Record<string, string[] | undefined> } | null;
  if (!d || (d.part !== 'person' && d.part !== 'fields') || !d.fieldErrors) return null;
  const errors: FieldErrors = {};
  for (const [k, msgs] of Object.entries(d.fieldErrors)) if (msgs?.[0]) errors[k] = msgs[0];
  return Object.keys(errors).length ? { part: d.part, errors } : null;
}

// Props for a control with a rejected answer: marked invalid and pointing
// at its message, so screen readers read the message with the field.
export function invalidProps(errors: FieldErrors | undefined, key: string, id: string) {
  return errors?.[key] ? { 'aria-invalid': true as const, 'aria-describedby': `${id}-error` } : {};
}
