import type { Locator, Page } from '@playwright/test'
import { controlsTabKey, expect, test } from './fixtures'

const width = 1180
const height = 720
const watchURL = /#\/watch\//
const watch = (page: Page) => expect(page).toHaveURL(watchURL)
const showed = (id: string) => (page: Page) => expect(page.getByTestId(id)).toBeVisible()
const scenes = [
  ['首页', '/#/home?static', 'hero-watch', watch],
  ['搜索', '/#/search?q=%E6%9B%BF%E5%AB%81', 'view-detail', (page: Page) => expect(page).toHaveURL(/#\/drama\//)],
  ['详情', '/#/drama/d1', 'continue', watch],
  ['播放', '/#/watch/d1/32?paused', 'toggle', (page: Page) => expect(page.getByTestId('player')).toHaveAttribute('data-state', 'playing')],
  ['评论', '/#/watch/d1/32?paused&panel=comments', 'comment-input', (page: Page) => expect(page.getByTestId('comment-input')).toHaveValue('compact')],
  ['弹幕', '/#/watch/d1/32?paused&panel=danmaku', 'danmaku-back', async (page: Page) => {
    await expect(page.getByTestId('danmaku-back')).toHaveCount(0)
    await expect(page.getByTestId('page-watch')).toBeVisible()
  }],
  ['收藏', '/#/favorites', 'edit-manage', showed('select-all')],
  ['历史', '/#/history', 'resume', watch],
  ['登录', '/#/login', 'submit', showed('err-phone')],
  ['设置', '/#/settings', 'snav-playback', async (page: Page) => {
    await expect(page.getByTestId('snav-playback')).toHaveClass(/\bon\b/)
    await expect(page.locator('#sec-playback h2')).toBeInViewport()
  }],
] as const

async function clickWithWheel(page: Page, action: Locator) {
  await expect(action).toBeEnabled()
  let point = { x: 0, y: 0 }
  await expect.poll(async () => {
    const hit = await action.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      const x = bounds.x + bounds.width / 2
      const y = bounds.y + bounds.height / 2
      return { x, y, reachable: element.contains(document.elementFromPoint(x, y)) }
    })
    point = { x: hit.x, y: hit.y }
    if (!hit.reachable) {
      await page.mouse.move(hit.x, Math.max(height / 3, Math.min(height - 30, hit.y)))
      const distance = hit.y - height / 2
      const step = Math.max(320, Math.abs(distance))
      await page.mouse.wheel(0, distance < 0 ? -step : step)
    }
    return hit.reachable
  }, { message: 'The control must be reachable by mouse at the minimum window size' }).toBe(true)
  await page.mouse.click(point.x, point.y)
}

for (const dpi of [100, 220]) {
  for (const [name, route, actionId, verify] of scenes) {
    test(`最小工作区 ${name}可操作（${dpi}%）`, async ({ page, browserName }, testInfo) => {
      await page.setViewportSize({ width, height })
      await page.addInitScript((zoom) => {
        localStorage.setItem('jindi.settings.v1', JSON.stringify({ dpi: zoom }))
      }, dpi)
      await page.goto(route)
      const action = page.getByTestId(actionId).first()
      await expect(action).toBeEnabled()
      if (actionId === 'toggle') {
        await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'paused')
      }
      const tab = controlsTabKey(browserName)
      await action.focus()
      await expect(action).toBeFocused()
      await page.keyboard.press(`Shift+${tab}`)
      await expect(action).not.toBeFocused()
      await page.keyboard.press(tab)
      await expect(action).toBeFocused()

      const bounds = (await action.boundingBox())!
      expect(bounds.x).toBeGreaterThanOrEqual(-1)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1)
      expect(bounds.y).toBeGreaterThanOrEqual(-1)
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(height + 1)
      await expect.poll(() => page.locator('#content').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)

      if (actionId === 'hero-watch' && dpi === 220) {
        const hero = page.getByTestId('hero')
        const title = (await hero.getByRole('heading').boundingBox())!
        const prev = (await hero.getByTestId('hero-prev').boundingBox())!
        const next = (await hero.getByTestId('hero-next').boundingBox())!
        const favorite = (await hero.getByTestId('hero-fav').boundingBox())!
        const dots = (await hero.getByRole('tablist').boundingBox())!
        expect(title.x).toBeGreaterThanOrEqual(prev.x + prev.width)
        expect(title.x + title.width).toBeLessThanOrEqual(next.x)
        expect(Math.max(bounds.y + bounds.height, favorite.y + favorite.height)).toBeLessThan(dots.y)
      }
      await page.screenshot({ path: testInfo.outputPath('minimum-window.png') })

      if (actionId === 'comment-input') await page.keyboard.type('compact')
      else await page.keyboard.press('Enter')
      await verify(page)

      // Hash routes can reuse the modified view. Start the pointer path in a fresh document.
      await page.goto('about:blank')
      await page.goto(route)
      if (actionId === 'toggle') {
        await expect(page.getByTestId('player')).toHaveAttribute('data-state', 'paused')
      }
      await clickWithWheel(page, action)
      if (actionId === 'comment-input') await page.keyboard.type('compact')
      await verify(page)
    })
  }
}
