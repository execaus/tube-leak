<script setup lang="ts">
import { computed } from 'vue'

import { useChooseDestination } from '@/composables/useChooseDestination'
import { useSettingsStore } from '@/stores/settings'
import { getDestinationFolderPathText, getFolderSaveErrorText } from '@/utils/settingsFieldTexts'

import AppIcon from './AppIcon.vue'

defineProps<{ queued: boolean }>()
const store = useSettingsStore()
const { onPickFolder, folderDialogErrorVisible } = useChooseDestination()
const path = computed(() => store.settings && getDestinationFolderPathText(store.settings.destinationFolder))
const issue = computed(() => {
  if (folderDialogErrorVisible.value) return 'Не удалось открыть окно выбора папки.'
  if (store.folderError) return getFolderSaveErrorText(store.folderError)
  if (store.ipcFailure) return 'Не удалось проверить папку сохранения.'
  if (store.loaded && !store.destinationFolderExists) return 'Папка недоступна. Подключите диск или выберите другую.'
  return ''
})
</script>

<template>
  <div class="destination">
    <button
      v-if="path"
      type="button"
      class="text-button"
      :aria-label="`Изменить папку сохранения. Сейчас ${path}`"
      :disabled="store.folderSaving"
      @click="onPickFolder"
    >
      <AppIcon name="folder" />
      <span>Папка {{ path }}</span>
      <AppIcon name="chevron" />
    </button>
    <p
      v-if="issue"
      role="alert"
    >
      {{ issue }}
    </p>
    <p v-else-if="queued && path">
      Смена папки затронет и загрузки в очереди.
    </p>
  </div>
</template>

<style scoped>
.destination { flex: 0 1 auto; min-width: 0; }
.destination button {
  max-width: 100%;
  color: var(--color-text-secondary);
  font-size: .92rem;
  font-weight: 520;
  text-align: start;
}
.destination svg:last-child { width: 1rem; }
.destination p { font-size: .87rem; }
.destination [role='alert'] { color: var(--color-error); }
</style>
