<script setup lang="ts">
/**
 * Экраны остаются смонтированы при смене вкладок. Проверка компонентов
 * начинается только после подготовки загрузчика, иначе первый запуск
 * ошибочно сообщает об отсутствующем бинарнике. Отчёт живёт в настройках.
 */
import { storeToRefs } from 'pinia'
import { computed, nextTick, onMounted, ref, watch } from 'vue'

import AppIcon from '@/components/AppIcon.vue'
import DestinationButton from '@/components/DestinationButton.vue'
import AboutScreen from '@/components/AboutScreen.vue'
import ExitConfirmDialog from '@/components/ExitConfirmDialog.vue'
import HistoryScreen from '@/components/HistoryScreen.vue'
import ProbeSection from '@/components/ProbeSection.vue'
import QueueSection from '@/components/QueueSection.vue'
import SettingsScreen from '@/components/SettingsScreen.vue'
import SidecarStatusRow from '@/components/SidecarStatusRow.vue'
import YtDlpPrepareError from '@/components/YtDlpPrepareError.vue'
import YtDlpPrepareScreen from '@/components/YtDlpPrepareScreen.vue'
import YtDlpUpdateBlock from '@/components/YtDlpUpdateBlock.vue'
import { useExitConfirmation } from '@/composables/useExitConfirmation'
import { useSidecarCheck } from '@/composables/useSidecarCheck'
import { useYtDlpPrepare } from '@/composables/useYtDlpPrepare'
import { useYtDlpUpdate } from '@/composables/useYtDlpUpdate'
import { useYtDlpWarmupRecheck } from '@/composables/useYtDlpWarmupRecheck'
import { useDownloadTaskStore } from '@/stores/downloadTask'
import type { DownloadPhase } from '@/types/generated/download'
import type { QualitySize, QualityStreams } from '@/types/generated/probe'
import type { SelectedQuality } from '@/types/generated/queue'
import type { SidecarCheckReport } from '@/types/generated/sidecar'
import { assertNever } from '@/utils/assertNever'
import { knownKindsOf } from '@/utils/knownKinds'
import { isTerminalQueuePhase } from '@/utils/queueTaskPhase'
import { toDownloadProgress } from '@/utils/queueTaskProgress'
import { formatTaskDisplayTitle } from '@/utils/queueTaskTitle'
import {
  type ActiveQueueTaskPhase,
  getActiveQueueStatusText,
  getStatusRowWaitingText,
  STATUS_ROW_YT_DLP_UPDATE_PAUSE_TEXT,
} from '@/utils/queueTexts'

// Версия приложения известна локально и не зависит от sidecar (дизайн E1,
// «Компоновка»). Держим в синхроне с `package.json` вручную — и это долг
// TL-132 (#139). Замер на выпуске 0.1.2: версия правится в **десяти** местах
// разом — `package.json`, два поля в `package-lock.json`, `tauri.conf.json`,
// `Cargo.toml`, `Cargo.lock` (через `cargo check` без `--locked`), эта строка,
// ожидания в `App.test.ts`, `App.tabs.test.ts` и `AboutScreen.test.ts`, плюс
// запись о нашем крейте в `licenses.lock.json`. Прежняя оценка «шесть мест»
// была занижена, и цена промаха видна на v0.1.1: `package-lock.json` тогда
// пропустили, и он остался на 0.1.0 до следующего выпуска.
// Расхождение ловится лишь частично: сторож лицензий заметит рассинхрон
// `Cargo.lock` со снимком, но экран и имя установщика он не сверяет.
const APP_VERSION = '0.2.0'

const {
  stage,
  percent,
  etaSecs,
  error: prepareError,
  isPending: isPreparing,
  prepare,
} = useYtDlpPrepare()

const { report, isLoading, check } = useSidecarCheck()

/**
 * Перепроверка по концу фонового прогрева yt-dlp (TL-118, долг #22) — та
 * же пара `isLoading`/`check`, что и у кнопки «Повторить проверку» ниже
 * (doc-комментарий `useYtDlpWarmupRecheck.ts`, «Защита от повторного
 * вызова»): подписка на `ytdlp://warmup` устанавливается и снимается сама,
 * возвращаемого значения у composable нет.
 */
useYtDlpWarmupRecheck({ isLoading, check })

/**
 * Блок «Обновление yt-dlp» (Ф-10, TL-59, дизайн E6) — независимый
 * композабл, монтируется наравне с проверкой sidecar, а не внутри неё:
 * контур обновления живёт своей жизнью в ядре и не ждёт исхода
 * `check_sidecar` (дизайн, «Насколько тихо — конкретно» — событие
 * `ytdlp://update` эмитится независимо от того, открыт ли служебный
 * экран). Активная версия для текста блока берётся из уже выполненной
 * проверки sidecar (`report.ytDlp.version`), второй раз не запрашивается
 * (дизайн, «Данные для UI»).
 */
const {
  snapshot: ytDlpUpdateSnapshot,
  pending: ytDlpUpdatePending,
  checkNow: checkYtDlpUpdateNow,
  rollback: rollBackYtDlpUpdate,
} = useYtDlpUpdate()

/**
 * `stage` (composable) уже не бывает терминальным (`ready`/`failed`
 * игнорируются на уровне `useYtDlpPrepare`) — значит, «идёт подготовка» и
 * «есть что показать на экране подготовки» совпадают: не нужно отдельно
 * держать в уме, что означает `stage.value` после разрешения промиса.
 */
