<script setup lang="ts">
/**
 * Секция «ссылка + карточка» (эпик E2, TL-33). Встраивается в `App.vue`
 * ниже существующих строк sidecar (E1, компоненты не меняются) — см.
 * дизайн, раздел «Где живёт поле ссылки».
 *
 * Поле ссылки имеет три состояния, зависящие только от статуса **yt-dlp**
 * (`ytDlpState`, передаётся родителем из `useSidecarCheck`) — статусы
 * ffmpeg и deno его не блокируют: разбор ролика ffmpeg не использует
 * вовсе, а без deno (TL-111, #114) работает с деградацией форматов, а не
 * отказывает (см. doc `ytDlpState` в `App.vue`).
 *
 * # Ретрансляция запроса скачивания (эпик E3, TL-45)
 *
 * `VideoCard` эмитит снимок «что скачивать» без ссылки на сам ролик — она
 * известна только здесь, в `useLinkProbe`. `ProbeSection` дополняет снимок
 * текущим значением поля `url` и ретранслирует его наверх, в `App.vue`,
 * где живёт стор задачи скачивания: сама секция разбора задачу не
 * запускает и ничего о ней не хранит.
 */
import { computed, ref, useId, watch } from 'vue'

import type { QualitySize, QualityStreams } from '@/types/generated/probe'
import type { SelectedQuality } from '@/types/generated/queue'
import { useLinkProbe } from '@/composables/useProbe'

import AppIcon from './AppIcon.vue'
import ProbeErrorBlock from './ProbeErrorBlock.vue'
import VideoCard from './VideoCard.vue'

const props = defineProps<{
  /**
   * - `checking` — проверка yt-dlp ещё идёт (`report` не пришёл, `isLoading`).
   * - `blocked` — yt-dlp не в порядке (`status !== 'ok'`); ошибка уже видна
   *   в строке `yt-dlp` выше, здесь текст не повторяется.
   * - `ready` — yt-dlp `ok`, поле активно.
   */
  ytDlpState: 'checking' | 'blocked' | 'ready'
  hasTasks?: boolean
  queueBusy?: boolean
  starting?: boolean
}>()

const emit = defineEmits<{
  diagnostics: []
  download: [
    payload: { url: string; title: string; streams: QualityStreams; size: QualitySize; quality: SelectedQuality },
  ]
}>()

const { url, state, retry } = useLinkProbe()
const input = ref<HTMLInputElement>()
const help = ref<HTMLDialogElement>()
const welcome = computed(() => state.value.kind === 'empty' && !props.hasTasks)
const reading = ref(false)
const pasteError = ref('')
let edit = 0
let submitted: number | undefined

watch(url, () => {
  ++edit
  pasteError.value = ''
}, { flush: 'sync' })

// Пока ОС спрашивает разрешение, пользователь может уже вставить ссылку
// вручную. Не перезаписываем её, даже если к моменту ответа поле снова пусто.
async function pasteLink(): Promise<void> {
  if (disabled.value || reading.value) return
  const current = edit
  reading.value = true
  input.value?.focus()
  try {
    const text = (await navigator.clipboard.readText()).trim()
    if (current !== edit || disabled.value) return
    if (text) url.value = text
    else pasteError.value = 'Сначала скопируйте ссылку под видео на YouTube.'
  } catch {
    if (current !== edit) return
    pasteError.value = 'Не удалось прочитать ссылку. Щёлкните в поле правой кнопкой мыши и выберите «Вставить».'
  } finally {
    reading.value = false
  }
}

function clear(): void {
  url.value = ''
  input.value?.focus()
}

// Успешная постановка в очередь не стирает другую ссылку, введённую за время IPC.
function clearSubmitted(): void {
  if (submitted === edit) url.value = ''
}

defineExpose({ clearSubmitted })

