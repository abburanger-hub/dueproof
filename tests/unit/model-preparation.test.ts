import { describe, expect, it, vi } from 'vitest'
import { createModelPreparationStore } from '../../src/features/evidence/model-preparation'

describe('shared model preparation state', () => {
  it('detects browser model availability states without starting initialization', async () => {
    const initialize = vi.fn(async () => undefined)
    const store = createModelPreparationStore(initialize, async () => 'downloadable')
    await expect(store.checkAvailability(true)).resolves.toBe('downloadable')
    expect(store.getSnapshot()).toMatchObject({ readiness: 'unknown', availability: 'downloadable' })
    expect(initialize).not.toHaveBeenCalled()
  })

  it('reports unsupported browsers without invoking model initialization', async () => {
    const initialize = vi.fn(async () => undefined)
    const store = createModelPreparationStore(initialize)
    await store.prepare(false)
    expect(store.getSnapshot().readiness).toBe('unsupported')
    expect(initialize).not.toHaveBeenCalled()
  })

  it('keeps availability checks separate from Firebase initialization', async () => {
    const initialize = vi.fn(async () => undefined)
    const store = createModelPreparationStore(initialize, async () => 'available')
    await expect(store.checkAvailability(true)).resolves.toBe('available')
    expect(store.getSnapshot()).toMatchObject({ readiness: 'unknown', availability: 'available' })
    expect(initialize).not.toHaveBeenCalled()
  })

  it('does not repeatedly auto-check a browser that reports the model unavailable', async () => {
    const initialize = vi.fn(async () => undefined)
    const store = createModelPreparationStore(initialize, async () => 'unavailable')
    await store.checkAvailability(true)
    expect(store.getSnapshot()).toMatchObject({ readiness: 'unavailable', availability: 'unavailable' })
    expect(initialize).not.toHaveBeenCalled()
  })

  it('allows a user-triggered retry after Firebase initialization fails', async () => {
    const initialize = vi.fn().mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce(undefined)
    const store = createModelPreparationStore(initialize, async () => 'available')
    await store.prepare(true)
    expect(store.getSnapshot().readiness).toBe('failed')
    await store.prepare(true)
    expect(store.getSnapshot().readiness).toBe('ready')
    expect(initialize).toHaveBeenCalledTimes(2)
  })

  it('shares an in-flight initialization and publishes ready exactly once', async () => {
    let finish: (() => void) | undefined
    const initialize = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    const store = createModelPreparationStore(initialize)
    const first = store.prepare(true)
    const second = store.prepare(true)
    expect(initialize).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot().readiness).toBe('preparing')
    finish?.()
    await Promise.all([first, second])
    expect(store.getSnapshot()).toMatchObject({ readiness: 'ready', progress: null, errorMessage: null })
    await store.prepare(true)
    expect(initialize).toHaveBeenCalledTimes(1)
  })

  it('distinguishes initialization failure from browser model unavailability', async () => {
    const initialize = vi.fn().mockRejectedValue(new Error('private runtime detail'))
    const store = createModelPreparationStore(initialize, async () => 'available')
    await store.prepare(true)
    expect(store.getSnapshot()).toMatchObject({ readiness: 'failed', availability: 'available' })
    expect(store.getSnapshot().errorMessage).not.toContain('private runtime detail')
  })

  it('reports preparation failure with a retryable state', async () => {
    const initialize = vi.fn().mockRejectedValue(new Error('private runtime detail'))
    const store = createModelPreparationStore(initialize)
    await store.prepare(true)
    expect(store.getSnapshot().readiness).toBe('failed')
    expect(store.getSnapshot().errorMessage).not.toContain('private runtime detail')
  })

  it('publishes actual progress only when the initializer reports it', async () => {
    let snapshotDuringInit: ReturnType<ReturnType<typeof createModelPreparationStore>['getSnapshot']> | undefined
    const store = createModelPreparationStore(async (progress) => {
      progress(0.4)
      snapshotDuringInit = store.getSnapshot()
    })
    await store.prepare(true)
    expect(snapshotDuringInit).toMatchObject({ readiness: 'preparing', progress: 0.4 })
    expect(store.getSnapshot().readiness).toBe('ready')
  })
})
