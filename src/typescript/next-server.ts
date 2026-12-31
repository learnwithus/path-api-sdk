import { type NextRequest, NextResponse } from "next/server";
import { createElement } from "react";
import type { ReactNode } from "react";
import { LOGIN_CODE_PARAM, TOKEN_STORAGE_KEY } from "./constants.js";
import { createServerSDK, exchangeLoginCode } from "./server-core.js";
import type { ServerSDKConfig, ServerSDKInstance } from "./server-core.js";
import type { SignedInLearnerState } from "./types.js";
import { PathProviderClient } from "./next-client.js";

export type { ServerSDKInstance };
export type {
  AuthenticatedUser,
  LearnerState,
  LearnerStateOptions,
  SignedInLearnerState,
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
} from "./types.js";
export type { ServerSDKConfig } from "./server-core.js";

/**
 * Next.js middleware that completes the redirect back from Path login.
 *
 * Path returns the learner with a one-time ?path-code= in the URL. Without this middleware, the
 * cookie isn't set until client-side JS runs, so the first SSR render would see an unauthenticated
 * request.
 *
 * 1. Exchanges the code for a bearer token
 * 2. Sets the bearer token cookie
 * 3. Redirects to the same URL without the code
 *
 * If the exchange fails, the error is logged and the redirect happens without setting the cookie.
 * The ?path-token= sent by older Path servers is stored directly.
 *
 * With NEXT_PUBLIC_PATH_COURSE_ID set in the environment, use the ready-made `pathMiddleware`. If you
 * pass `courseId` or `pathUrl` to the SDK in code instead, pass them here too.
 *
 * @example
 * ```ts
 * // middleware.ts
 * import { createPathMiddleware } from '@vch-lt/path/next';
 * import type { NextRequest } from 'next/server';
 *
 * const handlePath = createPathMiddleware({ courseId: 'your-course-id' });
 *
 * export function middleware(request: NextRequest) {
 *   return handlePath(request);
 * }
 * ```
 *
 * If you have your own middleware, await it and return its response when there is one:
 * ```ts
 * export async function middleware(request: NextRequest) {
 *   const pathResponse = await handlePath(request);
 *   if (pathResponse) return pathResponse;
 *   // ... your own logic
 * }
 * ```
 */
export function createPathMiddleware(config: ServerSDKConfig = {}) {
  return async function pathMiddleware(request: NextRequest) {
    const code = request.nextUrl.searchParams.get(LOGIN_CODE_PARAM);
    let token = request.nextUrl.searchParams.get("path-token");
    if (!code && !token) return;

    if (code) {
      token = await exchangeLoginCode(code, config).catch((error: unknown) => {
        console.error("[@vch-lt/path] Could not complete the Path login.", error);
        return null;
      });
    }

    // The cookie is set on the redirect response, so it will be available on the next request.
    const url = request.nextUrl.clone();
    url.searchParams.delete(LOGIN_CODE_PARAM);
    url.searchParams.delete("path-token");

    const response = NextResponse.redirect(url);
    if (token) {
      response.cookies.set(TOKEN_STORAGE_KEY, token, {
        path: "/",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        httpOnly: false,
      });
    }
    return response;
  };
}

/**
 * Create a Path SDK instance for use in Next.js Server Components and server-side code.
 * Automatically reads the bearer token from the cookie store (set by createPathMiddleware after login).
 *
 * Must be called in an async Server Component, Route Handler, or Server Action.
 *
 * @example
 * ```tsx
 * // app/page.tsx (Server Component)
 * import { pathServerSDK } from '@vch-lt/path/next';
 *
 * export default async function CoursePage() {
 *   const path = await pathServerSDK();
 *   const { user } = await path.requireLearner();
 *
 *   return <div>Welcome, {user.email}</div>;
 * }
 * ```
 */
