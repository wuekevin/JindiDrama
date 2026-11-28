import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { LS } from '@/bindings'
import { DEFAULT_DANMAKU } from '@/player/danmaku'
import { useSettingsStore } from './player'

describe('restoring danmaku preferences', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('recovers invalid fields and preserves other player settings without writing on read', () => {
    const raw = '{"speed":1.25,"volume":37,"danmaku":{"enabled":"false","area":"off","opacity":0,"fontSize":24,"speed":"fast","density":"max","hotOnly":1,"blocked":null}}'
    localStorage.setItem(LS.player, raw)
    const player = useSettingsStore()
    expect(player.danmaku).toEqual({ ...DEFAULT_DANMAKU, fontSize: 24 })
    expect(player.speed).toBe(1.25)
    expect(player.volume).toBe(37)
    expect(localStorage.getItem(LS.player)).toBe(raw)
  })

  it.each([
    { blocked: [], expected: [], speed: 0.5 },
    { blocked: ['有效', 42, null, {}, ' ', '第二个'], expected: ['有效', '第二个'], speed: 2 },
  ])('retains valid words from $blocked', ({ blocked, expected, speed }) => {
    const saved = { enabled: false, area: 'bottom', opacity: 20, fontSize: 28, speed, density: 'high', hotOnly: true }
    localStorage.setItem(LS.player, JSON.stringify({ danmaku: { ...saved, blocked } }))
    expect(useSettingsStore().danmaku).toEqual({ ...saved, blocked: expected })
  })

  it('restores slider values to supported increments', () => {
    localStorage.setItem(LS.player, '{"danmaku":{"opacity":20.5,"fontSize":24.5,"speed":0.99}}')
    expect(useSettingsStore().danmaku).toMatchObject({ opacity: 21, fontSize: 25, speed: 1 })
  })
})
