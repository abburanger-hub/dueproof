import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import type { PaymentRequestReport, ReportFact } from '../../domain/reports/report'
import { formatMinorUnits } from '../../domain/evidence/format'

const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89
const MARGIN = 48
const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN
const FOOTER_LIMIT = 66
const ink = rgb(0.09, 0.13, 0.2)
const muted = rgb(0.4, 0.45, 0.53)
const accent = rgb(0.32, 0.27, 0.9)
const pale = rgb(0.965, 0.966, 0.995)
const line = rgb(0.9, 0.92, 0.95)
const amber = rgb(0.57, 0.34, 0.07)

async function fontBytes(file: string): Promise<Uint8Array> {
  const response = await fetch(`${import.meta.env.BASE_URL}fonts/${file}`)
  if (!response.ok) throw new Error('Unable to load the local PDF font')
  return new Uint8Array(await response.arrayBuffer())
}

function wrap(value: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = []
  for (const paragraph of value.split('\n')) {
    if (!paragraph) { lines.push(''); continue }
    let current = ''
    for (const word of paragraph.split(/\s+/)) {
      const candidate = current ? `${current} ${word}` : word
      if (font.widthOfTextAtSize(candidate, size) <= width) { current = candidate; continue }
      if (current) { lines.push(current); current = '' }
      for (const character of word) {
        if (current && font.widthOfTextAtSize(current + character, size) > width) { lines.push(current); current = '' }
        current += character
      }
    }
    lines.push(current)
  }
  return lines
}

interface Layout {
  pdf: PDFDocument
  current: PDFPage
  y: number
  regular: PDFFont
  bold: PDFFont
}
function addPage(layout: Layout) {
  layout.current = layout.pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT])
  layout.y = PAGE_HEIGHT - MARGIN
}
function ensure(layout: Layout, height: number) {
  if (layout.y - height < FOOTER_LIMIT) addPage(layout)
}
function drawParagraph(layout: Layout, value: string, options: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; indent?: number; width?: number; leading?: number } = {}) {
  const size = options.size ?? 9
  const leading = options.leading ?? size + 4
  const font = options.bold ? layout.bold : layout.regular
  const x = MARGIN + (options.indent ?? 0)
  const width = options.width ?? CONTENT_WIDTH - (options.indent ?? 0)
  const lines = wrap(value, font, size, width)
  for (const segment of lines) {
    ensure(layout, leading)
    if (segment) layout.current.drawText(segment, { x, y: layout.y, size, font, color: options.color ?? ink })
    layout.y -= leading
  }
}
function drawHeading(layout: Layout, title: string, hint?: string, followingContentHeight = 40) {
  // Reserve the heading, hint, and a useful amount of its following content together.
  ensure(layout, (hint ? 46 : 30) + followingContentHeight)
  layout.y -= 6
  drawParagraph(layout, title, { size: 12, bold: true, leading: 16 })
  if (hint) drawParagraph(layout, hint, { size: 8, color: muted, leading: 11 })
  layout.y -= 5
}
function sourceLocation(fact: ReportFact): string {
  if (!fact.source) return 'Manual entry · no attached source'
  if (fact.source.sourceMissing) return 'Source no longer available'
  return [fact.source.pageNumber !== null ? `page ${fact.source.pageNumber}` : null,
    fact.source.lineStart !== null && fact.source.lineEnd !== null ? `lines ${fact.source.lineStart}–${fact.source.lineEnd}` : null].filter(Boolean).join(' · ') || 'location not available'
}
function sourceKeyFor(fact: ReportFact, keys: ReadonlyMap<string, string>): string | null {
  if (!fact.source || fact.source.sourceMissing) return null
  return keys.get(fact.source.documentName ?? 'Imported document') ?? null
}

function drawDemoBadge(layout: Layout) {
  const label = 'SYNTHETIC DEMO CASE'
  const width = layout.bold.widthOfTextAtSize(label, 7) + 16
  ensure(layout, 24)
  layout.current.drawRectangle({ x: MARGIN, y: layout.y - 5, width, height: 18, color: pale, borderColor: accent, borderWidth: 0.8 })
  layout.current.drawText(label, { x: MARGIN + 8, y: layout.y, size: 7, font: layout.bold, color: accent })
  layout.y -= 28
}

