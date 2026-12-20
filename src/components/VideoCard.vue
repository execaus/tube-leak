<script setup lang="ts">
/**
 * Карточка ролика — успешный результат разбора (дизайн E2, состояние 2).
 * Название рисуется как есть, без обрезания (К-1 требует посимвольного
 * совпадения с YouTube — `white-space: normal` вместо ellipsis).
 * Имя канала и превью не рисуются, если данных нет (Ф-5, Р-2).
 *
 * Превью — `alt=""` (декоративное): название уже показано текстом рядом,
 * иначе скринридер зачитал бы его дважды подряд.
 *
 * # Кнопка «Скачать» (эпик E3, дизайн «Кнопка Скачать»; правка TL-74/TL-75, Ф-2 E4)
 *
 * Живёт здесь же, под лестницей качеств — несколько строк, физически
 * часть той же карточки, не отдельная ui-задача (декомпозиция E3, «Что
 * сознательно не резалось мельче»). Неактивна ровно в одном случае —
 * ничего не выбрано в лестнице качеств (самообъясняющееся состояние,
 * подсказки не требует). Блокировка на случай «уже идёт другая задача»
 * (`downloadBlocked`) и её текст-подсказка — из дизайна E3 — сняты TL-74
 * как прямое следствие Ф-2 E4: постановка при занятом слоте больше не
 * отказ, а нормальный путь (очередь, эпик E4), и превентивно объяснять на
 * карточке нечего. Единственный оставшийся повод отказа — дубль (Ф-8
 * E4) — виден после клика через `DownloadCommandErrorBlock` (TL-75), не
 * здесь.
 *
 * Сама карточка не хранит и не запускает задачу скачивания — она лишь
 * эмитит снимок «что скачивать» в момент клика (заголовок, потоки,
 * подпись качества); что происходит с этим снимком дальше (стор
 * `useDownloadTaskStore`, независимая от карточки панель) её не касается —
 * это и есть требование С-13 «панель переживает замену карточки».
 *
 * `quality` в эмитируемом payload (TL-75, эпик E4) — тот же
 * {@link import('@/types/generated/queue').SelectedQuality}, что уносит
 * `StartDownloadRequest.quality`: два поля выбранного пункта лестницы
 * (`kind`/`heightPx`), без которых заголовок задачи не собрать заново
 * после перезапуска приложения (карточки и лестницы к этому моменту уже
 * нет, см. doc `StartDownloadRequest.quality` в
 * `src/types/generated/download.ts`).
 */
import { computed, ref } from 'vue'

import type { ProbeResult, QualityItem, QualitySize, QualityStreams } from '@/types/generated/probe'
import type { SelectedQuality } from '@/types/generated/queue'
import { formatDuration } from '@/utils/formatDuration'

import AppIcon from './AppIcon.vue'
import QualityLadder from './QualityLadder.vue'
import VideoThumbnail from './VideoThumbnail.vue'

const props = defineProps<{
  result: ProbeResult
  starting?: boolean
  queueBusy?: boolean
}>()

const emit = defineEmits<{
  download: [
    payload: { title: string; streams: QualityStreams; size: QualitySize; quality: SelectedQuality },
  ]
}>()

const selected = ref<QualityItem>()

function onSelect(item: QualityItem | undefined): void {
  selected.value = item
}

/** Единственный оставшийся повод недоступности — ничего не выбрано в лестнице (TL-74, Ф-2 E4). */
const downloadDisabled = computed(() => selected.value === undefined || props.starting === true)
const buttonText = computed(() => {
  if (props.starting) return 'Добавляем…'
  if (!selected.value) return 'Скачать'
  if (props.queueBusy) return 'Добавить в очередь'
  return selected.value.kind === 'audioOnly' ? 'Скачать аудио' : 'Скачать видео'
})

function onDownloadClick(): void {
  const item = selected.value
  if (!item) return
  emit('download', {
    title: props.result.title,
    streams: item.streams,
    // Оценка размера того же пункта — стартовый знаменатель агрегации
    // прогресса в ядре (TL-41); берётся отсюда же, где и `streams`, не
    // собирается отдельно (правило контракта `StartDownloadRequest.size`).
    size: item.size,
    quality: { kind: item.kind, heightPx: item.heightPx },
  })
}

</script>

<template>
  <article class="video-card">
    <div class="video-card__top">
      <VideoThumbnail
        v-if="result.thumbnailUrl"
        :src="result.thumbnailUrl"
        alt=""
      >
        <p class="video-card__duration">
          {{ formatDuration(result.durationSecs) }}
        </p>
      </VideoThumbnail>
      <div class="video-card__info">
        <h2 class="video-card__title">
          {{ result.title }}
        </h2>
        <p
          v-if="result.channel"
          class="video-card__channel"
        >
          {{ result.channel }}
        </p>
        <p
          v-if="!result.thumbnailUrl"
          class="video-card__duration"
        >
          {{ formatDuration(result.durationSecs) }}
        </p>
      </div>
    </div>

    <h3>Выберите качество</h3>
    <QualityLadder
      :items="result.qualities"
      @update:selected="onSelect"
    />

    <div class="video-card__actions">
      <slot />
      <button
        type="button"
        class="primary-button video-card__download"
        :disabled="downloadDisabled"
        @click="onDownloadClick"
      >
        <AppIcon name="download" />
        {{ buttonText }}
      </button>
    </div>
  </article>
</template>

<style scoped>
.video-card { margin-top: 1.3rem; }
.video-card__top { display: flex; gap: 1.05rem; align-items: center; }
.video-card__info { min-width: 0; flex: 1; }
.video-card__title { font-size: 1.28rem; line-height: 1.25; }
.video-card__channel { margin-top: .36rem; }
.thumb .video-card__duration {
  position: absolute;
  right: .35rem;
  bottom: .35rem;
  background: var(--color-time);
  color: var(--color-on-accent);
  border-radius: .26rem;
  padding: .05rem .32rem;
  font-size: .79rem;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}
h3 { margin: 1.15rem 0 .55rem; font-size: 1.06rem; }
.video-card__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .7rem;
  margin-top: .6rem;
}
.video-card__download { min-width: 12rem; margin-left: auto; flex-shrink: 0; }
@media (max-height: 41rem) {
  .video-card { margin-top: .83rem; }
  h3 { margin: .8rem 0 .42rem; }
}
@media (max-width: 36rem) {
  .video-card__actions { flex-wrap: wrap; }
  .video-card__download { width: 100%; }
  .video-card__title { font-size: 1.12rem; }
  .video-card__channel { font-size: .92rem; }
  .video-card__top { gap: .75rem; }
}
</style>
