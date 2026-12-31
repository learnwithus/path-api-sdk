// Kept apart from nuxt.ts, the module entry point: that file loads @nuxt/kit, which Nuxt doesn't allow
// composables or server routes to import.
import type { H3Event } from "h3";
import { PATH_TOKEN_CONTEXT_KEY, TOKEN_STORAGE_KEY } from "./constants.js";
import { createServerSDK } from "./server-core.js";
import type { ServerSDKConfig, ServerSDKInstance } from "./server-core.js";

/**
 * Create a Path SDK instance for use in Nuxt server routes and SSR.
 * Automatically reads the bearer token from the H3 event context (set by createPathH3Middleware
 * on the first request after login) or from the request cookie.
 *
 * @example
 * ```ts
 * // server/api/progress.get.ts
 * import { pathNuxtSDK } from '@vch-lt/path/nuxt/server';
 *
 * export default defineEventHandler(async (event) => {
 *   const path = await pathNuxtSDK(event, { courseId: 'your-course-id' });
 *   return path.getLearnerState();
 * });
 * ```
 *
 * @example
 * ```ts
 * // app/server/api/auth.get.ts (used by a page via useFetch)
 * import { pathNuxtSDK } from '@vch-lt/path/nuxt/server';
 *
 * export default defineEventHandler(async (event) => {
 *   const path = await pathNuxtSDK(event, { courseId: 'your-course-id' });
 *   return path.checkAuth();
 * });
 * ```
 */
export async function pathNuxtSDK(event: H3Event, config: ServerSDKConfig): Promise<ServerSDKInstance> {
  const { deleteCookie, getCookie, setCookie } = await import("h3");

  // Prefer context (set by middleware on first request); fall back to cookie
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const token: string | null =
    (event as any).context[PATH_TOKEN_CONTEXT_KEY] ?? getCookie(event, TOKEN_STORAGE_KEY) ?? null;

  return createServerSDK(config, token, (newToken) => {
    if (newToken === null) {
      deleteCookie(event, TOKEN_STORAGE_KEY, { path: "/" });
    } else {
      setCookie(event, TOKEN_STORAGE_KEY, newToken, {
        path: "/",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        httpOnly: false,
      });
    }
  });
}
