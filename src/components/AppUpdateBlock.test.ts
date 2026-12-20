import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const checkMock = vi.fn()
vi.mock('@tauri-apps/plugin-updater', () => ({ check: (...args: unknown[]) => checkMock(...args) }))

const { default: AppUpdateBlock } = await import('./AppUpdateBlock.vue')

beforeEach(() => {
  checkMock.mockReset()
  Reflect.set(globalThis, 'isTauri', true)
})
afterEach(() => { Reflect.deleteProperty(globalThis, 'isTauri') })

describe('manual application updates', () => {
  it('checks at startup and reports when the installed version is current', async () => {
    checkMock.mockResolvedValueOnce(null)
    const wrapper = mount(AppUpdateBlock, { props: { currentVersion: '0.1.3', queueBusy: false } })
    await flushPromises()
    expect(checkMock).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('У вас последняя версия')
    wrapper.unmount()
  })

  it('offers a found update at startup but waits for consent and an empty queue', async () => {
    const close = vi.fn().mockResolvedValue(undefined)
    const downloadAndInstall = vi.fn().mockResolvedValue(undefined)
    checkMock.mockResolvedValueOnce({ version: '0.1.4', body: 'Исправления', close, downloadAndInstall })
    const wrapper = mount(AppUpdateBlock, { props: { currentVersion: '0.1.3', queueBusy: true } })
    await flushPromises()
    expect(wrapper.text()).toContain('Доступна версия 0.1.4')
    const prompt = document.body.querySelector('.app-update-prompt')
    expect(prompt?.textContent).toContain('Доступна версия 0.1.4')
    expect(downloadAndInstall).not.toHaveBeenCalled()
    expect(wrapper.findAll('button')[1]?.attributes('disabled')).toBeDefined()
    await wrapper.setProps({ queueBusy: false })
    await wrapper.findAll('button')[1]?.trigger('click')
    await flushPromises()
    expect(downloadAndInstall).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('Обновление установлено')
    expect(document.body.querySelector('.app-update-prompt')).toBeNull()
    wrapper.unmount()
  })
})
