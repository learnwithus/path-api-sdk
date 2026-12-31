import { computed, type ComputedRef } from "vue";
import { useAsyncData, useNuxtApp } from "#app";
import { getProgress as _getProgress } from "@vch-lt/path";
import { emptyState, useClientSDK, useLearner, useServerSDK } from "../learner";
import type { LearnerState, LearnerStore, Progress, SubmitProgressInput } from "@vch-lt/path";

/**
 * Universal Path composable. Works in pages, components, and layouts on both server and client.
 *
 * `user`, `course`, `milestones`, and `progress` are reactive and shared by every component. The module
 * loads them during SSR (in the browser on prerendered pages), and `submitProgress()` and `logout()`
 * update them.
 *
 * To require sign-in, add `definePageMeta({ middleware: "require-learner" })` to the page.
 *
 * @example
 * const { user, getProgress, submitProgress } = usePath();
 */
export const usePath = () => {
  const nuxtApp = useNuxtApp();
  const { record, load } = useLearner();
  const state = computed(() => record.value?.state ?? emptyState());

  // Resolves to the shared state, so a page using several of these methods makes one request.
  const awaitState = <T>(data: ComputedRef<T>) => {
    const result = useAsyncData(
      "path-learner-state",
      async () => {
        // The first render uses what the module already loaded. Later calls ask for fresh data.
        if (!record.value || (import.meta.client && !nuxtApp.isHydrating)) await load();
        return true;
      },
      // A prerendered page is built without a learner, so the browser loads the state instead.
      { immediate: !import.meta.prerender },
    );
    const { pending, status, error, refresh, execute, clear } = result;
    const view = { data, pending, status, error, refresh, execute, clear };
    return Object.assign(
      result.then(() => view),
      view,
    );
  };

  const withSDK = async () => nuxtApp.runWithContext(import.meta.server ? useServerSDK : useClientSDK);

  function getProgress(milestoneSlug: string): Progress | undefined;
  function getProgress(state: LearnerState, milestoneSlug: string): Progress | undefined;
  function getProgress(...args: [string] | [LearnerState, string]) {
    return args.length === 1 ? _getProgress(state.value, args[0]) : _getProgress(...args);
  }

  return {
    /** The signed-in learner, or null. */
    user: computed(() => state.value.user),
    course: computed(() => state.value.course),
    milestones: computed(() => state.value.milestones),
    progress: computed(() => state.value.progress),
    /** True until the learner state has loaded for the first time. */
    isLoading: computed(() => record.value === null),

    /** Reload the shared learner state. */
    refresh: load,

    /** Load the shared state and return the learner or null, as Nuxt AsyncData. */
    checkAuth: () => awaitState(computed(() => state.value.user)),

    /** Load the shared state and return all of it, as Nuxt AsyncData. */
    getLearnerState: () => awaitState(state),

    /**
     * Submit a milestone progress value, or a `{ data, complete, flag }` payload, and update the shared
     * state. Works on server and client.
     */
    submitProgress: async (milestoneSlug: string, valueOrPayload?: SubmitProgressInput) => {
      const submitted = await (await withSDK()).submitProgress(milestoneSlug, valueOrPayload);
      if (record.value) {
        const { state: current, failed } = record.value;
        const others = current.progress.filter((entry) => entry.courseMilestoneId !== submitted.courseMilestoneId);
        record.value = { state: { ...current, progress: [...others, submitted] }, failed };
      }
      return submitted;
    },

    /** Get the learner store, keyed by field key. SSR-safe. */
    getLearnerStore: () =>
      useAsyncData("path-learner-store", async () => (await withSDK()).getLearnerStore(), {
        immediate: !import.meta.prerender,
      }),

    /**
     * Write learner store values. Only the keys you pass are changed. Works on server and client.
     *
     * `getLearnerStore()` caches under the `path-learner-store` key, so refresh it after writing:
     * ```ts
     * const { data: learnerStore, refresh } = await usePath().getLearnerStore();
     * await usePath().updateLearnerStore({ notes: "ask about the pre-op class" });
     * await refresh();
     * ```
     */
    updateLearnerStore: async (values: LearnerStore) => (await withSDK()).updateLearnerStore(values),

    /**
     * Redirect to the Path login page, then back to the current page or to `callbackUrl`. Client-only;
     * use the `require-learner` middleware to require sign-in.
     */
    login: (callbackUrl?: string) => {
      if (import.meta.client) useClientSDK().login(new URL(callbackUrl || "", window.location.href).href);
    },

    /** Clear the session and log out. Works on server and client. */
    logout: async () => {
      await (await withSDK()).logout();
      record.value = { state: emptyState(), failed: false };
    },

    /** Look up a progress record by milestone slug, in the shared state or in one you pass. */
    getProgress,
  };
};
