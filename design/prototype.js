// Автономный макет. Нет запросов, записи на диск и чтения буфера обмена.
// Только фиктивные записи ниже могут попасть в разметку. Введённый текст остаётся в input.
'use strict'

const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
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
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
  moon: 'M20.8 14.8a9.4 9.4 0 0 1-11.6-11.6 9 9 0 1 0 11.6 11.6Z',
  file: 'M6 2h8l5 5v15H5V2ZM14 2v6h5M10 12v6l5-3Z',
}
function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[name]}"/></svg>`
}
all('i[data-icon]').forEach(node => { node.outerHTML = icon(node.dataset.icon) })

const sampleURL = 'https://youtu.be/YtExample01'
const title = 'Озеро в горах. Рассвет на воде'
const options = [
  { label: '2160p', detail: '4K для большого экрана', estimate: '≈ 1,2 ГБ', size: '1,2 ГБ' },
  { label: '1440p', detail: 'Очень чёткое видео', estimate: '≈ 670 МБ', size: '665 МБ' },
  { label: '1080p', detail: 'Хорошо для компьютера', estimate: '≈ 320 МБ', size: '318 МБ' },
  { label: '720p', detail: 'Занимает меньше места', estimate: '≈ 145 МБ', size: '148 МБ' },
  { label: 'Только аудио', detail: 'Звук без видео', estimate: '≈ 12 МБ', size: '12 МБ' },
]
const folders = ['Загрузки', 'Видео', 'Рабочий стол']
const input = $('#url')
const modal = $('#modal')
let folder = folders[0]
let template = '{title}'
let selected = null
let records = []
let tasks = []
let paused = false
let serial = 0
let probeTimer
let activeTab = 'home'
let dark = matchMedia('(prefers-color-scheme: dark)').matches

function button(action, text, style = 'secondary', id = '') {
  return `<button type="button" class="${style}" data-action="${action}" data-id="${id}">${text}</button>`
}
function announce(text) {
  $('#announcement').textContent = text
}
function theme() {
  document.documentElement.classList.toggle('dark', dark)
  const label = dark ? 'Светлая тема' : 'Тёмная тема'
  $('#theme').innerHTML = icon(dark ? 'sun' : 'moon') + `<span>${label}</span>`
  $('#theme').setAttribute('aria-label', label)
}
$('#theme').onclick = () => { dark = !dark; theme() }
theme()

function switchTab(id, focus = true) {
  activeTab = id
  for (const tab of all('[role="tab"]')) {
    const current = tab.id === 'tab-' + id
    tab.setAttribute('aria-selected', String(current))
    tab.tabIndex = current ? 0 : -1
    $('#' + tab.getAttribute('aria-controls')).hidden = !current
  }
  if (id === 'history') renderHistory()
  compact()
  if (focus) $('#tab-' + id).focus()
  window.scrollTo(0, 0)
}
const tabs = all('[role="tab"]')
tabs.forEach((tab, index) => {
  tab.onclick = () => switchTab(tab.getAttribute('aria-controls'))
  tab.onkeydown = event => {
    const to = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key]
    if (to === undefined) return
    event.preventDefault()
    tabs[(to + tabs.length) % tabs.length].click()
  }
})
$('#back').onclick = () => switchTab('home')

