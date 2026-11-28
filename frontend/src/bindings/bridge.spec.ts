import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasBridge, prime, readLibraryCache, restoreLibraryBackup, retryLibrarySave, saveLibrary, backupNow, LibraryBackupPendingError, saveSetting, saveSearch, loadCachedSearchHistory, loadCachedSetting, waitForWindowWrites, LS, cacheStats, cacheSetLimit, logEvent } from './index'
const calls: string[] = []
const receipt = { writer: expect.stringMatching(/^[a-f0-9]{32}$/), revision: expect.any(Number) }
const fake = { StorageReady: async () => true, Favorites: async () => ['d9'], History: async () => [{ dramaId: 'd9', episode: 7, positionMs: 12000, durationMs: 24000, percent: 50, watchedAt: 5 }], SearchHistory: async () => ['替嫁'],
  GetSetting: async (k: string) => (k === 'app' ? '{"theme":"light"}' : ''), SaveSetting: async (k: string) => { calls.push('set:' + k) }, SaveLibraryChanges: async () => {}, SaveSearchHistory: async () => {}, BackupNow: async () => 'x' }
describe('wails bridge', () => {
  beforeEach(() => { localStorage.clear(); calls.length = 0 }); afterEach(() => { vi.unstubAllGlobals(); delete (window as any).go })
  it('no bridge in browser mode: falls back to localStorage', () => { expect(hasBridge()).toBe(false); saveSetting(LS.app, { a: 1 }); expect(localStorage.getItem(LS.app)).toBe('{"a":1}') })
  it('distinguishes a failed SQLite write with or without a persisted recovery journal', async () => {
    const SaveLibraryChanges = vi.fn()
      .mockRejectedValueOnce(new Error('locked'))
      .mockRejectedValueOnce(new Error('locked'))
      .mockResolvedValue(undefined)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const setItem = Storage.prototype.setItem
    let blockLibrary = false
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (blockLibrary && key === LS.library) throw new DOMException('full', 'QuotaExceededError')
      return setItem.call(this, key, value)
    })
    vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges } } })
    try {
      await prime()
      expect(await saveLibrary([], ['d9'])).toBe('pending')
      const durableJournal = localStorage.getItem(LS.library)
      expect(JSON.parse(durableJournal!)).toMatchObject({ pending: true })
      blockLibrary = true
      expect(await saveLibrary([], ['d2'])).toBe('unsaved')
      expect(localStorage.getItem(LS.library)).toBe(durableJournal)
      expect(await saveLibrary([], ['d3'])).toBe('saved')
      expect(readLibraryCache()).not.toHaveProperty('pending')
    } finally {
      storage.mockRestore()
      warn.mockRestore()
    }
  })

  it('detects when an earlier acknowledgement has since persisted a queued recovery receipt', async () => {
    let finishFirst!: () => void
    const firstWrite = new Promise<void>((resolve) => { finishFirst = resolve })
    const SaveLibraryChanges = vi.fn().mockReturnValueOnce(firstWrite).mockRejectedValueOnce(new Error('locked'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const setItem = Storage.prototype.setItem
    let skipNextJournalWrite = false
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (skipNextJournalWrite && key === LS.library) {
        skipNextJournalWrite = false
        throw new DOMException('full', 'QuotaExceededError')
      }
      return setItem.call(this, key, value)
    })
    vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges } } })
    try {
      await prime()
      const first = saveLibrary([], ['d1'])
      await vi.waitFor(() => expect(SaveLibraryChanges).toHaveBeenCalledTimes(1))
      skipNextJournalWrite = true
      const second = saveLibrary([], ['d2'])
      expect(JSON.parse(localStorage.getItem(LS.library)!).favorites).toEqual(['d1'])
      finishFirst()
      expect(await first).toBe('saved')
      expect(await second).toBe('pending')
      expect(JSON.parse(localStorage.getItem(LS.library)!)).toMatchObject({ favorites: ['d2'], pending: true })
    } finally {
      storage.mockRestore()
      warn.mockRestore()
    }
  })

  it('reports a browser library write that could not be saved', async () => {
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    try {
      expect(await saveLibrary([], ['d1'])).toBe('unsaved')
    } finally {
      storage.mockRestore()
    }
    expect(await saveLibrary([], ['d1'])).toBe('saved')
  })
  it.each(['pending', 'unsaved'])('blocks a backup after a library write reports %s', async (result) => {
    let rejectWrite!: (error: Error) => void
    const failedWrite = new Promise<never>((_, reject) => { rejectWrite = reject })
    const BackupNow = vi.fn().mockResolvedValue('/backup.db')
    const SaveLibraryChanges = vi.fn().mockReturnValueOnce(failedWrite)
      .mockResolvedValueOnce({ favorites: ['d2'], history: [] })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const setItem = Storage.prototype.setItem
    let blockLibrary = false
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (blockLibrary && key === LS.library) throw new DOMException('full', 'QuotaExceededError')
      return setItem.call(this, key, value)
    })
    vi.stubGlobal('go', { app: { App: { ...fake, BackupNow, SaveLibraryChanges } } })
    try {
      await prime()
      blockLibrary = result === 'unsaved'
      const write = saveLibrary([], ['d2'])
      const backup = expect(backupNow()).rejects.toBeInstanceOf(LibraryBackupPendingError)
      await vi.waitFor(() => expect(SaveLibraryChanges).toHaveBeenCalledOnce())
      expect(BackupNow).not.toHaveBeenCalled()
      rejectWrite(new Error('locked'))
      expect(await write).toBe(result)
      await backup
      expect(BackupNow).not.toHaveBeenCalled()

      blockLibrary = false
      expect(await retryLibrarySave([], ['d2'])).toBe('saved')
      expect(readLibraryCache()).not.toHaveProperty('pending')
      expect(await backupNow()).toBe('/backup.db')
      expect(BackupNow).toHaveBeenCalledOnce()
    } finally {
      rejectWrite(new Error('fixture cleanup'))
      storage.mockRestore()
      warn.mockRestore()
    }
  })

  it('retries the same receipt and preserves edits arriving while recovery is blocked', async () => {
    let finishRetry!: (state: { favorites: string[]; history: [] }) => void
    const held = new Promise<{ favorites: string[]; history: [] }>((resolve) => { finishRetry = resolve })
    let databaseFavorites = ['d9']
    const BackupNow = vi.fn().mockResolvedValue('/backup.db')
    const SaveLibraryChanges = vi.fn()
      .mockRejectedValueOnce(new Error('locked'))
      .mockReturnValueOnce(held)
      .mockResolvedValueOnce({ favorites: ['d3', 'd2', 'd9', 'd1', 'd4'], history: [] })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('go', { app: { App: {
      ...fake, SaveLibraryChanges, BackupNow, Favorites: async () => databaseFavorites, History: async () => [],
    } } })
    try {
      await prime()
      expect(await saveLibrary([], ['d2', 'd9'])).toBe('pending')
      const firstReceipt = SaveLibraryChanges.mock.calls[0][0].receipt
      databaseFavorites = ['d9', 'd1']
      const retry = retryLibrarySave([], ['d2', 'd9'])
      await vi.waitFor(() => expect(SaveLibraryChanges).toHaveBeenCalledTimes(2))
      expect(SaveLibraryChanges.mock.calls[1][0]).toMatchObject({ receipt: firstReceipt, addedFavorites: ['d2'] })
      const onReconciled = vi.fn()
      const second = saveLibrary([], ['d3', 'd2', 'd9'], { onReconciled })
      const backup = backupNow()
      expect(BackupNow).not.toHaveBeenCalled()
      finishRetry({ favorites: ['d2', 'd9', 'd1'], history: [] })
      expect(await retry).toBe('pending')
      expect(await second).toBe('saved')
      expect(onReconciled).toHaveBeenCalledOnce()
      expect(readLibraryCache()?.favorites).toEqual(['d3', 'd2', 'd9', 'd1', 'd4'])
      expect(await backup).toBe('/backup.db')
      expect(BackupNow).toHaveBeenCalledOnce()
      expect(SaveLibraryChanges.mock.calls[2][0]).toMatchObject({
        addedFavorites: ['d3'], removedFavorites: [], preserveNewerHistory: true,
      })
    } finally {
      finishRetry({ favorites: [], history: [] })
      warn.mockRestore()
    }
  })

  it('keeps a record unseen by the user when an acknowledgement is followed by another edit', async () => {
    const locked = new Error('locked')
    let failSecond!: (reason: Error) => void
    const paused = new Promise<never>((_, reject) => { failSecond = reject })
    const view = (favorites: string[]) => ({ favorites, history: [] })
    const SaveLibraryChanges = vi.fn()
      .mockRejectedValueOnce(locked)
      .mockResolvedValueOnce(view(['d2', 'd9']))
      .mockRejectedValueOnce(locked)
      .mockResolvedValueOnce(view(['d3', 'd2', 'd9', 'd1']))
      .mockReturnValueOnce(paused)
      .mockResolvedValueOnce(view(['d4', 'd3', 'd2', 'd9', 'd1']))
      .mockResolvedValueOnce(view(['d5', 'd4', 'd3', 'd2', 'd9', 'd1']))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges, History: async () => [] } } })
    try {
      await prime()
      await saveLibrary([], ['d2', 'd9'])
      expect(await retryLibrarySave([], ['d2', 'd9'])).toBe('saved')
      await saveLibrary([], ['d3', 'd2', 'd9'])
      const second = saveLibrary([], ['d4', 'd3', 'd2', 'd9'])
      await vi.waitFor(() => expect(SaveLibraryChanges).toHaveBeenCalledTimes(5))
      expect(readLibraryCache()?.favorites).toContain('d1')
      const newest = saveLibrary([], ['d5', 'd4', 'd3', 'd2', 'd9'], {
        before: view(['d4', 'd3', 'd2', 'd9']),
      })
      expect(readLibraryCache()?.favorites).toContain('d1')
      expect(readLibraryCache()?.batches?.at(-1)?.intent?.removedFavorites).toEqual([])
      failSecond(locked)
      expect(await second).toBe('pending')
      expect(await newest).toBe('saved')
      expect(SaveLibraryChanges.mock.lastCall?.[0]).toMatchObject({ addedFavorites: ['d5'], removedFavorites: [] })
      expect(readLibraryCache()?.favorites).toContain('d1')
    } finally {
      warn.mockRestore()
    }
  })

  it('recognizes a durable journal containing an already acknowledged prefix', async () => {
    const locked = new Error('locked')
    const SaveLibraryChanges = vi.fn()
      .mockRejectedValueOnce(locked).mockRejectedValueOnce(locked)
      .mockResolvedValueOnce({ favorites: ['d2'], history: [] }).mockRejectedValueOnce(locked)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges, History: async () => [] } } })
    await prime()
    try {
      await saveLibrary([], ['d2'])
      await saveLibrary([], ['d3', 'd2'])
      const saved = localStorage.getItem(LS.library)
      const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError')
      })
      try {
        expect(await retryLibrarySave([], ['d3', 'd2'])).toBe('pending')
        expect(readLibraryCache()?.batches).toHaveLength(1)
        expect(localStorage.getItem(LS.library)).toBe(saved)
      } finally {
        storage.mockRestore()
      }
    } finally {
      warn.mockRestore()
    }
  })

  it('does not discard an offline journal when retry still cannot open desktop storage', async () => {
    const StorageReady = vi.fn().mockResolvedValue(false)
    const SaveLibraryChanges = vi.fn()
    vi.stubGlobal('go', { app: { App: { ...fake, StorageReady, SaveLibraryChanges } } })
    await prime()
    expect(await saveLibrary([], ['d1'])).toBe('pending')
    const savedJournal = localStorage.getItem(LS.library)
    expect(await retryLibrarySave([], ['d1'])).toBe('pending')
    expect(localStorage.getItem(LS.library)).toBe(savedJournal)
    expect(SaveLibraryChanges).not.toHaveBeenCalled()
  })

  it('prime hydrates localStorage from SQLite data', async () => {
    ;(window as any).go = { app: { App: fake } }; expect(hasBridge()).toBe(true); await prime()
    const lib = JSON.parse(localStorage.getItem(LS.library)!); expect(lib.favorites).toEqual(['d9']); expect(lib.history[0]).toMatchObject({ dramaId: 'd9', episode: 7, positionSec: 12 }); expect(localStorage.getItem(LS.app)).toBe('{"theme":"light"}')
  })
  it('cache + log calls go through Go bridge; browser mode is a safe no-op', async () => {
    expect(await cacheStats()).toBeNull(); await cacheSetLimit(2); logEvent('error', 'player', 'x')
    const sent: unknown[][] = []; ;(window as any).go = { app: { App: { ...fake, CacheStats: async () => ({ bytes: 5, files: 1, max: 9 }), CacheSetLimitMB: async (mb: number) => { sent.push(['limit', mb]) }, LogEvent: async (...a: unknown[]) => { sent.push(['log', ...a]) } } } }
    expect((await cacheStats())!.files).toBe(1); await cacheSetLimit(2); logEvent('warn', 'player', 'm'); await Promise.resolve()
    expect(sent).toEqual([['limit', 2048], ['log', 'warn', 'player', 'm']])
  })
  it('deletes SQLite history on the first change after loading', async () => {
    const SaveLibraryChanges = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges } } })
    await prime()
    await saveLibrary([], ['d9'])
    expect(SaveLibraryChanges).toHaveBeenCalledExactlyOnceWith({ history: [], removed: ['d9'], receipt })
  })

  it('keeps imported rows and user edits made while the backup chooser was open', async () => {
    const original = (await fake.History())[0]
    const imported = { ...original, dramaId: 'd2' }
    const response = { state: { favorites: ['d9', 'd2'], history: [original, imported] }, favoritesAdded: 1, historyAdded: 1 }
    let finish!: () => void
    const restoreResult = new Promise<typeof response>((resolve) => { finish = () => resolve(response) })
    const RestoreLibraryBackup = vi.fn().mockReturnValue(restoreResult)
    const SaveLibraryChanges = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('go', { app: { App: { ...fake, RestoreLibraryBackup, SaveLibraryChanges } } })
    await prime()
    const restore = restoreLibraryBackup()
    await Promise.resolve()
    expect(RestoreLibraryBackup).toHaveBeenCalledOnce()
    const edit = saveLibrary([], [])
    finish()
    expect(await restore).toMatchObject({ state: { favorites: ['d2'], history: [{ dramaId: 'd2' }] } })
    await edit
    expect(SaveLibraryChanges).toHaveBeenCalledExactlyOnceWith({
      addedFavorites: [], removedFavorites: ['d9'], favoriteOrder: [], history: [], removed: ['d9'],
      preserveNewerHistory: true, receipt, readBack: true, legacyJournal: undefined,
    })
    expect(readLibraryCache()).not.toHaveProperty('pending')
    expect(readLibraryCache()?.history.map(({ dramaId }) => dramaId)).toEqual(['d2'])
  })

  it('retries an earlier edit when a subsequent edit persists after backup restore', async () => {
    const original = (await fake.History())[0]
    const imported = { ...original, dramaId: 'd2' }
    const response = { state: { favorites: ['d9', 'd2'], history: [original, imported] }, favoritesAdded: 1, historyAdded: 1 }
    let finish!: () => void
    const restoreResult = new Promise<typeof response>((resolve) => { finish = () => resolve(response) })
    const RestoreLibraryBackup = vi.fn().mockReturnValue(restoreResult)
    const SaveLibraryChanges = vi.fn().mockRejectedValueOnce(new Error('database locked')).mockResolvedValue(undefined)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('go', { app: { App: { ...fake, RestoreLibraryBackup, SaveLibraryChanges } } })
    try {
      await prime()
      const restore = restoreLibraryBackup()
      await Promise.resolve()
      const first = saveLibrary([], ['d9'])
      const second = saveLibrary([], [])
      finish()
      await Promise.all([restore, first, second])
      expect(SaveLibraryChanges).toHaveBeenCalledTimes(3)
      expect(SaveLibraryChanges.mock.calls[1]).toEqual(SaveLibraryChanges.mock.calls[0])
      expect(SaveLibraryChanges.mock.calls[1]?.[0]).toMatchObject({ removed: ['d9'] })
      expect(SaveLibraryChanges.mock.calls[2]?.[0]).toMatchObject({ removedFavorites: ['d9'], readBack: true })
      expect(readLibraryCache()).toMatchObject({ favorites: ['d2'], history: [{ dramaId: 'd2' }] })
      expect(readLibraryCache()).not.toHaveProperty('pending')
    } finally {
      warn.mockRestore()
    }
  })

  it('replays pending deletes before SQLite hydration on restart', async () => {
    const SaveLibraryChanges = vi.fn().mockResolvedValue(undefined)
    const History = vi.fn().mockImplementationOnce(fake.History).mockResolvedValueOnce([])
    vi.stubGlobal('go', { app: { App: { ...fake, History, SaveLibraryChanges } } })
    localStorage.setItem(LS.library, JSON.stringify({ history: [], favorites: ['d9'], pending: true }))
    await prime()
    expect(SaveLibraryChanges).toHaveBeenCalledExactlyOnceWith({
      history: [], removed: ['d9'], receipt, readBack: true, legacyJournal: expect.any(String),
    })
    expect(JSON.parse(localStorage.getItem(LS.library)!)).toEqual({ history: [], favorites: ['d9'] })
  })

  it('does not rewrite legacy playback milliseconds when only favorites change', async () => {
    const row = { dramaId: 'd9', episode: 7, positionMs: 9007199254740962, durationMs: 0, percent: 9, watchedAt: 5 }
    const SaveLibraryChanges = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('go', { app: { App: { ...fake, History: async () => [row], SaveLibraryChanges } } })
    await prime()
    const { history } = readLibraryCache()!
    expect(Math.round(history[0].positionSec! * 1000)).not.toBe(row.positionMs)
    expect(await saveLibrary(history, ['d9', 'd2'])).toBe('saved')
    expect(SaveLibraryChanges).toHaveBeenNthCalledWith(1, expect.objectContaining({ history: [], favorites: ['d9', 'd2'] }))
    const advanced = { ...history[0], positionSec: 2.345, watchedAt: 10 }
    expect(await saveLibrary([advanced], ['d9', 'd2'])).toBe('saved')
    expect(SaveLibraryChanges).toHaveBeenNthCalledWith(2, expect.objectContaining({
      history: [{ ...row, positionMs: 2345, watchedAt: 10 }],
    }))
  })

  it('rejects invalid new history before queuing it', async () => {
    const SaveLibraryChanges = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges } } })
    await prime()
    const { history, favorites } = readLibraryCache()!
    const invalid = { ...history[0], watchedAt: 8640000000000001 }
    expect(await saveLibrary([invalid], favorites)).toBe('unsaved')
    expect(readLibraryCache()).toEqual({ history, favorites })
    expect(SaveLibraryChanges).not.toHaveBeenCalled()
    expect(await saveLibrary(history, ['d9', 'd2'])).toBe('saved')
  })

  it('recovers valid deletions, favorites and history alongside an invalid legacy update', async () => {
    const invalid = { dramaId: 'd7', episode: 1, percent: 15, watchedAt: 8640000000000001 }
    const valid = { dramaId: 'd8', episode: 2, percent: 20, watchedAt: 2000 }
    const row = { ...valid, positionMs: 0, durationMs: 0 }
    const favorites = ['d2', 'd9']
    const SaveLibraryChanges = vi.fn().mockResolvedValue({ favorites, history: [row] })
    const pending = {
      pending: true, favorites, history: [invalid, valid],
      intent: { addedFavorites: ['d2'], removedFavorites: [], favoriteOrder: favorites, updatedHistory: [invalid, valid], removedHistory: ['d9'] },
    }
    localStorage.setItem(LS.library, JSON.stringify(pending))
    vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges } } })
    await prime()
    expect(SaveLibraryChanges).toHaveBeenCalledWith(expect.objectContaining({
      history: [row], addedFavorites: ['d2'], removed: ['d9'], readBack: true,
    }))
    expect(readLibraryCache()).toMatchObject({ favorites, history: [valid] })
    expect(readLibraryCache()).not.toHaveProperty('pending')
  })

  it('replays the local catalog count after a failed count-only write', async () => {
    const row = { dramaId: 'local-d9', episode: 1, positionMs: 1000, durationMs: 1000, percent: 100, watchedAt: 5 }
    const updated = { ...row, episodeCountAtWatch: 2 }
    const SaveLibraryChanges = vi.fn().mockRejectedValueOnce(new Error('locked'))
      .mockResolvedValueOnce({ favorites: ['d9'], history: [updated] })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      vi.stubGlobal('go', { app: { App: { ...fake, History: async () => [row], SaveLibraryChanges } } })
      await prime()
      const { history, favorites } = readLibraryCache()!
      expect(history[0]).not.toHaveProperty('episodeCountAtWatch')
      await saveLibrary([{ ...history[0], episodeCountAtWatch: 2 }], favorites)
      expect(readLibraryCache()?.pending).toBe(true)
      expect(SaveLibraryChanges).toHaveBeenNthCalledWith(1, expect.objectContaining({ history: [updated], receipt }))
      await prime()
      expect(SaveLibraryChanges).toHaveBeenNthCalledWith(2, expect.objectContaining({
        history: [updated], receipt, readBack: true,
      }))
      expect(readLibraryCache()).toMatchObject({ history: [{ episodeCountAtWatch: 2 }] })
      expect(readLibraryCache()).not.toHaveProperty('pending')
    } finally {
      warn.mockRestore()
    }
  })

  it('keeps the latest pending write when the same state is queued twice', async () => {
    let finishFirst!: () => void
    let finishSecond!: () => void
    const firstWrite = new Promise<void>((resolve) => { finishFirst = resolve })
    const secondWrite = new Promise<void>((resolve) => { finishSecond = resolve })
    const SaveLibraryChanges = vi.fn().mockReturnValueOnce(firstWrite).mockReturnValueOnce(secondWrite).mockResolvedValue(undefined)
    vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges } } })
    await prime()
    const first = saveLibrary([], ['d9'])
    const second = saveLibrary([], [])
    const latest = saveLibrary([], ['d9'])
    finishFirst()
    await first
    const pending = JSON.parse(localStorage.getItem(LS.library)!)
    expect(pending).toMatchObject({ history: [], favorites: ['d9'], pending: true })
    expect(pending.batches).toMatchObject([
      { receipt, intent: { removedFavorites: ['d9'] } },
      { receipt, intent: { addedFavorites: ['d9'] } },
    ])
    finishSecond()
    await Promise.all([second, latest])
    expect(SaveLibraryChanges).toHaveBeenCalledTimes(3)
    expect(JSON.parse(localStorage.getItem(LS.library)!)).toEqual({ history: [], favorites: ['d9'] })
  })

  it('saves changes in order and recovers from a failed first write', async () => {
    let fail!: (err: Error) => void
    const firstWrite = new Promise<void>((_, reject) => { fail = reject })
    const SaveLibraryChanges = vi.fn().mockReturnValueOnce(firstWrite).mockResolvedValue(undefined)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges } } })
    try {
      await prime()
      const first = saveLibrary([], ['d9'])
      const second = saveLibrary([{ dramaId: 'd2', episode: 1, percent: 1, watchedAt: 10 }], [])
      await Promise.resolve()
      expect(SaveLibraryChanges).toHaveBeenCalledTimes(1)
      fail(new Error('test rollback'))
      await Promise.all([first, second])
      expect(SaveLibraryChanges).toHaveBeenNthCalledWith(2, {
        favorites: [],
        history: [{ dramaId: 'd2', episode: 1, positionMs: 0, durationMs: 0, percent: 1, watchedAt: 10 }],
        removed: ['d9'], receipt,
      })
      expect(warn).toHaveBeenCalledOnce()
    } finally {
      warn.mockRestore()
    }
  })
  it('recovers offline edits without deleting rows that were absent in the startup cache', async () => {
    const cached = { dramaId: 'd1', episode: 2, percent: 40, watchedAt: 10 }
    const viewed = { dramaId: 'd2', episode: 3, percent: 50, watchedAt: 30 }
    const persisted = { dramaId: 'd9', episode: 1, percent: 42, watchedAt: 20, positionMs: 5000, durationMs: 12000 }
    localStorage.setItem(LS.library, JSON.stringify({ history: [cached], favorites: ['d1'] }))
    vi.stubGlobal('go', { app: { App: { ...fake, StorageReady: async () => false } } })
    await prime()
    await saveLibrary([viewed], ['d2'])
    expect(JSON.parse(localStorage.getItem(LS.library)!)).toMatchObject({
      pending: true, batches: [{ receipt, intent: { addedFavorites: ['d2'], removedFavorites: ['d1'], updatedHistory: [viewed], removedHistory: ['d1'] } }],
    })

    const recovered = { ...viewed, positionMs: 0, durationMs: 0 }
    const SaveLibraryChanges = vi.fn().mockResolvedValue(undefined)
    const Favorites = vi.fn().mockResolvedValueOnce(['d1', 'd9']).mockResolvedValueOnce(['d2', 'd9', 'd3'])
    const History = vi.fn().mockResolvedValueOnce([{ ...cached, positionMs: 0, durationMs: 0 }, persisted]).mockResolvedValueOnce([recovered, persisted])
    vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges, Favorites, History } } })
    await prime()
    expect(SaveLibraryChanges).toHaveBeenCalledExactlyOnceWith({
      addedFavorites: ['d2'], removedFavorites: ['d1'], removed: ['d1'], favoriteOrder: ['d2'],
      history: [recovered], preserveNewerHistory: true, receipt, readBack: true, legacyJournal: undefined,
    })
    expect(JSON.parse(localStorage.getItem(LS.library)!)).toMatchObject({
      favorites: ['d2', 'd9', 'd3'], history: [{ dramaId: 'd2' }, { dramaId: 'd9' }],
    })
    expect(JSON.parse(localStorage.getItem(LS.library)!)).not.toHaveProperty('pending')
  })

  it('uses the same sparse journal after a failed startup recovery and another offline change', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const SaveLibraryChanges = vi.fn().mockRejectedValueOnce(new Error('locked'))
      .mockResolvedValueOnce({ favorites: ['d1', 'd9', 'd7'], history: await fake.History() })
      .mockResolvedValueOnce({ favorites: ['d3', 'd9', 'd7'], history: [] })
    const Favorites = vi.fn().mockResolvedValueOnce(['d9']).mockResolvedValueOnce(['d9', 'd7'])
    try {
      vi.stubGlobal('go', { app: { App: { ...fake, StorageReady: async () => false } } })
      await prime()
      await saveLibrary([], ['d1'])
      vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges, Favorites } } })
      await prime()
      expect(JSON.parse(localStorage.getItem(LS.library)!)).toMatchObject({ pending: true, favorites: ['d1', 'd9'] })
      await saveLibrary([], ['d3', 'd9'])
      await prime()
      expect(SaveLibraryChanges).toHaveBeenLastCalledWith({
        addedFavorites: ['d3'], removedFavorites: ['d1'], removed: ['d9'], favoriteOrder: ['d3', 'd9'],
        history: [], preserveNewerHistory: true, receipt, readBack: true, legacyJournal: undefined,
      })
      expect(JSON.parse(localStorage.getItem(LS.library)!)).toMatchObject({ favorites: ['d3', 'd9', 'd7'] })
    } finally {
      warn.mockRestore()
    }
  })

  it('retains a cleared search history when SQLite rejects the write and reads old rows on restart', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let rows = ['旧搜索词']
    const SaveSearchHistory = vi.fn().mockRejectedValueOnce(new Error('locked'))
      .mockImplementation(async (terms: string[]) => { rows = terms })
    vi.stubGlobal('go', { app: { App: { ...fake, SearchHistory: async () => rows, SaveSearchHistory } } })
    try {
      await prime()
      expect(localStorage.getItem(LS.search)).toBe('["旧搜索词"]')
      await saveSearch([])
      await waitForWindowWrites()
      expect(rows).toEqual(['旧搜索词'])
      await prime()
      await waitForWindowWrites()
      expect(loadCachedSearchHistory()).toEqual([])
      expect(localStorage.getItem(LS.search)).toBe('[]')
      expect(rows).toEqual([])
      expect(SaveSearchHistory.mock.calls).toEqual([[[]], [[]]])
    } finally {
      warn.mockRestore()
    }
  })

  it('waits for the latest search snapshot on close and coalesces queued older searches', async () => {
    let release!: () => void
    const activeWrite = new Promise<void>((resolve) => { release = resolve })
    const SaveSearchHistory = vi.fn().mockReturnValueOnce(activeWrite).mockResolvedValue(undefined)
    vi.stubGlobal('go', { app: { App: { ...fake, SaveSearchHistory } } })
    try {
      void saveSearch(['第一条'])
      await vi.waitFor(() => expect(SaveSearchHistory).toHaveBeenCalledTimes(1))
      void saveSearch(['待跳过'])
      void saveSearch([])
      const closed = vi.fn()
      const close = waitForWindowWrites().then(closed)
      await Promise.resolve()
      await Promise.resolve()
      expect(SaveSearchHistory).toHaveBeenCalledTimes(1)
      expect(closed).not.toHaveBeenCalled()
      release()
      await close
      expect(SaveSearchHistory.mock.calls).toEqual([[['第一条']], [[]]])
    } finally {
      release()
      await waitForWindowWrites()
    }
  })

  it('discards a stale desktop search read after a newer clear is acknowledged', async () => {
    let completeRead!: (terms: string[]) => void
    const stale = new Promise<string[]>((resolve) => { completeRead = resolve })
    const SearchHistory = vi.fn().mockReturnValueOnce(stale)
    vi.stubGlobal('go', { app: { App: { ...fake, SearchHistory } } })
    const startup = prime()
    try {
      await vi.waitFor(() => expect(SearchHistory).toHaveBeenCalledTimes(1))
      expect(await saveSearch([])).toBe(true)
      completeRead(['过期搜索'])
      await startup
      expect(loadCachedSearchHistory()).toEqual([])
      expect(localStorage.getItem(LS.search)).toBe('[]')
    } finally {
      completeRead([])
      await startup
    }
  })

  it('reports a search change unconfirmed when SQLite and the recovery cache both reject it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    const SaveSearchHistory = vi.fn().mockRejectedValueOnce(new Error('locked')).mockResolvedValueOnce(undefined)
    vi.stubGlobal('go', { app: { App: { ...fake, SaveSearchHistory } } })
    try {
      await prime()
      expect(loadCachedSearchHistory()).toEqual(['替嫁'])
      expect(await saveSearch([])).toBe(false)
      expect(loadCachedSearchHistory()).toEqual([])
      expect(await saveSearch(['新词'])).toBe(true)
    } finally {
      write.mockRestore()
      warn.mockRestore()
    }
  })

  it('replaces the legacy search cache atomically even when localStorage cannot add a key', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    localStorage.setItem(LS.search, '["先前留下的完整搜索关键词"]')
    const setItem = Storage.prototype.setItem
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key !== LS.search) throw new DOMException('full', 'QuotaExceededError')
      setItem.call(this, key, value)
    })
    const SaveSearchHistory = vi.fn().mockRejectedValueOnce(new Error('locked')).mockResolvedValueOnce(undefined)
    vi.stubGlobal('go', { app: { App: { ...fake, SaveSearchHistory } } })
    try {
      expect(await saveSearch([])).toBe(true)
      expect(JSON.parse(localStorage.getItem(LS.search)!)).toMatchObject({ pending: true, terms: [], revision: expect.any(Number) })
      await prime()
      await waitForWindowWrites()
      expect(loadCachedSearchHistory()).toEqual([])
      expect(localStorage.getItem(LS.search)).toBe('[]')
    } finally {
      write.mockRestore()
      warn.mockRestore()
    }
  })

  it('uses the newer confirmed SQLite revision after storage recovers with an old draft', async () => {
    let release!: () => void
    const delay = new Promise<void>((resolve) => { release = resolve })
    let state = { terms: ['旧词'], revision: 100 }
    const SaveSearchHistoryRevision = vi.fn(async (draft: typeof state) => {
      if (draft.terms.length) await delay
      state = draft
      return true
    })
    vi.stubGlobal('go', { app: { App: { ...fake, SearchHistoryState: async () => state, SaveSearchHistoryRevision } } })
    await prime()
    const first = saveSearch(['已暂存的词'])
    await vi.waitFor(() => expect(SaveSearchHistoryRevision).toHaveBeenCalledTimes(1))
    const unavailable = () => { throw new DOMException('offline', 'SecurityError') }
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(unavailable)
    const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(unavailable)
    try {
      const cleared = saveSearch([])
      release()
      expect(await first).toBe(true)
      expect(await cleared).toBe(true)
      expect(state.terms).toEqual([])
    } finally {
      release()
      await waitForWindowWrites()
      write.mockRestore()
      remove.mockRestore()
    }
    expect(JSON.parse(localStorage.getItem(LS.search)!)).toMatchObject({ pending: true, terms: ['已暂存的词'] })
    await prime()
    await waitForWindowWrites()
    expect(SaveSearchHistoryRevision).toHaveBeenCalledTimes(2)
    expect(loadCachedSearchHistory()).toEqual([])
    expect(localStorage.getItem(LS.search)).toBe('[]')
  })

  it('rebases a new search edit when the initial SQLite revision read fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let state = { terms: ['已有搜索'], revision: 50_000 }
    const SearchHistoryState = vi.fn().mockRejectedValueOnce(new Error('initial read failed')).mockImplementation(async () => state)
    const SaveSearchHistoryRevision = vi.fn(async (draft: typeof state) => {
      if (draft.revision <= state.revision) return false
      state = draft
      return true
    })
    vi.stubGlobal('go', { app: { App: { ...fake, SearchHistoryState, SaveSearchHistoryRevision } } })
    try {
      localStorage.setItem(LS.search, '["旧版缓存"]')
      await prime()
      expect(loadCachedSearchHistory()).toEqual(['旧版缓存'])
      expect(await saveSearch([])).toBe(true)
      expect(SaveSearchHistoryRevision).toHaveBeenCalledTimes(2)
      expect(state).toEqual({ terms: [], revision: 50_001 })
      expect(localStorage.getItem(LS.search)).toBe('[]')
    } finally {
      warn.mockRestore()
    }
  })

  it('does not report a stale search draft recoverable when refreshing its version also fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const state = { terms: ['数据库记录'], revision: 100_000 }
    const SearchHistoryState = vi.fn().mockRejectedValueOnce(new Error('startup failed'))
      .mockRejectedValueOnce(new Error('refresh failed')).mockResolvedValue(state)
    const SaveSearchHistoryRevision = vi.fn().mockResolvedValue(false)
    vi.stubGlobal('go', { app: { App: { ...fake, SearchHistoryState, SaveSearchHistoryRevision } } })
    try {
      await prime()
      expect(await saveSearch([])).toBe(false)
      await prime()
      expect(loadCachedSearchHistory()).toEqual(state.terms)
      expect(SaveSearchHistoryRevision).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('preserves library hydration when the independent search-history API fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      vi.stubGlobal('go', { app: { App: { ...fake, SearchHistory: vi.fn().mockRejectedValue(new Error('search failed')) } } })
      await prime()
      expect(JSON.parse(localStorage.getItem(LS.library)!)).toMatchObject({ favorites: ['d9'], history: [{ dramaId: 'd9' }] })
      expect(localStorage.getItem(LS.app)).toBe('{"theme":"light"}')
    } finally {
      warn.mockRestore()
    }
  })

  it('does not apply a corrupt modern journal as a legacy full replacement', async () => {
    const SaveLibraryChanges = vi.fn()
    vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges } } })
    localStorage.setItem(LS.library, JSON.stringify({ history: [], favorites: [], pending: true, intent: { removedHistory: 7 } }))
    await prime()
    expect(SaveLibraryChanges).not.toHaveBeenCalled()
    expect(JSON.parse(localStorage.getItem(LS.library)!)).toMatchObject({ favorites: ['d9'] })
  })

  it('uses the authoritative hydrated library when its WebView cache cannot be written', async () => {
    const SaveLibraryChanges = vi.fn().mockResolvedValue(undefined)
    localStorage.setItem(LS.library, JSON.stringify({ history: [], favorites: [] }))
    const setItem = Storage.prototype.setItem
    const cacheWrite = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === LS.library) throw new DOMException('cache full', 'QuotaExceededError')
      setItem.call(this, key, value)
    })
    try {
      vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges } } })
      await prime()
      const loaded = readLibraryCache()!
      expect(loaded).toMatchObject({ favorites: ['d9'], history: [{ dramaId: 'd9' }] })
      await saveLibrary(loaded.history, ['d2', ...loaded.favorites])
      expect(SaveLibraryChanges).toHaveBeenCalledExactlyOnceWith({ favorites: ['d2', 'd9'], history: [], removed: [], receipt })
    } finally {
      cacheWrite.mockRestore()
    }
  })

  it('retains the original offline payload if recovery displays a newer DB copy but fails', async () => {
    const offline = { dramaId: 'd9', episode: 1, percent: 20, watchedAt: 10 }
    const newer = { dramaId: 'd9', episode: 4, percent: 35, positionMs: 0, durationMs: 0, watchedAt: 20 }
    const SaveLibraryChanges = vi.fn().mockRejectedValueOnce(new Error('locked')).mockResolvedValue(undefined)
    const History = vi.fn().mockResolvedValueOnce([newer]).mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ ...offline, positionMs: 0, durationMs: 0 }])
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      vi.stubGlobal('go', { app: { App: { ...fake, StorageReady: async () => false } } })
      await prime()
      await saveLibrary([offline], [])
      vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges, History } } })
      await prime()
      expect(readLibraryCache()).toMatchObject({ pending: true, history: [{ dramaId: newer.dramaId, episode: newer.episode, watchedAt: newer.watchedAt }], batches: [{ receipt, intent: { updatedHistory: [offline] } }] })
      await prime()
      expect(SaveLibraryChanges).toHaveBeenLastCalledWith(expect.objectContaining({
        history: [{ ...offline, positionMs: 0, durationMs: 0 }],
      }))
    } finally {
      warn.mockRestore()
    }
  })

  it('reuses the committed receipt when clearing the pending WebView journal fails', async () => {
    let saved = await fake.History()
    const acknowledged = new Map<string, number>()
    const SaveLibraryChanges = vi.fn(async ({ receipt: stamp, removed }: {
      receipt: { writer: string; revision: number }; removed: string[]
    }) => {
      if ((acknowledged.get(stamp.writer) ?? 0) >= stamp.revision) return
      acknowledged.set(stamp.writer, stamp.revision)
      saved = saved.filter((row) => !removed.includes(row.dramaId))
    })
    const setItem = Storage.prototype.setItem
    let blockClean = false
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (blockClean && key === LS.library && !JSON.parse(value).pending) throw new DOMException('cache full', 'QuotaExceededError')
      setItem.call(this, key, value)
    })
    try {
      vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges, History: async () => saved } } })
      await prime()
      blockClean = true
      await saveLibrary([], ['d9'])
      const stranded = JSON.parse(localStorage.getItem(LS.library)!)
      expect(stranded).toMatchObject({ pending: true, batches: [{ receipt, intent: { removedHistory: ['d9'] } }] })
      const later = { dramaId: 'd9', episode: 3, positionMs: 1400, durationMs: 10000, percent: 14, watchedAt: 80 }
      saved = [later]
      blockClean = false
      await prime()
      expect(SaveLibraryChanges.mock.calls[1][0].receipt).toEqual(SaveLibraryChanges.mock.calls[0][0].receipt)
      expect(saved).toEqual([later])
      expect(readLibraryCache()).toMatchObject({ history: [{ episode: 3, positionSec: 1.4 }] })
      expect(readLibraryCache()).not.toHaveProperty('pending')
    } finally {
      storage.mockRestore()
    }
  })

  it('hydrates the transaction snapshot after a duplicate without issuing another history read', async () => {
    const saved = await fake.History()
    const History = vi.fn().mockResolvedValueOnce(saved).mockRejectedValue(new Error('second read unavailable'))
    const SaveLibraryChanges = vi.fn().mockResolvedValue({ favorites: ['d9'], history: saved })
    localStorage.setItem(LS.library, JSON.stringify({
      favorites: [], history: [], pending: true, batches: [{
        receipt: { writer: 'a'.repeat(32), revision: 3 },
        intent: { addedFavorites: [], removedFavorites: ['d9'], favoriteOrder: [], updatedHistory: [], removedHistory: ['d9'] },
      }],
    }))
    vi.stubGlobal('go', { app: { App: { ...fake, History, SaveLibraryChanges } } })
    await prime()
    expect(History).toHaveBeenCalledOnce()
    expect(readLibraryCache()).toMatchObject({ favorites: ['d9'], history: [{ dramaId: 'd9', episode: 7 }] })
    expect(readLibraryCache()).not.toHaveProperty('pending')
  })

  it('reuses the legacy journal identity and keeps saving to SQLite when WebView writes are blocked', async () => {
    localStorage.setItem(LS.library, JSON.stringify({ favorites: ['d9'], history: [], pending: true }))
    const setItem = Storage.prototype.setItem
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === LS.library) throw new DOMException('cache full', 'QuotaExceededError')
      setItem.call(this, key, value)
    })
    const SaveLibraryChanges = vi.fn().mockResolvedValueOnce({ favorites: ['d9'], history: [] })
      .mockResolvedValueOnce(null).mockResolvedValueOnce({ favorites: ['d2', 'd9'], history: [] })
    vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges } } })
    try {
      await prime()
      await saveLibrary([], ['d2', 'd9'])
      await prime()
      expect(SaveLibraryChanges).toHaveBeenCalledTimes(3)
      expect(SaveLibraryChanges.mock.calls[0][0].legacyJournal).toBe(SaveLibraryChanges.mock.calls[2][0].legacyJournal)
      expect(SaveLibraryChanges.mock.calls[1][0]).toMatchObject({ favorites: ['d2', 'd9'] })
      expect(readLibraryCache()).toMatchObject({ favorites: ['d2', 'd9'] })
    } finally {
      storage.mockRestore()
    }
  })

  it('does not combine a previously submitted receipt with edits made during a later outage', async () => {
    const stale = { writer: 'a'.repeat(32), revision: 3 }
    const saved = await fake.History()
    localStorage.setItem(LS.library, JSON.stringify({
      favorites: [], history: [], pending: true, batches: [{
        receipt: stale,
        intent: { addedFavorites: [], removedFavorites: ['d9'], favoriteOrder: [], updatedHistory: [], removedHistory: ['d9'] },
      }],
    }))
    vi.stubGlobal('go', { app: { App: { ...fake, StorageReady: async () => false } } })
    await prime()
    await saveLibrary([], ['d2'])
    await saveLibrary([{ dramaId: 'd2', episode: 1, percent: 10, watchedAt: 15 }], ['d2'])

    const pending = readLibraryCache()!
    expect(pending.batches).toHaveLength(2)
    expect(pending.batches?.[0].receipt).toEqual(stale)
    expect(pending.batches?.[1].intent).toMatchObject({ addedFavorites: ['d2'], removedFavorites: [], removedHistory: [] })
    const SaveLibraryChanges = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('go', { app: { App: { ...fake, SaveLibraryChanges, History: async () => saved } } })
    await prime()
    expect(SaveLibraryChanges.mock.calls.map(([change]) => change.receipt)).toEqual(pending.batches?.map((batch) => batch.receipt))
    expect(SaveLibraryChanges.mock.calls[1][0].removed).toEqual([])
  })

})


