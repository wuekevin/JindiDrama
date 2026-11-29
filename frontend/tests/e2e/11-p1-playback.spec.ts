import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { checkpointEarlyPlayback } from './fixtures'

const t = (page: import('@playwright/test').Page) => page.evaluate(() => (document.querySelector('video') as HTMLVideoElement).currentTime)

for (const eventName of ['jindi-before-window-hide', 'pagehide', 'minimize']) {
  test(`demo saves an early playback checkpoint on ${eventName}`, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('jindi.library.v1', '{"favorites":[],"history":[]}')
      Object.assign(window, { runtime: {
        WindowMinimise: () => sessionStorage.setItem('test-window-minimized', '1'),
      } })
    })
    await page.goto('/#/watch/d1/1?paused')
    await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'paused')

    const result = await checkpointEarlyPlayback(page.getByTestId('video'), eventName)
    expect(result.before).toEqual([])
    expect(result.positionSec).toBeGreaterThan(0)
    expect(result.positionSec).toBeLessThan(2)
    expect(result.saved).toEqual([expect.objectContaining({ dramaId: 'd1', episode: 1 })])
    expect(result.saved[0].positionSec).toBeCloseTo(result.positionSec, 2)
    expect(result.paused).toBe(false)
    if (eventName === 'minimize') {
      expect(await page.evaluate(() => sessionStorage.getItem('test-window-minimized'))).toBe('1')
    }
  })
}

test('quick switches and unavailable episodes preserve the real playback bookmark', async ({ page }) => {
  const bookmark = { dramaId: 'd2', episode: 80, percent: 99, positionSec: 23.8, durationSec: 24, watchedAt: Date.now() - 8 * 86_400_000 }
  await page.addInitScript((saved) => localStorage.setItem('jindi.library.v1', JSON.stringify({ favorites: [], history: [saved] })), bookmark)
  const state = page.getByTestId('player')
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('jindi.library.v1')!).history[0])
  await page.goto('/#/watch/d2/79?paused')
  await expect(state).toHaveAttribute('data-state', 'paused')
  await page.goto('/#/watch/d2/81?paused')
  await expect(page.getByTestId('player-error')).toContainText('第81集尚未更新')
  expect(await saved()).toEqual(bookmark)
  await page.goto('/#/watch/d2/78?paused')
  await expect(state).toHaveAttribute('data-state', 'resolving')
  await page.goto('/#/watch/d2/80?paused')
  await expect(state).toHaveAttribute('data-state', 'paused')
  await expect.poll(() => t(page)).toBeCloseTo(23.8, 1)
  await expect(page.getByTestId('video')).toHaveJSProperty('seeking', false)
  await page.getByTestId('player-back').click()
  expect(await saved()).toEqual(bookmark)
  await page.getByTestId('nav-history').click()
  const row = page.getByTestId('history-item').filter({ hasText: '暴君的替身医妃' })
  await expect(row.getByTestId('resume')).toBeVisible()
  await expect(row.getByTestId('done-badge')).toHaveCount(0)
  await page.screenshot({ path: '../design/rendered/08-末集未看完.png' })

  await page.goto('/#/watch/d2/80?paused')
  await expect(state).toHaveAttribute('data-state', 'paused')
  await page.goto('/#/watch/d2/80?paused&t=0')
  await expect(state).toHaveAttribute('data-state', 'paused')
  await expect.poll(() => t(page)).toBe(0)
  await state.focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => t(page)).toBeCloseTo(10, 1)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => t(page)).toBe(0)
  const durationSec = await page.getByTestId('video').evaluate((media: HTMLVideoElement) => media.duration)
  await page.getByTestId('player-back').click()
  await expect.poll(saved).toMatchObject({ episode: 80, positionSec: 0, durationSec })

  await page.goto('/#/watch/d2/80?paused&t=12')
  await expect(state).toHaveAttribute('data-state', 'paused')
  await state.press('ArrowRight')
  await state.press('ArrowRight')
  const settledTime = () => page.getByTestId('video').evaluate((media: HTMLVideoElement) =>
    !media.seeking && media.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA ? media.currentTime : 0,
  )
  await expect.poll(settledTime).toBeGreaterThan(durationSec - 0.05)
  await expect(state).toHaveAttribute('data-state', 'paused')
  await page.getByTestId('player-back').click()
  await expect.poll(saved).toMatchObject({ episode: 80, percent: 99, durationSec })
  await page.goto('/#/watch/d2/80?paused')
  await expect(state).toHaveAttribute('data-state', 'paused')
  await expect.poll(settledTime).toBeGreaterThan(durationSec - 0.05)
})

