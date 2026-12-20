<script setup lang="ts">
/**
 * Панель задачи скачивания (дизайн E3, эпик TL-45): степпер фаз, прогресс
 * внутри «Скачивание», пауза перед повтором, терминальные состояния
 * Done/Failed/Cancelled.
 *
 * Состояние загрузки и управление очередью приходят от родителя.
 * Для перехода к готовому файлу используем идентификатор записи истории.
 *
 * `displayTitle` — снимок «название + качество», сделанный в момент клика
 * «Скачать» (требование С-13/TL-45 п.6): пропс, а не что-то, читаемое из
 * карточки повторно, поэтому компонент переживает замену карточки без
 * каких-либо изменений здесь.
 */
import { computed, ref } from 'vue'

import { useHistoryStore } from '@/stores/history'
import type { SelectedQuality } from '@/types/generated/queue'
import { qualityLabel } from '@/utils/qualityLabel'
import { getHistoryUnavailableText } from '@/utils/historyUnavailableTexts'
import { getShowInFolderErrorText, HISTORY_ROW_GONE_TEXT } from '@/utils/historyShowInFolderTexts'

import AppIcon from './AppIcon.vue'
import VideoThumbnail from './VideoThumbnail.vue'

import type { DownloadPlan, DownloadProgress } from '@/types/generated/download'
import { assertNever } from '@/utils/assertNever'
import { formatEtaSecs } from '@/utils/formatEtaSecs'
import { formatSpeed } from '@/utils/formatSpeed'
import { getCancelledText, getFailedPartialDataNote, getFolderDisplayText } from '@/utils/downloadOutcomeTexts'
import { getDownloadErrorText } from '@/utils/downloadErrorTexts'

const props = defineProps<{
  displayTitle: string
  thumbnailUrl?: string
  quality?: SelectedQuality
  plan: DownloadPlan
  progress: DownloadProgress
  /**
   * Секунды без события `download://progress` — только пока
   * `progress.phase === 'downloading' && progress.state === 'running'`
   * (см. `useDownloadTaskStore`). `undefined` — индикатор не показан.
   */
  softStallSeconds?: number
}>()

const emit = defineEmits<{
  cancel: []
  retry: []
  hide: []
}>()

const revealError = ref('')
const revealing = ref(false)

// Ядро принимает только идентификатор сохранённой записи. Имя и путь
// предназначены для показа и не служат основанием для открытия файла.
async function reveal(id: string): Promise<void> {
  if (revealing.value) return
  const history = useHistoryStore()
  revealing.value = true
  revealError.value = ''
  try {
    await history.showInFolder({ id })
    const failure = history.showInFolderErrors[id]
    if (history.availability) revealError.value = getHistoryUnavailableText(history.availability.reason)
    else if (failure?.kind === 'goneFromHistory') revealError.value = HISTORY_ROW_GONE_TEXT
    else if (failure) {
      revealError.value = failure.kind ? getShowInFolderErrorText(failure).title : 'Не удалось открыть папку.'
    }
  } finally {
    revealing.value = false
  }
}

type StepKey = 'preparing' | 'downloading' | 'merging' | 'done'

/**
 * Список шагов степпера — «Склейка» не рисуется вовсе для «только
 * аудио»/прогрессивного формата (Ф-3, дизайн «Степпер фаз»), а не
 * показывается серым.
 */
const steps = computed<{ key: StepKey; label: string }[]>(() => {
  const list: { key: StepKey; label: string }[] = [
    { key: 'preparing', label: 'Подготовка' },
    { key: 'downloading', label: 'Скачивание' },
  ]
  if (props.plan === 'videoAndAudio') {
    list.push({ key: 'merging', label: 'Склейка' })
  }
  list.push({ key: 'done', label: 'Готово' })
  return list
})

/**
 * Шаг степпера, к которому относится нетерминальная фаза — `undefined`
 * для терминальных (степпер там не рисуется).
 *
 * Все семь значений `DownloadPhase` перечислены явно, включая `failed` и
 * `cancelled` (обе намеренно дают `undefined`) — раньше их накрывал общий
 * `default: return undefined`, и восьмая фаза, которую добавит очередь
 * (E4), тихо получила бы тот же `undefined`, не подсветив ни одного шага
 * степпера, и осталась бы незамеченной: `StepKey | undefined` разрешает
 * `undefined` уже сегодня, так что падение через конец `switch` не
 * ловится typecheck'ом сам по себе (ревью TL-52). `assertNever` в `default`
 * держит эту границу: он недостижим, пока перечислены все семь фаз, и
 * перестаёт собираться, как только контракт добавит восьмую.
 */
