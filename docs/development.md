# Development and release validation

The repository has shared root npm and Composer manifests:

```text
src/typescript/       npm source
src/php/              Composer source
examples/typescript/  Vite development harness
examples/craft/       Craft integration example
```

There are no npm workspaces, Composer path repositories, or subtree release steps. npm publishes
only `dist`; Composer autoloads only `src/php`. Publish npm `@vch-lt/path@0.9.0` and Composer
`vch-lt/path:0.9.0` from the same commit and `v0.9.0` tag.

## Commands

```bash
npm install
npm run dev
npm run typecheck
npm run build

composer install
composer validate --strict
composer dump-autoload --optimize --strict-psr

npm pack --dry-run
composer archive --format=zip
```

The production build runs `npm run typecheck` first, then generates TypeScript declarations.
`typecheck` covers `src/typescript` and, through `tsconfig.nuxt-runtime.json`, the Nuxt runtime
files in `src/typescript/nuxt-runtime`. Those files ship as TypeScript source and are compiled by
each consuming Nuxt app, so a type error there fails the consumer's own type check. The development command serves
the relocated Vue harness at `http://localhost:5500`. Connect the Craft example to a test Path
course through its three environment variables.

CI packs the SDK, installs it in the small apps in `ci/next` and `ci/nuxt`, and builds them with the
latest Next.js and Nuxt. It also runs weekly, so a framework release that breaks the SDK shows up
without a commit. To run one locally:

```bash
npm run build && npm pack --ignore-scripts
cd ci/nuxt
npm install --no-package-lock --no-save ../../vch-lt-path-*.tgz
npm run build
```

Do not add tests or other test infrastructure to this repository. Before release, manually exercise:

1. Login callback with unrelated query parameters, for both `path-code` and `path-token`, and with an
   expired or already used code.
2. Browser, generic SSR, Next, Nuxt, and Craft learner state.
3. Read-only attributes on the authenticated user.
4. Progress reads and writes, including incomplete saved data.
5. Lazy learner-store reads and partial writes.
6. Token rotation on success and error responses.
7. Server and browser logout.
8. Expired tokens and denied course access.
9. Unavailable Path and the resulting stable logged-out/SSR redirect behavior.

Inspect both npm and Composer archives before publishing. The SDK supports the
`path-code` callback and the raw `path-token` callback of older Path servers. PKCE registration/activity support is deferred to a later breaking
release.
