<script setup lang="ts">
/**
 * Лестница качеств (дизайн E2, раздел «Лестница качеств», решение
 * владельца Р-1): `role="radiogroup"`, каждая строка — `<label>` с
 * настоящим `<input type="radio">`, чтобы клавиатура и скринридер
 * работали без дополнительной разметки.
 *
 * Ничего не выбрано по умолчанию (Р-1 — нет предвыбранного «лучшего
 * качества»). Выбор — только визуальная фиксация текущей карточки: в E2
 * действия «скачать» нет, поэтому наверх ничего не эмитится. Список не
 * сортируется — порядок задаёт ядро (см. doc `ProbeResult.qualities` в
 * `src/types/generated/probe.ts`).
 *
 * Смена карточки (новый разбор или очистка поля) всегда пересоздаёт
 * список `items` новым массивом — выбор сбрасывается по смене ссылки на
 * объект, без сравнения по идентификатору строки.
 *
 * # Эмит выбора (эпик E3, TL-45)
 *
 * В E2 выбор был только визуальной фиксацией текущей карточки — действия
 * «скачать» не было, и наверх ничего не эмитилось. E3 добавляет кнопку
 * «Скачать» в `VideoCard`, которой нужен сам выбранный пункт — компонент
 * начинает сообщать его через `update:selected` (v-model), оставаясь тем
 * же компонентом: список, порядок, отсутствие предвыбранного пункта (Р-1)
 * не меняются ни строкой.
 */
import { ref, useId, watch } from 'vue'

import type { QualityItem } from '@/types/generated/probe'
import { formatApproxSize } from '@/utils/formatApproxSize'
import { qualityLabel } from '@/utils/qualityLabel'

const props = defineProps<{
  items: QualityItem[]
}>()

const emit = defineEmits<{
  'update:selected': [item: QualityItem | undefined]
}>()

const selectedIndex = ref<number>()

/**
 * `name` радио-группы должен быть уникален на экране — общая строка
 * (`"quality"`) сегодня безобидна (в E2 лестница ровно одна), но E4
 * положит на экран несколько карточек с собственными лестницами, и общее
 * имя склеило бы их в одну группу выбора (замечание ревью TL-33).
 */
const groupName = `quality-${useId()}`

watch(
  () => props.items,
  () => {
    selectedIndex.value = undefined
    emit('update:selected', undefined)
  },
)

function select(index: number): void {
  selectedIndex.value = index
  emit('update:selected', props.items[index])
}

function description(item: QualityItem): string {
  if (item.kind === 'audioOnly') return 'Звук без видео'
  if (item.kind === 'maxAvailable') return ''
  switch (item.heightPx) {
    case 2160: return '4K для большого экрана'
    case 1440: return 'Очень чёткое видео'
    case 1080: return 'Хорошо для компьютера'
    case 720: return props.items.some((other) => (other.heightPx ?? 0) > 720) ? 'Занимает меньше места' : 'Видео в HD'
    default: return ''
  }
}
</script>

<template>
  <div
    role="radiogroup"
    aria-label="Качество скачивания"
    class="ladder"
  >
    <label
      v-for="(item, index) in items"
      :key="index"
      class="ladder__row tap-target"
    >
      <input
        type="radio"
        :name="groupName"
        class="ladder__radio"
        :checked="selectedIndex === index"
        @change="select(index)"
      >
      <span class="ladder__label">{{ qualityLabel(item) }}</span>
      <span
        v-if="description(item)"
        class="ladder__description"
      >{{ description(item) }}</span>
      <span class="ladder__size">{{ formatApproxSize(item.size) }}</span>
    </label>
  </div>
</template>

<style scoped>
.ladder {
  border: 1px solid var(--color-border-strong);
  background: var(--color-surface);
  border-radius: .85rem;
}
.ladder__row {
  display: flex;
  align-items: center;
  cursor: pointer;
  gap: .7rem;
  min-height: 2.9rem;
  padding: .57rem .9rem;
}
.ladder__row:first-child { border-top-left-radius: .8rem; border-top-right-radius: .8rem; }
.ladder__row:last-child { border-bottom-left-radius: .8rem; border-bottom-right-radius: .8rem; }
.ladder__row + .ladder__row { border-top: 1px solid var(--color-border); }
.ladder__radio { width: 1.15rem; height: 1.15rem; margin: 0; flex-shrink: 0; }
.ladder__row:hover, .ladder__row:has(input:checked) { background: var(--color-accent-soft); }
.ladder__row:has(input:checked) { box-shadow: 0 0 0 1.5px var(--color-accent); position: relative; z-index: 1; }
.ladder__label { min-width: 7.6rem; font-weight: 640; }
.ladder__description, .ladder__size { color: var(--color-text-secondary); font-size: .92rem; }
.ladder__size { margin-left: auto; text-align: end; font-variant-numeric: tabular-nums; }
@media (max-height: 41rem) {
  .ladder__row { min-height: 2.66rem; padding-block: .4rem; }
}
@media (max-width: 36rem) {
  .ladder__row { display: grid; column-gap: .6rem; row-gap: .1rem; grid-template-columns: auto 1fr 41%; padding-inline: .65rem; }
  .ladder__label { min-width: 0; }
  .ladder__radio { grid-row: 1 / 3; }
  .ladder__size { grid-row: 1; grid-column: 3; }
  .ladder__description { grid-column: 2 / 4; }
}
</style>
