const [platform, ...extra] = process.argv.slice(2)
const macosKeys = ['MACOS_CERT_P12', 'MACOS_CERT_PASSWORD', 'MACOS_SIGN_IDENTITY',
  'APPLE_ID', 'APPLE_TEAM_ID', 'APPLE_APP_PASSWORD']
const windowsKeys = ['WINDOWS_CERT_PFX', 'WINDOWS_CERT_PASSWORD']
const keys = platform === 'macos' ? macosKeys : platform === 'windows' ? windowsKeys : undefined

if (!keys || extra.length) {
  console.error('Usage: node scripts/validate-release-credentials.mjs <macos|windows>')
  process.exitCode = 1
} else {
  const missing = keys.filter((key) => !process.env[key])
  const certificateKey = keys[0]
  const certificate = process.env[certificateKey]
  const team = process.env.APPLE_TEAM_ID
  const invalid = []

  if (certificate) {
    const whitespace = platform === 'macos' ? /[ \t\r\n\v\f]/g : /[ \t\r\n]/g
    const encoded = certificate.replace(whitespace, '')
    const base64 = /^(?:[a-zA-Z0-9+/]{4})*(?:[a-zA-Z0-9+/]{2}==|[a-zA-Z0-9+/]{3}=)?$/
    if (!encoded || !base64.test(encoded) ||
        (platform === 'macos' && Buffer.from(encoded, 'base64').toString('base64') !== encoded)) {
      invalid.push(`Invalid Base64 in ${certificateKey}`)
    }
  }
  if (platform === 'macos' && team && !/^[A-Z0-9]{10}$/.test(team)) {
    invalid.push('Invalid Apple Team ID format in APPLE_TEAM_ID')
  }
  if (missing.length) console.error(`Missing release credentials: ${missing.join(' ')}`)
  for (const problem of invalid) console.error(problem)
  if (missing.length || invalid.length) process.exitCode = 1
}
