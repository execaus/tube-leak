<script setup lang="ts">
import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { check, type Update } from '@tauri-apps/plugin-updater'

const props = defineProps<{ currentVersion: string; queueBusy: boolean }>()

const available = shallowRef<Update | null>(null)
const checking = ref(false)
const installing = ref(false)
const installed = ref(false)
const checked = ref(false)
const error = ref('')
const downloaded = ref(0)
const total = ref<number | undefined>()
const dismissedVersion = ref<string | null>(null)

async function releaseUpdate(): Promise<void> {
  const old = available.value
  available.value = null
  if (old) await old.close()
}

onUnmounted(() => { void releaseUpdate() })

async function checkForUpdate(): Promise<void> {
  if (checking.value || installing.value) return
  checking.value = true
  checked.value = false
  installed.value = false
  error.value = ''
  try {
    await releaseUpdate()
    available.value = await check()
    checked.value = true
  } catch (cause) {
    error.value = `Не удалось проверить обновления: ${String(cause)}`
  } finally {
    checking.value = false
  }
}

onMounted(() => {
  if (Reflect.get(globalThis, 'isTauri')) void checkForUpdate()
})

async function installUpdate(): Promise<void> {
  const update = available.value
  if (!update || installing.value || props.queueBusy) return
  installing.value = true
  error.value = ''
  downloaded.value = 0
  total.value = undefined
  try {
    await update.downloadAndInstall((event) => {
      if (event.event === 'Started') total.value = event.data.contentLength
      if (event.event === 'Progress') downloaded.value += event.data.chunkLength
    })
    installed.value = true
    await releaseUpdate()
  } catch (cause) {
    error.value = `Не удалось установить обновление: ${String(cause)}`
  } finally {
    installing.value = false
  }
}
</script>

<template>
  <section class="settings-screen__field app-update">
    <div>
      <h3>Обновление приложения</h3>
      <p>Установлена версия {{ currentVersion }}.</p>
    </div>
    <button
      type="button"
      class="tap-target"
      :disabled="checking || installing"
      @click="checkForUpdate"
    >
      {{ checking ? 'Проверяем…' : 'Проверить обновления' }}
    </button>
    <p
      v-if="checked && !available && !installed"
      role="status"
    >
      У вас последняя версия.
    </p>
    <div
      v-if="available"
      role="status"
    >
      <p>Доступна версия {{ available.version }}.</p>
      <p
        v-if="available.body"
        class="app-update__notes"
      >
        {{ available.body }}
      </p>
      <button
        type="button"
        class="primary-button"
        :disabled="installing || queueBusy"
        @click="installUpdate"
      >
        {{ installing ? 'Устанавливаем…' : 'Скачать и установить' }}
      </button>
      <p v-if="queueBusy">
        Дождитесь завершения очереди загрузок перед установкой.
      </p>
      <p v-if="installing && total">
        Загружено {{ Math.min(100, Math.round(downloaded / total * 100)) }} %.
      </p>
    </div>
    <p
      v-if="installed"
      role="status"
    >
      Обновление установлено. Закройте и снова откройте приложение.
    </p>
    <p
      v-if="error"
      class="settings-screen__error"
      role="alert"
    >
      {{ error }}
    </p>
  </section>
  <Teleport to="body">
    <aside
      v-if="available && dismissedVersion !== available.version"
      class="app-update-prompt"
      role="status"
      aria-label="Доступно обновление приложения"
    >
      <strong>Доступна версия {{ available.version }}</strong>
      <p>Установлена версия {{ currentVersion }}.</p>
      <p v-if="queueBusy">
        Установка станет доступна после завершения загрузок.
      </p>
      <div class="app-update-prompt__actions">
        <button
          type="button"
          class="tap-target"
          :disabled="installing || queueBusy"
          @click="installUpdate"
        >
          {{ installing ? 'Устанавливаем…' : 'Скачать и установить' }}
        </button>
        <button
          type="button"
          class="tap-target"
          :disabled="installing"
          @click="dismissedVersion = available.version"
        >
          Позже
        </button>
      </div>
      <p v-if="installing && total">
        Загружено {{ Math.min(100, Math.round(downloaded / total * 100)) }} %.
      </p>
      <p
        v-if="error"
        role="alert"
      >
        {{ error }}
      </p>
    </aside>
  </Teleport>
</template>

<style scoped>
.app-update {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .7rem;
  flex-wrap: wrap;
  padding-block: 1.3rem;
  border-bottom: 1px solid var(--color-border);
}
.app-update [role] { width: 100%; }
.app-update [role="alert"] { color: var(--color-error); }
.app-update p { font-size: .94rem; }
.app-update [role="status"] button { margin-top: .6rem; }
.app-update__notes { white-space: pre-wrap; }
.tap-target { min-height: 40px; padding: 0.5rem 0.75rem; }
.app-update-prompt { position: fixed; right: 1rem; bottom: 1rem; z-index: 100; width: min(25rem, calc(100vw - 2rem)); padding: 1rem; border: 1px solid var(--color-border-subtle); border-radius: 0.5rem; background: var(--color-surface); box-shadow: 0 0.5rem 2rem var(--color-shadow); }
.app-update-prompt p { margin: 0.5rem 0; }
.app-update-prompt__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
</style>
