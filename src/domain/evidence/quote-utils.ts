/**
 * Domain: whitespace normalization and exact quote location.
 *
 * Deterministic, dependency-free string utilities shared by the proposal
 * validation pipeline and the UI. Pure TypeScript.
 */

/** Collapses runs of whitespace into single spaces (for matching only). */
export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * Normalizes a quote for display: trimmed, inner whitespace collapsed.
 * Does NOT lowercase — the excerpt must remain faithful to the source.
 */
export function normalizeQuote(quote: string): string {
  return normalizeWhitespace(quote)
}

export interface QuoteLocation {
  /** Offsets into the ORIGINAL block text. */
  start: number
  end: number
  /** True when the match was found after whitespace normalization. */
  normalizedMatch: boolean
}

/**
 * Locates an exact or whitespace-normalized quote inside a block's text.
 * Returns the offsets into the original text (character indices), so the UI
 * can highlight the citation without re-reading the model output.
 *
 * Rules:
 * 1. Try an exact substring match (leftmost occurrence).
 * 2. Fall back to a whitespace-normalized scan, tracking original offsets.
 * 3. Never guess: no fuzzy or semantic matching. Unverifiable quotes are
 *    rejected upstream.
 */
export function locateQuote(blockText: string, quote: string): QuoteLocation | null {
  const trimmed = quote.trim()
  if (trimmed.length === 0) return null

  const exactIndex = blockText.indexOf(trimmed)
  if (exactIndex !== -1) {
    return { start: exactIndex, end: exactIndex + trimmed.length, normalizedMatch: false }
  }

  // Normalize whitespace only. A match can start or end mid-word, as long as
  // the cited characters are literally present in the source (no fuzzy matching).
  const target = normalizeWhitespace(trimmed)
  if (target.length === 0) return null

  let normalized = ''
  const offsets: number[] = []
  for (let index = 0; index < blockText.length; index += 1) {
    const char = blockText[index]
    if (char === undefined) break
    if (/\s/.test(char)) {
      if (normalized.length > 0 && !normalized.endsWith(' ')) {
        normalized += ' '
        offsets.push(index)
      }
    } else {
      normalized += char
      offsets.push(index)
    }
  }
  const match = normalized.indexOf(target)
  if (match < 0) return null
  const start = offsets[match]
  const end = offsets[match + target.length - 1]
  if (start === undefined || end === undefined) return null
  return { start, end: end + 1, normalizedMatch: true }
}
