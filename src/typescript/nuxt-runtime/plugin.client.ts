import { defineNuxtPlugin, useRouter, useRuntimeConfig } from "#app";
import { pathSDK } from "@vch-lt/path";

const LOGIN_CODE_PARAM = "path-code";

export default defineNuxtPlugin((nuxtApp) => {
  if (!new URLSearchParams(window.location.search).has(LOGIN_CODE_PARAM)) return;

  // Creating the SDK completes the login by exchanging the code.
  const { pathSDK: config } = useRuntimeConfig().public as { pathSDK: { courseId: string; pathUrl: string } };
  pathSDK({ ...config, courseUrl: window.location.origin });

  // Nuxt's router plugin captures the initial URL before this plugin runs and replays it, which undoes
  // the SDK's own clean-up of the address bar. Remove the code through the router instead, once the
  // app has mounted. Prerendered pages replay the URL after that, so later navigations are checked too.
  const router = useRouter();
  const removeLoginCode = async () => {
    const route = router.currentRoute.value;
    if (!(LOGIN_CODE_PARAM in route.query)) return;

    const { [LOGIN_CODE_PARAM]: _code, ...query } = route.query;
    await router.replace({ path: route.path, query, hash: route.hash });
  };
  nuxtApp.hooks.hookOnce("app:mounted", async () => {
    router.afterEach(() => void removeLoginCode());
    await removeLoginCode();
  });
});