it('serializes rapid player settings writes and waits for the last write before closing', async () => {
  let finishFirst!: () => void
  let finishSecond!: () => void
  const first = new Promise<void>((resolve) => { finishFirst = resolve })
  const second = new Promise<void>((resolve) => { finishSecond = resolve })
  const save = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second)
  vi.stubGlobal('go', { app: { App: { SaveSetting: save } } })
  try {
    saveSetting(LS.player, { volume: 38 })
    await vi.waitFor(() => expect(save.mock.calls).toEqual([['player', '{"volume":38}']]))
    saveSetting(LS.player, { volume: 22 })
    saveSetting(LS.player, { volume: 31 })
    let drained = false
    const closing = waitForWindowWrites().then(() => { drained = true })
    expect(save.mock.calls).toEqual([['player', '{"volume":38}']])
    expect(drained).toBe(false)
    expect(loadCachedSetting(LS.player)).toBe('{"volume":31}')
    finishFirst()
    await vi.waitFor(() => expect(save.mock.calls).toEqual([['player', '{"volume":38}'], ['player', '{"volume":31}']]))
    expect(drained).toBe(false)
    finishSecond()
    await closing
    expect(drained).toBe(true)
  } finally {
    finishFirst()
    finishSecond()
    await waitForWindowWrites()
    vi.unstubAllGlobals()
  }
})


