import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, realpathSync } from 'node:fs'
import { readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { hostedPackageHeader, packageVersionPattern, readReleaseFrontendDigest } from './package-provenance.mjs'

const manifest = 'SHA256SUMS.txt'
const sidecars = ['RELEASE-NOTES.md', 'RELEASE-ROLLBACK.md', 'PRIVACY.md', 'FRONTEND-LICENSES.md', 'GO-LICENSES.md']
export const platformPackages = new Map([
  ['windows', ['JindiDrama-amd64-installer.exe', 'JindiDrama.exe']],
  ['macos', ['JindiDrama-macos-universal.zip']],
])
const nativePackageDigestVariables = new Map([
  ['JindiDrama-amd64-installer.exe', 'JD_TESTED_WINDOWS_INSTALLER_SHA'],
  ['JindiDrama.exe', 'JD_TESTED_WINDOWS_PORTABLE_SHA'],
  ['JindiDrama-macos-universal.zip', 'JD_TESTED_MACOS_ARCHIVE_SHA'],
])
export const sharedReleaseDocuments = ['PRIVACY.md', 'RELEASE-ROLLBACK.md']
const perPlatformLicenses = ['FRONTEND-LICENSES', 'GO-LICENSES']
export const releaseLicenses = (platform) => perPlatformLicenses.map((name) => [name + '.md', name + '-' + platform + '.md'])
const releaseFiles = [
  ...[...platformPackages.values()].flat(),
  ...sharedReleaseDocuments,
  ...['windows', 'macos'].flatMap((platform) => releaseLicenses(platform).map(([, target]) => target)),
  'RELEASE-NOTES.md',
]

export async function hashFile(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

async function generate(directory, platform) {
  const entries = await readdir(directory, { withFileTypes: true })
  // Match the upload step's visible files and Windows glob casing.
  const packageExtension = process.platform === 'win32' ? /\.(exe|zip)$/i : /\.(exe|zip)$/
  const files = entries.filter((entry) => entry.isFile()).map((entry) => entry.name)
  const packages = files.filter((name) => !name.startsWith('.') && packageExtension.test(name))
  if (packages.length === 0) throw new Error(`No .exe or .zip packages found in ${directory}`)

  if (platform) {
    const expected = platformPackages.get(platform)
    if (packages.length !== expected.length || expected.some((name) => !packages.includes(name))) {
      throw new Error(`Unexpected native-tested package files for ${platform}`)
    }
  }

  const notices = files.filter((name) => sidecars.includes(name))
  const checksums = new Map()
  for (const name of [...packages, ...notices]) {
    const digest = await hashFile(join(directory, name))
    if (platform && packages.includes(name)) {
      const variable = nativePackageDigestVariables.get(name)
      const tested = variable && process.env[variable]
      if (!/^[a-fA-F0-9]{64}$/.test(tested ?? '')) throw new Error(`Missing or invalid native package SHA-256: ${name}`)
      if (digest !== tested.toLowerCase()) throw new Error(`SHA-256 differs from the native-tested package: ${name}`)
    }
    checksums.set(name, digest)
  }
  await writeManifest(directory, checksums)
}

export async function writeManifest(directory, checksums) {
  const lines = [...checksums.keys()].sort().map((name) => `${checksums.get(name)}  ${name}`)
  await writeFile(join(directory, manifest), lines.join('\n') + '\n')
}

export async function verify(directory, platform) {
  const { checksums } = await verifyFiles(directory, platform)
  return checksums
}

async function verifyFiles(directory, platform) {
  const expected = new Set(platform === 'release' ? releaseFiles : [...platformPackages.get(platform), ...sidecars])
  const entries = await readdir(directory, { withFileTypes: true })
  const files = new Set()
  for (const entry of entries) {
    if (!entry.isFile() || (entry.name !== manifest && !expected.has(entry.name))) {
      throw new Error(`Unexpected artifact entry: ${JSON.stringify(entry.name)}`)
    }
    files.add(entry.name)
  }
  for (const name of [...expected, manifest]) {
    if (!files.has(name)) throw new Error(`Missing artifact file: ${name}`)
  }

  const contents = await readFile(join(directory, manifest))
  const checksums = new Map()
  for (const line of contents.toString('utf8').replace(/\r?\n$/, '').split(/\r?\n/)) {
    const match = /^([a-fA-F0-9]{64})  (.+)$/.exec(line)
    if (!match) throw new Error(`Malformed ${manifest} entry`)
    const [, digest, name] = match
    if (!expected.has(name) || checksums.has(name)) {
      throw new Error(`Unexpected or duplicate checksum entry: ${JSON.stringify(name)}`)
    }
    checksums.set(name, digest.toLowerCase())
  }
  for (const name of expected) {
    if (!checksums.has(name)) throw new Error(`Missing checksum for ${name}`)
  }
  for (const [name, digest] of checksums) {
    if (await hashFile(join(directory, name)) !== digest) throw new Error(`SHA-256 mismatch: ${name}`)
    console.log(`${name}: OK`)
  }
  const manifestFile = { digest: createHash('sha256').update(contents).digest('hex'), size: contents.length }
  return { checksums, manifestFile }
}

export async function readVerifiedText(directory, name, digest) {
  const contents = await readFile(join(directory, name))
  if (createHash('sha256').update(contents).digest('hex') !== digest) {
    throw new Error(`SHA-256 mismatch: ${name}`)
  }
  return contents.toString('utf8')
}

async function verifyHostedPackageFiles(directory, platform, env) {
  const header = hostedPackageHeader(env)
  const verified = await verifyFiles(directory, platform)
  const name = 'RELEASE-NOTES.md'
  const notes = await readVerifiedText(directory, name, verified.checksums.get(name))
  const lines = notes.split(/\r?\n/, header.length)
  if (header.some((line, index) => lines[index] !== line)) {
    throw new Error(`${platform} release notes do not match the expected mode, version, commit, run, and attempt`)
  }
  if (env.PACKAGE_MODE === 'release') readReleaseFrontendDigest(notes)
  return verified
}

export async function verifyHostedPackage(directory, platform, env = process.env) {
  return (await verifyHostedPackageFiles(directory, platform, env)).checksums
}

async function verifyReleaseTag(tag, directory) {
  if (!packageVersionPattern.test(tag)) throw new Error('Expected a valid release version')
  let revision
  try {
    revision = execFileSync('git', ['rev-parse', '--verify', '--end-of-options', 'refs/tags/' + tag + '^{commit}'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch (error) {
    throw new Error('Cannot resolve local Git tag ' + tag + ' to a commit', { cause: error })
  }
  const { checksums, manifestFile } = await verifyFiles(directory, 'release')
  const name = 'RELEASE-NOTES.md'
  const notes = await readVerifiedText(directory, name, checksums.get(name))
  const lines = notes.split(/\r?\n/, 4)
  const runLink = /\]\(https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/actions\/runs\/([1-9]\d*)\/attempts\/([1-9]\d*)\)$/.exec(lines[3])
  if (!runLink) throw new Error('Release notes are missing GitHub build provenance')
  const [, repository, run, attempt] = runLink
  const header = hostedPackageHeader({
    PACKAGE_MODE: 'release',
    PACKAGE_VERSION: tag,
    GITHUB_ACTIONS: 'true',
    GITHUB_REPOSITORY: repository,
    GITHUB_SHA: revision,
    GITHUB_RUN_ID: run,
    GITHUB_RUN_ATTEMPT: attempt,
  })
  if (header.some((line, index) => lines[index] !== line)) {
    throw new Error('Release handoff version or build commit does not match the local release tag')
  }
  readReleaseFrontendDigest(notes)
  console.log('Release tag ' + tag + ' matches build commit ' + revision)
  return { checksums, manifestFile, repository, revision, notes, run, attempt }
}

async function readGitHubJSON(url, signal, failure) {
  try {
    const response = await fetch(url, {
      redirect: 'error', credentials: 'omit', cache: 'no-store', signal,
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'JindiDrama-release-verification' },
    })
    if (response.status === 200) return await response.json()
    await response.body?.cancel()
  } catch {
    // Keep transport and response details out of release verification logs.
  }
  throw new Error(failure)
}

async function remoteReleaseRevision(repository, tag) {
  const api = 'https://api.github.com/repos/' + repository + '/git'
  const signal = AbortSignal.timeout(20_000)
  const failure = 'Cannot resolve GitHub release tag ' + tag
  // Query GitHub directly because a local Git URL rewrite can select a mirror.
  const reference = await readGitHubJSON(api + '/ref/tags/' + encodeURIComponent(tag), signal, failure)
  if (reference?.ref !== 'refs/tags/' + tag) throw new Error('Unexpected GitHub release tag reference: ' + tag)
  const visited = new Set()
  let object = reference.object
  while (typeof object?.sha === 'string' && /^[0-9a-f]{40}$/.test(object.sha)) {
    if (object.type === 'commit') return object.sha
    if (object.type !== 'tag' || visited.has(object.sha)) break
    visited.add(object.sha)
    const annotation = await readGitHubJSON(api + '/tags/' + object.sha, signal, failure)
    if (annotation?.sha !== object.sha) break
    object = annotation.object
  }
  throw new Error('Unexpected GitHub release tag object: ' + tag)
}

function normalizedReleaseBody(body) {
  return body.replace(/\r\n/g, '\n').trimEnd()
}

function verifyReleaseJobs(response, { repository, revision, run, attempt }) {
  if (!Array.isArray(response?.jobs) || response.total_count !== response.jobs.length) {
    throw new Error('Expected the complete GitHub Actions jobs response for the release attempt')
  }
  const runURL = `https://api.github.com/repos/${repository}/actions/runs/${run}`.toLowerCase()
  const required = [
    ['package-release (windows-latest)', [
      'verify distribution source history',
      'verify frontend release regressions',
      'verify native Go release regressions',
      'build (windows, NSIS installer)',
      'confirm dependency files stayed unchanged',
      'verify built frontend digest',
      'sign application and installer (windows release)',
      'verify installer and WebView2 startup (windows)',
      'generate release notes',
      'generate SHA-256 from native verification',
      'upload platform package',
    ]],
    ['package-release (macos-latest)', [
      'verify distribution source history',
      'verify frontend release regressions',
      'verify native Go release regressions',
      'build and verify deployment target (macos)',
      'confirm dependency files stayed unchanged',
      'verify built frontend digest',
      'sign application (macos release)',
      'notarize application (macos release)',
      'zip (macos)',
      'verify archived desktop startup (macos)',
      'generate release notes',
      'generate SHA-256 from native verification',
      'upload platform package',
    ]],
    ['verify-windows-download', ['verify downloaded Windows packages']],
    ['verify-macos-intel', ['verify the downloaded Universal archive on Intel']],
    ['assemble-release', [
      'download Windows package for release handoff',
      'download macOS package for release handoff',
      'assemble and verify the release handoff',
      'upload verified release handoff',
    ]],
  ]
  const verifiedJobs = []
  const ids = new Set()
  for (const [name, steps] of required) {
    const matching = response.jobs.filter((job) => job?.name === name)
    if (matching.length !== 1) throw new Error(`Expected one release job named ${name}`)
    const [job] = matching
    if (job.workflow_name !== 'package' || typeof job.run_url !== 'string' || job.run_url.toLowerCase() !== runURL ||
        String(job.run_id) !== run || String(job.run_attempt) !== attempt || job.head_sha !== revision ||
        job.status !== 'completed' || job.conclusion !== 'success') {
      throw new Error(`Release job ${name} must have succeeded for build ${run} attempt ${attempt} at ${revision}`)
    }
    if (!Number.isSafeInteger(job.id) || job.id < 1 || ids.has(job.id)) {
      throw new Error(`Unexpected GitHub Actions job ID for ${name}`)
    }
    ids.add(job.id)
    if (!Array.isArray(job.steps)) throw new Error(`Missing steps for release job ${name}`)
    const stepNumbers = []
    let lastNumber = 0
    for (const stepName of steps) {
      const matchingSteps = job.steps.filter((step) => step?.name === stepName)
      if (matchingSteps.length !== 1) throw new Error(`Expected one release step named ${stepName} in ${name}`)
      const [step] = matchingSteps
      if (step.status !== 'completed' || step.conclusion !== 'success' ||
          !Number.isSafeInteger(step.number) || step.number <= lastNumber) {
        throw new Error(`Release job ${name} steps must have succeeded in order: ${stepName}`)
      }
      lastNumber = step.number
      stepNumbers.push(step.number)
    }
    verifiedJobs.push({ id: job.id, stepNumbers })
  }
  return verifiedJobs
}

function verifyActionsArtifactMetadata(artifact, name, { repository, revision, run }) {
  if (artifact?.name !== name || artifact.expired !== false ||
      !Number.isSafeInteger(artifact.id) || artifact.id < 1 ||
      !Number.isSafeInteger(artifact.size_in_bytes) || artifact.size_in_bytes < 1 ||
      typeof artifact.digest !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(artifact.digest) ||
      typeof artifact.url !== 'string' ||
      artifact.url.toLowerCase() !== `https://api.github.com/repos/${repository.toLowerCase()}/actions/artifacts/${artifact.id}` ||
      String(artifact.workflow_run?.id) !== run || artifact.workflow_run?.head_sha !== revision) {
    throw new Error(`GitHub Actions artifact does not match ${name} from build ${run} at ${revision}`)
  }
}

function verifyActionsArchive(name, archiveFile, artifact, handoff, files, fileLabel) {
  verifyActionsArtifactMetadata(artifact, name, handoff)
  const expected = { size: artifact.size_in_bytes, digest: artifact.digest.slice(7), files }
  const helper = fileURLToPath(new URL('./verify-release-archive.py', import.meta.url))
  const python = process.platform === 'win32' ? 'python' : 'python3'
  const result = spawnSync(python, ['-I', helper, archiveFile], {
    encoding: 'utf8', input: JSON.stringify(expected), timeout: 120_000, windowsHide: true,
  })
  if (result.error) throw new Error('Cannot run the Python 3 Actions archive verifier', { cause: result.error })
  if (result.status !== 0) throw new Error(result.stderr.trim() || 'GitHub Actions ZIP verification failed: ' + name)
  console.log(`GitHub Actions artifact ${artifact.id} matches the original ZIP and all ${Object.keys(files).length} ${fileLabel}`)
  return artifact.id
}

async function verifySmokeArchives(version, repository, revision, run, attempt, root) {
  const env = {
    PACKAGE_MODE: 'smoke', PACKAGE_VERSION: version, GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: repository,
    GITHUB_SHA: revision, GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt,
  }
  const artifactIDs = new Set()
  for (const platform of platformPackages.keys()) {
    const directory = join(root, platform)
    const { checksums, manifestFile } = await verifyHostedPackageFiles(directory, platform, env)
    const files = { [manifest]: manifestFile }
    for (const [name, digest] of checksums) {
      const { size } = await stat(join(directory, name))
      files[name] = { size, digest }
    }
    const artifact = JSON.parse(await readFile(join(root, 'raw', platform + '-metadata.json'), 'utf8'))
    const id = verifyActionsArchive(`package-${platform}-latest-attempt-${attempt}`, join(root, 'raw', platform + '-actions.zip'),
      artifact, { repository, revision, run }, files, platform + ' package files')
    if (artifactIDs.has(id)) throw new Error('Duplicate GitHub Actions artifact ID: ' + id)
    artifactIDs.add(id)
  }
  console.log(`Windows and macOS smoke archives verified for ${version} at ${revision}, run ${run} attempt ${attempt}`)
}

function matchesReleasePath(value, repository, expected) {
  const prefix = `https://github.com/${repository}/releases/`
  if (typeof value !== 'string' || !value.startsWith(prefix)) return false
  const segments = value.slice(prefix.length).split('/')
  try {
    return segments.length === expected.length &&
      expected.every((segment, index) => decodeURIComponent(segments[index]) === segment)
  } catch {
    return false
  }
}

function validPublicationTime(value) {
  if (typeof value !== 'string') return false
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.\d+)?Z$/.exec(value)
  if (!match) return false
  const date = new Date(match[1] + 'Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 19) === match[1]
}

const assetRedirectHosts = new Set(['release-assets.githubusercontent.com', 'objects.githubusercontent.com'])
const redirectStatuses = new Set([301, 302, 303, 307, 308])

export async function verifyPublicReleaseAsset(url, { name, size, digest }, request = fetch) {
  const signal = AbortSignal.timeout(300_000)
  let target = URL.canParse(url) ? new URL(url) : null
  if (!target || target.origin !== 'https://api.github.com' || target.username || target.password || target.search || target.hash) {
    throw new Error('Invalid public asset API URL: ' + name)
  }
  let response
  for (let redirects = 0; redirects <= 3; redirects++) {
    try {
      response = await request(target, {
        redirect: 'manual', credentials: 'omit', signal,
        headers: { Accept: 'application/octet-stream', 'Accept-Encoding': 'identity', 'User-Agent': 'JindiDrama-release-verification' },
      })
    } catch {
      throw new Error('Cannot fetch public asset: ' + name)
    }
    if (!redirectStatuses.has(response.status)) break
    await response.body?.cancel()
    const location = response.headers.get('location') ?? ''
    // Check the raw authority before URL normalization removes an explicit default port.
    const host = /^https:\/\/([^/?#]+)\//.exec(location)?.[1]
    target = URL.canParse(location) ? new URL(location) : null
    if (redirects === 3 || !target || !assetRedirectHosts.has(host) || target.host !== host || target.hash) {
      throw new Error('Unexpected public asset redirect: ' + name)
    }
  }

  const length = response.headers.get('content-length')
  const encoding = response.headers.get('content-encoding')
  if (response.status !== 200 || !response.body || (encoding && encoding !== 'identity')) {
    await response.body?.cancel()
    throw new Error(`Unexpected public asset response (${response.status}): ${name}`)
  }
  if (length !== null && length !== String(size)) {
    await response.body.cancel()
    throw new Error('Public asset size mismatch: ' + name)
  }

  const hash = createHash('sha256')
  let bytes = 0
  try {
    for await (const chunk of response.body) {
      bytes += chunk.length
      if (bytes > size) break
      hash.update(chunk)
    }
  } catch {
    throw new Error('Incomplete public asset transfer: ' + name)
  }
  if (bytes !== size) throw new Error('Public asset size mismatch: ' + name)
  if (hash.digest('hex') !== digest) throw new Error('Public asset SHA-256 mismatch: ' + name)
}

async function verifyReleaseMetadata(release, draft, tag, directory, handoff) {
  const label = draft ? 'draft' : 'published release'
  const releaseLabel = draft ? 'GitHub Release draft' : 'GitHub published release'
  const assetLabel = draft ? 'Draft' : 'Published release'
  const { manifestFile, repository, notes } = handoff
  const checksums = new Map(handoff.checksums)
  const prerelease = tag.split('+', 1)[0].includes('-')
  const api = `https://api.github.com/repos/${repository}`.toLowerCase()
  if (release?.draft !== draft || release.tag_name !== tag || release.prerelease !== prerelease ||
      !Number.isSafeInteger(release.id) || release.id < 1 ||
      typeof release.url !== 'string' || release.url.toLowerCase() !== `${api}/releases/${release.id}`) {
    throw new Error(`${releaseLabel} does not match the repository, tag, and release channel`)
  }
  if (!draft && (!validPublicationTime(release.published_at) ||
      !matchesReleasePath(release.html_url, repository, ['tag', tag]))) {
    throw new Error('Published release is missing a publication time or has an unexpected public release page')
  }
  if (typeof release.body !== 'string' || normalizedReleaseBody(release.body) !== normalizedReleaseBody(notes)) {
    throw new Error(`${releaseLabel} body does not match RELEASE-NOTES.md`)
  }
  if (!Array.isArray(release.assets)) throw new Error(`Missing ${releaseLabel} assets`)

  checksums.set(manifest, manifestFile.digest)
  const files = new Map()
  const assetIDs = new Set()
  for (const asset of release.assets) {
    const name = asset?.name
    if (!checksums.has(name) || files.has(name)) {
      throw new Error(`Unexpected or duplicate ${label} asset: ${JSON.stringify(name)}`)
    }
    const { size } = name === manifest ? manifestFile : await stat(join(directory, name))
    if (!Number.isSafeInteger(asset.id) || asset.id < 1 || assetIDs.has(asset.id) || asset.state !== 'uploaded' ||
        size !== asset.size || asset.digest !== 'sha256:' + checksums.get(name)) {
      throw new Error(`${assetLabel} asset ID, upload state, size or SHA-256 mismatch: ${name}`)
    }
    if (!draft && (typeof asset.url !== 'string' || asset.url.toLowerCase() !== `${api}/releases/assets/${asset.id}` ||
        !matchesReleasePath(asset.browser_download_url, repository, ['download', tag, name]))) {
      throw new Error(`Published release download URL mismatch: ${name}`)
    }
    assetIDs.add(asset.id)
    files.set(name, { size, digest: checksums.get(name) })
  }
  for (const name of checksums.keys()) {
    if (!files.has(name)) throw new Error(`Missing ${label} asset: ${name}`)
  }
  return files
}

async function verifyPublicReleaseDownloads(release, tag, directory, handoff) {
  const { repository, revision } = handoff
  const endpoint = release.prerelease ? 'tags/' + encodeURIComponent(tag) : 'latest'
  const base = 'https://api.github.com/repos/' + repository + '/releases/'

  async function readChannel() {
    const live = await readGitHubJSON(base + endpoint, AbortSignal.timeout(20_000), 'Cannot read the public GitHub release channel')
    if (live?.id !== release.id || live.tag_name !== tag) {
      throw new Error('GitHub release channel does not match the expected public release: ' + tag)
    }
    const files = await verifyReleaseMetadata(live, false, tag, directory, handoff)
    return { assets: live.assets, files }
  }

  const { assets, files } = await readChannel()
  console.log(`Public GitHub releases/${endpoint} matches release ${release.id} and all ${files.size} handoff files`)
  for (const { name, id } of assets) {
    await verifyPublicReleaseAsset(base + 'assets/' + id, { name, ...files.get(name) })
    console.log(`Public download ${name}: SHA-256 OK`)
  }

  const downloadedIDs = new Map(assets.map(({ name, id }) => [name, id]))
  const { assets: finalAssets } = await readChannel()
  for (const { name, id } of finalAssets) {
    if (id !== downloadedIDs.get(name)) throw new Error('Public asset ID changed during download: ' + name)
  }
  if (await remoteReleaseRevision(repository, tag) !== revision) {
    throw new Error('GitHub release tag changed during download: ' + tag)
  }
  console.log(`All ${files.size} public downloads match the handoff`)
}

async function verifyLiveActionsEvidence(handoff, savedJobs, artifactName, savedArtifact) {
  const { repository, run, attempt } = handoff
  const api = 'https://api.github.com/repos/' + repository + '/actions'
  const signal = AbortSignal.timeout(20_000)
  const [jobs, artifact] = await Promise.all([
    readGitHubJSON(api + `/runs/${run}/attempts/${attempt}/jobs?per_page=100`, signal,
      'Cannot read the current GitHub Actions jobs for the release attempt'),
    readGitHubJSON(api + '/artifacts/' + savedArtifact.id, signal, 'Cannot read the current GitHub Actions release artifact'),
  ])
  const liveJobs = verifyReleaseJobs(jobs, handoff)
  if (JSON.stringify(liveJobs) !== JSON.stringify(savedJobs)) {
    throw new Error('GitHub Actions job IDs or release step numbers differ from the saved evidence')
  }
  verifyActionsArtifactMetadata(artifact, artifactName, handoff)
  if (artifact.id !== savedArtifact.id || artifact.size_in_bytes !== savedArtifact.size_in_bytes ||
      artifact.digest !== savedArtifact.digest) {
    throw new Error('GitHub Actions release artifact differs from the saved evidence')
  }
  const steps = liveJobs.reduce((total, { stepNumbers }) => total + stepNumbers.length, 0)
  console.log(`GitHub Actions build ${run} attempt ${attempt} matches all ${liveJobs.length} successful release jobs and ${steps} required steps`)
  console.log(`Live GitHub Actions artifact ${artifact.id} matches the verified original ZIP`)
}

async function verifyGitHubRelease(draft, tag, directory, metadataFile, jobsFile, archiveFile, artifactFile, downloadPublic) {
  const handoff = await verifyReleaseTag(tag, directory)
  const { repository, revision } = handoff
  const release = JSON.parse(await readFile(metadataFile, 'utf8'))
  const files = await verifyReleaseMetadata(release, draft, tag, directory, handoff)
  const jobs = verifyReleaseJobs(JSON.parse(await readFile(jobsFile, 'utf8')), handoff)
  const artifact = JSON.parse(await readFile(artifactFile, 'utf8'))
  const artifactName = `release-handoff-${tag}-attempt-${handoff.attempt}`
  verifyActionsArchive(artifactName, archiveFile, artifact, handoff, Object.fromEntries(files), 'handoff files')
  if (await remoteReleaseRevision(repository, tag) !== revision) {
    throw new Error('GitHub release tag does not match the handoff build commit')
  }
  console.log('GitHub release tag ' + tag + ' matches build commit ' + revision)
  await verifyLiveActionsEvidence(handoff, jobs, artifactName, artifact)
  const releaseLabel = draft ? 'GitHub Release draft' : 'GitHub published release'
  if (downloadPublic) await verifyPublicReleaseDownloads(release, tag, directory, handoff)
  console.log(`${releaseLabel} ${release.id} matches all ${files.size} handoff files`)
}

function isMainModule(entry) {
  // Older Node 22 versions lack import.meta.main. Eval uses argv[1] for the first user argument.
  if (!entry || entry === '-' || process.execArgv.some((arg) => /^(-[ep]+$|--(eval|print)(=|$))/.test(arg))) return false
  if (import.meta.url === pathToFileURL(entry).href) return true
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (import.meta.main ?? isMainModule(process.argv[1])) {
  const [first, platform, directory, ...extra] = process.argv.slice(2)
  const verifyReleaseModes = ['--verify-release-draft', '--verify-release-published', '--verify-release-public-downloads']
  if (first === '--generate-tested' && platformPackages.has(platform) && directory && extra.length === 0) {
    await generate(directory, platform)
  } else if (first === '--verify' && (platformPackages.has(platform) || platform === 'release') && directory && extra.length === 0) {
    await verify(directory, platform)
  } else if (first === '--verify-hosted' && platformPackages.has(platform) && directory && extra.length === 0) {
    await verifyHostedPackage(directory, platform)
  } else if (first === '--verify-smoke-archives' && platform && directory && extra.length === 4) {
    await verifySmokeArchives(platform, directory, ...extra)
  } else if (first === '--verify-release-tag' && platform && directory && extra.length === 0) {
    await verifyReleaseTag(platform, directory)
  } else if (verifyReleaseModes.includes(first) && platform && directory && extra.length === 4) {
    await verifyGitHubRelease(first === '--verify-release-draft', platform, directory, ...extra, first === '--verify-release-public-downloads')
  } else if (first && !first.startsWith('--') && platform === undefined) {
    await generate(first)
  } else {
    throw new Error('Usage: node scripts/package-checksums.mjs <package-directory> | --generate-tested <windows|macos> <package-directory> | --verify <windows|macos|release> <download-directory> | --verify-hosted <windows|macos> <download-directory> | --verify-smoke-archives <version> <repository> <commit> <run> <attempt> <download-directory> | --verify-release-tag <tag> <release-directory> | <--verify-release-draft|--verify-release-published|--verify-release-public-downloads> <tag> <release-directory> <github-release.json> <github-jobs.json> <original-handoff.zip> <github-artifact.json>')
  }
}