function drawMetricCards(layout: Layout, report: PaymentRequestReport) {
  const totals = report.ledger.totals
  if (!totals) {
    drawParagraph(layout, 'No reviewed financial entries yet. A recorded balance cannot be determined.', { color: muted })
    return
  }
  const metrics: Array<[string, number | null]> = [
    ['Agreed amount', report.agreedAmount?.minorUnits ?? null],
    ['Invoiced charges', totals.charges],
    ['Payments recorded', totals.payments],
    ['Credits recorded', totals.credits],
    [totals.recordedBalance < 0 ? 'Excess recorded' : 'Recorded balance', Math.abs(totals.recordedBalance)],
  ]
  const cardGap = 10
  const cardWidth = (CONTENT_WIDTH - cardGap) / 2
  const columns = 2
  const rows = Math.ceil(metrics.length / columns)
  const cardHeight = 58
  ensure(layout, cardHeight * rows + cardGap * (rows - 1) + 14)
  const top = layout.y
  metrics.forEach(([label, amount], index) => {
    const column = index % 2
    const row = Math.floor(index / 2)
    const x = MARGIN + column * (cardWidth + cardGap)
    const y = top - (row + 1) * cardHeight - row * cardGap
    layout.current.drawRectangle({ x, y, width: cardWidth, height: cardHeight, color: index === metrics.length - 1 ? pale : rgb(1, 1, 1), borderColor: index === metrics.length - 1 ? accent : line, borderWidth: 1 })
    layout.current.drawText(label, { x: x + 12, y: y + 38, size: 8, font: layout.regular, color: muted })
    const displayed = amount === null ? 'Not identified' : formatMinorUnits(amount, totals.currency)
    layout.current.drawText(displayed, { x: x + 12, y: y + 16, size: 14, font: layout.bold, color: index === metrics.length - 1 ? accent : ink })
  })
  layout.y = top - cardHeight * rows - cardGap * (rows - 1) - 12
  drawParagraph(layout, totals.recordedBalance < 0
    ? `Case-level calculation: charges − payments − credits. Records show ${formatMinorUnits(-totals.recordedBalance, totals.currency)} more in payments and credits than charges; payments are not allocated to individual invoices.`
    : 'Financial figures are calculated from reviewed records included in this report. This is a record-based calculation, not a legal determination.',
  { size: 8, color: muted })
}

function buildSourceIndex(report: PaymentRequestReport) {
  const keys = new Map<string, string>()
  const entries = new Map<string, { name: string; locations: Set<string>; factKinds: Set<string>; references: Set<string> }>()
  for (const fact of report.facts) {
    if (!fact.source || fact.source.sourceMissing) continue
    const name = fact.source.documentName ?? 'Imported document'
    let key = keys.get(name)
    if (!key) { key = `S${keys.size + 1}`; keys.set(name, key) }
    let entry = entries.get(key)
    if (!entry) { entry = { name, locations: new Set(), factKinds: new Set(), references: new Set() }; entries.set(key, entry) }
    entry.factKinds.add(fact.kind.replaceAll('_', ' '))
    entry.locations.add(sourceLocation(fact))
    entry.references.add(fact.id)
  }
  return { keys, entries }
}

function drawTimelineEvent(layout: Layout, fact: ReportFact, dateLabel: string, precision: string, sourceKey: string | null) {
  const title = `${dateLabel.toUpperCase()}  ·  ${fact.kind.replaceAll('_', ' ').toUpperCase()}${sourceKey ? `  [${sourceKey}]` : ''}`
  const bodyLines = wrap(fact.statement, layout.regular, 9, CONTENT_WIDTH - 32)
  const sourceLine = fact.source?.sourceMissing ? 'Source no longer available' : fact.source && !fact.source.documentName ? 'Source file name unavailable' : null
  const estimatedHeight = 19 + Math.max(1, bodyLines.length) * 13 + (precision === 'uncertain' ? 13 : 0) + (sourceLine ? 12 : 0) + 8
  ensure(layout, Math.min(estimatedHeight, PAGE_HEIGHT - MARGIN - FOOTER_LIMIT))
  const top = layout.y
  layout.current.drawCircle({ x: MARGIN + 5, y: top - 5, size: 3, color: precision === 'uncertain' ? amber : accent })
  drawParagraph(layout, title, { size: 8, bold: true, color: precision === 'uncertain' ? amber : accent, indent: 17, leading: 11 })
  drawParagraph(layout, fact.statement, { size: 9, indent: 17, leading: 13 })
  if (precision === 'uncertain') drawParagraph(layout, 'Date uncertain in supplied evidence; no date was guessed.', { size: 8, color: muted, indent: 17, leading: 11 })
  if (sourceLine) drawParagraph(layout, sourceLine, { size: 8, color: muted, indent: 17, leading: 11 })
  layout.y -= 5
}