function folderButtons() {
  for (const name of all('.folder-name')) name.textContent = `«${folder}»`
  for (const node of all('.destination')) {
    node.querySelector('span').textContent = `Папка «${folder}»`
    node.setAttribute('aria-label', `Изменить папку сохранения. Сейчас «${folder}»`)
  }
}
function layout() {
  const empty = !$('#result').innerHTML && !tasks.length
  $('#starter').hidden = !empty
  $('#home').classList.toggle('welcome', empty)
  $('#rights').hidden = !empty || !!input.value.trim()
  $('#under').hidden = !empty || !!input.value.trim()
  $('#clear').hidden = !input.value
  $('#paste').hidden = !!input.value.trim()
  $('#paste').className = tasks.length ? 'secondary' : 'primary'
  input.placeholder = tasks.length ? 'Ссылка на следующее видео' : 'Ссылка на видео YouTube'
  folderButtons()
}
function setEditor(value) {
  clearTimeout(probeTimer)
  input.value = value
  selected = null
  input.setAttribute('aria-invalid', 'false')
  $('#feedback').textContent = ''
  $('#result').innerHTML = ''
  $('#editor').hidden = false
  layout()
}
function failure(kind) {
  const [headline, explanation, action, label] = {
    offline: ['Нет соединения с интернетом', 'Проверьте Wi-Fi или кабель. Ссылка осталась в поле.', 'retry', 'Повторить'],
    restricted: ['YouTube просит войти в аккаунт', 'Здесь можно скачать только видео, доступное без входа. Иногда YouTube также просит подтвердить, что вы человек.', 'another', 'Другая ссылка'],
    playlist: ['Нужна ссылка на одно видео', 'Откройте ролик из списка и скопируйте ссылку под ним.', 'another', 'Другая ссылка'],
    outdated: ['Не удалось прочитать данные видео', 'Возможно, загрузчик устарел. Проверьте его обновления в настройках.', 'diagnose', 'К обновлению загрузчика'],
  }[kind]
  $('#result').innerHTML = `<section class="callout error" role="alert">
    <h2>${headline}</h2><p>${explanation}</p>
    <div class="actions">${button(action, label, 'primary')}${button('help', 'Где взять ссылку?', 'text')}</div>
  </section>`
  layout()
}
function probe() {
  setEditor(input.value)
  const value = input.value.trim()
  if (!value) return
  let url
  try { url = new URL(value) } catch { /* Подсказка ниже */ }
  const host = url?.hostname.replace(/^(www|m|music)\./, '')
  const validSite = url && ['https:', 'http:'].includes(url.protocol) && ['youtube.com', 'youtu.be'].includes(host)
  const video = validSite && (host === 'youtu.be' ? url.pathname.slice(1)
    : url.pathname === '/watch' ? url.searchParams.get('v')
      : url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1])
  if (!video || !/^[a-zA-Z0-9_-]{11}$/.test(video)) {
    probeTimer = setTimeout(() => {
      if (validSite && /^\/(playlist|channel|@)/.test(url.pathname)) return failure('playlist')
      input.setAttribute('aria-invalid', 'true')
      $('#feedback').textContent = 'Нужна ссылка на видео YouTube. Под роликом нажмите «Поделиться», затем «Копировать».'
      $('#result').innerHTML = `<div class="actions">${button('another', 'Исправить ссылку', 'primary')}${button('help', 'Показать подсказку', 'text')}</div>`
      layout()
    }, 360)
    return
  }
  $('#result').innerHTML = '<p role="status" class="flow"><span class="spinner"></span>Ищем видео и варианты качества…</p>'
  layout()
  probeTimer = setTimeout(quality, 720)
}
input.addEventListener('input', probe)
$('#clear').onclick = () => { setEditor(''); input.focus() }
$('#paste').onclick = () => { input.value = sampleURL; input.focus(); probe() }

