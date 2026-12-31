import { pathNuxtSDK } from "@vch-lt/path/nuxt/server";

export default defineEventHandler(async (event) => {
  const path = await pathNuxtSDK(event, { courseId: "ci-course" });
  return path.checkAuth();
});