function onDownload(payload: {
  title: string
  streams: QualityStreams
  size: QualitySize
  quality: SelectedQuality
}): void {
  // `url.value` — то, что буквально лежит в поле (для отображения); разбор
  // (`useLinkProbe`) уже давно решает по обрезанной строке (`evaluate`
  // делает `value.trim()` перед проверками). Ссылка, вставленная с
  // завершающим переносом строки/пробелом, давала нормальную карточку (её
  // строит обрезанное значение), но затем попадала в команду старта
  // необрезанной — и core честно отклонял её как `invalidUrl` молча
  // (ревью TL-45, «Достижимый путь к молчаливому отказу»). Обрезаем здесь,
  // в точке эмита, а не полагаемся на то, что где-то выше её обрежут ещё раз.
  submitted = edit
  emit('download', { ...payload, url: url.value.trim() })
}

/** Стабильный id, связывающий видимый `<label>` с полем (доступность: не только aria-label). */
const inputId = useId()

const disabled = computed(() => props.ytDlpState !== 'ready')

const placeholder = computed(() => {
  switch (props.ytDlpState) {
    case 'checking':
      return 'Проверяем загрузчик…'
    case 'blocked':
      return 'Загрузчик пока недоступен'
    case 'ready':
      return props.hasTasks ? 'Ссылка на следующее видео' : 'Ссылка на видео YouTube'
  }
  return ''
})

/** Инлайн-текст под полем (aria-live="polite") — привязан к вводу, обновляется на каждое изменение. */
const inlineNotAUrlText = computed(() =>
  state.value.kind === 'notAUrl'
    ? 'Это не похоже на ссылку на видео YouTube. Под роликом нажмите «Поделиться», затем «Копировать».'
    : pasteError.value,
)
</script>

<template>
  <section
    class="probe-section"
    :class="{ 'probe-section--welcome': welcome }"
  >
    <div
      v-if="welcome"
      class="welcome"
    >
      <img
        src="@/assets/guide.webp"
        width="226"
        height="151"
        alt=""
      >
      <h2>Скачать видео с YouTube</h2>
      <p>Под видео нажмите «Поделиться» и скопируйте ссылку.</p>
    </div>
    <div class="editor">
      <div
        class="entry"
        :class="{ 'entry--invalid': state.kind === 'notAUrl' }"
      >
        <label :for="inputId">
          <AppIcon name="link" />
          <span class="visually-hidden">Ссылка на видео YouTube</span>
        </label>
        <input
          :id="inputId"
          ref="input"
          v-model="url"
          type="text"
          inputmode="url"
          autocomplete="off"
          spellcheck="false"
          class="probe-section__input"
          :disabled="disabled"
          :placeholder="placeholder"
          :aria-describedby="`${inputId}-hint`"
          :aria-invalid="state.kind === 'notAUrl'"
        >
        <button
          v-if="url"
          type="button"
          class="clear"
          aria-label="Очистить ссылку"
          title="Очистить ссылку"
          @click="clear"
        >
          <AppIcon name="x" />
        </button>
        <button
          v-else
          type="button"
          class="paste"
          :class="{ 'primary-button': !hasTasks }"
          :disabled="disabled || reading"
          @click="pasteLink"
        >
          <AppIcon name="clipboard" />
          {{ reading ? 'Вставляем…' : 'Вставить ссылку' }}
        </button>
      </div>
      <p
        :id="`${inputId}-hint`"
        class="probe-section__inline-error"
        aria-live="polite"
      >
        {{ inlineNotAUrlText }}
      </p>
      <div
        v-if="welcome || state.kind === 'notAUrl'"
        class="under"
      >
        <button
          type="button"
          class="text-button"
          @click="help?.showModal()"
        >
          <AppIcon name="help" />
          Где взять ссылку?
        </button>
        <slot
          v-if="welcome"
          name="destination"
        />
        <button
          v-else
          type="button"
          class="text-button"
          @click="input?.select()"
        >
          Исправить ссылку
        </button>
      </div>
    </div>
    <p
      v-if="welcome"
      class="disclaimer"
    >
      Скачивайте только те видео, на которые у вас есть права.
    </p>
    <div
      v-else-if="state.kind === 'loading'"
      class="probe-section__loading"
      role="status"
    >
      <p>Получаем данные о ролике…</p>
      <p v-if="state.slow">
        Для роликов с большим числом доступных качеств это иногда занимает больше времени.
      </p>
    </div>
    <VideoCard
      v-else-if="state.kind === 'success'"
      :result="state.result"
      :queue-busy="queueBusy"
      :starting="starting"
      @download="onDownload"
    >
      <slot name="destination" />
    </VideoCard>
    <ProbeErrorBlock
      v-else-if="state.kind === 'error'"
      :error="state.error"
      @retry="retry"
      @diagnostics="emit('diagnostics')"
    />
    <dialog
      ref="help"
      :aria-labelledby="`${inputId}-title`"
    >
      <h3 :id="`${inputId}-title`">
        Где взять ссылку на видео?
      </h3>
      <ol>
        <li>Откройте нужное видео на YouTube.</li>
        <li>Под видео нажмите <strong>«Поделиться»</strong>, затем <strong>«Копировать»</strong>.</li>
        <li>Вернитесь в tube-leak и нажмите <strong>«Вставить ссылку»</strong>.</li>
      </ol>
      <p>Можно также щёлкнуть в поле правой кнопкой мыши и выбрать «Вставить».</p>
      <button
        type="button"
        class="primary-button"
        @click="help?.close()"
      >
        Понятно
      </button>
    </dialog>
  </section>