test('opens the second season directly and resumes its real video from a saved position', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('jindi.library.v1', JSON.stringify({
    favorites: [],
    history: [{ dramaId: 'd17', episode: 2, percent: 25, positionSec: 6, durationSec: 24, watchedAt: Date.now() }],
  })))
  await page.goto('/#/drama/d17')
  await expect(page.locator('[data-testid=season][aria-current=page]')).toContainText('第2季')
  await page.getByTestId('continue').click()
  await expect(page).toHaveURL(/#\/watch\/d17\/2$/)
  await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'playing')
  await expect.poll(() => t(page), { timeout: 3000 }).toBeGreaterThan(5.7)
  await expect.poll(() => page.getByTestId('video').evaluate((el: HTMLVideoElement) => el.currentSrc)).toMatch(/\/demo-3\./)
})

async function demoLoadFailure(page: import('@playwright/test').Page, phase: 'source' | 'network' | 'metadata') {
  await page.addInitScript((phase) => {
    const nativeLoad = HTMLVideoElement.prototype.load
    const loads: number[] = []
    const metadata: number[] = []
    let metadataListener: AbortController | undefined
    let recovered = false
    const state = { loads, metadata, recover() { recovered = true } }
    Object.assign(window, { demoLoadFailure: state })

    HTMLVideoElement.prototype.load = function () {
      if (!this.matches('video[data-testid="video"]')) return nativeLoad.call(this)
      metadataListener?.abort()
      const attempt = loads.push(performance.now())
      if (!recovered && phase === 'source') return

      // A fresh URL lets WebKit actually load metadata on every attempt.
      for (const source of this.querySelectorAll('source')) {
        const url = new URL(source.src)
        url.searchParams.set('demo-load-attempt', String(attempt))
        source.src = url.href
      }
      if (!recovered && phase === 'metadata') {
        metadataListener = new AbortController()
        this.addEventListener('loadedmetadata', () => {
          const loadedAttempt = Number(new URL(this.currentSrc).searchParams.get('demo-load-attempt'))
          metadata.push(loadedAttempt)
          queueMicrotask(() => this.dispatchEvent(new Event('error')))
        }, { once: true, signal: metadataListener.signal })
      }
      nativeLoad.call(this)
    }
  }, phase)

  function inspect() {
    return page.evaluate(() => {
      const { loads, metadata } = (window as unknown as { demoLoadFailure: { loads: number[]; metadata: number[] } }).demoLoadFailure
      return { loads, metadata }
    })
  }
  async function recover() {
    await page.evaluate(() => (window as unknown as { demoLoadFailure: { recover(): void } }).demoLoadFailure.recover())
    await page.getByTestId('retry').click()
    await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'playing', { timeout: 15000 })
    await expect.poll(() => t(page)).toBeGreaterThan(0.1)
  }
  return { inspect, recover }
}

