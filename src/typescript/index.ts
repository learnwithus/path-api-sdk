import type {
  LearnerAPIConfig,
  SubmitProgressInput,
  Progress,
  LearnerStore,
  AuthenticatedUser,
  LearnerState,
  LearnerStateOptions,
  SignedInLearnerState,
} from "./types.js";
import { apiRequest, getLoginError, setToken, startLoginExchange } from "./fetch-helper.js";
import { isSignedOutError } from "./request-error.js";
import { LOGIN_CODE_PARAM } from "./constants.js";
import { toSubmitBody } from "./submit-payload.js";
import {
  emptyLearnerState,
  toLearnerState,
  type LearnerOverviewResponse,
} from "./learner-state.js";

export * from "./types.js";
export { apiRequest, setToken, getToken } from "./fetch-helper.js";
export { TOKEN_STORAGE_KEY } from "./constants.js";

/**
 * Look up a progress record by milestone slug.
 * Cross-references the milestones array (slug → id) with the progress array (courseMilestoneId).
 *
 * @example
 * ```ts
 * const state = await path.getLearnerState();
 * const module1 = getProgress(state, "module-1-completion");
 * console.log(module1?.value); // "true"
 * ```
 */
export function getProgress(state: LearnerState, milestoneSlug: string): Progress | undefined {
  const milestone = state.milestones.find((m) => m.slug === milestoneSlug);
  if (!milestone) return undefined;
  return state.progress.find((p) => p.courseMilestoneId === milestone.id);
}

/**
 * Factory function to create a Path SDK instance
 *
 * @example
 * ```typescript
 * export const path = pathSDK({ courseId: "your-course-id-here", courseUrl: "https://your-course-website.com" });
 *
 * // Use the SDK
 * const user = await path.checkAuth();
 * await path.submitProgress("module-1-complete");
 * ```
 */