const showPrepareScreen = computed(() => isPreparing.value && stage.value !== undefined)
const showPrepareError = computed(() => prepareError.value !== undefined)

/**
 * Три ключа `SidecarCheckReport` (yt-dlp, ffmpeg, deno — TL-110, #114),
 * перечисленные тем же приёмом, что белые списки `kind` (`knownKindsOf`,
 * TL-52): `satisfies Record<keyof SidecarCheckReport, true>` требует от
 * литерала ровно набор полей контракта. Если TL-51 принесёт в
 * `SidecarCheckReport` четвёртый sidecar, этот литерал перестанет
 * собираться раньше, чем `showRetry` молча продолжит проверять только три
 * старых поля.
 */
const SIDECAR_REPORT_KEYS = knownKindsOf({
  ytDlp: true,
  ffmpeg: true,
  deno: true,
} satisfies Record<keyof SidecarCheckReport, true>)

/**
 * Кнопка «Повторить проверку» — одна на весь экран (Ф-9 — одна команда на
 * все три бинарника сразу). Показывается тогда и только тогда, когда отчёт
 * уже пришёл и хотя бы одна из строк не в состоянии «в порядке». Отчёт
 * появляется только после того, как `prepare_ytdlp` уже разрешился (см.
 * {@link runPrepareAndCheckSidecar}), так что достижимость кнопки не нужно
 * охранять отдельно.
 */
const showRetry = computed(() => {
  const r = report.value
  if (!r) return false
  return SIDECAR_REPORT_KEYS.some((key) => r[key].status !== 'ok')
})

/**
 * Гейт поля ссылки (эпик E2, TL-33) — зависит только от статуса **yt-dlp**
 * (дизайн, «Где живёт поле ссылки»): статусы ffmpeg и deno его не
 * блокируют, но по разным причинам. Разбор ролика ffmpeg не использует
 * вовсе (он нужен только в E3, для склейки). deno разбору как раз нужен —
 * это JS-рантайм, который yt-dlp запускает для YouTube-извлечения
 * (TL-110, #114), — но работает с деградацией: без deno пропадает часть
 * форматов, а не сам разбор, поэтому отказ deno не переводит поле ссылки
 * в `blocked` (решение ведущего, TL-111).
 */
const ytDlpState = computed<'checking' | 'blocked' | 'ready'>(() => {
  if (isLoading.value || !report.value) return 'checking'
  return report.value.ytDlp.status === 'ok' ? 'ready' : 'blocked'
})

/** Готовит yt-dlp и, только по успешному разрешению, проверяет все sidecar. */
async function runPrepareAndCheckSidecar(): Promise<void> {
  await prepare()
  if (!prepareError.value) {
    await check()
  }
}

onMounted(() => {
  void runPrepareAndCheckSidecar()
})

/**
 * Секция «Очередь загрузок» (эпик E4, TL-75, сменила «Текущую загрузку»
 * эпика E3/TL-45). Стор — единственный хозяин состояния очереди; `App.vue`
 * лишь связывает клик «Скачать» на карточке с постановкой задачи и
 * прокидывает пропсы секции, ничего не решая сам.
 *
 * `initialize()` — разовый снимок `queue_state` плюс подписка на
 * `queue://changed` (С-9), тем же приёмом, что `runPrepareAndCheckSidecar`
 * выше и `check_sidecar` эпика E1: вызывается явно из `onMounted`, а не
 * автоматически при первом обращении к стору — иначе `queue_state`
 * потребовался бы каждому потребителю стора (например,
 * `useExitConfirmation.ts`), а не только этому экрану.
 */
const downloadTaskStore = useDownloadTaskStore()

onMounted(() => {
  void downloadTaskStore.initialize()
})

/**
 * Диалог подтверждения выхода (Р-2, эпик E3, TL-46) — подписывается на
 * попытку закрытия окна независимо от того, какой экран сейчас показан
 * (служебный экран E1, разбор E2, панель загрузки), поэтому вызывается
 * на верхнем уровне `App.vue`, а не внутри одной из веток `v-else`.
 * Оконное событие подключено к настоящему Tauri API (TL-47/#49,
 * `core:window:allow-destroy`) — реализация целиком в
 * `src/composables/windowExitPort.ts`, здесь используется только через
 * интерфейс `WindowExitPort`.
 *
 * Читает срез всей очереди (эпик E4, TL-76): `activeTask`/`pauseReason`/
 * `waitingCount` — не одну задачу, как было до TL-76 (doc
 * `useExitConfirmation.ts`, «Полный срез очереди»).
 */
const {
  visible: showExitConfirm,
  activeTask: exitConfirmActiveTask,
  pauseReason: exitConfirmPauseReason,
  waitingCount: exitConfirmWaitingCount,
  stay: onExitStay,
  exitAnyway: onExitAnyway,
} = useExitConfirmation()
const {
  tasks: queueTasks,
  awaitingContinue,
  pauseReason,
  softStallSeconds,
  commandError: downloadCommandError,
  outcomeAnnouncement,
} = storeToRefs(downloadTaskStore)

const probe = ref<InstanceType<typeof ProbeSection>>()
const starting = ref(false)
const diagnostics = ref<HTMLDetailsElement>()

async function openDiagnostics(): Promise<void> {
  await selectTab('settings')
  if (!diagnostics.value) return
  diagnostics.value.open = true
  diagnostics.value.querySelector('summary')?.focus()
}

