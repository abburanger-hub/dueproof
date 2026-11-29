import { describe, expect, it } from 'vitest'
import { hasOnDevicePromptApi } from '../../src/features/evidence/useEvidence'

describe('on-device inference browser capability', () => {
  it('does not offer local inference without the Prompt API (Firefox or unsupported browser)', () => {
    expect(hasOnDevicePromptApi({})).toBe(false)
    expect(hasOnDevicePromptApi({ LanguageModel: undefined })).toBe(false)
  })

  it('allows model preparation to check readiness when the Prompt API is present', () => {
    expect(hasOnDevicePromptApi({ LanguageModel: { availability: async () => 'available' } })).toBe(true)
  })
})