function frame(src = 'assets/film.webp', showDuration = true) {
  return `<div class="frame"><img src="${src}" alt="">${showDuration ? '<time datetime="PT12M48S">12:48</time>' : ''}</div>`
}
function quality() {
  selected = null
  $('#result').innerHTML = `
    <div class="intro">
      ${frame()}
      <div><h1>${title}</h1><p>Дневник путешествий</p></div>
    </div>
    <fieldset><legend>Выберите качество</legend>
      <div class="options">${options.map((q, i) => `
        <label class="choice">
          <input type="radio" name="quality" value="${i}">
          <strong>${q.label}</strong><span class="description">${q.detail}</span>
          <span class="size">${q.estimate}</span>
        </label>`).join('')}</div>
    </fieldset>
    <div class="pair">
      <button type="button" data-action="folder" class="text destination">${icon('folder')}<span></span>${icon('chevron')}</button>
      <button type="button" class="primary" id="submit" data-action="start" disabled>${icon('download')}Скачать</button>
    </div>
    <p id="duplicate" class="warning" role="alert"></p>`
  layout()
  announce(`Видео найдено. ${title}. Выберите качество.`)
}
$('#result').onchange = ({ target }) => {
  if (target.name !== 'quality') return
  selected = Number(target.value)
  $('#duplicate').textContent = ''
  submitLabel()
}
function submitLabel() {
  if (!$('#submit') || selected === null) return
  $('#submit').disabled = false
  $('#submit').innerHTML = icon('download') + (tasks.some(isBusy)
    ? 'Добавить в очередь' : selected === 4 ? 'Скачать аудио' : 'Скачать видео')
}