it('replays the latest cached player setting when the desktop write fails before restart', async () => {
  let stored = '{"volume":18}'
  const save = vi.fn()
    .mockRejectedValueOnce(new Error('database busy'))
    .mockImplementation(async (_key: string, value: string) => { stored = value })
  vi.stubGlobal('go', { app: { App: {
    ...fake,
    GetSetting: async (key: string) => key === 'player' ? stored : '',
    SaveSetting: save,
  } } })
  try {
    saveSetting(LS.player, { volume: 27 })
    await waitForWindowWrites()
    expect(stored).toBe('{"volume":18}')
    await prime()
    expect(loadCachedSetting(LS.player)).toBe('{"volume":27}')
    await waitForWindowWrites()
    expect(stored).toBe('{"volume":27}')
    await prime()
    await waitForWindowWrites()
    expect(save.mock.calls).toEqual([['player', '{"volume":27}'], ['player', '{"volume":27}']])
  } finally {
    await waitForWindowWrites()
    localStorage.removeItem('jindi.player.pending.v1')
    localStorage.removeItem(LS.player)
    vi.unstubAllGlobals()
  }
})

it.each([
  { marker: true, cachedOnUpgrade: false },
  { marker: true, cachedOnUpgrade: true },
  { marker: false, cachedOnUpgrade: false },
  { marker: 'true', cachedOnUpgrade: false },
])('cleans a SQLite retry field of $marker (cached on upgrade: $cachedOnUpgrade)', async ({ marker, cachedOnUpgrade }) => {
  const preferences = { app: { theme: 'light' }, player: { volume: 37 }, auth_demo: { demo: 'false', name: '演示用户' } }
  const incoming = {
    app: JSON.stringify({ ...preferences.app, __jindiPendingSetting: marker }),
    player: JSON.stringify({ ...preferences.player, __jindiPendingSetting: marker }),
    auth_demo: JSON.stringify({ ...preferences.auth_demo, __jindiPendingSetting: marker }),
  }
  if (cachedOnUpgrade) {
    localStorage.setItem(LS.app, incoming.app)
    localStorage.setItem(LS.player, incoming.player)
    localStorage.setItem(LS.auth, incoming.auth_demo)
  }
  const save = vi.fn(async () => {})
  vi.stubGlobal('go', { app: { App: {
    ...fake,
    GetSetting: async (key: keyof typeof incoming) => incoming[key] ?? '',
    SaveSetting: save,
  } } })
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      await prime()
      await waitForWindowWrites()
      expect(save).not.toHaveBeenCalled()
      expect(localStorage.getItem(LS.app)).toBe(JSON.stringify(preferences.app))
      expect(localStorage.getItem(LS.player)).toBe(JSON.stringify(preferences.player))
      expect(localStorage.getItem(LS.auth)).toBe(JSON.stringify(preferences.auth_demo))
    }
  } finally {
    await waitForWindowWrites()
    localStorage.clear()
    vi.unstubAllGlobals()
  }
})

