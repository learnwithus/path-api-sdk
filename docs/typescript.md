# JavaScript and TypeScript

Install the npm package:

```bash
npm install @vch-lt/path
```

## Browser

```ts
import { getProgress, pathSDK } from "@vch-lt/path";

const path = pathSDK({
  courseId: "course-id",
  courseUrl: window.location.origin,
});

const state = await path.getLearnerState();
const user = await path.checkAuth();
const moduleOne = getProgress(state, "module-one");

await path.submitProgress("module-one");
await path.submitProgress("reflection", { data: "Draft", complete: false });

const store = await path.getLearnerStore();
await path.updateLearnerStore({ notes: "Ask about the class" });
```

`getLearnerState()` returns the flattened state described in the [root README](../README.md).
`user.attributes` is a read-only record whose values are strings, numbers, booleans, string arrays,
or null. Use `Progress.complete` to determine completion; a stored value does not imply completion.
`Progress.flag` is the latest submission's flag or `null`; see [Milestone flags](#milestone-flags).

A milestone's value is a Path data field of its `type`, and `Milestone.valueType` is its JSON shape as
Path reports it: `string` for `text`, `textarea`, `date`, `datetime`, and `select`; `number`;
`boolean`; `string[]` for `multiselect` and `text_array`; `object`; `object[]` for `object_array`;
and null for a data-less `completion`. A `select` or `multiselect` milestone lists its choices in
`Milestone.options`.

An `object` or `object_array` milestone defines its own fields in `Milestone.fields`. Each is a scalar
Path data field with a `key`, `label`, `fieldType`, and `valueType`, plus `options` for select fields
and `optional` for a field a value may leave out. An `object` value is keyed by field key, where
`multiselect` and `text_array` hold string arrays and a cleared number is `null`, and it must be sent
wrapped as `{ data }` because a bare plain object is read as the `{ data, complete }` payload:

```ts
await path.submitProgress("intake-form", { data: { role: "Nurse", years: 4, units: ["ICU"] } });
```

Unknown keys are rejected by Path, and so is a value that leaves out a field not marked `optional`.

### Milestone flags