test.describe('P1 真实演示媒体播放', () => {
  test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.removeItem('jindi.library.v1')) })
  test('loads real media, plays, time advances, duration is real', async ({ page }) => {
    await page.goto('/#/watch/d1/32?paused'); await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'paused', { timeout: 10000 })
    const d = await page.evaluate(() => (document.querySelector('video') as HTMLVideoElement).duration); expect(d).toBeGreaterThan(23); expect(d).toBeLessThan(25)
    await page.getByTestId('toggle').click()
    await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'playing')
    const t0 = await t(page)
    await expect.poll(() => t(page), { timeout: 5000 }).toBeGreaterThan(t0 + 0.5)
  })
  test('keeps the same real media across watch, comments and danmaku layouts', async ({ page }, testInfo) => {
    await page.goto('/#/watch/d1/7?t=6&paused=1')
    const video = page.getByTestId('video')
    const player = page.getByTestId('player')
    await expect(player).toHaveAttribute('data-state', 'paused')
    await expect.poll(() => t(page)).toBeGreaterThan(5.5)
    const pausedAt = await t(page)
    await video.evaluate((element: HTMLVideoElement) => { element.dataset.panelContinuity = 'original' })
    await page.getByTestId('speed').click()
    await page.getByTestId('speed-2').click()
    await page.getByTestId('volume').evaluate((input: HTMLInputElement) => {
      input.value = '35'
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const checkMedia = async (paused: boolean) => {
      await expect(video).toHaveAttribute('data-panel-continuity', 'original')
      await expect(player).toHaveAttribute('data-state', paused ? 'paused' : 'playing')
      expect(await video.evaluate((element: HTMLVideoElement) => ({
        paused: element.paused, rate: element.playbackRate, volume: element.volume,
      }))).toEqual({ paused, rate: 2, volume: 0.35 })
    }

    await page.getByTestId('fullscreen').click()
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.getAttribute('data-testid'))).toBe('player')
    await page.getByTestId('quality').click()
    await expect(page.getByTestId('q-高清')).toBeVisible()
    await page.getByTestId('to-comments').click()
    await expect(page.getByTestId('page-comments')).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull()
    await expect(page.getByTestId('q-高清')).toHaveCount(0)
    await checkMedia(true)
    expect(await t(page)).toBeCloseTo(pausedAt, 1)
    await page.screenshot({ path: testInfo.outputPath('comments-video-continuity.png') })
    await page.getByRole('button', { name: '表情', exact: true }).click()
    await page.getByRole('button', { name: '微笑' }).click()
    await expect(page.getByTestId('comment-input')).toHaveValue('😊')
    await checkMedia(true)
    expect(await t(page)).toBeCloseTo(pausedAt, 1)

    await page.getByTestId('comment-close').click()
    await expect(page.getByTestId('page-watch')).toBeVisible()
    await checkMedia(true)
    expect(await t(page)).toBeCloseTo(pausedAt, 1)

    await page.getByTestId('open-danmaku-settings').click()
    await expect(page.getByTestId('page-danmaku')).toBeVisible()
    await checkMedia(true)
    expect(await t(page)).toBeCloseTo(pausedAt, 1)
    await page.getByTestId('danmaku-back').click()
    await expect(page.getByTestId('page-watch')).toBeVisible()
    await checkMedia(true)

    await page.getByTestId('to-comments').click()
    const beforeContinue = await t(page)
    await page.getByTestId('continue').click()
    await expect(page.getByTestId('page-watch')).toBeVisible()
    await expect(page).not.toHaveURL(/paused/)
    await checkMedia(false)
    expect(await t(page)).toBeGreaterThanOrEqual(beforeContinue - 0.05)
    await expect.poll(() => t(page)).toBeGreaterThan(beforeContinue + 0.35)

    await page.getByTestId('to-comments').click()
    await expect(page.getByTestId('page-comments')).toBeVisible()
    await checkMedia(false)
    const beforeDanmaku = await t(page)
    await page.getByTestId('open-danmaku-settings').click()
    await expect(page.getByTestId('page-danmaku')).toBeVisible()
    await checkMedia(false)
    expect(await t(page)).toBeGreaterThanOrEqual(beforeDanmaku - 0.05)
    await expect.poll(() => t(page)).toBeGreaterThan(beforeDanmaku + 0.2)
    await page.getByTestId('danmaku-back').click()
    await expect(page.getByTestId('page-watch')).toBeVisible()
    await checkMedia(false)
  })
  test('requests real video picture-in-picture and closes it on navigation', async ({ page }) => {
    await page.addInitScript(() => {
      let active: HTMLVideoElement | null = null
      Object.defineProperties(document, {
        pictureInPictureEnabled: { value: true },
        pictureInPictureElement: { get: () => active },
        exitPictureInPicture: { value: async () => {
          const previous = active
          active = null
          previous?.dispatchEvent(new Event('leavepictureinpicture'))
        } },
      })
      Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', { value: async function (this: HTMLVideoElement) {
        active = this
        this.dispatchEvent(new Event('enterpictureinpicture'))
      } })
    })
    await page.goto('/#/watch/d1/7?paused')
    await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'paused')
    const toggle = page.getByTestId('pip')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(await page.evaluate(() => document.pictureInPictureElement === document.querySelector('video'))).toBe(true)
    await page.getByTestId('to-comments').click()
    await expect(page.getByTestId('page-comments')).toBeVisible()
    await expect(toggle).toHaveText('退出画中画')
    await page.getByTestId('comment-close').click()
    await expect(page.getByTestId('page-watch')).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    const video = page.getByTestId('video')
    await video.evaluate((media: HTMLVideoElement) => media.play())
    await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'playing')
    await video.evaluate((media: HTMLVideoElement) => media.pause())
    await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'paused')
    await page.evaluate(() => document.exitPictureInPicture())
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await toggle.click()
    await expect(toggle).toHaveText('退出画中画')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await toggle.click()
    await page.getByTestId('next-ep').click()
    await expect(page).toHaveURL(/#\/watch\/d1\/8$/)
    expect(await page.evaluate(() => document.pictureInPictureElement)).toBeNull()
    await expect(page.getByTestId('player')).toHaveAttribute('data-state', /playing|paused/)
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('player-back').click()
    await expect(page).toHaveURL(/#\/drama\/d1$/)
    expect(await page.evaluate(() => document.pictureInPictureElement)).toBeNull()
  })
  test('seek by keys / click and playbackRate follows speed menu', async ({ page }) => {
    await page.goto('/#/watch/d1/7?paused'); await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'paused', { timeout: 10000 })
    await page.getByTestId('player').focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => t(page)).toBeGreaterThan(9)
    await page.keyboard.press('ArrowLeft')
    await expect.poll(() => t(page)).toBeLessThan(1)
    const box = (await page.getByTestId('seek').boundingBox())!
    await page.mouse.click(box.x + box.width * 0.5, box.y + 2)
    await expect.poll(async () => Math.abs(await t(page) - 12)).toBeLessThan(1.5)
    await page.getByTestId('speed').click(); await page.getByTestId('speed-2').click(); expect(await page.evaluate(() => (document.querySelector('video') as HTMLVideoElement).playbackRate)).toBe(2)
  })
  test('screenshot shortcut saves a PNG of the decoded video frame', async ({ page }, testInfo) => {
    await page.goto('/#/watch/d1/7?paused')
    const player = page.getByTestId('player')
    await expect(player).toHaveAttribute('data-state', 'paused')
    await expect.poll(() => page.getByTestId('video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2)
    await page.screenshot({ path: testInfo.outputPath('player-screenshot-control.png') })
    await player.focus()
    const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
    expect(download.suggestedFilename()).toBe('JindiDrama-d1-7.png')
    const data = await readFile((await download.path())!)
    expect(data.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
    expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([360, 640])
  })
  test('ended state offers replay', async ({ page }) => {
    await page.goto('/#/watch/d1/32?paused'); await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'paused', { timeout: 10000 })
    await page.evaluate(() => { const v = document.querySelector('video') as HTMLVideoElement; v.currentTime = v.duration - 0.3; return v.play() }); await expect(page.getByTestId('ended')).toBeVisible({ timeout: 8000 })
    await page.getByTestId('ended').getByText('重新播放').click(); await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'playing')
  })
  test('late demo media errors preserve completion and explicit replay reloads from zero', async ({ page }) => {
    await page.goto('/#/watch/d1/32?paused')
    await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'paused')
    await page.getByTestId('video').evaluate((video: HTMLVideoElement) => {
      video.currentTime = video.duration - 0.3
      return video.play()
    })
    await expect(page.getByTestId('ended')).toBeVisible()
    await page.getByTestId('video').evaluate((video: HTMLVideoElement) => {
      const load = video.load.bind(video)
      const play = video.play.bind(video)
      let failed = true
      video.load = () => {
        failed = false
        sessionStorage.setItem('ended-replay-loads', String(Number(sessionStorage.getItem('ended-replay-loads') ?? 0) + 1))
        load()
      }
      video.play = () => failed ? Promise.reject(new Error('Fixture requires a fresh media load')) : play()
      video.dispatchEvent(new Event('error'))
    })
    // Let the first automatic retry delay elapse before clicking Replay.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 650)))
    await expect(page.getByTestId('ended')).toBeVisible()
    expect(await page.evaluate(() => sessionStorage.getItem('ended-replay-loads'))).toBeNull()
    await page.getByTestId('ended').getByRole('button', { name: '重新播放' }).click()
    await expect.poll(async () => {
      const time = await t(page)
      return time > 0.1 && time < 5
    }).toBe(true)
    expect(await page.getByTestId('video').evaluate((video: HTMLVideoElement) => video.paused)).toBe(false)
    expect(await page.evaluate(() => sessionStorage.getItem('ended-replay-loads'))).toBe('1')
  })
  test('episode switch swaps source and cancels stale load', async ({ page }) => {
    await page.goto('/#/watch/d1/21?paused'); await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'paused', { timeout: 10000 })
    const src1 = await page.evaluate(() => (document.querySelector('video') as HTMLVideoElement).currentSrc)
    await page.getByTestId('ep').nth(1).click(); await page.getByTestId('ep').nth(2).click() // 快速连点：只保留最后一次
    await expect(page).toHaveURL(/watch\/d1\/23/); await expect(page.getByTestId('player')).toHaveAttribute('data-state', /playing|paused/, { timeout: 10000 })
    expect(await page.evaluate(() => (document.querySelector('video') as HTMLVideoElement).currentSrc)).not.toBe(src1)
  })
  test('resume: leaving saves exact position, re-entering restores it', async ({ page }) => {
    await page.goto('/#/watch/d2/5?paused'); await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'paused', { timeout: 10000 })
    await page.getByTestId('player').focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => t(page)).toBeGreaterThan(19)
    const saved = await t(page)
    await page.getByTestId('player-back').click(); await expect(page).toHaveURL(/#\/drama\/d2/)
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('jindi.library.v1')!).history.find((x: any) => x.dramaId === 'd2').episode)).toBe(5)
    const h = await page.evaluate(() => JSON.parse(localStorage.getItem('jindi.library.v1')!).history.find((x: any) => x.dramaId === 'd2')); expect(Math.abs(h.positionSec - saved)).toBeLessThan(0.5)
    await page.goto('/#/watch/d2/5?paused'); await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'paused', { timeout: 10000 }); expect(Math.abs((await t(page)) - saved)).toBeLessThan(1)
  })
  test('source failure retries with backoff and manual retry recovers', async ({ page, browserName }) => {
    test.setTimeout(60000)
    let blocked = true
    // Chromium intercepts native media requests through Playwright. WebKit uses the source event fixture.
    if (browserName === 'chromium') await page.route('**/demo/demo-*', (route) => blocked ? route.abort() : route.continue())
    const fixture = await demoLoadFailure(page, browserName === 'chromium' ? 'network' : 'source')
    await page.goto('/#/watch/d1/5?paused')
    if (browserName !== 'chromium') {
      const finalSource = page.getByTestId('video').locator('source').last()
      for (const attempt of [1, 2, 3]) {
        await expect.poll(async () => (await fixture.inspect()).loads.length, { timeout: 10000 }).toBe(attempt)
        await finalSource.dispatchEvent('error')
      }
    }
    await expect(page.getByTestId('player-error')).toContainText('已自动重试', { timeout: 15000 })
    const { loads } = await fixture.inspect()
    expect(loads).toHaveLength(3)
    expect(loads[1] - loads[0]).toBeGreaterThanOrEqual(450)
    expect(loads[2] - loads[1]).toBeGreaterThanOrEqual(950)
    blocked = false
    await fixture.recover()
    expect((await fixture.inspect()).loads).toHaveLength(4)
  })
  test('repeated failures after demo metadata stop after two automatic retries', async ({ page }) => {
    test.setTimeout(60000)
    const fixture = await demoLoadFailure(page, 'metadata')
    await page.goto('/#/watch/d1/5?paused')
    await expect(page.getByTestId('player-error')).toContainText('已自动重试', { timeout: 25000 })
    const { loads, metadata } = await fixture.inspect()
    expect(loads).toHaveLength(3)
    expect(metadata).toEqual([1, 2, 3])
    await fixture.recover()
    await expect(page.getByTestId('player-error')).toHaveCount(0)
    expect((await fixture.inspect()).loads).toHaveLength(4)
  })
  test('settings: switching 播放源 to 模拟画面 removes <video>', async ({ page }) => {
    await page.goto('/#/settings'); await page.getByTestId('media-source').selectOption('sim'); await page.goto('/#/watch/d1/32?paused'); await expect(page.getByTestId('player')).toBeVisible(); await expect(page.locator('video')).toHaveCount(0)
  })
})

