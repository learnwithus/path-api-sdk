import { createError, navigateTo, useNuxtApp, useRequestURL, useRouter } from "#app";
import type { RouteLocationNormalized } from "vue-router";
import { useLearner, usePathConfig } from "../learner";

export interface RequireLearnerOptions {
  /** Where to return after login: a path in this app, or a full URL. Defaults to the page being opened. */
  returnTo?: string;
}

/**
 * Require sign-in from your own route middleware. Returns true for a signed-in learner. Otherwise it
 * redirects to the Path login page and returns false, which your middleware must return to stop.
 * If Path can't be reached it shows the error page, because redirecting to login could loop.
 *
 * Without rules of your own, use the ready-made `require-learner` middleware instead.
 *
 * @example
 * ```ts
 * export default defineNuxtRouteMiddleware(async (to) => {
 *   if (to.path === "/about") return;
 *   if (!(await requireLearner(to))) return false;
 *   // The learner is signed in from here on
 * });
 * ```
 */
export async function requireLearner(
  to: RouteLocationNormalized,
  { returnTo }: RequireLearnerOptions = {},
): Promise<boolean> {
  // A prerendered page is built without a learner, so the browser runs the check instead.
  if (import.meta.prerender) return true;

  const nuxtApp = useNuxtApp();
  const { courseId, pathUrl, courseUrl } = usePathConfig();
  const router = useRouter();
  const origin = courseUrl || useRequestURL().origin;

  let callbackUrl: URL;
  if (returnTo) {
    callbackUrl = new URL(returnTo.startsWith("/") ? router.resolve(returnTo).href : returnTo, origin);
  } else if (import.meta.client && nuxtApp.isHydrating) {
    // On the first load of a prerendered page, `to` lacks the query string that the address bar has.
    callbackUrl = new URL(window.location.href);
  } else {
    callbackUrl = new URL(router.resolve(to.fullPath).href, origin);
  }
  callbackUrl.searchParams.delete("path-code");
  callbackUrl.searchParams.delete("path-token");

  const { record, load } = useLearner();
  if (!record.value || (import.meta.client && !record.value.state.user)) await load();

  if (record.value?.state.user) return true;
  if (record.value?.failed) {
    throw createError({ statusCode: 503, statusMessage: "Could not reach Path", fatal: true });
  }

  const params = new URLSearchParams({ courseId, callbackUrl: callbackUrl.href });
  await nuxtApp.runWithContext(() => navigateTo(`${pathUrl}/learner/login?${params}`, { external: true }));
  return false;
}
