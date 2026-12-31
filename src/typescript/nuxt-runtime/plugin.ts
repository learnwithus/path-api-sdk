import { defineNuxtPlugin } from "#app";
import { useLearner, usePathConfig } from "./learner";

export default defineNuxtPlugin(async (nuxtApp) => {
  // A prerendered page is built without a learner, so the browser loads the state instead.
  if (import.meta.prerender) return;

  const { record, load } = useLearner();
  if (import.meta.server) {
    if (usePathConfig().prefetch) await load();
    return;
  }

  nuxtApp.hooks.hookOnce("app:mounted", () => {
    if (!record.value) void load();
  });
});