for (const { preference, media, outcome } of [
  { preference: '连续播放（自动下一集）', media: 'demo', outcome: 'next' },
  { preference: '单集播放', media: 'demo', outcome: 'ended' },
  { preference: '单集循环', media: 'demo', outcome: 'loop' },
  { preference: '连续播放（自动下一集）', media: 'sim', outcome: 'next' },
  { preference: '单集播放', media: 'sim', outcome: 'ended' },
  { preference: '单集循环', media: 'sim', outcome: 'loop' },
]) {
  test(`playback ending follows ${preference} in ${media} mode`, async ({ page }) => {
    await page.addInitScript(({ preference, media }) => {
      localStorage.setItem('jindi.settings.v1', JSON.stringify({ playMode: preference, mediaSource: media, defaultSpeed: 2 }))
    }, { preference, media })
    const start = media === 'sim' ? 900 : 23.7
    await page.goto(`/#/watch/d1/31?paused&t=${start}`)
    const player = page.getByTestId('player')
    await expect(player).toHaveAttribute('data-state', 'paused')
    await page.getByTestId('toggle').click()
    if (outcome === 'next') {
      await expect(page).toHaveURL(/#\/watch\/d1\/32$/)
      await expect(player).toHaveAttribute('data-state', 'playing')
    } else if (outcome === 'ended') {
      await expect(page.getByTestId('ended')).toBeVisible()
      await expect(page).toHaveURL(/#\/watch\/d1\/31\?/)
    } else {
      await expect.poll(async () => media === 'demo'
        ? (await t(page)) < 8
        : (await player.getByTestId('seek').getAttribute('aria-valuenow')) === '0').toBe(true)
      await expect(player).toHaveAttribute('data-state', 'playing')
      await expect(page).toHaveURL(/#\/watch\/d1\/31\?/)
    }
  })
}

test('default speed setting applies to the next video and manual speed still persists', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByTestId('default-speed').fill('1.75')
  await page.goto('/#/watch/d1/32?paused')
  const player = page.getByTestId('player')
  await expect(player).toHaveAttribute('data-state', 'paused')
  await expect(page.locator('video')).toHaveJSProperty('playbackRate', 1.75)
  await expect(page.getByTestId('speed')).toContainText('1.75x')
  await page.getByTestId('speed').click()
  await page.getByTestId('speed-1.5').click()
  await page.reload()
  await expect(player).toHaveAttribute('data-state', 'paused')
  await expect(page.locator('video')).toHaveJSProperty('playbackRate', 1.5)
})

test('changing quality switches the decoded resolution and preserves playhead and playback state', async ({ page }, testInfo) => {
  await page.goto('/#/watch/d1/31?paused&t=8')
  const player = page.getByTestId('player')
  const video = page.locator('video')
  await expect(player).toHaveAttribute('data-state', 'paused')
  await expect(video).toHaveJSProperty('videoWidth', 360)
  await expect(video).toHaveJSProperty('videoHeight', 640)

  await page.getByTestId('quality').click()
  await expect(page.getByTestId('q-流畅')).toHaveText('流畅 240×426')
  await expect(page.getByTestId('q-高清')).toHaveText('高清 360×640')
  await expect.poll(() => video.evaluate((media: HTMLVideoElement) => media.readyState >= 2 && !media.seeking)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('quality-menu.png') })
  await page.getByTestId('q-流畅').click()
  await expect(video).toHaveJSProperty('videoWidth', 240)
  await expect(video).toHaveJSProperty('videoHeight', 426)
  await expect(player).toHaveAttribute('data-state', 'paused')
  await expect(video).toHaveJSProperty('paused', true)
  expect(Math.abs((await t(page)) - 8)).toBeLessThan(0.5)

  await page.getByTestId('toggle').click()
  await expect.poll(() => t(page)).toBeGreaterThan(8.1)
  const beforeSwitch = await t(page)
  await page.getByTestId('quality').click()
  await page.getByTestId('q-高清').click()
  await expect(video).toHaveJSProperty('videoWidth', 360)
  await expect(player).toHaveAttribute('data-state', 'playing')
  await expect(video).toHaveJSProperty('paused', false)
  await expect.poll(() => t(page)).toBeGreaterThan(beforeSwitch)
})

test('changing quality at the end keeps the last frame until replay starts in the new quality', async ({ page }, testInfo) => {
  await page.goto('/#/watch/d1/32?paused')
  const player = page.getByTestId('player')
  const video = page.getByTestId('video')
  const ended = page.getByTestId('ended')
  const frame = () => video.evaluate(async (media: HTMLVideoElement) => {
    const canvas = document.createElement('canvas')
    canvas.width = media.videoWidth
    canvas.height = media.videoHeight
    const context = canvas.getContext('2d')!
    context.drawImage(media, 0, 0)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    const digest = await crypto.subtle.digest('SHA-256', data)
    return { digest: Array.from(new Uint8Array(digest)), hasColor: data.some((value, index) => index % 4 !== 3 && value !== 0) }
  })
  await expect(player).toHaveAttribute('data-state', 'paused')
  await expect(video).toHaveJSProperty('videoWidth', 360)
  await video.evaluate((media: HTMLVideoElement) => {
    media.currentTime = media.duration - 0.3
    return media.play()
  })
  await expect(ended).toBeVisible()
  const finishedSource = await video.evaluate((media: HTMLVideoElement) => media.currentSrc)
  // WebKit can still present its final decoded frame after the ended event.
  await frame()
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 250)))
  const finishedFrame = await frame()
  expect(finishedFrame.hasColor).toBe(true)

  await page.getByTestId('quality').click({ timeout: 2500 })
  await page.getByTestId('q-流畅').click()
  await expect(page.getByTestId('quality')).toContainText('流畅')
  // Wait past the player load debounce before inspecting the rendered frame.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 400)))
  await expect(ended).toBeVisible({ timeout: 1500 })
  await expect(page.getByTestId('seek')).toHaveAttribute('aria-valuenow', '100')
  await expect(video).toHaveJSProperty('currentSrc', finishedSource)
  await expect(video).toHaveJSProperty('videoWidth', 360)
  expect(await frame()).toEqual(finishedFrame)
  const history = await page.evaluate(() => JSON.parse(localStorage.getItem('jindi.library.v1') ?? '{}').history)
  expect(history).toContainEqual(expect.objectContaining({ dramaId: 'd1', episode: 32, percent: 100 }))

  await page.getByTestId('quality').click()
  await page.screenshot({ path: testInfo.outputPath('ended-quality-menu.png') })
  await page.getByTestId('quality').press('Escape')

  // Install only the screenshot binding after the browser media is ready.
  await page.evaluate(() => {
    Reflect.set(window, 'go', { app: { App: {
      ExportDemoScreenshot: async (dramaId: string, episode: number, quality: string) => {
        sessionStorage.setItem('ended-screenshot', JSON.stringify({ dramaId, episode, quality }))
        return true
      },
    } } })
  })
  await player.getByRole('button', { name: '截图', exact: true }).click()
  await expect(page.getByText('截图已保存')).toBeVisible()
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('ended-screenshot') ?? '{}'))).toEqual({
    dramaId: 'd1', episode: 32, quality: 'hd',
  })
  await page.evaluate(() => { Reflect.deleteProperty(window, 'go') })

  await ended.getByRole('button', { name: '重新播放' }).click()
  await expect(video).toHaveJSProperty('videoWidth', 240)
  await expect(video).toHaveJSProperty('paused', false)
  await expect.poll(async () => {
    const time = await t(page)
    return time > 0.1 && time < 5
  }).toBe(true)
})

