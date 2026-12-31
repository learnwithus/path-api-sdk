import { useNuxtApp, useRequestEvent, useRuntimeConfig, useState } from "#app";
import pathSDK from "@vch-lt/path";
import { pathNuxtSDK } from "../nuxt-server.js";
import type { LearnerState } from "@vch-lt/path";

export interface PathRuntimeConfig {
  courseId: string;
  pathUrl: string;
  courseUrl: string;
  prefetch: boolean;
}

/** The last loaded learner state. `failed` means Path couldn't be reached, so `state` is unknown. */
interface LearnerRecord {
  state: LearnerState;
  failed: boolean;
}

export const emptyState = (): LearnerState => ({ user: null, course: null, milestones: [], progress: [] });

export const usePathConfig = () => (useRuntimeConfig().public as { pathSDK: PathRuntimeConfig }).pathSDK;

export const useClientSDK = () => pathSDK({ ...usePathConfig(), courseUrl: window.location.origin });

export function useServerSDK() {
  const event = useRequestEvent();
  if (!event) {
    throw new Error(
      "[@vch-lt/path] usePath() server call has no request event. Call it during SSR from a page, component, layout, or plugin setup.",
    );
  }
  return pathNuxtSDK(event, usePathConfig());
}

/** The learner state shared by every usePath() call in the app, and a function to (re)load it. */
export function useLearner() {
  const nuxtApp = useNuxtApp() as ReturnType<typeof useNuxtApp> & { _pathLearnerLoad?: Promise<void> };
  // Null until the first load finishes.
  const record = useState<LearnerRecord | null>("path-learner", () => null);

  const load = (): Promise<void> => {
    const run = async () => {
      try {
        const sdk = await nuxtApp.runWithContext(import.meta.server ? useServerSDK : useClientSDK);
        record.value = { state: await sdk.getLearnerState({ throwOnError: true }), failed: false };
      } catch (error) {
        console.error("[@vch-lt/path] Could not load the learner's state.", error);
        record.value = { state: emptyState(), failed: true };
      }
    };
    // Calls made while a load is running share it.
    nuxtApp._pathLearnerLoad ??= run().finally(() => {
      nuxtApp._pathLearnerLoad = undefined;
    });
    return nuxtApp._pathLearnerLoad;
  };

  return { record, load };
}
