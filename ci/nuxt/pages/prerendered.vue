<script setup lang="ts">
const { data: user } = await usePath().checkAuth();
</script>

<template>
  <p>{{ user?.email ?? "Signed out" }}</p>
</template>
