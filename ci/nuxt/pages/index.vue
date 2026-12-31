<script setup lang="ts">
const { user, course, getProgress, submitProgress } = usePath();
</script>

<template>
  <main>
    <p>{{ user?.email ?? "Signed out" }} {{ course?.title }}</p>
    <button @click="submitProgress('module-1')">
      {{ getProgress("module-1")?.complete ? "Done" : "Not done" }}
    </button>
    <NuxtLink to="/protected">Protected</NuxtLink>
  </main>
</template>
