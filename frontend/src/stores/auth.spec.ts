import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { LS } from '@/bindings'
import { useAuthStore, isValidPhone, isValidCode } from './auth'
describe('auth (demo)', () => {
  beforeEach(() => { localStorage.clear(); setActivePinia(createPinia()) })
  it('validates phone/code', () => { expect(isValidPhone('13800138000')).toBe(true); expect(isValidPhone('12345678901')).toBe(false); expect(isValidPhone('1380013800')).toBe(false); expect(isValidCode('123456')).toBe(true); expect(isValidCode('12345')).toBe(false); expect(isValidCode('abcdef')).toBe(false) })
  it('demo login/logout holds no token', () => { const a = useAuthStore(); a.loginDemo('13800138000'); expect(a.demo).toBe(true); expect(a.name).toBe('演示用户8000'); a.logout(); expect(a.demo).toBe(false); expect(Object.keys(a.$state)).not.toContain('token') })
  it.each([
    'null',
    '[]',
    'not JSON',
    '{"demo":"false","name":"演示用户"}',
    '{"demo":true}',
    '{"demo":true,"name":"演示用户","extra":1}',
    '{"demo":true,"name":1234}',
    '{"demo":true,"name":"演示用户13800138000"}',
    JSON.stringify({ demo: true, name: '演示用户8000\n' }),
    '{"demo":false,"name":"演示用户8000"}',
  ])('treats invalid or inactive saved state %s as signed out', raw => {
    localStorage.setItem(LS.auth, raw)
    const auth = useAuthStore()
    expect({ demo: auth.demo, name: auth.name }).toEqual({ demo: false, name: '' })
    expect(localStorage.getItem(LS.auth)).toBe(raw)
  })

  it.each(['演示用户', '演示用户8000'])('restores the existing local session %s', name => {
    localStorage.setItem(LS.auth, JSON.stringify({ demo: true, name }))
    const auth = useAuthStore()
    expect({ demo: auth.demo, name: auth.name }).toEqual({ demo: true, name })
  })
})