function drawFinding(layout: Layout, finding: PaymentRequestReport['findings'][number], sourceRefs: string[]) {
  const title = `${finding.evidenceStatus.replaceAll('_', ' ').toUpperCase()} · ${finding.type.replaceAll('_', ' ').toUpperCase()} · USER REVIEWED`
  const titleLines = wrap(title, layout.bold, 7, CONTENT_WIDTH - 20)
  const explanationLines = wrap(finding.explanation, layout.regular, 9, CONTENT_WIDTH - 20)
  const questionLines = finding.unresolvedQuestion
    ? wrap(`To clarify: ${finding.unresolvedQuestion}`, layout.regular, 8, CONTENT_WIDTH - 20)
    : []
  const sourceLines = sourceRefs.length > 0
    ? wrap(`Sources: ${sourceRefs.join(', ')}`, layout.regular, 8, CONTENT_WIDTH - 20)
    : []
  const height = 16 + titleLines.length * 10 + explanationLines.length * 13 + questionLines.length * 11 + sourceLines.length * 11 + 12
  const maxCardHeight = PAGE_HEIGHT - MARGIN - FOOTER_LIMIT
  const boxed = height <= maxCardHeight
  ensure(layout, Math.min(height, maxCardHeight))
  const top = layout.y
  if (boxed) {
    layout.current.drawRectangle({ x: MARGIN, y: top - height + 4, width: CONTENT_WIDTH, height, color: pale, borderColor: line, borderWidth: 0.7 })
  }
  const indent = boxed ? 10 : 0
  drawParagraph(layout, title, { size: 7, bold: true, color: accent, indent, leading: 10 })
  drawParagraph(layout, finding.explanation, { size: 9, indent, leading: 13 })
  if (finding.unresolvedQuestion) drawParagraph(layout, `To clarify: ${finding.unresolvedQuestion}`, { size: 8, color: muted, indent, leading: 11 })
  if (sourceLines.length > 0) drawParagraph(layout, `Sources: ${sourceRefs.join(', ')}`, { size: 8, color: muted, indent, leading: 11 })
  if (boxed) layout.y = Math.min(layout.y, top - height) - 8
  else layout.y -= 8
}

function drawLetter(layout: Layout, letter: string) {
  const lines = wrap(letter, layout.regular, 9, CONTENT_WIDTH - 28)
  const lineHeight = 13
  // Keep the payment request visually distinct; paginate long letters without
  // clipping and repeat its border on continuation pages.
  ensure(layout, Math.min(lines.length * lineHeight + 24, PAGE_HEIGHT - MARGIN - FOOTER_LIMIT))
  let index = 0
  while (index < lines.length) {
    const availableLines = Math.max(1, Math.floor((layout.y - FOOTER_LIMIT - 18) / lineHeight))
    const chunk = lines.slice(index, index + availableLines)
    const height = chunk.length * lineHeight + 20
    layout.current.drawRectangle({ x: MARGIN, y: layout.y - height + 5, width: CONTENT_WIDTH, height, color: rgb(1, 1, 1), borderColor: line, borderWidth: 1 })
    layout.y -= 10
    for (const segment of chunk) {
      if (segment) layout.current.drawText(segment, { x: MARGIN + 14, y: layout.y, size: 9, font: layout.regular, color: ink })
      layout.y -= lineHeight
    }
    layout.y -= 18
    index += chunk.length
    if (index < lines.length) addPage(layout)
  }
}