async function onDownloadRequested(payload: {
  url: string
  title: string
  streams: QualityStreams
  size: QualitySize
  quality: SelectedQuality
}): Promise<void> {
  if (starting.value) return
  starting.value = true
  try {
    const accepted = await downloadTaskStore.start(payload)
    if (accepted) probe.value?.clearSubmitted()
  } finally {
    starting.value = false
  }
}

/**
 * Навигация «Главный/История/Настройки» (Ф-16, TL-92, дизайн E5
 * «Навигация») — локальный `ref`, без `vue-router` (запрещён требованием
 * буквально). Три ветки одного `v-show` в шаблоне ниже, а не `v-if`:
 * `ProbeSection` держит собственное состояние поля ссылки и разбора
 * (`useLinkProbe`, эпик E2) в своём `<script setup>`, и `v-if` снёс бы
 * его при каждом уходе на «Историю»/«Настройки» и создал заново с нуля —
 * ровно то разрушение состояния, которого нет права быть по критерию
 * К-14 «без потери состояния». Сам стор очереди (`downloadTaskStore`) и
 * его подписки на события живут на верхнем уровне этого `<script setup>`
 * независимо от того, что сейчас показано — переключение вкладки их не
 * касается вовсе, `v-show`/`v-if` здесь ничего не меняет.
 *
 * Четвёртая вкладка «О программе» (TL-128, issue #135, doc-комментарий
 * `AboutScreen.vue`, «Почему четвёртая вкладка») добавлена этим же
 * приёмом: `AboutScreen` статичен и не зависит от готовности sidecar, как
 * «История»/«Настройки», и ничего сверх уже готового `tablist` ему не
 * нужно.
 */
type TabId = 'main' | 'history' | 'settings' | 'about'

const TABS = [
  { id: 'main', label: 'Загрузки', icon: 'download' },
  { id: 'history', label: 'История', icon: 'history' },
  { id: 'settings', label: 'Настройки', icon: 'gear' },
  { id: 'about', label: 'О программе', icon: 'info' },
] as const

const activeTab = ref<TabId>('main')

const mainHeadingEl = ref<HTMLHeadingElement | null>(null)
const historyHeadingEl = ref<HTMLHeadingElement | null>(null)
const settingsHeadingEl = ref<HTMLHeadingElement | null>(null)
const aboutHeadingEl = ref<HTMLHeadingElement | null>(null)
// Контейнер `tablist` (правки ревью TL-92, Б-1) — нужен, чтобы найти DOM-узел
// только что выбранной кнопки-вкладки после клавиатурной активации (см.
// {@link activateTabFromKeyboard}); заголовки панелей уже держат
// собственные ref-ы выше, кнопкам вкладок отдельные ref-ы заводить незачем
// — один запрос по `id` внутри уже известного контейнера дешевле пяти
// новых переменных.
const tablistEl = ref<HTMLDivElement | null>(null)
// Кнопка «На главный» строки состояния (правки ревью TL-92, Н-3) — нужна
// только чтобы определить, что фокус в момент исчезновения строки стоял
// именно на ней (см. watcher `showQueueStatusRow` ниже).
const backToMainButtonEl = ref<HTMLButtonElement | null>(null)

function headingElFor(tab: TabId): HTMLHeadingElement | null {
  switch (tab) {
    case 'main':
      return mainHeadingEl.value
    case 'history':
      return historyHeadingEl.value
    case 'settings':
      return settingsHeadingEl.value
    case 'about':
      return aboutHeadingEl.value
    default:
      return assertNever(tab)
  }
}

function tabButtonElFor(tab: TabId): HTMLButtonElement | null {
  return tablistEl.value?.querySelector<HTMLButtonElement>(`#tab-${tab}`) ?? null
}

/**
 * Переключение вкладки кликом мыши по кнопке и кнопкой «На главный» строки
 * состояния (дизайн «Фокус при переключении экрана»): `aria-selected`/
 * видимость панелей меняются синхронно с `activeTab`, а сразу после —
 * фокус программно переводится на `<h2 tabindex="-1">` в начале новой
 * панели (у «Главного» — уже существующий `<h1>`).
 *
 * Повторный клик по уже активной вкладке фокус не трогает вовсе (Н-4,
 * правки ревью TL-92, второй раунд) — без этой защиты клик по вкладке, на
 * которой пользователь и так стоит, отбирал бы фокус у элемента, который
 * он только что нажал, и передавал его заголовку без единого настоящего
 * переключения.
 *
 * Клавиатурная активация стрелками/Home/End идёт **не** через эту
 * функцию — см. {@link activateTabFromKeyboard} и его doc-комментарий о
 * том, почему автоматическая активация обязана переводить фокус на новую
 * кнопку-вкладку, а не на заголовок панели.
 */
async function selectTab(tab: TabId): Promise<void> {
  if (activeTab.value === tab) return
  activeTab.value = tab
  await nextTick()
  headingElFor(tab)?.focus()
}

/**
 * Клавиатурная активация `tablist` (Б-1, правки ревью TL-92, второй
 * раунд) — стандартный паттерн ARIA tabs «автоматическая активация»:
 * стрелка/Home/End сразу меняют `activeTab` **и** переводят фокус на саму
 * новую кнопку-вкладку, а не на заголовок панели, как раньше.
 *
 * Первая версия (см. историю файла) переводила фокус на заголовок панели
 * при любом переключении, включая клавиатурное, — и следующее нажатие
 * стрелки било мимо: `keydown` висит на самом `tablist`
 * ({@link handleTablistKeydown}), а заголовок панели вне `tablist`, и
 * событие с него до контейнера не всплывает. Держать фокус внутри
 * `tablist` (на кнопке) — единственный способ, чтобы второе, третье и
 * последующие нажатия стрелки подряд продолжали доходить до обработчика.
 */