</template>

<style scoped>
.probe-section--welcome {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-block: .65rem;
}
.welcome { text-align: center; margin: auto 0 1.5rem; }
.welcome img { width: clamp(11.5rem, 36vh, 17rem); height: auto; display: block; margin: 0 auto .85rem; }
.welcome h2 { font-size: clamp(1.65rem, 4vw, 2.05rem); }
.welcome p { margin-top: .6rem; font-size: 1.02rem; text-wrap: balance; }
.editor { width: 100%; }
.probe-section--welcome .editor { max-width: 39.5rem; }
.entry {
  display: flex;
  align-items: center;
  width: 100%;
  background: var(--color-surface);
  border: 1px solid var(--color-border-strong);
  padding: .35rem;
  border-radius: 1rem;
  box-shadow: var(--field-shadow);
}
.entry:focus-within { border-color: var(--color-accent); box-shadow: 0 0 0 .19rem var(--color-accent-soft); }
.entry.entry--invalid { border-color: var(--color-error); }
.entry label { display: flex; color: var(--color-text-secondary); padding-inline: .72rem; }
.entry input { flex: 1; background: none; border: none; outline: none; min-height: 2.75rem; padding: 0; }
.entry input::placeholder { opacity: 1; color: var(--color-text-secondary); }
.clear { color: var(--color-text-secondary); padding: .5rem; border-color: transparent; }
.paste { margin-left: .25rem; }
.probe-section__inline-error { color: var(--color-error); }
.probe-section__inline-error:not(:empty) { margin-top: .8rem; }
.under { display: flex; justify-content: space-between; flex-wrap: wrap; margin: .28rem -.45rem 0; }
.under button { font-weight: 520; font-size: .92rem; }
.disclaimer { font-size: .84rem; color: var(--color-text-muted); text-align: center; margin-top: auto; padding-top: 1.7rem; }
.probe-section__loading { margin-block: 1rem; }
.probe-section__loading p + p { margin-top: .4rem; }
dialog {
  width: min(27rem, 100% - 2rem);
  background: var(--color-surface);
  color: var(--color-text);
  padding: 1.55rem;
  border: none;
  border-radius: 1.25rem;
  box-shadow: 0 20px 90px var(--color-shadow);
}
dialog::backdrop { background: var(--color-overlay); }
dialog ol { padding-left: 1.35rem; }
dialog li { margin-block: .8rem; padding-left: .25rem; }
dialog li::marker { color: var(--color-accent); font-weight: 680; }
dialog button { display: flex; margin: 1rem 0 0 auto; }
@media (max-width: 36rem) {
  .welcome img { width: min(12.4rem, 28vh); }
  .entry { flex-wrap: wrap; }
  .entry input { min-width: 6rem; }
  .paste { margin: .2rem 0 0; width: 100%; }
}
</style>