it('recovers desktop preferences and demo logout independently while retaining the native close action', async () => {
  const latestApp = { theme: 'light', dpi: 150, closeAction: '隐藏到菜单栏' }
  const latestAuth = { demo: false, name: '' }
  const stored: Record<string, string> = {
    app: '{"theme":"dark","dpi":100,"closeAction":"隐藏到菜单栏","__jindiPendingSetting":true}',
    auth_demo: '{"demo":true,"name":"演示用户"}',
  }
  let blocked = true
  const save = vi.fn(async (key: string, value: string) => {
    if (blocked) throw new Error('database busy')
    stored[key] = value
  })
  vi.stubGlobal('go', { app: { App: {
    ...fake,
    GetSetting: async (key: string) => stored[key] ?? '',
    WindowCloseAction: async () => '最小化到任务栏',
    SaveSetting: save,
  } } })
  try {
    saveSetting(LS.app, latestApp)
    saveSetting(LS.auth, latestAuth)
    await waitForWindowWrites()
    expect(JSON.parse(stored.app).theme).toBe('dark')
    expect(JSON.parse(stored.auth_demo).demo).toBe(true)
    blocked = false
    await prime()
    await waitForWindowWrites()
    expect(JSON.parse(localStorage.getItem(LS.app)!)).toEqual({ ...latestApp, closeAction: '最小化到任务栏' })
    expect(JSON.parse(localStorage.getItem(LS.auth)!)).toEqual(latestAuth)
    expect(JSON.parse(stored.app)).toEqual({ ...latestApp, closeAction: '最小化到任务栏' })
    expect(JSON.parse(stored.auth_demo)).toEqual(latestAuth)
    expect(save).toHaveBeenCalledTimes(4)
    await prime()
    await waitForWindowWrites()
    expect(save).toHaveBeenCalledTimes(4)
  } finally {
    await waitForWindowWrites()
    localStorage.clear()
    vi.unstubAllGlobals()
  }
})