test('default quality selects the video and a manual choice persists after reload', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByTestId('default-quality').selectOption('流畅')
  await page.goto('/#/watch/d1/32?paused')
  const video = page.locator('video')
  await expect(video).toHaveJSProperty('videoWidth', 240)
  await page.getByTestId('quality').click()
  await page.getByTestId('q-高清').click()
  await expect(video).toHaveJSProperty('videoWidth', 360)
  await page.reload()
  await expect(video).toHaveJSProperty('videoWidth', 360)
})

test('switching quality during resolution ignores old metadata and retains legacy resume progress', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('jindi.library.v1', JSON.stringify({
    favorites: [],
    history: [{ dramaId: 'd1', episode: 31, percent: 50, watchedAt: Date.now() }],
  })))
  let releaseOriginal!: () => void
  const holdOriginal = new Promise<void>((resolve) => { releaseOriginal = resolve })
  await page.route('**/demo/demo-2.*', async (route) => {
    await holdOriginal
    await route.abort().catch(() => {})
  })
  await page.goto('/#/watch/d1/31?paused', { waitUntil: 'domcontentloaded' })
  const player = page.getByTestId('player')
  await expect(player).toHaveAttribute('data-state', 'resolving')

  const status = await page.evaluate(async () => {
    const button = (name: string) => document.querySelector<HTMLButtonElement>(`[data-testid="${name}"]`)!
    button('quality').click()
    await Promise.resolve()
    button('q-流畅').click()
    await Promise.resolve()
    document.querySelector('video')!.dispatchEvent(new Event('loadedmetadata'))
    await Promise.resolve()
    return document.querySelector('[data-testid="player"]')!.getAttribute('data-state')
  }).finally(releaseOriginal)
  expect(status).toBe('resolving')
  await expect(page.locator('video')).toHaveJSProperty('videoWidth', 240)
  await expect(player).toHaveAttribute('data-state', 'paused')
  expect(Math.abs((await t(page)) - 12)).toBeLessThan(0.5)
})