const currentStepKey = computed<StepKey | undefined>(() => {
  const phase = props.progress.phase
  switch (phase) {
    case 'queued':
    case 'fetching':
      return 'preparing'
    case 'downloading':
      return 'downloading'
    case 'merging':
      return 'merging'
    case 'done':
      return 'done'
    case 'failed':
    case 'cancelled':
      return undefined
    default:
      return assertNever(phase)
  }
})

const isTerminal = computed(
  () =>
    props.progress.phase === 'done' ||
    props.progress.phase === 'failed' ||
    props.progress.phase === 'cancelled',
)

function stepStatus(key: StepKey): 'done' | 'current' | 'upcoming' {
  const current = currentStepKey.value
  if (current === undefined) return 'upcoming'
  const list = steps.value
  const idx = list.findIndex((s) => s.key === key)
  const currentIdx = list.findIndex((s) => s.key === current)
  if (idx < currentIdx) return 'done'
  if (idx === currentIdx) return 'current'
  return 'upcoming'
}

function stepMarker(status: 'done' | 'current' | 'upcoming'): string {
  switch (status) {
    case 'done':
      return '✓'
    case 'current':
      return '●'
    case 'upcoming':
      return '○'
  }
}

/** Подпись подпотока — только когда потоков два (дизайн: «иначе просто «Скачиваем…»»). */
const streamLabel = computed(() => {
  const p = props.progress
  if (p.phase !== 'downloading' || p.state !== 'running') return undefined
  if (props.plan === 'videoAndAudio' && p.stream !== undefined) {
    return p.stream === 'video' ? 'Скачиваем видео' : 'Скачиваем звук'
  }
  return 'Скачиваем'
})

/**
 * Строка состава «Скачивание» (Ф-2, «Зафиксировано анализом» — компоновка
 * дизайна): любой отсутствующий элемент опускается целиком, а не рисуется
 * прочерком или нулём.
 *
 * Во время мягкого индикатора зависания (`softStallSeconds`) скорость и
 * оценка времени не показываются вовсе — застывшее число здесь тот же
 * класс лжи, что «не отвечает» в E1 (дизайн, «Три разных нет движения»,
 * пункт 1, явно про скорость; ETA скрывается тем же принципом — оценка,
 * посчитанная по уже неактуальной скорости, была бы такой же неправдой).
 */
const runningLineParts = computed<string[]>(() => {
  const p = props.progress
  if (p.phase !== 'downloading' || p.state !== 'running') return []

  const parts: string[] = []
  if (streamLabel.value) parts.push(streamLabel.value)

  const stalled = props.softStallSeconds !== undefined
  if (stalled) {
    parts.push('медленно или не отвечает')
  } else {
    if (p.speedBytesPerSec !== undefined) parts.push(formatSpeed(p.speedBytesPerSec))
    if (p.etaSecs !== undefined) parts.push(`осталось ${formatEtaSecs(p.etaSecs)}`)
  }

  // Номер попытки — только начиная со второй (дизайн: не загромождать
  // обычный путь числом, которое почти всегда «1»).
  if (p.attempt !== undefined && p.attempt.number > 1) {
    parts.push(`попытка ${p.attempt.number} из ${p.attempt.total}`)
  }

  return parts
})

const errorText = computed(() => {
  if (props.progress.phase !== 'failed') return undefined
  return getDownloadErrorText(props.progress.error.kind, props.progress.error.reason)
})

const failedPartialNote = computed(() => {
  if (props.progress.phase !== 'failed') return undefined
  return getFailedPartialDataNote(props.progress.error.partialData)
})

const cancelledText = computed(() => {
  if (props.progress.phase !== 'cancelled') return undefined
  return getCancelledText(props.progress.partialData)
})

const showDetailsToggle = computed(() => {
  const p = props.progress
  if (p.phase !== 'failed') return false
  return p.error.details?.stderrTail !== undefined || p.error.details?.exitCode !== undefined
})
</script>

