<script setup lang="ts">
definePageMeta({ middleware: "require-learner" });

const path = usePath();
const { data: user } = await path.checkAuth();
const { data: state } = await path.getLearnerState();
</script>

<template>
  <p>{{ user?.email }} {{ path.getProgress(state, "module-1")?.complete ? "Done" : "Not done" }}</p>
</template>
