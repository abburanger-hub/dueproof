import { useCallback, useSyncExternalStore } from 'react'
import { prepareDeviceModel } from '../../infrastructure/firebase/ai'

export type ModelReadiness = 'unknown' | 'checking' | 'preparing' | 'ready' | 'unavailable' | 'failed' | 'unsupported'
type BrowserAvailability = 'unknown' | 'available' | 'downloadable' | 'downloading' | 'unavailable'

interface PromptLanguageModelApi {
  availability: () => Promise<BrowserAvailability>
}

export function getPromptLanguageModelApi(browser: object): PromptLanguageModelApi | null {
  const api = (browser as { LanguageModel?: Partial<PromptLanguageModelApi> }).LanguageModel
  return api && typeof api.availability === 'function'
    ? { availability: () => api.availability!() }
    : null
}

export interface ModelPreparationSnapshot {
  readiness: ModelReadiness
  availability: BrowserAvailability
  progress: number | null
  errorMessage: string | null
}

export interface ModelPreparationStore {
  subscribe(listener: () => void): () => void
  getSnapshot(): ModelPreparationSnapshot
  checkAvailability(isSupported: boolean): Promise<BrowserAvailability>
  prepare(isSupported: boolean): Promise<void>
  markUnavailable(): void
  markUnsupported(): void
}

const INITIAL_SNAPSHOT: ModelPreparationSnapshot = {
  readiness: 'unknown',
  availability: 'unknown',
  progress: null,
  errorMessage: null,
}

/** Shared page-session model state prevents duplicate initialization across remounts. */
export function createModelPreparationStore(
  initialize: (onProgress: (fraction: number) => void) => Promise<void>,
  readAvailability: () => Promise<BrowserAvailability> = async () => {
    const api = typeof window === 'undefined' ? null : getPromptLanguageModelApi(window)
    return api ? api.availability() : 'unavailable'
  },
): ModelPreparationStore {
  let snapshot = INITIAL_SNAPSHOT
  let inFlight: Promise<void> | null = null
  const listeners = new Set<() => void>()

  const publish = (next: ModelPreparationSnapshot) => {
    snapshot = next
    for (const listener of listeners) listener()
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot() {
      return snapshot
    },
    async checkAvailability(isSupported) {
      if (snapshot.readiness === 'ready') return 'available'
      if (snapshot.readiness === 'unavailable' || snapshot.readiness === 'unsupported') return snapshot.availability
      if (inFlight) return snapshot.availability
      if (!isSupported) {
        publish({ readiness: 'unsupported', availability: 'unavailable', progress: null, errorMessage: 'On-device AI requires supported desktop Chrome with the Prompt API enabled.' })
        return 'unavailable'
      }
      publish({ readiness: 'checking', availability: 'unknown', progress: null, errorMessage: null })
      try {
        const availability = await readAvailability()
        if (snapshot.readiness !== 'preparing') {
          publish({
            ...snapshot,
            readiness: availability === 'unavailable' ? 'unavailable' : 'unknown',
            availability,
            progress: null,
            errorMessage: availability === 'unavailable' ? 'Chrome reports the local model is unavailable right now. Check browser support and retry, or add facts manually.' : null,
          })
        }
        return availability
      } catch {
        publish({ readiness: 'failed', availability: 'unknown', progress: null, errorMessage: 'Could not check Chrome model availability. You can retry or add facts manually.' })
        return 'unavailable'
      }
    },
    prepare(isSupported) {
      if (snapshot.readiness === 'ready') return Promise.resolve()

      if (inFlight) return inFlight
      if (!isSupported) {
        publish({
          readiness: 'unsupported',
          availability: 'unavailable',
          progress: null,
          errorMessage: 'On-device AI is not available in this browser. Use supported desktop Chrome or add facts manually.',
        })
        return Promise.resolve()
      }

      // Report the browser's real availability state while initialization is in progress.
      publish({ readiness: 'checking', availability: 'unknown', progress: null, errorMessage: null })
      void readAvailability().then((availability) => {
        if (snapshot.readiness === 'checking' || snapshot.readiness === 'preparing') {
          publish({ ...snapshot, readiness: 'preparing', availability })
        }
      }).catch(() => {
        if (snapshot.readiness === 'checking' || snapshot.readiness === 'preparing') {
          publish({ ...snapshot, readiness: 'preparing', availability: 'unavailable' })
        }
      })

      // Announce preparation before invoking the initializer, but invoke it in
      // this user-gesture call stack to preserve Chrome's activation requirement.
      publish({ readiness: 'preparing', availability: 'unknown', progress: null, errorMessage: null })
      let initialization: Promise<void>
      try {
        initialization = initialize((progress) => {
          if (snapshot.readiness === 'preparing') {
            publish({ ...snapshot, readiness: 'preparing', progress, errorMessage: null })
          }
        })
      } catch {
        initialization = Promise.reject(new Error('model preparation failed'))
      }

      inFlight = initialization.then(
        () => publish({ ...snapshot, readiness: 'ready', availability: 'available', progress: null, errorMessage: null }),
        () => publish({
          ...snapshot,
          readiness: 'failed',
          availability: snapshot.availability === 'unknown' ? 'unavailable' : snapshot.availability,
          progress: null,
          errorMessage: 'The on-device model could not be prepared. Check Chrome model availability and Firebase App Check, then retry or add facts manually.',
        }),
      ).finally(() => {
        inFlight = null
      })
      return inFlight
    },
    markUnavailable() {
      publish({
        ...snapshot,
        readiness: 'unavailable',
        progress: null,
        errorMessage: 'The local model is unavailable. Retry preparation or add facts manually; private document text will not be sent to cloud AI.',
      })
    },
    markUnsupported() {
      publish({
        readiness: 'unsupported',
        availability: 'unavailable',
        progress: null,
        errorMessage: 'On-device AI requires supported desktop Chrome with the Prompt API enabled. Add facts manually in this browser; private document text will not be sent to cloud AI.',
      })
    },
  }
}

const modelPreparationStore = createModelPreparationStore((onProgress) => prepareDeviceModel(onProgress))

export function useModelPreparation() {
  const state = useSyncExternalStore(
    modelPreparationStore.subscribe,
    modelPreparationStore.getSnapshot,
    modelPreparationStore.getSnapshot,
  )
  const checkAvailability = useCallback((isSupported: boolean) => modelPreparationStore.checkAvailability(isSupported), [])
  const prepare = useCallback((isSupported: boolean) => modelPreparationStore.prepare(isSupported), [])
  const markUnavailable = useCallback(() => modelPreparationStore.markUnavailable(), [])
  const markUnsupported = useCallback(() => modelPreparationStore.markUnsupported(), [])
  return { ...state, checkAvailability, prepare, markUnavailable, markUnsupported }
}
