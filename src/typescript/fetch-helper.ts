import { parseCookie, stringifySetCookie } from "cookie";
import type { APIError } from "./types.js";
import { TOKEN_STORAGE_KEY } from "./constants.js";
import { requestLoginToken } from "./login-code.js";
import { PathRequestError } from "./request-error.js";

/**
 * Options for making API requests
 */
export interface FetchOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: Record<string, unknown>;
}
let _token: string | null = null;

/**
 * Store the bearer token in memory and a cookie on the course domain (accessible to SSR).
 */
export function setToken(token: string | null): void {
  _token = token;
  if (typeof document !== "undefined") {
    if (token) {
      document.cookie = stringifySetCookie({
        name: TOKEN_STORAGE_KEY,
        value: token,
        path: "/",
        sameSite: "lax",
        secure: location.protocol === "https:",
      });
    } else {
      document.cookie = stringifySetCookie({
        name: TOKEN_STORAGE_KEY,
        value: "",
        path: "/",
        expires: new Date(0),
      });
    }
  }
}

/**
 * Retrieve the bearer token from memory or the cookie. Right after a login redirect the token is
 * still being fetched, so use `checkAuth()` to find out whether the learner is signed in.
 */
export function getToken(): string | null {
  if (!_token && typeof document !== "undefined") {
    _token = parseCookie(document.cookie)[TOKEN_STORAGE_KEY] ?? null;
  }
  return _token;
}

let _loginCode: string | null = null;
let _pendingLogin: Promise<void> | null = null;
let _loginError: unknown = null;

/**
 * Exchange a login code in the background. `apiRequest` waits for it, so callers don't have to.
 * Repeat calls with the same code are ignored, because a code only works once.
 */
export function startLoginExchange(pathUrl: string, courseId: string, code: string): void {
  if (code === _loginCode) return;
  _loginCode = code;
  _pendingLogin = requestLoginToken(pathUrl, courseId, code).then(setToken, (error: unknown) => {
    _loginError = error;
    console.error("[@vch-lt/path] Could not complete the Path login.", error);
  });
}

/** Why this page's login exchange failed, or null. Sending the learner back to login could loop. */
export function getLoginError(): unknown {
  return _loginError;
}

/**
 * Parse error response from API
 */
async function parseError(response: Response): Promise<APIError> {
  try {
    const error = await response.json();
    return {
      message: error.message || "An error occurred",
      statusCode: response.status,
    };
  } catch {
    return {
      message: "An error occurred",
      statusCode: response.status,
    };
  }
}

/**
 * Make an authenticated API request using a bearer token
 *
 * @param url - The URL to fetch
 * @param options - Fetch options
 * @returns Parsed JSON response
 * @throws {Error} If the request fails
 */
export async function apiRequest<T = unknown>(url: string, options: FetchOptions = {}): Promise<T> {
  const { method = "GET", body } = options;
  await _pendingLogin;
  const token = getToken();

  const response = await fetch(url, {
    method,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });

  // If Better Auth issued a refreshed session token, update our stored copy
  const refreshedToken = response.headers.get("set-auth-token");
  if (refreshedToken) setToken(refreshedToken);

  if (!response.ok) {
    const error = await parseError(response);
    throw new PathRequestError(error.message || "Request failed", response.status);
  }

  if (response.headers.get("content-type")?.includes("application/json")) {
    return await response.json();
  }
  return true as T;
}