Pass `flag` in the `submitProgress` payload to flag a submission for course staff. A flag is a
`MilestoneFlag`: a `level` of `"info"`, `"warning"`, or `"critical"` and a `message` of 1–500
characters. The [root README](../README.md#milestone-flags) explains how Path stores and shows
flags.

```ts
import type { MilestoneFlag } from "@vch-lt/path";

// Data-bearing milestone: record a failing score, leave it incomplete, and flag it.
await path.submitProgress("quiz-1", {
  data: 40,
  complete: false,
  flag: { level: "warning", message: "Failed 3 attempts" },
});

// Completion milestone: flags work the same way without `data`.
await path.submitProgress("attended-orientation", {
  complete: true,
  flag: { level: "info", message: "Attended the make-up session" },
});

// Read the current flag from learner state.
const flag: MilestoneFlag | null = getProgress(state, "quiz-1")?.flag ?? null;
```

Every submission replaces the flag, so a later `submitProgress("quiz-1", 80)` or a payload that
omits `flag` (or passes `flag: null`) clears it, including a flag staff set in Path. To change the
value and keep the flag, send the current one back:

```ts
const current = getProgress(state, "quiz-1");
await path.submitProgress("quiz-1", { data: 55, complete: false, flag: current?.flag ?? null });
```

A bare value cannot carry a flag; use the `{ data, complete, flag }` payload form. The `Progress`
returned by `submitProgress` includes the stored `flag`.

### Login redirect

After login, Path returns the learner with a one-time `?path-code=`. Creating the SDK starts exchanging
it for a bearer token, stores that in the `path_bearer_token` cookie, and removes only that query
parameter from the address bar. API calls wait for the exchange, so use `checkAuth()` rather than
`getToken()` to find out whether the learner is signed in. If the exchange fails, the error is logged
to the console and the learner is not signed in. The `?path-token=` sent by older Path servers is
stored directly. The cookie uses `Path=/`, `SameSite=Lax`, is secure
on HTTPS, and remains JavaScript-readable so browser and SSR clients can share it.

## Generic server

```ts
import { pathServerSDK, TOKEN_STORAGE_KEY } from "@vch-lt/path/server";

const path = pathServerSDK({
  courseId: "course-id",
  courseUrl: "https://course.example",
  token: request.cookies[TOKEN_STORAGE_KEY] ?? null,
  onTokenChange(token) {
    if (token === null) response.clearCookie(TOKEN_STORAGE_KEY);
    else response.cookie(TOKEN_STORAGE_KEY, token);
  },
});

const state = await path.getLearnerState();
await path.logout();
```

Complete the login redirect before rendering. A code works once, so always redirect to a URL without it:

```ts
import { exchangeLoginCode, LOGIN_CODE_PARAM, TOKEN_STORAGE_KEY } from "@vch-lt/path/server";

const url = new URL(request.originalUrl, "https://course.example");
const code = url.searchParams.get(LOGIN_CODE_PARAM);
if (code) {
  try {
    const token = await exchangeLoginCode(code, { courseId: "course-id" });
    response.cookie(TOKEN_STORAGE_KEY, token, { path: "/", sameSite: "lax", secure: true });
  } catch (error) {
    console.error(error);
  }
  url.searchParams.delete(LOGIN_CODE_PARAM);
  return response.redirect(url.href);
}
```

The callback receives rotated tokens before response success is checked and receives `null` after a
successful logout.

## Next.js

Set the course in the environment. The `NEXT_PUBLIC_` prefix matters, because the SDK also runs in
the browser:

```bash
# .env
NEXT_PUBLIC_PATH_COURSE_ID=your-course-id
NEXT_PUBLIC_PATH_COURSE_URL=https://your-course-site.com

# Only to use a Path server other than https://path.vchlearn.ca
NEXT_PUBLIC_PATH_URL=https://path.example
```

Add the middleware, which completes the login redirect: it exchanges the login code, sets the token
cookie, and redirects to the same URL without the code, so the first server render is authenticated.
From Next.js 16, name the file `proxy.ts`.

```ts
// middleware.ts
import { pathMiddleware } from "@vch-lt/path/next";

export default pathMiddleware;

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
```

Then use `PathProvider` and hooks from `@vch-lt/path/next`:

```tsx
// app/layout.tsx
import { PathProvider } from "@vch-lt/path/next";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <PathProvider prefetch>{children}</PathProvider>;
}
```

```tsx
"use client";
import { usePath } from "@vch-lt/path/next";

export function Status() {
  const { user, course, getProgress, refresh, logout } = usePath();
  return <p>{user ? `${user.email} — ${course?.title}` : "Logged out"}</p>;
}
```

You can pass `courseId`, `courseUrl`, and `pathUrl` to `PathProvider` in code instead. The middleware
runs separately and can't see those props, so pass `courseId` and `pathUrl` to it as well:

```ts
import { createPathMiddleware } from "@vch-lt/path/next";

export default createPathMiddleware({ courseId: "your-course-id" });
```

To combine it with your own middleware, `await` it and return its response when there is one.

`prefetch` controls server-side state loading. The client hook uses `refresh()`.
`useLearnerStore()` remains separate, preventing an unused second request.

## Nuxt

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ["@vch-lt/path/nuxt"],
  path: { courseId: process.env.PATH_COURSE_ID! },
});
```

The module supplies the universal `usePath()` composable and the middleware that completes the login
redirect: it exchanges the login code, sets the token cookie, and redirects to the same URL without
the code. On static hosting, the client plugin does this in the browser instead. Read methods return
Nuxt `AsyncData`; action methods return promises. On prerendered pages the read methods fetch in the
browser, because the build has no signed-in learner. Server routes can call
`pathNuxtSDK(event, config)` from `@vch-lt/path/nuxt/server`. Learner-store reads remain separate from learner-state reads.

With any adapter, a failed learner-state read looks logged out. An SSR guard such as
`if (!state.user) redirect(...)` also redirects when Path is unavailable.