function activateTabFromKeyboard(tab: TabId): void {
  activeTab.value = tab
  void nextTick().then(() => {
    tabButtonElFor(tab)?.focus()
  })
}

/**
 * Клавиатура `tablist` (дизайн «Навигация», практика ARIA tabs):
 * ArrowLeft/ArrowRight циклически двигают выбор, Home/End — к первой/
 * последней вкладке; активация — сразу по нажатию, без отдельного шага
 * подтверждения (Enter/Space), см. doc {@link activateTabFromKeyboard}
 * про то, куда при этом уходит фокус.
 *
 * ArrowUp/ArrowDown осознанно не обрабатываются и не глушатся (Н-4,
 * правки ревью TL-92, второй раунд): панель вкладок горизонтальная
 * (`aria-orientation` по умолчанию, отдельно не выставлен), а
 * ArrowUp/ArrowDown в браузере — это прокрутка страницы; отбирать её
 * компоненту, для которого эти клавиши не значат ничего по паттерну ARIA
 * tabs, не за чем.
 */
function handleTablistKeydown(event: KeyboardEvent): void {
  const ids = TABS.map((t) => t.id)
  const currentIndex = ids.indexOf(activeTab.value)
  let nextIndex: number
  switch (event.key) {
    case 'ArrowRight':
      nextIndex = (currentIndex + 1) % ids.length
      break
    case 'ArrowLeft':
      nextIndex = (currentIndex - 1 + ids.length) % ids.length
      break
    case 'Home':
      nextIndex = 0
      break
    case 'End':
      nextIndex = ids.length - 1
      break
    default:
      return
  }
  event.preventDefault()
  activateTabFromKeyboard(ids[nextIndex]!)
}

/**
 * Три фазы, которые могут принадлежать активной задаче строки состояния
 * (не `queued` — она ещё ждёт, не терминальная — она уже не «происходит»,
 * см. doc {@link ActiveQueueTaskPhase} в `queueTexts.ts`). `assertNever`
 * в `default` держит границу с контрактом (`DownloadPhase`, TL-51/TL-70):
 * восьмая фаза не даёт этой функции тихо остаться в `undefined`, а роняет
 * `npm run type-check` на этой строке.
 */
function toActiveQueueTaskPhase(phase: DownloadPhase): ActiveQueueTaskPhase | undefined {
  switch (phase) {
    case 'fetching':
      return 'fetching'
    case 'downloading':
      return 'downloading'
    case 'merging':
      return 'merging'
    case 'queued':
    case 'done':
    case 'failed':
    case 'cancelled':
      return undefined
    default:
      return assertNever(phase)
  }
}

/**
 * Текст строки состояния (дизайн «Навигация»): активная задача — по
 * приоритету первая, пауза на обновление yt-dlp — вторая, восстановленная
 * после перезапуска очередь — третья; иначе строки нет вовсе. Читает
 * только уже существующий полный срез очереди (`tasks`/`awaitingContinue`/
 * `pauseReason` — не временные геттеры `task`/`progress`/`isActive`,
 * помеченные к удалению в #86/#89, doc-комментарий `useDownloadTaskStore`,
 * «Обратная совместимость»), никакого нового опроса не заводит.
 */
const activeQueueStatusText = computed<string | undefined>(() => {
  for (const t of queueTasks.value) {
    const phase = toActiveQueueTaskPhase(t.phase)
    if (phase === undefined) continue
    const progress = toDownloadProgress(t)
    const percent = progress.phase === 'downloading' ? progress.percent : undefined
    return getActiveQueueStatusText(formatTaskDisplayTitle(t.title, t.quality), phase, percent)
  }
  return undefined
})

/**
 * Текст паузы на обновление yt-dlp — **свой** для строки состояния, не
 * `YT_DLP_UPDATE_PAUSE_TEXT` (правки ревью TL-92, С-3): та константа несёт
 * хвост «— обычно занимает меньше минуты», нужный полной секции «Очередь
 * загрузок» (`QueueSection.vue`) и диалогу выхода, но лишний в компактной
 * однострочной сводке дизайна E5 «Навигация» — макет называет ровно
 * «Между загрузками устанавливается обновлённый yt-dlp», без второго
 * предложения.
 */
const queueStatusText = computed<string | undefined>(() => {
  if (activeQueueStatusText.value !== undefined) return activeQueueStatusText.value
  if (pauseReason.value === 'ytDlpUpdate') return STATUS_ROW_YT_DLP_UPDATE_PAUSE_TEXT
  if (awaitingContinue.value) {
    const waitingCount = queueTasks.value.filter((t) => !isTerminalQueuePhase(t.phase)).length
    if (waitingCount > 0) return getStatusRowWaitingText(waitingCount)
  }
  return undefined
})

/**
 * Видна только на «Истории»/«Настройках» (дизайн: на «Главном» её роль и
 * так играет полная секция «Очередь загрузок» — своя строка там была бы
 * вторым источником того же самого).
 */
const showQueueStatusRow = computed(() => activeTab.value !== 'main' && queueStatusText.value !== undefined)