export async function pathServerSDK(config: ServerSDKConfig = {}) {
  const { cookies } = await import("next/headers");
  const cookieStore = await cookies();

  const token = cookieStore.get(TOKEN_STORAGE_KEY)?.value ?? null;

  const sdk = createServerSDK(config, token, (newToken) => {
    // cookies() returns ReadonlyRequestCookies in types but supports .set() in Route Handlers/Server Actions
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (newToken === null) {
      (cookieStore as any).delete(TOKEN_STORAGE_KEY);
    } else {
      (cookieStore as any).set(TOKEN_STORAGE_KEY, newToken, {
        path: "/",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        httpOnly: false,
      });
    }
  });

  const login = async (callbackUrl?: string): Promise<never> => {
    const { redirect } = await import("next/navigation");
    return redirect(sdk.getLoginUrl(callbackUrl));
  };

  return {
    ...sdk,
    /**
     * Get the state of the signed-in learner, or redirect to the Path login page. Throws if Path can't
     * be reached, which shows your `error.tsx` rather than redirecting.
     *
     * @param callbackUrl - Where to return after login: a full URL, or a path on your course website
     * such as `/modules/1`. Server Components can't read the current URL, so it defaults to the
     * course URL.
     *
     * @example
     * ```tsx
     * const path = await pathServerSDK();
     * const { user, progress } = await path.requireLearner('/modules/1');
     * ```
     */
    requireLearner: async (callbackUrl?: string): Promise<SignedInLearnerState> => {
      const state = await sdk.getLearnerState({ throwOnError: true });
      if (state.user) return { ...state, user: state.user };
      const courseUrl = config.courseUrl || process.env.NEXT_PUBLIC_PATH_COURSE_URL || process.env.COURSE_URL;
      return login(callbackUrl && courseUrl ? new URL(callbackUrl, courseUrl).href : callbackUrl);
    },
    /**
     * Redirect to the Path login page. Call this in a Server Component, Route Handler,
     * or Server Action — it uses Next.js `redirect()` internally.
     *
     * @param callbackUrl - URL to return to after login. Defaults to `courseUrl` from config.
     *
     * @example
     * ```ts
     * const path = await pathServerSDK({ courseId: 'your-course-id', courseUrl: 'https://your-site.com' });
     * const user = await path.checkAuth();
     * if (!user) await path.login();
     * ```
     */
    login,
  };
}

/**
 * Pre-built Next.js middleware instance. Use it in your middleware.ts (proxy.ts from Next.js 16).
 * Next.js reads `config` at build time, so write the matcher out rather than importing it:
 *
 * ```ts
 * // middleware.ts
 * import { pathMiddleware } from '@vch-lt/path/next';
 *
 * export default pathMiddleware;
 *
 * export const config = {
 *   matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
 * };
 * ```
 *
 * It takes the course ID and Path URL from NEXT_PUBLIC_PATH_COURSE_ID and NEXT_PUBLIC_PATH_URL. Use `createPathMiddleware(config)` to
 * pass them in code.
 */
export const pathMiddleware = createPathMiddleware();

/**
 * Default middleware matcher config — excludes Next.js internals and static files.
 * Next.js rejects a re-exported `config`, so copy this matcher into your middleware.ts.
 */
export const pathMiddlewareConfig = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

// ---------------------------------------------------------------------------
// PathProvider — async Server Component
// ---------------------------------------------------------------------------

export interface PathProviderProps {
  children: ReactNode;
  /** Path backend URL. Falls back to NEXT_PUBLIC_PATH_URL env var, then https://path.vchlearn.ca. */
  pathUrl?: string;
  /** Course ID. Falls back to NEXT_PUBLIC_PATH_COURSE_ID env var. */
  courseId?: string;
  /** Course URL. Falls back to NEXT_PUBLIC_PATH_COURSE_URL env var. */
  courseUrl?: string;
  /**
   * Fetch learner state on the server and hydrate the client (default: true).
   * Set to false to skip — the client will fetch on mount instead.
   */
  prefetch?: boolean;
}

/**
 * Async Server Component that fetches learner state and provides it reactively to the tree.
 * Place this in your root layout — all nested Client Components can use `usePath()`.
 *
 * @example
 * ```tsx
 * // app/layout.tsx
 * import { PathProvider } from '@vch-lt/path/next';
 *
 * export const dynamic = 'force-dynamic';
 *
 * export default async function RootLayout({ children }) {
 *   return (
 *     <html><body>
 *       <PathProvider>{children}</PathProvider>
 *     </body></html>
 *   );
 * }
 * ```
 */
export async function PathProvider({ children, prefetch = true, ...config }: PathProviderProps) {
  let initialState;
  if (prefetch) {
    const sdk = await pathServerSDK(config);
    initialState = await sdk.getLearnerState();
  }
  return createElement(PathProviderClient, { initialState, config }, children);
}
