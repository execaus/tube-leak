<script setup lang="ts">
/** Одна область 16:9 без скачка разметки при отсутствии превью или ошибке. */
import { ref, watch } from 'vue'

import AppIcon from './AppIcon.vue'

const props = defineProps<{
  src?: string
  alt: string
}>()

const loaded = ref(false)

// Смена ссылки (новая карточка) должна начинать состояние загрузки заново.
watch(
  () => props.src,
  () => {
    loaded.value = false
  },
)

function onLoad(): void {
  loaded.value = true
}

function onError(): void {
  loaded.value = false
}
</script>

<template>
  <div class="thumb">
    <img
      v-if="props.src"
      :key="props.src"
      referrerpolicy="no-referrer"
      :src="props.src"
      :alt="props.alt"
      class="thumb__img"
      :class="{ 'thumb__img--hidden': !loaded }"
      @load="onLoad"
      @error="onError"
    >
    <span
      v-show="!loaded"
      class="thumb__placeholder"
      aria-hidden="true"
    ><AppIcon name="video" /></span>
    <slot />
  </div>
</template>

<style scoped>
.thumb {
  position: relative;
  width: 9.5rem;
  aspect-ratio: 16 / 9;
  border-radius: .68rem;
  flex-shrink: 0;
  overflow: hidden;
  background: var(--color-surface-muted);

}

.thumb__img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.thumb__img--hidden {
  position: absolute;
  top: 0;
  left: 0;
  opacity: 0;
}

.thumb__placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 2rem;
  color: var(--color-text-faint);
}
@media (max-height: 41rem) {
  .thumb { width: 9rem; }
}
@media (max-width: 36rem) {
  .thumb { width: 6.8rem; }
}
</style>
