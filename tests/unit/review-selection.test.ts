import { describe, expect, it } from 'vitest'
import { eligibleReviewIds, reviewCounts } from '../../src/domain/evidence/review-selection'
import type { EvidenceFact } from '../../src/domain/evidence/fact'
const candidate = (id: string, status: EvidenceFact['status'] = 'proposed'): EvidenceFact => ({ id, caseId: 'c', documentId: 'd', blockId: 'b', kind: 'invoice', statement: 'Invoice issued', quote: 'Invoice issued', charStart: 0, charEnd: 14, normalizedMatch: false, amount: null, date: null, status, sourceVersion: 1, manual: false, createdAt: 1, updatedAt: 1 })
describe('bulk review selection', () => {
  it('requires explicit selection and a source-linked proposed fact', () => {
    const facts = [candidate('a'), candidate('b', 'user_reviewed'), { ...candidate('c'), quote: null }, { ...candidate('d'), manual: true }]
    expect(eligibleReviewIds(facts, new Set(['a', 'b', 'c', 'd', 'unknown']))).toEqual(['a'])
    expect(eligibleReviewIds(facts, new Set())).toEqual([])
  })
  it('reports real status counts', () => {
    expect(reviewCounts([candidate('a'), candidate('b', 'user_reviewed'), candidate('c', 'rejected')])).toEqual({ total: 3, pending: 1, reviewed: 1, rejected: 1 })
  })
})
