export default defineNuxtConfig({
  compatibilityDate: "2026-01-01",
  modules: ["@vch-lt/path/nuxt"],
  path: { courseId: "ci-course" },
  routeRules: { "/prerendered": { prerender: true } },
});
