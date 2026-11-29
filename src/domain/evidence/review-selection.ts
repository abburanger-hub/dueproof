import type { EvidenceFact } from './fact'

/** Only currently proposed, source-linked facts explicitly selected by the user can be bulk reviewed. */
export function eligibleReviewIds(facts: readonly EvidenceFact[], selected: ReadonlySet<string>): string[] {
  return facts.filter((fact) => fact.status === 'proposed' && !fact.manual && fact.documentId !== null && fact.blockId !== null && fact.quote !== null && selected.has(fact.id)).map((fact) => fact.id)
}

export function reviewCounts(facts: readonly EvidenceFact[]) {
  return {
    total: facts.length,
    pending: facts.filter((fact) => fact.status === 'proposed').length,
    reviewed: facts.filter((fact) => fact.status === 'user_reviewed').length,
    rejected: facts.filter((fact) => fact.status === 'rejected').length,
  }
}
