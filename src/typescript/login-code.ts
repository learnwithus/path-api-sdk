/**
 * Exchange the one-time code from a Path login redirect for a bearer token scoped to the course.
 * A code works once and expires shortly after Path issues it.
 */
export async function requestLoginToken(pathUrl: string, courseId: string, code: string): Promise<string> {
  const response = await fetch(`${pathUrl}/api/v1/learner/exchange?courseId=${encodeURIComponent(courseId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
  const body = (await response.json().catch(() => null)) as { token?: unknown; message?: string } | null;

  if (!response.ok) throw new Error(body?.message || "Path login code exchange failed");
  if (typeof body?.token !== "string" || !body.token) throw new Error("Path login code exchange returned no token");
  return body.token;
}
