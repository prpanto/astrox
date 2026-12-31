export default defineNuxtRouteMiddleware(async (to) => {
  const { user, fetchSession } = useAuthSession();
  await fetchSession();
  const isAuthenticated = Boolean(user.value);

  if (to.path.startsWith("/dashboard") && !isAuthenticated) {
    return navigateTo("/");
  }

  if (to.path === "/" && isAuthenticated) {
    return navigateTo("/dashboard");
  }
});
