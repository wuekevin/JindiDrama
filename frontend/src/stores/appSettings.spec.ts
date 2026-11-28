import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { useAppSettings, normalizeKey } from './appSettings'
describe('app settings', () => {
  beforeEach(() => { localStorage.clear(); setActivePinia(createPinia()) })
  it('normalizes key combos', () => { expect(normalizeKey({ key: 's', ctrlKey: true, shiftKey: false, altKey: false, metaKey: false })).toBe('Ctrl + S'); expect(normalizeKey({ key: ' ', ctrlKey: false, shiftKey: false, altKey: false, metaKey: false })).toBe('空格'); expect(normalizeKey({ key: 'Control', ctrlKey: true, shiftKey: false, altKey: false, metaKey: false })).toBeNull() })
  it('rebind detects conflicts', () => { const a = useAppSettings(); expect(a.rebind('danmaku', 'F')).toBe('全屏 / 退出全屏'); expect(a.s.shortcuts.danmaku).toBe('D'); expect(a.rebind('danmaku', 'B')).toBeNull(); expect(a.s.shortcuts.danmaku).toBe('B') })
  it('retains modified Enter and repairs legacy Tab when its default is free', () => {
    localStorage.setItem('jindi.settings.v1', JSON.stringify({
      shortcuts: { playPause: 'Ctrl + Tab', next: '空格', screenshot: 'Ctrl + Enter', danmaku: 'Tab' },
    }))
    const { shortcuts } = useAppSettings().s
    expect(shortcuts).toMatchObject({ playPause: '', next: '空格', screenshot: 'Ctrl + Enter', danmaku: 'D' })
    expect(normalizeKey({ key: 'Enter', ctrlKey: true, shiftKey: false, altKey: false, metaKey: false })).toBe('Ctrl + Enter')
    expect(normalizeKey({ key: '\u0013', code: 'KeyS', ctrlKey: true, shiftKey: false, altKey: false, metaKey: false })).toBe('Ctrl + S')
  })
  it('restores legacy WebKit control characters as letter shortcuts', () => {
    localStorage.setItem('jindi.settings.v1', JSON.stringify({ shortcuts: { screenshot: 'Ctrl + \u0013' } }))
    expect(useAppSettings().s.shortcuts.screenshot).toBe('Ctrl + S')
  })
  it.each([0, 79, 221, 800, '120', null, true])('recovers invalid saved scale %s', dpi => {
    const raw = JSON.stringify({ dpi, theme: 'light', fontSize: '大', startPage: '我的收藏' })
    localStorage.setItem('jindi.settings.v1', raw)
    expect(useAppSettings().s).toMatchObject({ dpi: 100, theme: 'light', fontSize: '大', startPage: '我的收藏' })
    expect(document.documentElement.style.getPropertyValue('--user-zoom')).toBe('1')
    expect(localStorage.getItem('jindi.settings.v1')).toBe(raw)
  })
  it.each([80, 150, 220])('keeps supported saved scale %s', dpi => {
    localStorage.setItem('jindi.settings.v1', JSON.stringify({ dpi }))
    expect(useAppSettings().s.dpi).toBe(dpi)
    expect(document.documentElement.style.getPropertyValue('--user-zoom')).toBe(String(dpi / 100))
  })
  it('applies system changes only in system mode and unsubscribes on disposal', async () => {
    const query = Object.assign(new EventTarget(), { matches: false })
    const unsubscribe = vi.spyOn(query, 'removeEventListener')
    const raw = JSON.stringify({ theme: 'system' })
    localStorage.setItem('jindi.settings.v1', raw)
    vi.stubGlobal('matchMedia', () => query)
    try {
      const settings = useAppSettings()
      expect(document.documentElement.dataset.theme).toBe('dark')
      query.matches = true
      query.dispatchEvent(new Event('change'))
      expect(document.documentElement.dataset.theme).toBe('light')
      expect(localStorage.getItem('jindi.settings.v1')).toBe(raw)
      settings.s.theme = 'light'
      await nextTick()
      query.matches = false
      query.dispatchEvent(new Event('change'))
      expect(document.documentElement.dataset.theme).toBe('light')
      settings.s.theme = 'system'
      await nextTick()
      expect(document.documentElement.dataset.theme).toBe('dark')
      settings.$dispose()
      expect(unsubscribe).toHaveBeenCalledWith('change', expect.any(Function))
      query.matches = true
      query.dispatchEvent(new Event('change'))
      expect(document.documentElement.dataset.theme).toBe('dark')
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('reset restores defaults', () => { const a = useAppSettings(); a.s.theme = 'light'; a.reset(); expect(a.s.theme).toBe('dark') })
})
