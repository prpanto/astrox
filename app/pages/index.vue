<script setup lang="ts">
const { user, fetchSession, signInGitHub } = useAuthSession();
await fetchSession();

if (user.value) {
  await navigateTo("/dashboard");
}

const githubLoading = shallowRef(false);
const toast = useToast();

async function handleGitHubLogin() {
  githubLoading.value = true;
  try {
    const result = await signInGitHub("/dashboard");
    if (result?.error) {
      toast.add({
        title: "GitHub sign in failed",
        description: result.error.message || "Please try again.",
        color: "error",
      });
      githubLoading.value = false;
    }
  } catch (err) {
    toast.add({
      title: "GitHub sign in failed",
      description: err instanceof Error ? err.message : "Could not start GitHub sign in.",
      color: "error",
    });
    githubLoading.value = false;
  }
}

useHead({
  title: "Organize Your GitHub Stars",
});
</script>

<template>
  <ShootingStars class="bg-zinc-950 text-zinc-100">
    <main class="relative z-10 w-full max-w-md px-6 py-12 flex flex-col items-center text-center gap-8">
      <div class="flex items-center gap-4">
        <Logo class="h-12 sm:h-14 w-auto text-white" />
        <h1 class="text-white text-5xl sm:text-6xl font-bold font-nasa tracking-wider uppercase">
          Astrox
        </h1>
      </div>

      <UButton
        icon="i-simple-icons-github"
        size="xl"
        color="primary"
        variant="solid"
        label="Continue with GitHub"
        :loading="githubLoading"
        @click="handleGitHubLogin"
      />
    </main>
  </ShootingStars>
</template>
