import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { DEFAULT_DANMAKU, type DanmakuSettings } from '@/player/danmaku'
import { loadCachedSetting, saveSetting, LS } from '@/bindings'
import { DEFAULT_PLAYBACK_VOLUME, isPlaybackSpeed, normalizePlaybackVolume } from '@/player/preferences'
import { normalizeDemoQuality } from '@/player/demoMedia'
import { useAppSettings } from './appSettings'
const KEY = LS.player

function restoreDanmaku(value: unknown): DanmakuSettings {
  const saved = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Partial<Record<keyof DanmakuSettings, unknown>>
    : {}
  const restoreSlider = (value: unknown, min: number, max: number, fallback: number, step = 1) => {
    if (typeof value !== 'number' || !(value >= min && value <= max)) return fallback
    return min + Math.round((value - min) / step) * step
  }
  return {
    enabled: typeof saved.enabled === 'boolean' ? saved.enabled : DEFAULT_DANMAKU.enabled,
    area: saved.area === 'full' || saved.area === 'top' || saved.area === 'bottom' ? saved.area : DEFAULT_DANMAKU.area,
    opacity: restoreSlider(saved.opacity, 20, 100, DEFAULT_DANMAKU.opacity),
    fontSize: restoreSlider(saved.fontSize, 12, 28, DEFAULT_DANMAKU.fontSize),
    speed: restoreSlider(saved.speed, 0.5, 2, DEFAULT_DANMAKU.speed, 0.25),
    density: saved.density === 'low' || saved.density === 'mid' || saved.density === 'high'
      ? saved.density : DEFAULT_DANMAKU.density,
    hotOnly: typeof saved.hotOnly === 'boolean' ? saved.hotOnly : DEFAULT_DANMAKU.hotOnly,
    blocked: Array.isArray(saved.blocked)
      ? saved.blocked.filter((word): word is string => typeof word === 'string' && word.trim() !== '')
      : [...DEFAULT_DANMAKU.blocked],
  }
}

export const useSettingsStore = defineStore('playerSettings', () => {
  const preferences = useAppSettings().s
  const defaultSpeed = preferences.defaultSpeed
  let init: { danmaku?: unknown; speed: number; quality: string; volume: number } = { speed: defaultSpeed, quality: preferences.defaultQuality, volume: DEFAULT_PLAYBACK_VOLUME }
  try { const r = loadCachedSetting(KEY); if (r) init = { ...init, ...JSON.parse(r) } } catch { /* ignore */ }
  const danmaku = ref(restoreDanmaku(init.danmaku))
  const speed = ref(isPlaybackSpeed(init.speed) ? init.speed : defaultSpeed); const quality = ref(normalizeDemoQuality(init.quality)); const volume = ref(normalizePlaybackVolume(init.volume))
  watch([danmaku, speed, quality, volume], () => saveSetting(LS.player, { danmaku: danmaku.value, speed: speed.value, quality: quality.value, volume: volume.value }), { deep: true })
  const addBlock = (w: string) => { const t = w.trim(); if (!t) return false; if (danmaku.value.blocked.includes(t)) return false; danmaku.value.blocked = [...danmaku.value.blocked, t]; return true }
  const removeBlock = (w: string) => { danmaku.value.blocked = danmaku.value.blocked.filter((x) => x !== w) }
  return { danmaku, speed, quality, volume, addBlock, removeBlock }
})
