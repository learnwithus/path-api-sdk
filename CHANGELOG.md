# Changelog

The npm package `@vch-lt/path` and the Composer package `vch-lt/path` share versions and release
from the same tag.

## Unreleased

Works with Path servers from before and after the login change below. Upgrade and redeploy every
course website before Path starts sending `?path-code=`: earlier SDK versions ignore it, so learners
return from login signed out.

- Support Path's new login redirect. Path sends a one-time `?path-code=` instead of the learner's
  session token, and the SDK exchanges it for a token that only works for that course. The raw
  `?path-token=` redirect still works.
- Browser: the exchange runs in the background and API calls wait for it. `getToken()` does not, so
  use `checkAuth()` to find out whether the learner is signed in.
- Next.js: sites with `NEXT_PUBLIC_PATH_COURSE_ID` or `PATH_COURSE_ID` in the environment need no
  changes. If you set `courseId` or `pathUrl` in code, pass them to `createPathMiddleware()` too,
  because the middleware can't see the props you give `PathProvider`.
- Next.js: add `NEXT_PUBLIC_PATH_URL`, which sets the Path server for the browser, server, and
  middleware. `PATH_URL` still works on the server, but the browser can't read it.
- Nuxt: the module needs no changes. If you use `createPathH3Middleware()` without the module, pass it
  `courseId` or set `PATH_COURSE_ID`. It now sends a redirect for `?path-code=`; return early from your
  own middleware when `event.handled` is true.
- Nuxt: fix login parameters staying in the address bar on prerendered pages.
- Nuxt: fix builds failing on Nuxt 4.7 with "Importing directly from module entry-points is not
  allowed". If your server routes use `pathNuxtSDK`, import it from the new `@vch-lt/path/nuxt/server`.
- Nuxt: fix `usePath()` showing signed-in learners as signed out on prerendered pages. Learner data is
  now fetched in the browser there, instead of reusing the signed-out result from the build.
- Add a built-in way to require sign-in. It returns learners to the page they wanted, and reports an
  error rather than redirecting when Path can't be reached.
  - Next.js: `await path.requireLearner("/modules/1")` in a Server Component.
  - Nuxt: `path: { requireLearner: true }` in `nuxt.config.ts` for every page,
    `definePageMeta({ middleware: "require-learner" })` for some pages, or `requireLearner(to)` in your
    own route middleware.
  - Browser: `await path.requireLearner()`.
- Add `getLearnerState({ throwOnError: true })`, which throws when Path fails instead of returning the
  logged-out state.
- Nuxt: `usePath()` now returns shared, reactive `user`, `course`, `milestones`, `progress`, and
  `isLoading`, plus `refresh()`. `submitProgress()` and `logout()` update them, and `getProgress(slug)`
  reads from them. Existing calls keep working, except that `data` from `checkAuth()` and
  `getLearnerState()` is now read-only and always reflects the shared state.
- Nuxt: the module now loads learner state while rendering every page for a signed-in learner. Set
  `path: { prefetch: false }` to load it in the browser instead.
- Nuxt: `usePath().login()` returns learners to the current page by default, instead of the homepage.
- Server SDKs no longer call Path to read learner state when there is no token.
- Next.js: the config argument of `pathServerSDK()` is optional.
- Other servers: add `exchangeLoginCode()` and `LOGIN_CODE_PARAM` to `@vch-lt/path/server`.
- PHP: add `PathClient::exchangeLoginCode()`. The Craft module needs no changes.

## 0.9.0

Requires Path 0.12.0 or later to send flags.

- Add optional milestone progress flags. A flag has a `level` (`info`, `warning`, or `critical`) and
  a `message` that Path shows to course staff.
  - TypeScript: pass `flag` in the `submitProgress` payload, read `Progress.flag` (`MilestoneFlag`
    or `null`), and import the `MilestoneFlag` and `MilestoneFlagLevel` types from any entry point.
  - PHP: pass a `MilestoneFlag` to `ProgressSubmission::withData()` or
    `ProgressSubmission::completion()`, and read `Progress::$flag`.
- A submission without a flag clears the milestone's flag, including one staff set in Path. Read the
  current flag and send it again to keep it.

## 0.8.1

- Fix `?path-token=` staying in the address bar after the Path login redirect in Nuxt apps. Nuxt's
  router replayed the initial URL after the client plugin had removed the parameter; the plugin
  now removes it through the router once the app has mounted.

## 0.8.0

Requires a Path server that serves the learner API under `/api/v1/learner`. Path no longer answers
the old `/api/learner` routes, so earlier SDK versions stop working against it.

- Breaking: every learner request (state, progress, store, and sign-out) now goes to
  `/api/v1/learner/**`. The SDK's own API is unchanged; upgrade the package and redeploy.

## 0.7.0

Requires a Path server whose milestones are data fields. Older servers' learner state no longer
validates, so `getLearnerState()` returns the logged-out state against them.

- Breaking: `MilestoneType` is now Path's data-field types (`text`, `textarea`, `number`, `date`,
  `datetime`, `boolean`, `select`, `multiselect`, `text_array`, `object`, `object_array`) plus
  `completion`. Path migrates existing milestones: `string` becomes `textarea`, `array` becomes
  `text_array`, and `boolean` stays `boolean`.
- Breaking: `text_array` values hold strings only. Path stores numbers already submitted to a former
  `array` milestone as strings and rejects new numeric items.
- Add `Milestone.valueType`, the JSON shape of a milestone's value as Path reports it (`string`,
  `number`, `boolean`, `string[]`, `object`, or `object[]`; null for `completion`), and
  `Milestone.options` for a `select` or `multiselect` milestone. New export: `MilestoneValueType`.
- `MilestoneField.valueType` now comes from Path instead of an SDK-side map, and fields may be
  `optional`.
- Support `object_array` milestones, whose value is a list of field groups (`MilestoneObjectValue[]`).
- PHP: `Milestone` gains `valueType` and `options`; `MilestoneField` gains `optional`.

## 0.6.2

- Fix the Nuxt `usePath()` composable failing consumers' type checks with "Argument of type
  'H3Event | undefined' is not assignable to parameter of type 'H3Event'". Server calls made
  without a request event now throw a clear error instead of passing `undefined` on.
- Type-check the Nuxt runtime files (`npm run typecheck`, also run by `npm run build`), which are
  shipped as TypeScript source and were previously excluded from the build's type check.

## 0.6.1

- Document object milestones in the README and in `submitProgress` editor documentation for
  TypeScript and PHP.
- Add this changelog.

## 0.6.0

- Support Path's `object` milestone type, which records a group of named values.
  - `MilestoneType` includes `"object"`.
  - `Milestone.fields` lists an object milestone's fields and is `null` for other types. Each field
    has `key`, `label`, `fieldType`, optional `options` and `defaultValue`, and an SDK-derived
    `valueType` of `string`, `number`, `boolean`, or `string[]`.
  - Progress values may be objects keyed by field. TypeScript sends them as
    `submitProgress(slug, { data: { ... } })`; PHP accepts an associative array.
- Accept Path's `list` data-field type in object milestones.
- New exports: `MilestoneField`, `MilestoneFieldType`, `MilestoneFieldValue`,
  `MilestoneFieldValueType`, `MilestoneObjectValue`, and the PHP `MilestoneField` DTO.
- Learner state from Path servers without object milestones is still read, with `fields` set to
  `null`.

Previously, any course with an object milestone made `getLearnerState()` return the logged-out state.