it('lets demo logout save while an earlier app setting is blocked and drains the latest of each key', async () => {
  let releaseApp!: () => void
  const writingApp = new Promise<void>((resolve) => { releaseApp = resolve })
  const save = vi.fn(async (key: string, value: string) => {
    if (key === 'app' && JSON.parse(value).dpi === 110) await writingApp
  })
  vi.stubGlobal('go', { app: { App: { SaveSetting: save } } })
  try {
    saveSetting(LS.app, { dpi: 110 })
    await vi.waitFor(() => expect(save.mock.calls).toEqual([['app', '{"dpi":110}']]))
    saveSetting(LS.app, { dpi: 120 })
    saveSetting(LS.app, { dpi: 150 })
    saveSetting(LS.auth, { demo: false, name: '' })
    let drained = false
    const close = waitForWindowWrites().then(() => { drained = true })
    await vi.waitFor(() => expect(save.mock.calls).toEqual([
      ['app', '{"dpi":110}'], ['auth_demo', '{"demo":false,"name":""}'],
    ]))
    expect(drained).toBe(false)
    releaseApp()
    await close
    expect(save.mock.calls).toEqual([
      ['app', '{"dpi":110}'], ['auth_demo', '{"demo":false,"name":""}'], ['app', '{"dpi":150}'],
    ])
  } finally {
    releaseApp()
    await waitForWindowWrites()
    localStorage.clear()
    vi.unstubAllGlobals()
  }
})