/**
 * Н-3 (правки ревью TL-92, второй раунд): если фокус стоял на кнопке «На
 * главный» в момент, когда строка состояния пропадает (задача завершилась,
 * пауза кончилась), `v-if` убирает саму кнопку вместе со строкой — без
 * этого наблюдателя фокус молча падает на `<body>`. `watch` по умолчанию
 * выполняется до патча DOM (`flush: 'pre'`), поэтому в колбэке
 * `backToMainButtonEl.value` — это ещё старый, ещё не удалённый узел, и
 * сравнение с `document.activeElement` застаёт фокус на месте; после
 * `nextTick()` (узел уже удалён) фокус переводится на заголовок текущей
 * панели — ту же цель, что и у обычного переключения вкладки.
 */
watch(showQueueStatusRow, (visible, wasVisible) => {
  if (visible || !wasVisible) return
  if (document.activeElement !== backToMainButtonEl.value) return
  void nextTick().then(() => {
    headingElFor(activeTab.value)?.focus()
  })
})

/**
 * Живая зона исходов на «Истории»/«Настройках» (TL-98, issue 105) —
 * терминальный исход задачи, которая была активной, и отказ команды
 * постановки: строка статуса (`.queue-status-announcer` выше) молчит о
 * них, потому что зеркалит только *текущее* состояние очереди и уже
 * поменялась/пропала к тому моменту, когда пользователь мог бы это
 * услышать (doc `showQueueStatusRow`, «на Истории/Настройках»).
 *
 * # Почему не читает `outcomeAnnouncement` напрямую в шаблоне
 *
 * **Молчание на «Главном» — решается здесь, не в сторе, и на записи, не
 * на чтении.** Стор ничего не знает про вкладки (домен) и порождает факт
 * при любом исходе независимо от того, что сейчас видно; здесь этот факт
 * просто отбрасывается, если `activeTab.value === 'main'` **в момент,
 * когда срабатывает этот `watch`** — не «в момент прихода события» (Н-3,
 * правки ревью, второй раунд, честная формулировка): по умолчанию `watch`
 * выполняется с `flush: 'pre'`, то есть асинхронно, после текущего
 * синхронного участка кода, но до патча DOM. Если между самим событием
 * (`emit`/присвоением `outcomeAnnouncement.value`) и этим моментом
 * `activeTab` успел синхронно смениться тем же тиком (пользователь кликнул
 * вкладку сразу после события, до `await`/`nextTick`), гейт видит уже
 * новое значение вкладки, а не то, что было в момент самого события —
 * см. тесты гонки в `App.tabs.test.ts`, «живая зона исходов», R5/R6.
 * Тот же приём (гейт на **записи**, а не на каждом чтении/рендере), что
 * Б-3 у `queueStatusText`/`showQueueStatusRow` (правки ревью TL-92,
 * третий раунд): гейт на чтении (например,
 * `computed(() => activeTab.value === 'main' ? '' : outcomeAnnouncement.value?.text)`)
 * пересчитывался бы при каждом переключении вкладки и показал бы задним
 * числом исход, случившийся, пока пользователь был на «Главном» и уже
 * видел его через `DownloadPanel`/`DownloadCommandErrorBlock`, — при
 * возврате с «Главного» на «Историю» текст просто появился бы снова, хотя
 * никакого нового события не было.
 *
 * # Очистка при возврате на «Главный» (Н-1, правки ревью, второй раунд)
 *
 * Текст зоны обнуляется, как только `activeTab` становится `'main'` —
 * иначе виртуальный курсор скринридера, обходя дерево доступности вне
 * живого объявления (не как реакцию на `aria-live`, а просто листая
 * страницу), нашёл бы на «Главном» исход задачи, который уже показан там
 * же своими средствами (`DownloadPanel`/`DownloadCommandErrorBlock`), без
 * какого-либо контекста заново. Это не объявление (текст не появляется,
 * а исчезает), поэтому ключ дочернего узла ниже не меняется — скринридер
 * не обязан заметить очистку, только не должен наткнуться на неё позже.
 *
 * # Идентификатор объявления — источник ключа дочернего узла
 *
 * `outcomeAnnouncement.id` ({@link QueueOutcomeAnnouncement} в
 * `downloadTask.ts`) — уже готовый уникальный идентификатор каждого
 * факта, порождённого стором; `outcomeAnnouncementKey` ниже — не
 * параллельный собственный счётчик (Н-2, правки ревью, второй раунд —
 * предыдущая версия инкрементировала свой счётчик по факту вызова
 * колбэка, а doc стора утверждал, что `App.vue` отличает объявления «по
 * идентичности объекта», хотя код на самом деле сравнивал только сам
 * факт срабатывания; теперь это буквально `id` того же объекта, скопированный
 * в гейте вместе с текстом), а его копия, обновляемая **в этом же
 * гейте**, что и текст, — не прямое чтение `outcomeAnnouncement.value?.id`
 * в шаблоне: прямое чтение проскакивало бы гейт «не на Главном» и меняло
 * бы ключ (а с ним и DOM-узел) на каждый факт, включая отброшенные на
 * «Главном», — дочерний узел пересоздавался бы с тем же (старым, ещё не
 * обновлённым) текстом впустую.
 *
 * # Переозвучка одинакового текста подряд — постоянный контейнер, разовый дочерний узел
 *
 * Скринридер не обязан заново озвучить `aria-live`-зону, если её
 * текстовое содержимое не изменилось буквально (тот же исход у двух
 * разных задач с одинаковым названием подряд — обычный случай, не край).
 * `aria-live="polite"` стоит на **постоянном** `<p>` ниже (в DOM с
 * монтирования, тот же приём, что и постоянная зона строки статуса выше,
 * doc «Живая зона строки состояния»): если создавать сам узел с
 * `aria-live` только в момент первого объявления, скринридер не видит
 * зоны заранее, и это первое объявление часто теряется (Б-1, правки
 * ревью, второй раунд — уязвимость первой версии, где `:key` стоял на
 * узле с `aria-live` и он целиком пересоздавался). `:key="outcomeAnnouncementKey"`
 * — на **дочернем** `<span>` внутри: при каждом новом объявлении Vue
 * пересоздаёт именно этот внутренний узел (удаляет старый, вставляет
 * новый с уже готовым текстом), а не переиспользует прежний элемент с
 * обновлённым `textContent`, — контейнер с `aria-live` при этом не
 * трогается вовсе. Для дерева доступности пересоздание дочернего узла
 * внутри уже известной живой зоны — это ровно то изменение, которое
 * `aria-live` обязан заметить (не зависит от того, успевает ли конкретный
 * AT заметить промежуточное пустое состояние при обычной мутации текста —
 * приём «пересоздать дочерний узел», а не «очистить и переписать текст на
 * месте», не измерялся живым скринридером в этом проекте; doc-класс
 * `App.tabs.test.ts`, «живая зона исходов», проверяет ровно то, что
 * контейнер не пересоздаётся, а дочерний узел — пересоздаётся, а не
 * предположение о поведении AT).
 */
