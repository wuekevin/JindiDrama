import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { defineComponent, h, ref } from 'vue'
import { useSettingsStore } from '@/stores/player'
import { useLibraryStore } from '@/stores/library'
import { normalizeDemoQuality } from './demoMedia'
import { backoffMs, demoSources, resolveMediaMode, usePlayer, MAX_AUTO_RETRY } from './usePlayer'
afterEach(() => { delete (window as any).__JD_MEDIA })
describe('player helpers', () => {
  it('exponential backoff', () => { expect([0, 1, 2].map(backoffMs)).toEqual([500, 1000, 2000]); expect(MAX_AUTO_RETRY).toBe(2) })
  it('demo sources rotate over 3 clips and offer webm + mp4', () => { const s = demoSources(4); expect(s.map((x) => x.type)).toEqual(['video/webm', 'video/mp4']); expect(demoSources(1).at(0)!.src).not.toBe(demoSources(2).at(0)!.src); expect(demoSources(3).at(0)!.src).toBe(demoSources(6).at(0)!.src) })
  it('migrates stored quality labels to supported media variants', () => {
    expect(normalizeDemoQuality('标清 480P')).toBe('流畅')
    expect(normalizeDemoQuality('蓝光 4K')).toBe('高清')
    expect(normalizeDemoQuality(undefined)).toBe('高清')
  })
  it('media mode: setting and test override', () => { expect(resolveMediaMode('demo')).toBe('demo'); expect(resolveMediaMode('sim')).toBe('sim'); (window as any).__JD_MEDIA = 'sim'; expect(resolveMediaMode('demo')).toBe('sim') })
})