it('does not overwrite a saved logout with a desktop read started earlier', async () => {
  let finishRead!: (value: string) => void
  const oldRead = new Promise<string>((resolve) => { finishRead = resolve })
  const get = vi.fn(async (key: string) => key === 'auth_demo' ? oldRead : '')
  const save = vi.fn(async () => {})
  vi.stubGlobal('go', { app: { App: { ...fake, GetSetting: get, SaveSetting: save } } })
  try {
    const loaded = prime()
    await vi.waitFor(() => expect(get).toHaveBeenCalledWith('auth_demo'))
    saveSetting(LS.auth, { demo: false, name: '' })
    await waitForWindowWrites()
    finishRead('{"demo":true,"name":"旧会话"}')
    await loaded
    await waitForWindowWrites()
    expect(loadCachedSetting(LS.auth)).toBe('{"demo":false,"name":""}')
    expect(save.mock.calls).toEqual([['auth_demo', '{"demo":false,"name":""}']])
  } finally {
    finishRead('')
    await waitForWindowWrites()
    localStorage.clear()
    vi.unstubAllGlobals()
  }
})

it('replays a player snapshot carrying the previous release pending marker', async () => {
  localStorage.setItem(LS.player, '{"volume":37}')
  localStorage.setItem('jindi.player.pending.v1', '1')
  const save = vi.fn(async () => {})
  vi.stubGlobal('go', { app: { App: { ...fake, SaveSetting: save } } })
  try {
    await prime()
    await waitForWindowWrites()
    expect(save.mock.calls).toEqual([['player', '{"volume":37}']])
    expect(localStorage.getItem('jindi.player.pending.v1')).toBeNull()
    expect(loadCachedSetting(LS.player)).toBe('{"volume":37}')
  } finally {
    await waitForWindowWrites()
    localStorage.clear()
    vi.unstubAllGlobals()
  }
})

it('keeps the cached logout and its pending flag in one atomic storage write', async () => {
  const save = vi.fn(async () => { throw new Error('database busy') })
  vi.stubGlobal('go', { app: { App: { SaveSetting: save } } })
  const writes = vi.spyOn(Storage.prototype, 'setItem')
  try {
    saveSetting(LS.auth, { demo: false, name: '' })
    await waitForWindowWrites()
    expect(writes.mock.calls).toHaveLength(1)
    expect(writes.mock.calls[0][0]).toBe(LS.auth)
    expect(loadCachedSetting(LS.auth)).toBe('{"demo":false,"name":""}')
  } finally {
    writes.mockRestore()
    localStorage.clear()
    vi.unstubAllGlobals()
  }
})
