<script setup lang="ts">
const path = usePath();
const { data: user } = await path.checkAuth();
const { data: state } = await path.getLearnerState();
</script>

<template>
  <button @click="path.submitProgress('module-1')">
    {{ user?.email }} {{ path.getProgress(state, "module-1")?.complete ? "Done" : "Not done" }}
  </button>
</template>