/** PDF is rendered from the current reviewed snapshot entirely in this browser. */
export async function renderReportPdf(report: PaymentRequestReport): Promise<Uint8Array> {
  const [fontkit, regularBytes, boldBytes] = await Promise.all([
    import('@pdf-lib/fontkit'), fontBytes('NotoSans-Regular.ttf'), fontBytes('NotoSans-Bold.ttf'),
  ])
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit.default)
  const regular = await pdf.embedFont(regularBytes, { subset: true })
  const bold = await pdf.embedFont(boldBytes, { subset: true })
  pdf.setTitle(`DueProof evidence report — ${report.title}`)
  pdf.setSubject('Evidence reconciliation report')
  pdf.setProducer('DueProof · client-side')
  const layout: Layout = { pdf, current: pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]), y: PAGE_HEIGHT - MARGIN, regular, bold }

  drawParagraph(layout, 'DUEPROOF  /  EVIDENCE RECONCILIATION', { size: 9, bold: true, color: accent, leading: 13 })
  layout.y -= 5
  drawParagraph(layout, 'Evidence Reconciliation Report', { size: 20, bold: true, leading: 25 })
  drawParagraph(layout, report.title, { size: 13, bold: true, leading: 18 })
  if (report.isDemo) drawDemoBadge(layout)
  if (report.clientName) drawParagraph(layout, `Client: ${report.clientName}`, { size: 9, bold: true, leading: 13 })
  if (report.projectName) drawParagraph(layout, `Project: ${report.projectName}`, { size: 9, leading: 13 })
  drawParagraph(layout, `Generated ${new Date(report.composedAt).toISOString().slice(0, 10)}  ·  ${report.currency}  ·  ${report.caseStatus} case · revision ${report.caseRevision}`, { size: 8, color: muted, leading: 12 })
  if (report.description.trim()) drawParagraph(layout, `Project / case details: ${report.description.trim()}`, { size: 8, color: muted, leading: 12 })
  layout.y -= 5

  drawHeading(layout, 'Financial summary', 'Calculated from reviewed supplied records; not a legal determination.', 3 * 58 + 32)
  drawMetricCards(layout, report)

  const { keys: sourceKeys, entries: sourceEntries } = buildSourceIndex(report)
  const sourceRefsByFactId = new Map<string, string[]>()
  for (const [key, entry] of sourceEntries) {
    for (const factId of entry.references) {
      const refs = sourceRefsByFactId.get(factId) ?? []
      refs.push(`[${key}]`)
      sourceRefsByFactId.set(factId, refs)
    }
  }
  drawHeading(layout, 'Evidence timeline', 'Chronological facts reviewed by a person. Source references are indexed below.', 55)
  const reportableKinds = new Set(['agreement', 'approval', 'commitment', 'deadline', 'delivery', 'invoice', 'payment', 'credit', 'dispute'])
  const events = report.timeline.groups.flatMap((group) => group.entries
    .filter((fact) => reportableKinds.has(fact.kind))
    .map((fact) => ({ fact, group })))
  if (!events.length) drawParagraph(layout, 'No reviewed timeline events are available in this report.', { color: muted })
  for (const { fact, group } of events) {
    const reportFact = report.facts.find((item) => item.id === fact.id)
    if (!reportFact) continue
    drawTimelineEvent(layout, reportFact, group.label, group.precision, sourceKeyFor(reportFact, sourceKeys))
  }

  if (report.findings.length > 0 || report.signals.length > 0) {
    drawHeading(layout, 'Reconciliation findings', 'AI observations are distinct from reviewed facts and require human judgment.', 55)
    for (const finding of report.findings) {
      const citedIds = [...new Set([...finding.supportingFactIds, ...finding.conflictingFactIds])]
      const sourceRefs = [...new Set(citedIds.flatMap((id) => sourceRefsByFactId.get(id) ?? []))]
      drawFinding(layout, finding, sourceRefs)
    }
    for (const signal of report.signals) {
      ensure(layout, 48)
      drawParagraph(layout, `${signal.evidenceStatus.replaceAll('_', ' ').toUpperCase()}  ·  ${signal.message}`, { size: 8, color: muted, indent: 4, leading: 12 })
    }
  }

  drawHeading(layout, 'Payment request', 'Editable wording supplied by the user · not sent automatically.')
  drawParagraph(layout, 'Review this text against the financial summary above before sharing. The request is user-editable and is not independently reconciled by the PDF renderer.', { size: 8, color: muted })
  drawLetter(layout, report.letter)

  if (sourceEntries.size > 0) {
    drawHeading(layout, 'Source index', 'References identify supplied files; they do not authenticate the documents.')
    for (const [key, entry] of sourceEntries) {
      const details = `${[...entry.locations].join('; ')} · facts: ${[...entry.factKinds].join(', ')}`
      const nameLines = wrap(`[${key}] ${entry.name}`, bold, 8, CONTENT_WIDTH)
      const detailLines = wrap(details, regular, 7, CONTENT_WIDTH - 16)
      const height = 10 + nameLines.length * 11 + detailLines.length * 10
      ensure(layout, Math.min(height, PAGE_HEIGHT - MARGIN - FOOTER_LIMIT))
      drawParagraph(layout, `[${key}] ${entry.name}`, { size: 8, bold: true, leading: 11 })
      drawParagraph(layout, details, { size: 7, color: muted, indent: 16, leading: 10 })
      layout.y -= 4
    }
  }

  const pages = pdf.getPages()
  if (report.isDemo && pages.length > 0) {
    const page = pages[0]!
    const label = 'SYNTHETIC DEMO CASE'
    const badgeWidth = bold.widthOfTextAtSize(label, 7) + 16
    page.drawRectangle({ x: PAGE_WIDTH - MARGIN - badgeWidth, y: PAGE_HEIGHT - MARGIN - 19, width: badgeWidth, height: 18, color: pale, borderColor: accent, borderWidth: 0.8 })
    page.drawText(label, { x: PAGE_WIDTH - MARGIN - badgeWidth + 8, y: PAGE_HEIGHT - MARGIN - 14, size: 7, font: bold, color: accent })
  }
  pages.forEach((page, index) => {
    page.drawRectangle({ x: MARGIN, y: 49, width: CONTENT_WIDTH, height: 0.8, color: line })
    page.drawText('DueProof · Supplied records only; not proof of authenticity or legal entitlement.', { x: MARGIN, y: 33, size: 7, font: regular, color: muted })
    page.drawText(`${index + 1} / ${pages.length}`, { x: PAGE_WIDTH - MARGIN - 28, y: 33, size: 8, font: regular, color: muted })
  })
  return pdf.save()
}
