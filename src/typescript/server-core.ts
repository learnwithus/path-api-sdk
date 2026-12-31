import type {
  AuthenticatedUser,
  LearnerState,
  LearnerStateOptions,
  Progress,
  SubmitProgressInput,
  LearnerStore,
} from "./types.js";
import { requestLoginToken } from "./login-code.js";
import { isSignedOutError, PathRequestError } from "./request-error.js";
import { toSubmitBody } from "./submit-payload.js";
import {
  emptyLearnerState,
  toLearnerState,
  type LearnerOverviewResponse,
} from "./learner-state.js";

export interface ServerSDKConfig {
  /**
   * Course ID for the learner.
   * Can be omitted if PATH_COURSE_ID is set in the environment.
   */
  courseId?: string;
  pathUrl?: string;
  /**
   * Your course website URL, used as the default callback after login.
   */
  courseUrl?: string;
}

function resolveConfig(config: ServerSDKConfig) {
  const pathUrl =
    config.pathUrl || process.env.NEXT_PUBLIC_PATH_URL || process.env.PATH_URL || "https://path.vchlearn.ca";
  const courseId = config.courseId || process.env.NEXT_PUBLIC_PATH_COURSE_ID || process.env.PATH_COURSE_ID || "";
  if (!courseId) {
    throw new Error("[@vch-lt/path] courseId is required. Pass it in config or set PATH_COURSE_ID in the environment.");
  }
  return { pathUrl, courseId };
}

/**
 * Exchange the `?path-code=` value from a Path login redirect for the learner's bearer token. Store
 * the token in the TOKEN_STORAGE_KEY cookie, then redirect to the same URL without the code.
 * Throws if the code is invalid, expired, or already used.
 */
export async function exchangeLoginCode(code: string, config: ServerSDKConfig = {}): Promise<string> {
  const { pathUrl, courseId } = resolveConfig(config);
  return requestLoginToken(pathUrl, courseId, code);
}

async function serverFetch<T>(
  url: string,
  token: string | null,
  onTokenChange: ((token: string | null) => void | Promise<void>) | undefined,
  options: { method?: string; body?: Record<string, unknown> } = {},
): Promise<T> {
  const { method = "GET", body } = options;
  const response = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });

  const refreshedToken = response.headers.get("set-auth-token");
  if (refreshedToken && onTokenChange) await onTokenChange(refreshedToken);

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: "Request failed" }));
    throw new PathRequestError(error.message || "Request failed", response.status);
  }

  if (response.headers.get("content-type")?.includes("application/json")) {
    return response.json();
  }
  return true as T;
}

export function createServerSDK(
  config: ServerSDKConfig,
  token: string | null,
  onTokenChange?: (token: string | null) => void | Promise<void>,
) {
  const { pathUrl, courseId } = resolveConfig(config);
  const courseUrl = config.courseUrl || process.env.NEXT_PUBLIC_PATH_COURSE_URL || process.env.COURSE_URL || "";
  let currentToken = token;
  const handleTokenChange = async (newToken: string | null): Promise<void> => {
    currentToken = newToken;
    if (onTokenChange) await onTokenChange(newToken);
  };

  const getLearnerState = async ({ throwOnError = false }: LearnerStateOptions = {}): Promise<LearnerState> => {
    // Without a token Path can only answer "signed out".
    if (!currentToken) return emptyLearnerState();
    try {
      const response = await serverFetch<LearnerOverviewResponse>(
        `${pathUrl}/api/v1/learner?courseId=${courseId}`,
        currentToken,
        handleTokenChange,
      );
      return toLearnerState(response);
    } catch (error) {
      if (throwOnError && !isSignedOutError(error)) throw error;
      return emptyLearnerState();
    }
  };

  return {
    /**
     * Build the Path login URL. Pass the result to Next.js `redirect()` (from `next/navigation`)
     * or use it in a `NextResponse.redirect()` in middleware.
     *
     * @param callbackUrl - URL to return to after login. Defaults to `courseUrl` from config.
     *
     * @example
     * ```ts
     * import { redirect } from 'next/navigation';
     *
     * const path = await pathServerSDK({ courseId: 'your-course-id', courseUrl: 'https://your-site.com' });
     * const user = await path.checkAuth();
     * if (!user) redirect(path.getLoginUrl());
     * ```
     */
    getLoginUrl: (callbackUrl?: string): string => {
      const callback = encodeURIComponent(callbackUrl || courseUrl);
      return `${pathUrl}/learner/login?courseId=${courseId}&callbackUrl=${callback}`;
    },

    /**
     * Get the complete learner state. Any request failure resolves to the stable logged-out state,
     * unless you pass `{ throwOnError: true }`.
     */
    getLearnerState,

    /** Return the authenticated learner, including read-only course attributes, or null. */
    checkAuth: async (): Promise<AuthenticatedUser | null> => {
      const state = await getLearnerState();
      return state.user;
    },

    /**
     * Submit progress for a milestone. For a data-less `completion` milestone, omit the second
     * argument (or pass `true`) to mark it complete, and pass `false` to mark it incomplete. For
     * every other type, a bare value is data and marks the milestone complete. Use a
     * `{ data, complete }` payload to control completeness independently of data. An `object`
     * milestone's value must always be wrapped as `{ data: { ... } }`. Add `flag` to the payload to
     * flag the submission for course staff; a submission without one clears the milestone's flag.
     */
    submitProgress: async (milestoneSlug: string, valueOrPayload?: SubmitProgressInput): Promise<Progress> => {
      return serverFetch<Progress>(`${pathUrl}/api/v1/learner?courseId=${courseId}`, currentToken, handleTokenChange, {
        method: "POST",
        body: toSubmitBody(milestoneSlug, valueOrPayload),
      });
    },

    /** Get the learner's stored values, keyed by field key. */
    getLearnerStore: async (): Promise<LearnerStore> => {
      return serverFetch<LearnerStore>(
        `${pathUrl}/api/v1/learner/store?courseId=${courseId}`,
        currentToken,
        handleTokenChange,
      );
    },

    /**
     * Write learner store values. Only the keys you pass are changed. Returns just those values,
     * keyed the same way, as Path stored them.
     */
    updateLearnerStore: async (values: LearnerStore): Promise<LearnerStore> => {
      return serverFetch<LearnerStore>(
        `${pathUrl}/api/v1/learner/store?courseId=${courseId}`,
        currentToken,
        handleTokenChange,
        {
          method: "POST",
          body: { values },
        },
      );
    },

    /** End the Path session, then tell the host application to clear its local bearer token. */
    logout: async (): Promise<void> => {
      await serverFetch(`${pathUrl}/api/v1/learner/logout?courseId=${courseId}`, currentToken, handleTokenChange, {
        method: "POST",
      });
      await handleTokenChange(null);
    },
  };
}

export type ServerSDKInstance = ReturnType<typeof createServerSDK>;