export function pathSDK(config: LearnerAPIConfig) {
  // import.meta.env is Vite's way of exposing VITE_-prefixed env vars to the browser.
  // process.env.NEXT_PUBLIC_* must be referenced as a literal expression so Next.js webpack can inline them.
  const meta = typeof import.meta !== "undefined" ? ((import.meta as { env?: Record<string, string> }).env ?? {}) : {};
  const pathUrl =
    config.pathUrl ??
    meta.VITE_PATH_URL ??
    (typeof process !== "undefined" ? process.env.NEXT_PUBLIC_PATH_URL : undefined) ??
    (typeof process !== "undefined" ? process.env.PATH_URL : undefined) ??
    "https://path.vchlearn.ca";
  const courseUrl =
    config.courseUrl ||
    meta.VITE_PATH_COURSE_URL ||
    (typeof process !== "undefined" ? process.env.NEXT_PUBLIC_PATH_COURSE_URL : undefined) ||
    (typeof process !== "undefined" ? process.env.COURSE_URL : undefined) ||
    "";
  const courseId =
    config.courseId ||
    meta.VITE_PATH_COURSE_ID ||
    (typeof process !== "undefined" ? process.env.NEXT_PUBLIC_PATH_COURSE_ID : undefined) ||
    (typeof process !== "undefined" ? process.env.PATH_COURSE_ID : undefined) ||
    "";
  if (!courseId) {
    throw new Error("[@vch-lt/path] courseId is required. Pass it in config or set PATH_COURSE_ID in the environment.");
  }

  // Finish a login redirect on first SDK instantiation: exchange ?path-code= for a token, or store
  // the ?path-token= that older Path servers send. Either is removed from the address bar.
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const urlCode = params.get(LOGIN_CODE_PARAM);
    const urlToken = params.get("path-token");
    if (urlCode) startLoginExchange(pathUrl, courseId, urlCode);
    else if (urlToken) setToken(urlToken);
    if (urlCode || urlToken) {
      params.delete(LOGIN_CODE_PARAM);
      params.delete("path-token");
      const search = params.toString() ? `?${params.toString()}` : "";
      window.history.replaceState(null, "", window.location.pathname + search + window.location.hash);
    }
  }

  const getLearnerState = async ({ throwOnError = false }: LearnerStateOptions = {}): Promise<LearnerState> => {
    try {
      const response = await apiRequest<LearnerOverviewResponse>(`${pathUrl}/api/v1/learner?courseId=${courseId}`);
      return toLearnerState(response);
    } catch (error) {
      if (throwOnError) {
        if (!isSignedOutError(error)) throw error;
        if (getLoginError()) throw getLoginError();
      }
      return emptyLearnerState();
    }
  };

  const login = (callbackUrl?: string): void => {
    const callback = encodeURIComponent(callbackUrl || courseUrl);
    window.location.href = `${pathUrl}/learner/login?courseId=${courseId}&callbackUrl=${callback}`;
  };

  return {
    /**
     * Get the complete learner state. Any request failure resolves to the stable logged-out state,
     * unless you pass `{ throwOnError: true }`.
     */
    getLearnerState,

    /**
     * Get the state of the signed-in learner, or send them to the Path login page. They come back to
     * the current page, or to `callbackUrl`. Browser only.
     *
     * While the browser leaves for the login page, the promise stays pending, so code after it only
     * runs for signed-in learners. Throws if Path can't be reached, rather than redirecting.
     *
     * @example
     * ```ts
     * const { user, progress } = await path.requireLearner();
     * ```
     */
    requireLearner: async (callbackUrl?: string): Promise<SignedInLearnerState> => {
      const state = await getLearnerState({ throwOnError: true });
      if (state.user) return { ...state, user: state.user };
      login(callbackUrl ? new URL(callbackUrl, window.location.href).href : window.location.href);
      return new Promise<never>(() => {});
    },

    /**
     * Return the authenticated learner, including their read-only course attributes, or null.
     */
    checkAuth: async (): Promise<AuthenticatedUser | null> => {
      const state = await getLearnerState();
      return state.user;
    },

    /**
     * Redirect to login page
     */
    login,

    /**
     * Logout the current user and clear the stored token
     */
    logout: async (): Promise<void> => {
      await apiRequest(`${pathUrl}/api/v1/learner/logout?courseId=${courseId}`, { method: "POST" });
      setToken(null);
    },

    /**
     * Submit progress for a milestone.
     *
     * For a `completion` milestone, omit the second argument (or pass `true`) to mark it complete;
     * pass `false` to mark it incomplete. For every other milestone type, a bare second argument is
     * data and marks the milestone complete. Use `{ data, complete }` to control the two fields
     * independently. An `object` milestone's value must always be wrapped as `{ data: { ... } }`,
     * because a bare plain object is read as the payload itself.
     *
     * Add `flag` to the payload to flag the submission for course staff. Every submission replaces
     * the milestone's flag, so one without `flag` clears it.
     *
     * @example
     * ```ts
     * await path.submitProgress("module-1-complete");                                  // completion milestone — done
     * await path.submitProgress("module-1-complete", false);                           // completion milestone — not done
     * await path.submitProgress("module-1-quiz", true);                                // value true, complete
     * await path.submitProgress("module-1-boolean", { data: false, complete: true });  // value false, complete
     * await path.submitProgress("reflection", { data: "draft", complete: false });     // saved but incomplete
     * await path.submitProgress("intake-form", { data: { role: "Nurse", years: 4 } });  // object milestone
     * await path.submitProgress("quiz-1", {                                            // flagged for staff
     *   data: 40,
     *   complete: false,
     *   flag: { level: "warning", message: "Failed 3 attempts" },
     * });
     * ```
     */
    submitProgress: async (milestoneSlug: string, valueOrPayload?: SubmitProgressInput): Promise<Progress> => {
      return await apiRequest<Progress>(`${pathUrl}/api/v1/learner?courseId=${courseId}`, {
        method: "POST",
        body: toSubmitBody(milestoneSlug, valueOrPayload),
      });
    },

    /**
     * Get the learner's stored values, keyed by field key. A field the learner has never written
     * comes back with the default staff configured for it.
     *
     * @example
     * ```ts
     * const store = await path.getLearnerStore();
     *
     * store.notes;      // "ask about the pre-op class"
     * store.bookmarks;  // [{ title: "Nutrition guide", url: "https://…" }]
     * ```
     */
    getLearnerStore: async (): Promise<LearnerStore> => {
      return await apiRequest<LearnerStore>(`${pathUrl}/api/v1/learner/store?courseId=${courseId}`);
    },

    /**
     * Write learner store values. Only the keys you pass are changed; the rest is left alone.
     *
     * Returns just the values written, keyed the same way — and Path normalizes what it stores, so
     * prefer these over the ones you sent.
     *
     * @example
     * ```ts
     * // a scalar field
     * await path.updateLearnerStore({ notes: "ask about the pre-op class" });
     *
     * // an object field, giving every sub-field
     * await path.updateLearnerStore({ reminder: { text: "Book follow-up", due: "2026-08-01" } });
     *
     * // an object_array field, replacing the whole list
     * await path.updateLearnerStore({
     *   bookmarks: [{ title: "Nutrition guide", url: "https://…" }],
     * });
     * ```
     */
    updateLearnerStore: async (values: LearnerStore): Promise<LearnerStore> => {
      return await apiRequest<LearnerStore>(`${pathUrl}/api/v1/learner/store?courseId=${courseId}`, {
        method: "POST",
        body: { values },
      });
    },
  };
}

/**
 * Type for the return value of pathSDK
 */
export type PathSDKInstance = ReturnType<typeof pathSDK>;

/**
 * Default export for convenience
 */
export default pathSDK;
