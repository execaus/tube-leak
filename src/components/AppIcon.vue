<script setup lang="ts">
const glyphs = {
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
  history: 'M3 4v6h6M3 10a9 9 0 1 1 1.9 7.3M12 7v5l4 2',
  gear: 'M10 3l.5-1h3l1 2.4 2.2.9 2.4-1 2.1 2.2-1 2.5.8 2 2 1v2.5l-2.3.9-.8 2.2.8 2-2 2-2.3-.9-2 .8-.9 2h-3l-1-2.2-2.1-.9-2.3 1-2-2.2 1-2.2-.9-2.2L1 14v-2.9l2.3-1 .8-2.3-1-2L5.3 4l2 1 2-.8Z M15.5 12A3.5 3.5 0 1 1 8.5 12a3.5 3.5 0 0 1 7 0',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5m0-9v.5',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9.5 9a2.6 2.6 0 1 1 4 2.2Q12 12 12 13.5M12 16v.5',
  clipboard: 'M8 5H6a2 2 0 0 0-2 2v13q0 2 2 2h12q2 0 2-2V7a2 2 0 0 0-2-2h-2M9 3h6q1 0 1 1v2q0 1-1 1H9Q8 7 8 6V4Q8 3 9 3Z M8.5 12h7M8.5 16h5',
  link: 'M10 13.7a5 5 0 0 0 7 .1l3.2-3.2a5 5 0 0 0-7.1-7.1l-1.8 1.8M14 10.3a5 5 0 0 0-7-.1l-3.2 3.2a5 5 0 0 0 7.1 7.1l1.8-1.8',
  folder: 'M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9q0 2-2 2H5q-2 0-2-2ZM3 10h18',
  chevron: 'm9 6 6 6-6 6',
  x: 'M6 6l12 12M6 18 18 6',
  done: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M7.7 12l3 3 5.7-6',
  video: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM10 9v6l5-3Z',
  file: 'M6 2h8l5 5v15H5V2ZM14 2v6h5M10 12v6l5-3Z',
}

defineProps<{ name: keyof typeof glyphs }>()
</script>

<template>
  <svg
    class="app-icon"
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path :d="glyphs[name]" />
  </svg>
</template>

<style scoped>
.app-icon { width: 1.22rem; height: 1.22rem; flex: none; }
</style>