it('uses the desktop playback ticket and ignores a late ticket after switching episodes', async () => {
  vi.useFakeTimers()
  type Ticket = { sources: ReturnType<typeof demoSources> }
  let finishFirst!: (ticket: Ticket) => void
  const first = new Promise<Ticket>((resolve) => { finishFirst = resolve })
  const second = { sources: demoSources(2) }
  const resolvePlayback = vi.fn()
    .mockReturnValueOnce(first)
    .mockResolvedValueOnce(second)
  vi.stubGlobal('go', { app: { App: { ResolvePlayback: resolvePlayback } } })
  const episode = ref(1)
  let player!: ReturnType<typeof usePlayer>
  const wrapper = mount(defineComponent({
    setup() {
      player = usePlayer(ref('d16'), episode, { mode: 'demo', autoplay: false })
      return () => h('div')
    },
  }), { global: { plugins: [createPinia()] } })
  try {
    player.load()
    await vi.advanceTimersByTimeAsync(260)
    episode.value = 2
    await vi.advanceTimersByTimeAsync(260)
    expect(resolvePlayback.mock.calls).toEqual([['d16', 1], ['d16', 2]])
    expect(player.sources.value).toEqual(second.sources)
    finishFirst({ sources: demoSources(1) })
    await vi.advanceTimersByTimeAsync(0)
    expect(player.sources.value).toEqual(second.sources)
  } finally {
    wrapper.unmount()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})

it('selects the quality from the desktop ticket and ignores a superseded quality request', async () => {
  vi.useFakeTimers()
  const hd = demoSources(1)
  const sd = demoSources(1, '流畅')
  let finishFirst!: (ticket: { sources: typeof hd }) => void
  const first = new Promise<{ sources: typeof hd }>((resolve) => { finishFirst = resolve })
  const resolvePlayback = vi.fn().mockReturnValueOnce(first).mockResolvedValue({ sources: [...hd, ...sd] })
  vi.stubGlobal('go', { app: { App: { ResolvePlayback: resolvePlayback, SaveSetting: vi.fn().mockResolvedValue(undefined) } } })
  const pinia = createPinia()
  const settings = useSettingsStore(pinia)
  const noManualQuality = localStorage.getItem('jindi.player.v1')
  settings.quality = '高清'
  let player!: ReturnType<typeof usePlayer>
  const wrapper = mount(defineComponent({
    setup() {
      player = usePlayer(ref('d1'), ref(1), { mode: 'demo', autoplay: false })
      return () => h('div')
    },
  }), { global: { plugins: [pinia] } })
  try {
    player.load()
    await vi.advanceTimersByTimeAsync(260)
    settings.quality = '流畅'
    await vi.advanceTimersByTimeAsync(260)
    expect(player.sources.value).toEqual(sd)
    finishFirst({ sources: hd })
    await vi.advanceTimersByTimeAsync(0)
    expect(player.sources.value).toEqual(sd)
    expect(resolvePlayback.mock.calls).toEqual([['d1', 1], ['d1', 1]])
  } finally {
    wrapper.unmount()
    if (noManualQuality === null) localStorage.removeItem('jindi.player.v1')
    else localStorage.setItem('jindi.player.v1', noManualQuality)
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})

it.each([
  { position: 0, changeDuringLoad: false },
  { position: 6, changeDuringLoad: false },
  { position: 6, changeDuringLoad: true },
])('loads desktop media after leaving the ended state at $position seconds with another quality change: $changeDuringLoad', async ({ position, changeDuringLoad }) => {
  vi.useFakeTimers()
  const sources = [...demoSources(1), ...demoSources(1, '流畅')]
  const resolvePlayback = vi.fn().mockResolvedValue({ sources })
  vi.stubGlobal('go', { app: { App: { ResolvePlayback: resolvePlayback, SaveSetting: vi.fn().mockResolvedValue(undefined) } } })
  const previousSettings = localStorage.getItem('jindi.player.v1')
  const pinia = createPinia()
  const settings = useSettingsStore(pinia)
  settings.quality = '高清'
  const record = vi.spyOn(useLibraryStore(pinia), 'record').mockImplementation(() => {})
  const media = document.createElement('video')
  const load = vi.spyOn(media, 'load').mockImplementation(() => { media.currentTime = 0 })
  vi.spyOn(media, 'pause').mockImplementation(() => {})
  vi.spyOn(media, 'play').mockResolvedValue()
  Object.defineProperties(media, {
    duration: { value: 24 },
    seekable: { value: { length: 1 } },
  })
  let player!: ReturnType<typeof usePlayer>
  const wrapper = mount(defineComponent({
    setup() {
      player = usePlayer(ref('d1'), ref(1), { mode: 'demo', autoplay: false })
      player.video.value = media
      return () => h('div')
    },
  }), { global: { plugins: [pinia] } })
  try {
    player.load()
    await vi.advanceTimersByTimeAsync(260)
    player.onMeta()
    player.onEnded()
    settings.quality = '流畅'
    await vi.advanceTimersByTimeAsync(1000)
    expect(player.state.value).toBe('ended')
    expect(record.mock.calls).toEqual([['d1', 1, 100, 24, 24]])
    expect(resolvePlayback).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledTimes(1)
    expect(player.mediaQuality.value).toBe('高清')
    expect(player.sources.value).toEqual(demoSources(1))

    if (position) player.seek(position)
    else player.play()
    if (changeDuringLoad) settings.quality = '高清'
    await vi.advanceTimersByTimeAsync(260)
    player.onMeta()
    expect(player.state.value).toBe('playing')
    expect(resolvePlayback).toHaveBeenCalledTimes(2)
    expect(load).toHaveBeenCalledTimes(2)
    expect(player.mediaQuality.value).toBe(settings.quality)
    expect(player.sources.value).toEqual(demoSources(1, settings.quality))
    expect(media.currentTime).toBe(position)
    if (position) {
      player.pause()
      window.dispatchEvent(new Event('pagehide'))
      expect(record).toHaveBeenLastCalledWith('d1', 1, 25, 6, 24)
    }
  } finally {
    wrapper.unmount()
    record.mockRestore()
    if (previousSettings === null) localStorage.removeItem('jindi.player.v1')
    else localStorage.setItem('jindi.player.v1', previousSettings)
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})

it.each([
  [null, 70],
  ['broken', 70],
  [-20, 0],
  [140, 100],
  [0, 0],
  [42, 42],
])('normalizes the stored player volume %j to %d', (stored, expected) => {
  const key = 'jindi.player.v1'
  const previous = localStorage.getItem(key)
  try {
    localStorage.setItem(key, JSON.stringify({ volume: stored }))
    expect(useSettingsStore(createPinia()).volume).toBe(expected)
  } finally {
    if (previous === null) localStorage.removeItem(key)
    else localStorage.setItem(key, previous)
  }
})

it.each(['accepted', 'rejected asynchronously', 'rejected synchronously'] as const)(
  'retains the latest manual skip in the bookmark when it is %s', async (result) => {
    vi.useFakeTimers()
    const pinia = createPinia()
    const record = vi.spyOn(useLibraryStore(pinia), 'record').mockImplementation(() => {})
    const media = document.createElement('video')
    vi.spyOn(media, 'load').mockImplementation(() => {})
    vi.spyOn(media, 'pause').mockImplementation(() => {})
    let current = 0
    let seeking = false
    const requested: number[] = []
    Object.defineProperties(media, {
      currentTime: {
        get: () => current,
        set: (target: number) => {
          requested.push(target)
          seeking = result !== 'rejected synchronously' || target < 23
        },
      },
      seeking: { get: () => seeking },
      duration: { value: 24.0135 },
      seekable: { value: { length: 1 } },
    })
    let player!: ReturnType<typeof usePlayer>
    const wrapper = mount(defineComponent({
      setup() {
        player = usePlayer(ref('d2'), ref(80), { mode: 'demo', autoplay: false })
        player.video.value = media
        return () => h('div')
      },
    }), { global: { plugins: [pinia] } })
    try {
      player.load(12)
      await vi.advanceTimersByTimeAsync(260)
      player.onMeta()
      const settle = (position: number) => {
        current = position
        seeking = false
        player.onTime()
        player.onSeeked()
      }
      settle(12)
      player.seekBy(10)
      player.seekBy(10)
      expect(requested).toEqual([12, 22])
      const end = media.duration - 0.04
      expect(player.time.value).toBe(end)
      settle(22)
      if (result !== 'rejected synchronously') {
        expect(requested).toEqual([12, 22, end])
        settle(22)
        expect(requested).toEqual([12, 22, end, end])
        settle(result === 'accepted' ? end : 22)
      }
      expect(requested).toEqual([12, 22, end, end])
      expect(media.currentTime).toBe(result === 'accepted' ? end : 22)
      expect(end).toBeGreaterThan(media.duration - 0.05)
      expect(end).toBeLessThan(23.999)
      expect(player.state.value).toBe('paused')
      window.dispatchEvent(new Event('pagehide'))
      expect(record).toHaveBeenCalledWith('d2', 80, 99, end, media.duration)
    } finally {
      wrapper.unmount()
      record.mockRestore()
      vi.useRealTimers()
    }
  },
)

it('counts one retry per media attempt and starts a fresh budget for a new episode', async () => {
  vi.useFakeTimers()
  const media = document.createElement('video')
  const load = vi.spyOn(media, 'load').mockImplementation(() => {})
  vi.spyOn(media, 'pause').mockImplementation(() => {})
  Object.defineProperty(media, 'duration', { value: 24 })
  const episode = ref(1)
  let player!: ReturnType<typeof usePlayer>
  const wrapper = mount(defineComponent({
    setup() {
      player = usePlayer(ref('d1'), episode, { mode: 'demo', autoplay: false })
      player.video.value = media
      return () => h('div')
    },
  }), { global: { plugins: [createPinia()] } })
  try {
    player.load()
    await vi.advanceTimersByTimeAsync(260)
    expect(load).toHaveBeenCalledTimes(1)
    for (const [index, delay] of [500, 1000].entries()) {
      player.onMeta()
      expect(player.state.value).toBe('paused')
      player.onError()
      player.onError()
      player.onMeta()
      expect(player.retries.value).toBe(index + 1)
      expect(player.state.value).toBe('resolving')
      await vi.advanceTimersByTimeAsync(delay - 1)
      expect(load).toHaveBeenCalledTimes(index + 1)
      await vi.advanceTimersByTimeAsync(1)
      expect(load).toHaveBeenCalledTimes(index + 2)
    }
    player.onMeta()
    player.onError()
    expect(player.state.value).toBe('error')
    await vi.advanceTimersByTimeAsync(2000)
    expect(load).toHaveBeenCalledTimes(3)

    player.retry()
    await vi.advanceTimersByTimeAsync(260)
    expect(player.retries.value).toBe(0)
    expect(load).toHaveBeenCalledTimes(4)
    player.onError()
    expect(player.retries.value).toBe(1)

    episode.value = 2
    await vi.advanceTimersByTimeAsync(260)
    expect(player.retries.value).toBe(0)
    expect(load).toHaveBeenCalledTimes(5)
    await vi.advanceTimersByTimeAsync(500)
    expect(load).toHaveBeenCalledTimes(5)
    player.onError()
    await vi.advanceTimersByTimeAsync(500)
    expect(load).toHaveBeenCalledTimes(6)
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})

it.each(['healthy media', 'late error and replay', 'late error and seek'] as const)(
  'keeps completion and starts a fresh playback budget with %s', async (scenario) => {
    vi.useFakeTimers()
    const pinia = createPinia()
    const record = vi.spyOn(useLibraryStore(pinia), 'record').mockImplementation(() => {})
    const media = document.createElement('video')
    const load = vi.spyOn(media, 'load').mockImplementation(() => { media.currentTime = 0 })
    vi.spyOn(media, 'pause').mockImplementation(() => {})
    vi.spyOn(media, 'play').mockResolvedValue()
    Object.defineProperties(media, {
      duration: { value: 24 },
      seekable: { value: { length: 1 } },
    })
    let player!: ReturnType<typeof usePlayer>
    const wrapper = mount(defineComponent({
      setup() {
        player = usePlayer(ref('d1'), ref(1), { mode: 'demo', autoplay: false })
        player.video.value = media
        return () => h('div')
      },
    }), { global: { plugins: [pinia] } })
    try {
      player.load()
      await vi.advanceTimersByTimeAsync(260)
      for (const delay of [500, 1000]) {
        player.onError()
        await vi.advanceTimersByTimeAsync(delay)
      }
      player.onMeta()
      player.onEnded()
      expect(player.state.value).toBe('ended')
      expect(record).toHaveBeenCalledWith('d1', 1, 100, 24, 24)
      if (scenario !== 'healthy media') player.onError()
      media.currentTime = 0
      player.onTime()
      await vi.advanceTimersByTimeAsync(2000)
      expect(player.state.value).toBe('ended')
      expect(player.time.value).toBe(24)
      expect(load).toHaveBeenCalledTimes(3)
      expect(record).toHaveBeenCalledTimes(1)

      if (scenario === 'late error and seek') player.seek(6)
      else player.play()
      if (scenario !== 'healthy media') {
        expect(player.state.value).toBe('resolving')
        await vi.advanceTimersByTimeAsync(260)
        expect(load).toHaveBeenCalledTimes(4)
        player.onMeta()
      } else {
        expect(load).toHaveBeenCalledTimes(3)
      }
      expect(player.state.value).toBe('playing')
      expect(media.currentTime).toBe(scenario === 'late error and seek' ? 6 : 0)
      expect(player.retries.value).toBe(0)
      expect(record).toHaveBeenCalledTimes(1)
      if (scenario === 'late error and seek') {
        player.pause()
        window.dispatchEvent(new Event('pagehide'))
        expect(record).toHaveBeenLastCalledWith('d1', 1, 25, 6, 24)
        player.play()
      }
      player.onError()
      expect(player.retries.value).toBe(1)
    } finally {
      wrapper.unmount()
      record.mockRestore()
      vi.useRealTimers()
    }
  },
)
