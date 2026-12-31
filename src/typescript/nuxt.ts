import { defineNuxtModule, createResolver, addImportsDir, addPlugin, addServerHandler } from "@nuxt/kit";
import type { H3Event } from "h3";
import { LOGIN_CODE_PARAM, TOKEN_STORAGE_KEY } from "./constants.js";
import { createServerSDK, exchangeLoginCode } from "./server-core.js";
import type { ServerSDKConfig, ServerSDKInstance } from "./server-core.js";

export type { ServerSDKInstance };
export type {
  AuthenticatedUser,
  LearnerState,
  LearnerAttributes,
  LearnerAttributeValue,
  Progress,
  Milestone,
  MilestoneType,
  MilestoneField,
  MilestoneFieldType,
  MilestoneFieldValue,
  MilestoneFieldValueType,
  MilestoneValueType,
  MilestoneObjectValue,
  MilestoneValue,
  MilestoneFlag,
  MilestoneFlagLevel,
  SubmitProgressInput,
  SubmitProgressPayload,
  LearnerStore,
  LearnerStoreScalarValue,
  LearnerStoreObjectValue,
  LearnerStoreValue,
} from "./types.js";
export type { ServerSDKConfig } from "./server-core.js";
export { TOKEN_STORAGE_KEY } from "./constants.js";

// Internal context key for passing token from middleware to route handlers
const PATH_TOKEN_CONTEXT_KEY = "pathToken";

export interface ModuleOptions {
  courseId: string;
  pathUrl?: string;
}

/**
 * Nuxt module — add to nuxt.config to enable auto-imports, middleware, and SSR support.
 *
 * @example
 * ```ts
 * // nuxt.config.ts
 * export default defineNuxtConfig({
 *   modules: ['@vch-lt/path/nuxt'],
 *   path: { courseId: 'your-course-id' },
 * });
 * ```
 */
export default defineNuxtModule<ModuleOptions>({
  meta: {
    name: "@vch-lt/path",
    configKey: "path",
  },
  defaults: {
    pathUrl: "https://path.vchlearn.ca",
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setup(options: ModuleOptions, nuxt: any) {
    const { courseId } = options;
    const pathUrl = options.pathUrl || "https://path.vchlearn.ca";

    if (!courseId) {
      throw new Error('[@vch-lt/path] courseId is required. Set it in nuxt.config: path: { courseId: "..." }');
    }

    // Expose config to runtime files via Nuxt's runtimeConfig system
    nuxt.options.runtimeConfig.public.pathSDK = { courseId, pathUrl };

    // Resolve paths to the runtime files (relative to this file in dist/)
    const resolver = createResolver(import.meta.url);

    // Auto-register the server middleware that completes the login redirect
    addServerHandler({
      middleware: true,
      handler: resolver.resolve("./nuxt-runtime/server/middleware/path-login"),
    });

    // Auto-import usePath composable from the runtime directory
    addImportsDir(resolver.resolve("./nuxt-runtime/composables"));

    // Client plugin: completes the login redirect on pages no server middleware handled (static hosting)
    addPlugin({
      src: resolver.resolve("./nuxt-runtime/plugin.client"),
      mode: "client",
    });
  },
});

/**
 * Nuxt/H3 server middleware that completes the redirect back from Path login. The Nuxt module
 * registers its own copy; use this one only in an app that doesn't install the module.
 *
 * Path returns the learner with a one-time ?path-code= in the URL. The middleware exchanges it for a
 * bearer token, sets the token cookie, and redirects to the same URL without the code. If the
 * exchange fails, the error is logged and the redirect happens without setting the cookie.
 *
 * The ?path-token= sent by older Path servers is stored without a redirect, and kept in
 * event.context so the current SSR render can use it.
 *
 * The exchange needs the course ID and Path URL. Pass them here, or set PATH_COURSE_ID and PATH_URL
 * in the environment.
 *
 * Add to server/middleware/path-login.ts in your Nuxt project:
 * ```ts
 * import { createPathH3Middleware } from '@vch-lt/path/nuxt';
 * export default defineEventHandler(createPathH3Middleware({ courseId: 'your-course-id' }));
 * ```
 *
 * If you have your own middleware, stop once the redirect has been sent:
 * ```ts
 * import { createPathH3Middleware } from '@vch-lt/path/nuxt';
 * const handlePath = createPathH3Middleware({ courseId: 'your-course-id' });
 *
 * export default defineEventHandler(async (event) => {
 *   await handlePath(event);
 *   if (event.handled) return;
 *   // ... your own logic
 * });
 * ```
 */
export function createPathH3Middleware(config: ServerSDKConfig = {}) {
  return async function pathMiddleware(event: H3Event) {
    const { getQuery, getRequestURL, sendRedirect, setCookie } = await import("h3");
    const storeToken = (token: string) =>
      setCookie(event, TOKEN_STORAGE_KEY, token, {
        path: "/",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        httpOnly: false,
      });

    const query = getQuery(event);
    const code = query[LOGIN_CODE_PARAM];
    if (typeof code === "string" && code) {
      try {
        storeToken(await exchangeLoginCode(code, config));
      } catch (error) {
        console.error("[@vch-lt/path] Could not complete the Path login.", error);
      }

      const url = getRequestURL(event);
      url.searchParams.delete(LOGIN_CODE_PARAM);
      // A leading "//" would send the browser to another host.
      await sendRedirect(event, url.pathname.replace(/^\/+/, "/") + url.search);
      return;
    }

    const token = query["path-token"];
    if (typeof token !== "string" || !token) return;
    storeToken(token);

    // Store in event context so the current SSR render is authenticated without a redirect
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (event as any).context[PATH_TOKEN_CONTEXT_KEY] = token;
  };
}

/**
 * Create a Path SDK instance for use in Nuxt server routes and SSR.
 * Automatically reads the bearer token from the H3 event context (set by createPathH3Middleware
 * on the first request after login) or from the request cookie.
 *
 * @example
 * ```ts
 * // server/api/progress.get.ts
 * import { pathNuxtSDK } from '@vch-lt/path/nuxt';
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
 * import { pathNuxtSDK } from '@vch-lt/path/nuxt';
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