function filename(index, pattern = template) {
  const pieces = { title, id: 'YtExample01', quality: options[index].label, date: '2026-10-19' }
  return pattern.replace(/\{(title|id|quality|date)\}/g, (_, key) => pieces[key]) + (index === 4 ? '.m4a' : '.mp4')
}
// Имена из поля шаблона вставляются в DOM исключительно через textContent.
function setNames(root, items) {
  for (const item of items) {
    const node = root.querySelector('[data-file="' + item.id + '"]')
    if (node) node.textContent = item.name
  }
}
function makeTask(index, phase, percent = 0) {
  return {
    index, phase, percent, folder, id: ++serial, name: filename(index),
    label: options[index].label, size: options[index].size, thumbnail: 'assets/film.webp',
  }
}
function isBusy(task) {
  return ['queued', 'downloading', 'merging'].includes(task.phase)
}
function current() {
  return tasks.find(task => ['downloading', 'merging'].includes(task.phase))
}
function runNext() {
  if (paused && !tasks.some(isBusy)) paused = false
  if (!current() && !paused) {
    const next = tasks.find(task => task.phase === 'queued')
    if (next) {
      next.phase = 'downloading'
      next.folder = folder
      next.name = filename(next.index)
    }
  }
  renderTasks()
}
function compact() {
  const busy = tasks.some(isBusy)
  $('#back').hidden = activeTab === 'home' || !busy
  if (!busy) return
  const item = current()
  const state = paused ? 'Очередь ждёт продолжения'
    : item?.phase === 'merging' ? 'Соединяем видео и звук' : `Скачиваем ${item?.percent ?? 0} %`
  $('#back').innerHTML = state + '<span>К загрузкам</span>'
}
function drawTask(t) {
  const action = (key, label, style) => button(key, label, style, t.id)
  const cancel = action('cancel', 'Отменить', 'text')
  const hide = action('hide', 'Скрыть', 'text')
  const preview = `<div class="intro">${frame(t.thumbnail)}<div><h3>${title}</h3><p>${t.label}</p></div></div>`
  let body
  switch (t.phase) {
    case 'done':
      body = `<div class="done-row">
        ${frame(t.thumbnail, false)}
        <div class="done-info">
          <h3 class="check">${icon('done')}Файл сохранён</h3>
          <strong data-file="${t.id}"></strong>
          <p class="path">${t.label} · ${t.size} · Папка «${t.folder}»</p>
        </div>
        <div class="actions done-actions">
          ${hide}
          ${action('reveal', icon('folder') + 'Показать в папке', 'primary')}
        </div>
      </div>`
      break
    case 'queued':
      body = `<div class="pair"><div class="record-main">${frame(t.thumbnail, false)}<div><h3>${title}</h3><p>${t.label}. ${paused ? 'В очереди' : 'Ждёт своей очереди'}</p></div></div>${cancel}</div>`
      break
    case 'downloading':
      body = `${preview}
        <div class="pair"><strong>Скачиваем</strong><strong id="percent">${t.percent} %</strong></div>
        <progress max="100" value="${t.percent}" aria-label="Скачивание"></progress>
        <div class="pair"><p id="eta">Осталось около ${Math.ceil((100 - t.percent) / 10)} с</p>${cancel}</div>`
      break
    case 'merging':
      body = `${preview}<div class="pair"><p class="flow"><span class="spinner"></span>Соединяем видео и звук…</p>${cancel}</div>`
      break
    case 'failed':
      body = `<h3>Не хватает места на диске</h3><p>${title}, ${t.label}</p>
        <p>Освободите место и нажмите «Повторить». Скачанная часть файла сохранена.</p>
        <div class="actions">${action('retry-download', 'Повторить', 'primary')}${hide}</div>`
      break
    case 'cancelled':
      body = `<div class="pair"><h3>Загрузка отменена</h3>${hide}</div><p>${title}, ${t.label}. ${t.percent ? 'Скачанная часть удалена.' : 'Файл не создан.'}</p>`
  }
  return `<article class="task ${t.phase}">${body}</article>`
}
function renderTasks() {
  const focused = document.activeElement.closest('#tasks button')
  const banner = paused ? `<div class="callout"><h3>Продолжить после перезапуска?</h3>
    <p>Загрузки начнутся, когда вы нажмёте «Продолжить».</p>
    <div class="actions">${button('resume', 'Продолжить', 'primary')}</div></div>` : ''
  const order = { downloading: 0, merging: 0, queued: 1, failed: 2, done: 3, cancelled: 3 }
  const list = [...tasks].sort((a, b) => order[a.phase] - order[b.phase])
  $('#tasks').innerHTML = !list.length ? '' :
    '<h2 tabindex="-1">Мои загрузки</h2>' + banner + list.map(drawTask).join('')
  setNames($('#tasks'), list)
  if (focused && activeTab === 'home') {
    const replacement = all('#tasks button').find(b => b.dataset.id === focused.dataset.id && b.dataset.action === focused.dataset.action)
    const nextFocus = replacement || $('#tasks h2') || input
    nextFocus.focus({ preventScroll: true })
  }
  submitLabel()
  compact()
  layout()
}
function finish(item) {
  item.phase = 'done'
  records.unshift({ ...item })
  if (activeTab === 'history') renderHistory()
  announce(`Файл сохранён в папке «${item.folder}».`)
  runNext()
}
// Время ускорено исключительно для демонстрации. В приложении состояние приходит из очереди Rust.
setInterval(() => {
  const item = current()
  if (!item || modal.open) return
  if (item.phase === 'merging') {
    if (--item.wait <= 0) finish(item)
    return
  }
  item.percent = Math.min(100, item.percent + 2)
  if (item.percent === 100) {
    if (item.index === 4) return finish(item)
    item.phase = 'merging'
    item.wait = 7
    announce('Соединяем видео и звук.')
    renderTasks()
    return
  }
  $('#tasks progress').value = item.percent
  $('#percent').textContent = item.percent + ' %'
  $('#eta').textContent = `Осталось около ${Math.ceil((100 - item.percent) / 10)} с`
  compact()
}, 200)

