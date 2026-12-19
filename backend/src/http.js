import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function validate(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue.path[0];
    throw new HttpError(400, field ? `${field}: ${issue.message}` : issue.message);
  }
  return result.data;
}

export const emailField = z.string().trim().toLowerCase().email().max(254);
export const nameField = z.string().trim().min(1, 'Enter your name.').max(80);
export const passwordField = z.string().min(8, 'Use at least 8 characters.').max(128);
