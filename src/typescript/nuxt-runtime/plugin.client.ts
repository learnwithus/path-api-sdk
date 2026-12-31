import { defineNuxtPlugin, useRouter, useRuntimeConfig } from "#app";
import { pathSDK } from "@vch-lt/path";

const LOGIN_PARAMS = ["path-code", "path-token"];

export default defineNuxtPlugin((nuxtApp) => {
  const params = new URLSearchParams(window.location.search);
  if (!LOGIN_PARAMS.some((name) => params.has(name))) return;

  // Creating the SDK completes the login: it exchanges the code, or stores an older server's token.
  const { pathSDK: config } = useRuntimeConfig().public as { pathSDK: { courseId: string; pathUrl: string } };
  pathSDK({ ...config, courseUrl: window.location.origin });

  // Nuxt's router plugin captures the initial URL before this plugin runs and replays it, which undoes
  // the SDK's own clean-up of the address bar. Remove the params through the router instead, once the
  // app has mounted. Prerendered pages replay the URL after that, so later navigations are checked too.
  const router = useRouter();
  const removeLoginParams = async () => {
    const route = router.currentRoute.value;
    if (!LOGIN_PARAMS.some((name) => name in route.query)) return;

    const query = Object.fromEntries(Object.entries(route.query).filter(([name]) => !LOGIN_PARAMS.includes(name)));
    await router.replace({ path: route.path, query, hash: route.hash });
  };
  nuxtApp.hooks.hookOnce("app:mounted", async () => {
    router.afterEach(() => void removeLoginParams());
    await removeLoginParams();
  });
});