function renderHistory() {
  $('#clean').hidden = !records.length
  $('#records').innerHTML = records.length ? records.map(r => `
    <article class="record">
      <div class="record-main">
        ${frame(r.thumbnail, false)}
        <div class="record-details">
          <h2 data-file="${r.id}"></h2>
          <p>${r.label} · ${r.size} · Папка «${r.folder}» · ${r.when || 'Только что'}</p>
          ${r.missing ? '<p class="warning">Файл переместили или удалили.</p>' : ''}
        </div>
        <div class="actions record-actions">
          ${r.missing ? '' : button('reveal', icon('folder') + 'Показать в папке', 'secondary', r.id)}
          ${button('remove', 'Убрать из истории', 'text', r.id)}
        </div>
      </div>
    </article>`).join('')
    : `<section class="callout"><h2>История пока пуста</h2><p>Скачайте первое видео, и оно появится здесь.</p>
        ${button('home', 'К загрузкам', 'text')}</section>`
  setNames($('#records'), records)
}
function openModal(heading, content, actions) {
  modal.innerHTML = `<h2 id="modal-title">${heading}</h2>${content}<div class="actions">${actions}</div>`
  modal.showModal()
}
function chooseFolder() {
  openModal('Куда сохранять файлы?', `
    <p>Папка изменится и для тех загрузок, которые ещё ждут в очереди.</p>
    <div class="options">${folders.map((name, i) => `
      <label class="choice"><input type="radio" name="folder" value="${i}" ${name === folder ? 'checked' : ''}>${icon('folder')}${name}</label>`).join('')}
    </div>
    <p class="hint">В макете показаны примеры папок. В приложении откроется системное окно выбора.</p>`,
    button('close', 'Отмена', 'text') + button('save-folder', 'Выбрать папку', 'primary'))
}
function showRecord(id) {
  const record = records.find(r => r.id === id) || tasks.find(t => t.id === id)
  if (!record) return
  openModal(`Папка «${record.folder}»`,
    `<div class="flow file">${icon('file')}<strong data-file="${id}"></strong></div>
     <p>В приложении здесь откроется папка с файлом. Этот пример существует только в макете.</p>`,
    button('close', 'Закрыть', 'primary'))
  setNames(modal, [record])
}
function previewTemplate() {
  const value = $('#template').value
  const rest = value.replace(/\{(title|id|quality|date)\}/g, '')
  const correct = value !== rest && !/[{}]/.test(rest)
  $('#template-example').textContent = correct ? 'Пример — ' + filename(2, value) : 'Проверьте скобки и укажите хотя бы одну переменную из списка.'
  $('#template-example').classList.toggle('warning', !correct)
  $('#saved').textContent = ''
  return correct
}
$('#template').oninput = previewTemplate
$('#attempts').oninput = () => { $('#saved').textContent = '' }
previewTemplate()

