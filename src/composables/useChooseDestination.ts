import { ref } from 'vue'

import { useSettingsStore } from '@/stores/settings'

import { pickDestinationFolder } from './usePickFolder'

/** Общий системный диалог для экрана загрузок и настроек. Отмена не меняет путь. */
export function useChooseDestination() {
  const store = useSettingsStore()
  const folderDialogErrorVisible = ref(false)

  async function onPickFolder(): Promise<void> {
    let path: string | null
    try {
      path = await pickDestinationFolder()
    } catch (err) {
      console.error('pickDestinationFolder rejected', err)
      folderDialogErrorVisible.value = true
      return
    }
    folderDialogErrorVisible.value = false
    if (path !== null) await store.setDestinationFolder({ kind: 'custom', path })
  }

  return { onPickFolder, folderDialogErrorVisible }
}
