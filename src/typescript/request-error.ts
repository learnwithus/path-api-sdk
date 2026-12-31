/** A failed Path request, with the HTTP status so callers can tell "signed out" from other failures. */
export class PathRequestError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "PathRequestError";
  }
}

/** Whether Path answered that the learner isn't signed in to, or enrolled in, this course. */
export function isSignedOutError(error: unknown): boolean {
  return error instanceof PathRequestError && (error.statusCode === 401 || error.statusCode === 403);
}