const outcomeAnnouncementText = ref('')
const outcomeAnnouncementKey = ref<number>()

watch(outcomeAnnouncement, (announcement) => {
  if (!announcement) return
  if (activeTab.value === 'main') return
  outcomeAnnouncementText.value = announcement.text
  outcomeAnnouncementKey.value = announcement.id
})

watch(activeTab, (tab) => {
  if (tab === 'main') outcomeAnnouncementText.value = ''
})
</script>

<template>
  <ExitConfirmDialog
    v-if="showExitConfirm"
    :active-task="exitConfirmActiveTask"
    :pause-reason="exitConfirmPauseReason"
    :waiting-count="exitConfirmWaitingCount"
    @stay="onExitStay"
    @exit-anyway="onExitAnyway"
  />

  <main class="screen">
    <header class="topbar">
      <div class="topbar__inner">
        <h1
          ref="mainHeadingEl"
          tabindex="-1"
        >
          <img
            src="@/assets/tube-leak.png"
            width="44"
            height="44"
            alt=""
          >
          tube-leak
        </h1>
        <div
          ref="tablistEl"
          class="tabs"
          role="tablist"
          aria-label="Разделы приложения"
          @keydown="handleTablistKeydown"
        >
          <button
            v-for="tab in TABS"
            :id="`tab-${tab.id}`"
            :key="tab.id"
            type="button"
            role="tab"
            class="tabs__tab"
            :aria-selected="activeTab === tab.id"
            :aria-controls="`tabpanel-${tab.id}`"
            :tabindex="activeTab === tab.id ? 0 : -1"
            @click="selectTab(tab.id)"
          >
            <AppIcon :name="tab.icon" />
            {{ tab.label }}
          </button>
        </div>
      </div>
    </header>

    <!--
      Живая зона строки состояния — постоянный контейнер, не `v-if` (Н-3,
      правки ревью TL-92, второй раунд, тот же приём, что
      `probe-section__inline-error` в `ProbeSection.vue`): если создавать
      элемент с `aria-live` только в момент появления текста, скринридер
      не видит самого узла заранее и первое объявление теряется — нет
      наблюдаемого изменения внутри уже зарегистрированной живой зоны,
      есть только появление нового узла с текстом сразу внутри. Визуально
      скрыт (`.visually-hidden`, не `display: none` — иначе AT его тоже
      не видит), декоративный «●» сюда не входит: это чисто текстовая
      копия для скринридера, видимая строка ниже несёт тот же текст для
      зрячих пользователей.

      Текст зоны зависит от `showQueueStatusRow`, не только от
      `queueStatusText` (Б-3, правки ревью TL-92, третий раунд):
      `queueStatusText` вычисляется и на «Главном» (там прогресс несёт
      `DownloadPanel`/`QueueSection` своими средствами, см. комментарий в
      `DownloadPanel.vue`), и раньше эта зона озвучивала там каждый процент
      второй раз — регрессия к тому, что ревью TL-45 сознательно убрало.
      На «Истории»/«Настройках» `showQueueStatusRow` совпадает с наличием
      текста, так что там поведение не меняется.
    -->
    <p
      class="visually-hidden queue-status-announcer"
      aria-live="polite"
    >
      {{ showQueueStatusRow ? queueStatusText : '' }}
    </p>

    <!--
      Живая зона исходов (TL-98, issue 105, doc-комментарий
      `outcomeAnnouncementText` в `<script setup>`) — контейнер с
      `aria-live` постоянный, как и `.queue-status-announcer` выше (не
      `v-if`, по той же причине: скринридер должен знать о зоне заранее,
      до первого текста в ней), и сам по себе никогда не пересоздаётся
      (`:key` на нём не стоит — правки ревью, второй раунд, Б-1: раньше
      ключ стоял здесь, и весь узел с `aria-live` пересоздавался вместе с
      текстом, а такую живую зону, вставленную в DOM уже с готовым
      содержимым, скринридеры обычно не озвучивают). Собственный
      контейнер, не переиспользование `.queue-status-announcer`: та зона
      зеркалит текущее состояние и вправе перезаписываться сколь угодно
      часто, а это — разовое событие, которое обязано пережить следующую
      же смену текста статусной строки (issue 105, «commit, затем pump»).

      `:key="outcomeAnnouncementKey"` — на дочернем `<span>`, не на
      контейнере: только пересоздание этого внутреннего узла заставляет
      AT заметить повтор одинакового текста подряд (doc `<script setup>`,
      «Переозвучка одинакового текста подряд»).
    -->
    <p
      class="visually-hidden queue-outcome-announcer"
      aria-live="polite"
    >
      <span
        :key="outcomeAnnouncementKey"
        class="queue-outcome-announcer__text"
      >{{ outcomeAnnouncementText }}</span>
    </p>

    <!--
      Компактная строка состояния очереди (дизайн «Навигация») — видна
      только на «Истории»/«Настройках», пока где-то реально идёт или ждёт
      загрузка: на «Главном» её роль и так играет полная секция «Очередь
      загрузок» ниже. Кнопка «На главный» просто переключает вкладку, не
      эмитит никаких команд. Без собственного `aria-live` (правки ревью
      TL-92, Н-3) — живая зона теперь только у постоянного узла выше,
      второй `aria-live` на том же тексте озвучил бы его дважды.
    -->
    <p
      v-if="showQueueStatusRow"
      class="queue-status-row"
    >
      <span class="queue-status-row__text">
        <span
          v-if="activeQueueStatusText !== undefined"
          class="queue-status-row__bullet"
          aria-hidden="true"
        >●</span>
        {{ queueStatusText }}
      </span>
      <button
        ref="backToMainButtonEl"
        type="button"
        class="text-button"
        @click="selectTab('main')"
      >
        К загрузкам
      </button>
    </p>

    <!--
      `v-show`, не `v-if`, на всех трёх панелях (doc-комментарий `activeTab`
      в `<script setup>`, К-14): переключение вкладки не должно
      размонтировать `ProbeSection`/`QueueSection` и терять их состояние.
    -->
    <section
      v-show="activeTab === 'main'"
      id="tabpanel-main"
      role="tabpanel"
      aria-labelledby="tab-main"
    >
      <YtDlpPrepareScreen
        v-if="showPrepareScreen"
        :stage="stage!"
        :percent="percent"
        :eta-secs="etaSecs"
      />

      <YtDlpPrepareError
        v-else-if="showPrepareError"
        :error="prepareError!"
        @retry="runPrepareAndCheckSidecar"
      />

      <template v-else>
        <section
          v-if="showRetry"
          class="component-warning"
          role="status"
        >
          <div>
            <p v-if="report?.ytDlp.status !== 'ok'">
              Загрузчик не запустился. Повторите проверку или откройте сведения в настройках.
            </p>
            <p v-if="report?.ffmpeg.status !== 'ok'">
              Не удастся соединить видео и звук. Проверьте компоненты.
            </p>
            <p v-if="report?.deno.status !== 'ok'">
              Часть вариантов качества может быть недоступна.
            </p>
          </div>
          <button
            type="button"
            :disabled="isLoading"
            @click="check"
          >
            {{ isLoading ? 'Проверяем…' : 'Повторить проверку' }}
          </button>
          <button
            class="text-button"
            type="button"
            @click="openDiagnostics"
          >
            Подробнее
          </button>
        </section>

        <ProbeSection
          ref="probe"
          :yt-dlp-state="ytDlpState"
          :has-tasks="queueTasks.length > 0 || !!downloadCommandError"
          :queue-busy="!!exitConfirmActiveTask || exitConfirmWaitingCount > 0"
          :starting="starting"
          @download="onDownloadRequested"
          @diagnostics="openDiagnostics"
        >
          <template #destination>
            <DestinationButton :queued="exitConfirmWaitingCount > 0" />
          </template>
        </ProbeSection>

        <template v-if="queueTasks.length > 0 || downloadCommandError">
          <QueueSection
            :tasks="queueTasks"
            :awaiting-continue="awaitingContinue"
            :pause-reason="pauseReason"
            :command-error="downloadCommandError"
            :soft-stall-seconds="softStallSeconds"
            @cancel="downloadTaskStore.cancel"
            @retry="downloadTaskStore.retry"
            @hide="downloadTaskStore.hide"
            @hide-all-terminal="downloadTaskStore.hideAllTerminal"
            @resume="downloadTaskStore.resume"
            @dismiss-command-error="downloadTaskStore.dismissCommandError"
          />
        </template>
      </template>
    </section>

    <!--
      Экран истории (TL-93, Ф-4…Ф-6, Ф-8, С-1…С-4, С-10) — заголовок и его
      фокус-цель остаются здесь (К-14), содержимое ниже целиком несёт
      `HistoryScreen`; не зависит от готовности sidecar (дизайн «Навигация»).

      Правки ревью TL-93 (второй раунд): `:active` сообщает `HistoryScreen`
      о собственной видимости (решение ведущего — перезапрашивать первую
      страницу и при активации вкладки, не только при монтировании и
      `queue://changed`; doc-класс `HistoryScreen.vue`), а
      `@request-heading-focus` — обратная связь для С-7 («Удалить»
      последней строки/подтверждённая «Очистить» переводят фокус на этот
      же `<h2>`, которым `HistoryScreen` не владеет).
    -->
    <section
      v-show="activeTab === 'history'"
      id="tabpanel-history"
      role="tabpanel"
      aria-labelledby="tab-history"
    >
      <h2
        ref="historyHeadingEl"
        tabindex="-1"
      >
        История
      </h2>
      <HistoryScreen
        :active="activeTab === 'history'"
        @request-heading-focus="historyHeadingEl?.focus()"
      />
    </section>

    <!--
      Экран настроек (TL-94, Ф-9…Ф-13, С-5…С-9) — заголовок и его
      фокус-цель остаются здесь (К-14), содержимое ниже целиком несёт
      `SettingsScreen`; не зависит от готовности sidecar (дизайн «Навигация»).
    -->
    <section
      v-show="activeTab === 'settings'"
      id="tabpanel-settings"
      role="tabpanel"
      aria-labelledby="tab-settings"
    >
      <h2
        ref="settingsHeadingEl"
        tabindex="-1"
      >
        Настройки
      </h2>
      <SettingsScreen
        :active="activeTab === 'settings'"
        :app-version="APP_VERSION"
        :queue-busy="!!exitConfirmActiveTask || exitConfirmWaitingCount > 0"
      />
      <details
        v-if="!showPrepareScreen && !showPrepareError"
        ref="diagnostics"
        class="diagnostics"
      >
        <summary>Состояние компонентов</summary>
        <section
          aria-live="polite"
          :aria-busy="isLoading"
        >
          <SidecarStatusRow
            fallback-name="yt-dlp"
            :result="report?.ytDlp"
          />
          <SidecarStatusRow
            fallback-name="ffmpeg"
            :result="report?.ffmpeg"
          />
          <SidecarStatusRow
            fallback-name="deno"
            :result="report?.deno"
          />
        </section>

        <YtDlpUpdateBlock
          :snapshot="ytDlpUpdateSnapshot"
          :pending="ytDlpUpdatePending"
          :active-version="report?.ytDlp.version"
          @check="checkYtDlpUpdateNow"
          @rollback="rollBackYtDlpUpdate"
        />
      </details>
    </section>

    <!--
      Экран «О программе» (TL-128, issue #135) — заголовок и его
      фокус-цель остаются здесь (К-14, тот же приём, что у «Истории»/
      «Настроек»); содержимое несёт `AboutScreen`, не зависит от
      готовности sidecar (сам экран статичен, версии sidecar в нём —
      подсказка «что стоит сейчас», а не условие доступности вкладки).
    -->
    <section
      v-show="activeTab === 'about'"
      id="tabpanel-about"
      role="tabpanel"
      aria-labelledby="tab-about"
    >
      <h2
        ref="aboutHeadingEl"
        tabindex="-1"
      >
        О программе
      </h2>
      <AboutScreen
        :app-version="APP_VERSION"
        :report="report"
      />
    </section>
  </main>
</template>

<style scoped>
.screen {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.topbar { background: var(--color-surface); border-bottom: 1px solid var(--color-border); }
.topbar__inner, h1, .tabs, .queue-status-row, .component-warning {
  display: flex;
  align-items: center;
}

.topbar__inner {
  max-width: 64rem;
  justify-content: space-between;
  margin: auto;
  gap: .75rem;
  padding: .75rem clamp(1rem, 3vw, 2rem);
}

h1 { gap: .4rem; font-size: 1.35rem; font-weight: 740; letter-spacing: -.045em; }
.tabs { gap: .15rem; }
.tabs__tab {
  color: var(--color-text-secondary);
  font-size: .91rem;
  font-weight: 535;
  padding-inline: .75rem;
  background: none;
  border-color: transparent;
}
.tabs__tab:hover, .tabs__tab[aria-selected='true'] { background: var(--color-accent-soft); }
.tabs__tab[aria-selected='true'] { color: var(--color-accent); font-weight: 670; }

[role='tabpanel'], .queue-status-row { width: min(100% - 3.5rem, 45rem); margin-inline: auto; }
[role='tabpanel'] { padding: 2rem 0; }
#tabpanel-main { flex: 1; display: flex; flex-direction: column; padding-block: 1.1rem; }
.queue-status-row, .component-warning {
  border-radius: .85rem;
  flex-wrap: wrap;
  gap: .5rem;
  padding: .7rem 1rem;
  background: var(--color-accent-soft);
}
.queue-status-row { margin-top: 1rem; justify-content: space-between; }
.queue-status-row__text { flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.queue-status-row__bullet { color: var(--color-accent); margin-right: .35rem; }
.component-warning { margin-bottom: 1rem; background: var(--color-warning); }
.component-warning > div { flex: 1 1 15rem; }
.component-warning p { color: var(--color-error); }
.diagnostics { padding-block: 1.3rem; border-bottom: 1px solid var(--color-border); }
@media (min-width: 45.01rem) and (max-height: 41rem) {
  .topbar__inner { padding-block: .42rem; }
  #tabpanel-main { padding-block: .65rem; }
}
@media (max-width: 45rem) {
  .topbar__inner { flex-direction: column; padding: .6rem; gap: .35rem; }
  h1 { font-size: 1.15rem; }
  h1 img { width: 2.15rem; height: 2.15rem; }
  .tabs { width: 100%; justify-content: space-between; }
  .tabs__tab { padding-inline: .4rem; }
  [role='tabpanel'], .queue-status-row { width: calc(100% - 2rem); }
}
@media (max-width: 36rem) {
  .tabs__tab { flex: 1 1 auto; flex-direction: column; gap: .2rem; font-size: .8rem; padding-inline: .15rem; }
}
</style>
