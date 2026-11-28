import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./validate-release-credentials.mjs', import.meta.url))
const base64 = Buffer.from('synthetic certificate container').toString('base64')
const macos = {
  MACOS_CERT_P12: base64,
  MACOS_CERT_PASSWORD: 'fixture password',
  MACOS_SIGN_IDENTITY: 'fixture identity',
  APPLE_ID: 'fixture@example.test',
  APPLE_TEAM_ID: 'TESTTEAM01',
  APPLE_APP_PASSWORD: 'fixture app password',
}
const windows = {
  WINDOWS_CERT_PFX: base64,
  WINDOWS_CERT_PASSWORD: 'fixture Windows password',
}

function run(platform, credentials) {
  const env = { ...process.env }
  for (const key of Object.keys({ ...macos, ...windows })) delete env[key]
  return spawnSync(process.execPath, [script, platform], {
    env: { ...env, ...credentials },
    encoding: 'utf8',
    windowsHide: true,
  })
}

test('accepts standard Base64 with line wrapping and complete platform credentials', () => {
  const wrapped = base64.match(/.{1,12}/g).join('\r\n')
  for (const [platform, credentials] of [
    ['macos', { ...macos, MACOS_CERT_P12: wrapped }],
    ['windows', { ...windows, WINDOWS_CERT_PFX: '  ' + wrapped + '\t' }],
  ]) {
    const result = run(platform, credentials)
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout + result.stderr, '')
  }
})

test('reports only missing secret names when one or more are absent', () => {
  for (const [platform, credentials, missing] of [
    ['macos', { ...macos, MACOS_CERT_PASSWORD: '', APPLE_ID: '' }, 'MACOS_CERT_PASSWORD APPLE_ID'],
    ['windows', { ...windows, WINDOWS_CERT_PASSWORD: '' }, 'WINDOWS_CERT_PASSWORD'],
  ]) {
    const result = run(platform, credentials)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.equal(result.stderr.trim(), 'Missing release credentials: ' + missing)
  }
})

test('rejects malformed certificate text without printing it', () => {
  for (const encoded of ['fixture-SECRET!', 'A===', 'abc', 'AAAA=A==', '  \n\t']) {
    const result = run('windows', { ...windows, WINDOWS_CERT_PFX: encoded })
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.equal(result.stderr.trim(), 'Invalid Base64 in WINDOWS_CERT_PFX')
  }
})

test('reports macOS certificate and team format errors without values', () => {
  for (const team of ['private-team', 'TOOSHORT', 'TESTTEAM01\n']) {
    const result = run('macos', { ...macos, MACOS_CERT_P12: 'private-p12-value', APPLE_TEAM_ID: team })
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.deepEqual(result.stderr.trim().split(/\r?\n/), [
      'Invalid Base64 in MACOS_CERT_P12', 'Invalid Apple Team ID format in APPLE_TEAM_ID',
    ])
  }
})

test('checks the macOS decoder padding bits and keeps its supported whitespace', () => {
  for (const encoded of ['Zh==', 'Zm9=']) {
    const result = run('macos', { ...macos, MACOS_CERT_P12: encoded })
    assert.equal(result.status, 1)
    assert.equal(result.stdout + result.stderr.trim(), 'Invalid Base64 in MACOS_CERT_P12')
  }
  for (const encoded of ['Zg==', 'Zm8=', 'Zg==\v\f']) {
    const result = run('macos', { ...macos, MACOS_CERT_P12: encoded })
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout + result.stderr, '')
  }
})
