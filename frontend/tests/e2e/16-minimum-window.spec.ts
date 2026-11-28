import type { Page } from '@playwright/test'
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
  ['弹幕', '/#/watch/d1/32?paused&panel=danmaku', 'danmaku-back', (page: Page) => expect(page.getByTestId('danmaku-back')).toHaveCount(0)],
  ['收藏', '/#/favorites', 'edit-manage', showed('select-all')],
  ['历史', '/#/history', 'resume', watch],
  ['登录', '/#/login', 'submit', showed('err-phone')],
  ['设置', '/#/settings', 'snav-playback', showed('decode-mode')],
] as const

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

      if (dpi === 100) await action.click()
      else if (actionId !== 'comment-input') await page.keyboard.press('Enter')
      if (actionId === 'comment-input') await page.keyboard.type('compact')
      await verify(page)
    })
  }
}