test('uses the selected MP4 variant when WebM is unavailable', async ({ page }) => {
  await page.route('**/demo/*.webm', (route) => route.abort())
  await page.goto('/#/watch/d1/31?paused&t=8')
  const video = page.locator('video')
  const player = page.getByTestId('player')
  await expect(player).toHaveAttribute('data-state', 'paused')
  await expect(video).toHaveJSProperty('videoWidth', 360)
  await expect.poll(() => video.evaluate((media: HTMLVideoElement) => media.currentSrc)).toMatch(/demo-2\.mp4$/)
  await page.getByTestId('quality').click()
  await page.getByTestId('q-流畅').click()
  await expect(video).toHaveJSProperty('videoWidth', 240)
  await expect(player).toHaveAttribute('data-state', 'paused')
  await expect.poll(() => video.evaluate((media: HTMLVideoElement) => media.currentSrc)).toMatch(/demo-2-sd\.mp4$/)
  expect(Math.abs((await t(page)) - 8)).toBeLessThan(0.5)
})

test('all download entries save the configured MP4 independently of playback quality', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByTestId('download-quality').selectOption('流畅')
  await page.goto('/#/watch/d1/32?paused')
  await expect(page.locator('video')).toHaveJSProperty('videoWidth', 360)

  const expected = await readFile(new URL('../../public/demo/demo-3-sd.mp4', import.meta.url))
  const assertDownload = async (button: import('@playwright/test').Locator) => {
    const download = page.waitForEvent('download')
    await button.click()
    const file = await download
    expect(file.suggestedFilename()).toBe('JindiDrama-demo-d1-32-sd.mp4')
    expect(await readFile(await file.path())).toEqual(expected)
  }
  const playbackButtons = page.getByRole('button', { name: '下载', exact: true })
  await expect(playbackButtons).toHaveCount(2)
  for (const button of await playbackButtons.all()) await assertDownload(button)

  await page.getByTestId('rtab-comments').click()
  const commentPage = page.getByTestId('page-comments')
  await expect(commentPage).toBeVisible()
  await assertDownload(commentPage.getByRole('button', { name: '下载', exact: true }))
})
