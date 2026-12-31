import {
  abortNavigation,
  createError,
  defineNuxtRouteMiddleware,
  navigateTo,
  useNuxtApp,
  useRequestURL,
  useRouter,
} from "#app";
import { useLearner, usePathConfig } from "../learner";

/** Lets signed-in learners through and sends everyone else to the Path login page, then back here. */
export default defineNuxtRouteMiddleware(async (to) => {
  // A prerendered page is built without a learner, so the browser runs the check instead.
  if (import.meta.prerender) return;

  const nuxtApp = useNuxtApp();
  const { courseId, pathUrl, courseUrl } = usePathConfig();
  // On the first load of a prerendered page, `to` lacks the query string that the address bar has.
  const callbackUrl =
    import.meta.client && nuxtApp.isHydrating
      ? new URL(window.location.href)
      : new URL(useRouter().resolve(to.fullPath).href, courseUrl || useRequestURL().origin);
  callbackUrl.searchParams.delete("path-code");
  callbackUrl.searchParams.delete("path-token");

  const { record, load } = useLearner();
  if (!record.value || (import.meta.client && !record.value.state.user)) await load();

  if (record.value?.state.user) return;
  // Path is unreachable or the login failed. Redirecting to login could loop, so show the error page.
  if (record.value?.failed) {
    return abortNavigation(createError({ statusCode: 503, statusMessage: "Could not reach Path", fatal: true }));
  }

  const params = new URLSearchParams({ courseId, callbackUrl: callbackUrl.href });
  return nuxtApp.runWithContext(() => navigateTo(`${pathUrl}/learner/login?${params}`, { external: true }));
});