document.addEventListener('click', event => {
  const control = event.target.closest('button[data-action]')
  if (!control) return
  const id = Number(control.dataset.id)
  const item = tasks.find(t => t.id === id)
  switch (control.dataset.action) {
    case 'help':
      openModal('Где взять ссылку на видео?', `
        <ol>
          <li>Откройте нужное видео на YouTube.</li>
          <li>Под видео нажмите <strong>«Поделиться»</strong>, затем <strong>«Копировать»</strong>.</li>
          <li>Вернитесь в tube-leak и нажмите <strong>«Вставить ссылку»</strong>.</li>
        </ol>
        <p class="hint">Можно также щёлкнуть в поле правой кнопкой мыши и выбрать «Вставить».</p>`,
        button('close', 'Понятно', 'primary'))
      break
    case 'close': modal.close(); break
    case 'folder': chooseFolder(); break
    case 'save-folder':
      folder = folders[Number($('input[name="folder"]:checked').value)]
      modal.close()
      folderButtons()
      announce(`Выбрана папка «${folder}».`)
      break
    case 'retry': input.focus(); probe(); break
    case 'another': input.focus(); input.select(); break
    case 'diagnose':
      switchTab('settings')
      $('#diagnostics').open = true
      $('#diagnostics button').focus()
      break
    case 'start':
      if (selected === null) return
      if (tasks.some(t => t.index === selected && isBusy(t))) {
        $('#duplicate').textContent = `«${title}», ${options[selected].label} уже в очереди. Второй раз добавлять не нужно.`
        return
      }
      tasks.push(makeTask(selected, 'queued'))
      setEditor('')
      runNext()
      announce(tasks.filter(isBusy).length > 1 || paused ? 'Добавлено в очередь.' : 'Загрузка началась.')
      $('#tasks h2').focus()
      break
    case 'cancel':
      item.phase = 'cancelled'
      announce('Загрузка отменена.')
      runNext()
      break
    case 'hide':
      tasks = tasks.filter(t => t.id !== id)
      renderTasks()
      break
    case 'retry-download': item.phase = 'queued'; runNext(); break
    case 'resume': paused = false; runNext(); break
    case 'home': switchTab('home'); break
    case 'reveal': showRecord(id); break
    case 'remove':
      records = records.filter(r => r.id !== id)
      renderHistory()
      $('#history h1').focus()
      announce('Запись убрана из истории. Файл не удалён.')
      break
    case 'clean':
      openModal('Очистить историю?', '<p>Записи исчезнут из списка. Файлы останутся на компьютере.</p>',
        button('close', 'Отмена') + button('clean-confirm', 'Очистить историю', 'primary destructive'))
      break
    case 'clean-confirm':
      records = []
      modal.close()
      renderHistory()
      $('#history h1').focus()
      announce('История очищена.')
      break
    case 'update': $('#update-text').textContent = 'В макете проверка обновлений отключена.'; break
    case 'loader': $('#loader').textContent = 'В макете показан пример проверки.'; break
    case 'save':
      if (!previewTemplate()) return $('#template').focus()
      if (!$('#attempts').value || !$('#attempts').checkValidity()) {
        $('#saved').textContent = 'Введите целое число от 1 до 20.'
        return $('#attempts').focus()
      }
      template = $('#template').value
      $('#saved').textContent = 'Настройки сохранены до закрытия макета.'
      break
    case 'reset':
      $('#template').value = template = '{title}'
      $('#attempts').value = '8'
      previewTemplate()
      $('#saved').textContent = 'Исходные значения восстановлены.'
      break
  }
})

function scene(kind) {
  paused = kind === 'resume'
  tasks = []
  switchTab('home', false)
  setEditor('')
  renderTasks()
  switch (kind) {
    case 'home': break
    case 'quality':
      setEditor(sampleURL)
      quality()
      break
    case 'bad':
      input.value = 'Озеро в горах'
      probe()
      break
    case 'offline':
    case 'restricted':
    case 'outdated':
      setEditor(sampleURL)
      failure(kind)
      break
    case 'queue':
    case 'resume':
      tasks = [makeTask(2, paused ? 'queued' : 'downloading', paused ? 0 : 36), makeTask(4, 'queued')]
      renderTasks()
      break
    case 'disk':
      tasks = [makeTask(2, 'failed', 46)]
      renderTasks()
      break
    case 'prepare':
      $('#starter').hidden = $('#editor').hidden = true
      $('#result').innerHTML = `<div class="callout"><div class="intro">
        <img src="icons/tube-leak.svg" alt="" width="68" height="68">
        <div><h2>Готовим программу к работе</h2><p>При первом запуске это может занять около минуты.</p></div>
        </div><progress aria-label="Подготовка"></progress></div>`
      probeTimer = setTimeout(() => { setEditor(''); announce('Можно вставить ссылку.') }, 4800)
      break
    case 'done':
      tasks = [makeTask(2, 'done', 100)]
      finish(tasks[0])
      break
    case 'archive':
    case 'missing':
      records = [
        { ...makeTask(2, 'done'), when: 'Сегодня', missing: kind === 'missing' },
        { ...makeTask(4, 'done'), name: 'Шум дождя в сосновом лесу.m4a', thumbnail: 'assets/rain.svg', when: 'Вчера' },
        { ...makeTask(3, 'done'), name: 'Прогулка по набережной.mp4', thumbnail: 'assets/promenade.svg', when: 'Три дня назад' },
      ]
      switchTab('history', false)
      break
  }
}
$('#scenario').onchange = event => {
  scene(event.target.value)
  event.target.value = ''
}
layout()

