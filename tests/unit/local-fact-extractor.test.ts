import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { generateContent, getLocalOnlyModel } = vi.hoisted(() => {
  const generateContent = vi.fn()
  return { generateContent, getLocalOnlyModel: vi.fn(async () => ({ generateContent })) }
})
vi.mock('../../src/infrastructure/firebase/ai', () => ({ getLocalOnlyModel }))

import { LocalOnDeviceFactExtractor, splitFactsJson } from '../../src/infrastructure/ai/local/fact-extractor'

describe('local-only structured fact extraction', () => {
  it('passes the response constraint to the ON-DEVICE model, not cloud generationConfig', async () => {
    const text = readFileSync(resolve('public/samples/meridian-traders-sample.txt'), 'utf8')
    generateContent.mockResolvedValueOnce({
      response: {
        inferenceSource: 'on_device',
        text: () => JSON.stringify({ facts: [{ kind: 'invoice', statement: 'An invoice was raised.', quote: 'Invoice raised on 18 October 2026 for Rs 24,000.' }] }),
      },
    })
    const result = await new LocalOnDeviceFactExtractor().extract({ block: { id: 'block', text }, caseCurrency: 'INR' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.rawProposals).toHaveLength(1)
    expect(getLocalOnlyModel).toHaveBeenCalledWith(expect.objectContaining({ type: 'object', required: ['facts'] }))
    const request = generateContent.mock.lastCall?.[0]
    expect(request.generationConfig).toBeUndefined()
    expect(request.contents[0].parts[1].text).toContain('Invoice raised on 18 October 2026')
  })

  it('distinguishes empty valid output from malformed output without saving it', async () => {
    expect(splitFactsJson('{"facts":[]}')).toEqual([])
    expect(splitFactsJson('not JSON')).toBeNull()
    expect(splitFactsJson('{"facts":"no"}')).toBeNull()
    expect(splitFactsJson('{"facts":[null]}')).toBeNull()
    generateContent.mockResolvedValueOnce({ response: { inferenceSource: 'on_device', text: () => 'not JSON' } })
    const result = await new LocalOnDeviceFactExtractor().extract({ block: { id: 'block', text: 'Paid Rs 10,000.' }, caseCurrency: 'INR' })
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_output' } })
  })

  it('discards unexpected inference sources', async () => {
    generateContent.mockResolvedValueOnce({ response: { inferenceSource: 'in_cloud', text: () => '{"facts":[]}' } })
    const result = await new LocalOnDeviceFactExtractor().extract({ block: { id: 'block', text: 'Paid Rs 10,000.' }, caseCurrency: 'INR' })
    expect(result).toMatchObject({ ok: false, error: { code: 'unexpected_source' } })
  })
})