<template>
  <div
    class="download-panel"
    :class="[`download-panel--${progress.phase}`, { 'download-panel--working': !isTerminal }]"
  >
    <div
      v-if="progress.phase !== 'done'"
      class="download-panel__intro"
    >
      <VideoThumbnail
        v-if="!isTerminal"
        :src="thumbnailUrl"
        alt=""
      />
      <p class="download-panel__title">
        {{ displayTitle }}
      </p>
    </div>

    <template v-if="!isTerminal">
      <ol class="download-panel__steps visually-hidden">
        <li
          v-for="step in steps"
          :key="step.key"
          class="download-panel__step"
          :class="`download-panel__step--${stepStatus(step.key)}`"
          :aria-current="stepStatus(step.key) === 'current' ? 'step' : undefined"
        >
          <span
            class="download-panel__step-marker"
            aria-hidden="true"
          >{{ stepMarker(stepStatus(step.key)) }}</span>
          {{ step.label }}
        </li>
      </ol>

      <template v-if="progress.phase === 'queued' || progress.phase === 'fetching'">
        <p
          class="download-panel__row"
          aria-live="polite"
        >
          <span
            class="spinner"
            aria-hidden="true"
          >○</span>
          Готовим загрузку…
        </p>
      </template>

      <template v-else-if="progress.phase === 'downloading' && progress.state === 'running'">
        <!--
          Полоса рисуется только когда есть реальный процент — дизайн:
          отсутствующий элемент опускается целиком, не рисуется прочерком
          или нулём (ревью TL-45: нулевая ширина выглядела как «почти
          ничего не скачано», хотя данных попросту ещё нет).
        -->
        <div
          v-if="progress.percent !== undefined"
          class="download-panel__bar"
          role="progressbar"
          aria-label="Скачивание"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="progress.percent"
        >
          <div
            class="download-panel__bar-fill"
            :style="{ width: `${progress.percent}%` }"
          />
        </div>
        <p
          v-if="progress.percent !== undefined"
          class="download-panel__percent"
        >
          {{ Math.round(progress.percent) }} %
        </p>
        <!--
          Единственная живая зона фазы «Скачивание» — процент в неё
          сознательно не входит (ревью TL-45, «Заметки»): три вложенных
          региона, где процент объявлялся по несколько раз в секунду,
          устроили бы очередь объявлений ровно того рода, которого дизайн
          просил избежать.
        -->
        <div aria-live="polite">
          <p
            v-if="runningLineParts.length > 0"
            class="download-panel__row"
          >
            {{ runningLineParts.join(' · ') }}
          </p>
          <p
            v-if="softStallSeconds !== undefined"
            class="download-panel__stall"
          >
            Нет новых данных уже {{ softStallSeconds }} с — проверяем соединение…
          </p>
        </div>
      </template>

      <template v-else-if="progress.phase === 'downloading' && progress.state === 'waitingRetry'">
        <div
          v-if="progress.percent !== undefined"
          class="download-panel__bar"
          role="progressbar"
          aria-label="Скачивание"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-busy="true"
        >
          <div
            class="download-panel__bar-fill"
            :style="{ width: `${progress.percent}%` }"
          />
        </div>
        <p
          v-if="progress.percent !== undefined"
          class="download-panel__percent"
        >
          {{ Math.round(progress.percent) }} % (сохранено)
        </p>
        <p
          class="download-panel__row"
          aria-live="polite"
        >
          Соединение потеряно. Ждём повторной попытки ({{ progress.attempt.number }} из
          {{ progress.attempt.total }}) — через {{ progress.remainingSecs }} с…
        </p>
      </template>

      <template v-else-if="progress.phase === 'merging'">
        <!--
          Ревью TL-45: полоса, залитая на всю ширину (блочный `div` без
          заданной ширины), читалась как «готово», хотя remux ещё идёт.
          Дизайн для «Склейки» полосы не рисует вовсе — только нейтральный
          маркер; `aria-busy` держим на самой строке, не заводя пустой
          `role="progressbar"` без какого-либо визуального смысла.
        -->
        <p
          class="download-panel__row"
          aria-busy="true"
          aria-live="polite"
        >
          <span
            class="spinner"
            aria-hidden="true"
          >○</span>
          Склеиваем видео и звук…
        </p>
      </template>

      <div class="download-panel__actions">
        <button
          type="button"
          class="text-button"
          @click="emit('cancel')"
        >
          Отменить
        </button>
      </div>
    </template>

    <template v-else-if="progress.phase === 'done'">
      <section
        class="download-panel__terminal done-row"
        role="status"
      >
        <VideoThumbnail
          :src="thumbnailUrl"
          alt=""
        />
        <div class="done-info">
          <p class="check">
            <AppIcon name="done" />Файл сохранён
          </p>
          <strong>{{ progress.fileName }}</strong>
          <p class="path">
            <span v-if="quality">{{ qualityLabel(quality) }}. </span>Папка {{ getFolderDisplayText(progress.folderDisplay) }}.
          </p>
          <p
            v-if="revealError"
            class="download-panel__stall"
          >
            {{ revealError }}
          </p>
        </div>
        <div class="done-actions">
          <button
            v-if="progress.historyId"
            type="button"
            class="primary-button"
            :disabled="revealing"
            @click="reveal(progress.historyId)"
          >
            <AppIcon name="folder" />Показать в папке
          </button>
          <button
            type="button"
            class="text-button"
            @click="emit('hide')"
          >
            Скрыть
          </button>
        </div>
      </section>
    </template>

    <template v-else-if="progress.phase === 'failed'">
      <section
        class="download-panel__terminal"
        role="status"
      >
        <p class="download-panel__terminal-title">
          ✕ {{ errorText?.title }}
        </p>
        <p class="download-panel__row">
          {{ errorText?.explanation }} {{ failedPartialNote }}
        </p>

        <details v-if="showDetailsToggle">
          <summary>Подробнее</summary>
          <dl class="download-panel__details">
            <template v-if="progress.error.details?.exitCode !== undefined">
              <dt>Код выхода</dt>
              <dd>{{ progress.error.details.exitCode }}</dd>
            </template>
            <template v-if="progress.error.details?.stderrTail">
              <dt>stderr</dt>
              <dd>{{ progress.error.details.stderrTail }}</dd>
            </template>
          </dl>
        </details>

        <div class="download-panel__actions">
          <button
            v-if="progress.error.retryable"
            type="button"
            class="primary-button"
            @click="emit('retry')"
          >
            Повторить
          </button>
          <button
            type="button"
            class="text-button"
            @click="emit('hide')"
          >
            Скрыть
          </button>
        </div>
      </section>
    </template>

    <template v-else-if="progress.phase === 'cancelled'">
      <section
        class="download-panel__terminal"
        role="status"
      >
        <p class="download-panel__terminal-title">
          ○ Отменено
        </p>
        <p class="download-panel__row">
          {{ cancelledText }}
        </p>
        <div class="download-panel__actions">
          <button
            type="button"
            class="text-button"
            @click="emit('hide')"
          >
            Скрыть
          </button>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.download-panel--working {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: .45rem .8rem;
}
.download-panel--working .download-panel__intro { grid-column: 1 / -1; margin-bottom: .25rem; }
.download-panel--working .download-panel__percent {
  margin: 0;
  text-align: right;
  max-width: 9rem;
}
.download-panel--working .download-panel__actions { margin: 0; justify-content: flex-end; }
.download-panel--working .download-panel__row { margin: 0; }
.download-panel__intro { display: flex; align-items: center; gap: 1rem; margin-bottom: .8rem; }
.download-panel__intro .thumb { width: 7.8rem; }
.download-panel__title { font-size: 1.075rem; font-weight: 660; color: var(--color-text); }
.download-panel--failed.download-panel { background: var(--color-warning); border-color: transparent; }
.download-panel--failed .download-panel__terminal-title { color: var(--color-error); }
.download-panel--done.download-panel { padding: .7rem .85rem; }
.done-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: .75rem;
  align-items: center;
}
.done-row .thumb { width: 5.8rem; }
.done-info { min-width: 0; }
.check {
  display: flex;
  align-items: center;
  gap: .3rem;
  font-size: .9rem;
  font-weight: 640;
  color: var(--color-success);
}
.check svg { width: 1.1rem; height: 1.1rem; }
.done-info strong { display: block; margin-top: .2rem; font-size: .95rem; line-height: 1.25; }
.path { margin-top: .2rem; font-size: .85rem; }
.done-actions { display: flex; flex-direction: column; align-items: flex-end; gap: .1rem; }
.done-actions .primary-button { min-height: 2.625rem; padding: .55rem .7rem; font-size: .85rem; }
@media (max-width: 45rem) {
  .done-row .thumb { width: 5.5rem; }
  .done-row { grid-template-columns: auto minmax(0, 1fr); }
  .done-actions { grid-column: 2; flex-direction: row; align-items: center; flex-wrap: wrap; }
}
@media (max-width: 36rem) {
  .download-panel__intro .thumb { width: 5.5rem; }
  .done-row .thumb { width: 4.6rem; }
  .done-row { gap: .45rem .65rem; }
  .done-actions { grid-column: 1 / -1; }
}
.download-panel__bar {
  width: 100%;
  height: 0.6rem;
  background: var(--color-progress-track);
  border-radius: 999px;
  overflow: hidden;
}

.download-panel__bar-fill {
  height: 100%;
  background: var(--color-accent);
  transition: width 0.2s ease;
}

.download-panel__percent {
  color: var(--color-text);
  font-variant-numeric: tabular-nums;
  font-weight: 650;
}

.download-panel__row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0.35rem 0 0;
  color: var(--color-text-secondary);
}

.download-panel__stall {
  margin: 0.35rem 0 0;
  color: var(--color-error);
}

.download-panel__actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.75rem;
}

.download-panel__terminal-title {
  margin: 0 0 0.5rem;
  font-weight: 600;
}

.download-panel__details {
  margin: 0.5rem 0 0;
  padding: 0.5rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.8rem;
  background: var(--color-surface-subtle);
  white-space: pre-wrap;
  word-break: break-word;
}

.spinner {
  display: inline-block;
  width: 1.25em;
  text-align: center;
  animation: download-panel-spin 1.2s linear infinite;
}

@keyframes download-panel-spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

</style>
