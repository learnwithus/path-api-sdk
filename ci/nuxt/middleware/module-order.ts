export default defineNuxtRouteMiddleware(async (to) => {
  if (!(await requireLearner(to, { returnTo: "/protected?from=login" }))) return false;

  const { getProgress } = usePath();
  if (!getProgress("module-1")?.complete) return navigateTo("/protected");
});
