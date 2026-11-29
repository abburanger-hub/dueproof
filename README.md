# DueProof

**Get clear on what you're owed.**

DueProof is a local-first payment-evidence workspace for freelancers and independent professionals. Collect the records behind a delayed or disputed payment, review what they actually say, and prepare a source-referenced account of the situation. It is not an invoicing app, a debt collector, a payment gateway, or a legal or document-authentication service.

Built for the [Firebase Hybrid AI Hackathon 2026](https://firebasehybridaihackathon.devpost.com/), DueProof uses Firebase AI Logic Hybrid Inference for two deliberately separate tasks: **on-device suggestions from private document text** and **optional cloud comparison of facts you choose to share**.

## Demo

| Resource | Status |
| --- | --- |
| Live application | [dueproof-nine.vercel.app](https://dueproof-nine.vercel.app/) |
| Demo video | [Watch the DueProof demo on YouTube](https://youtu.be/iOrjRHjX1C4) |

## Screenshots

No application screenshots are included yet. Before adding them, capture the *running app* (not mockups), using only fictional data. Useful views: the overview, case workspace, document text/OCR and fact review, account timeline, exact cloud-disclosure preview, and an exported PDF. Add genuine screenshots under a tracked directory later, then link each with a relative Markdown image path. No screenshot files are linked until they exist.

## The problem

Imagine a fictional client, Meridian Traders. A freelancer sends a **₹24,000** quotation; the client approves that quotation. An invoice records **₹24,000**, while a separate payment record shows **₹10,000** received. The quotation might be a PDF, approval a message, invoice a file, and payment confirmation a screenshot.

DueProof brings selected records into one case, extracts text, proposes facts for review, and puts dates and supporting excerpts in context. Once the freelancer reviews the invoice and payment facts, the app calculates **₹14,000 as the recorded balance** (₹24,000 − ₹10,000). This is **not a legal determination** that ₹14,000 is owed. An absent record does not prove an event did not happen, and a cited document is not proof of authenticity.

Try the bundled [fictional Meridian Traders example](public/samples/meridian-traders-sample.txt). Model suggestions may vary; check amounts and sources rather than expecting identical output on every run.

## Key features

| Capability | What it does for you |
| --- | --- |
| Payment cases | Create, rename, archive, restore or delete a case in this browser. |\n| Synthetic demo case | Load the fictional Meridian Traders evidence through the normal PDF/OCR pipeline; facts still require extraction and human review, and the balance is not prefilled. |
| Document import | Add `.txt`, `.md`, PDF, PNG, JPEG or WebP files using the file picker or drag-and-drop. Originals are stored locally in IndexedDB. |
| Local text extraction | Read UTF-8 text and selectable PDF text with PDF.js. English Tesseract OCR processes images and low-text pages of scanned or mixed PDFs locally; unreadable pages are reported. |
| On-device fact suggestions | Suggest agreements, approvals, delivery, invoices and payments from extracted text using Firebase AI Logic. Review, edit or reject suggestions; add your own facts when the model is unavailable. |
| Source inspection | Open the original PDF, image or text file, and separately inspect extracted text with PDF page/line or approximate OCR-line references. |
| Evidence account | See a timeline built from human-reviewed facts; uncertain dates remain uncertain. The balance counts only eligible reviewed invoice, payment and credit amounts in the case currency. |
| Missing-record signals | Identify conservative gaps in the *supplied* records, without claiming that an event did not occur. |
| Optional cloud reconciliation | Select reviewed facts, inspect the exact outgoing payload and explicitly approve it. The model proposes cited findings for you to keep or discard. This code path has automated tests but **has not been verified against a live cloud response**. |
| Report and local data controls | Edit a payment-request letter, compose a report and download a client-generated PDF with a readable source index. Export a case as JSON or erase all locally stored data with confirmation. Report snapshots last only until reload. |

AI suggestions are not independent verification. In particular, the app does not prove payment, authenticate documents or recover money.

## Why DueProof is different

| Typical invoicing workflow | DueProof's evidence workflow |
| --- | --- |
| Creates invoices and tracks amounts and reminders | Organizes the *records behind* the payment question |
| Shows a bill or payment status | Helps inspect what was agreed, approved, delivered and recorded as paid |
| Provides a billing history | Shows source-linked facts, uncertain dates and gaps in supplied evidence |

This is a distinction in product focus, **not** a claim that other products lack evidence features.

## How it works

1. **Create a case** in the workspace and choose its currency.
2. **Import records**: PDFs, text files, screenshots or scans. File validation, PDF text extraction and OCR run locally; the original stays in IndexedDB.
3. **Inspect extracted text** and any unreadable-page warnings.
4. **Prepare the local model** (supported desktop Chrome) and run fact extraction separately. The model proposes short, source-matched facts.
5. **Review, edit or reject** suggestions, or enter facts manually. A source quote records where a statement appeared; it does not prove the statement is true.
6. **Inspect the account and timeline**. DueProof calculates the recorded balance in application code from eligible reviewed amounts; proposed or disputed amounts do not quietly enter the total.
7. **Optionally choose facts for cloud analysis**. Inspect the exact payload, approve it and run reconciliation. Findings are suggestions that need review.
8. **Compose a report** with an editable request and download a local PDF. The app does not send the letter to the client.

```mermaid
flowchart LR
    A[Create case] --> B[Import records]
    B --> C[Local text extraction / OCR]
    C --> D[On-device AI proposes facts]
    D --> E[User reviews facts]
    E --> F[Timeline and code-calculated balance]
    F --> G{Optional cloud analysis?}
    G -- No --> J[Editable report and PDF]
    G -- Yes --> H[Select facts, inspect payload, approve]
    H --> I[Cloud AI proposes cited findings]
    I --> J
```

## Hybrid AI architecture

DueProof uses the [Firebase AI Logic Web hybrid integration](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started). Its inference modes are deliberately **not** an automatic fallback chain:

| Path | Role | If unavailable |
| --- | --- | --- |
| `ONLY_ON_DEVICE` | Read bounded, locally extracted text blocks and propose candidate facts. The adapter requires the SDK to report `on_device`; proposals must match a source excerpt. | Extraction fails visibly; use manual fact entry. **Private text is never silently sent to cloud AI.** |
| `ONLY_IN_CLOUD` | Compare selected, reviewed facts in an approved disclosure and propose gaps, contradictions and clarification wording. The adapter requires `in_cloud`. | Keep working with local facts and the deterministic account; retry only by user action when available. |

The cloud disclosure is constructed from fact IDs, kinds, shortened statements, dates and amounts, plus an application-calculated balance. Original files, whole document text, source quotes, document names and image bytes are not fields in that request. Facts with likely identifiers are deselected by default, but the user can explicitly select them. **Pseudonymization is not anonymity**: statements, amounts and dates can still reveal sensitive commercial information. The preview shows the exact payload; approval is checked against the current case before sending. Cloud findings remain proposals, not conclusions.

[Firebase App Check](https://firebase.google.com/docs/ai-logic/app-check) is initialized for AI requests to help attest requests from the app. Development uses a registered debug token; production is configured to require a reCAPTCHA Enterprise site key. App Check is **not** authentication, encryption or a guarantee against abuse. There is no Firestore, Firebase Authentication, Remote Config or Analytics integration in this MVP.

Some local workflows can work without a connection **after** assets and the browser model are available. First-time model preparation, OCR asset loading from the app's own origin, App Check and cloud inference can require a network connection. Do not assume offline operation or local inference in every browser.

## Architecture and tech stack

| Technology | Role |
| --- | --- |
| React, TypeScript, Vite | Web UI, types and build tooling |
| Tailwind CSS, Geist Sans, Lucide | Interface styling, typography and icons |
| Dexie / IndexedDB | Local case records, document bytes, source blocks, facts and disclosures |
| PDF.js (`pdfjs-dist`) | Local PDF text extraction and rendering for page OCR |
| Tesseract.js + English trained data | Same-origin, browser-based image and scanned-page OCR |
| Firebase AI Logic + App Check | On-device/cloud model calls and app attestation |
| `pdf-lib` + `@pdf-lib/fontkit` | Client-side report PDF with bundled Unicode fonts |
| Vitest, fake-indexeddb, oxlint | Automated logic/storage tests and linting |

The code is separated by responsibility: `src/domain/` defines pure evidence, money and consent rules; `src/application/` coordinates document, analysis, report and privacy workflows; `src/infrastructure/` connects those rules to Firebase, PDF/OCR, IndexedDB and export; and `src/features/` holds the React screens. Automated tests live under `tests/unit/`, with synthetic OCR inputs in `tests/fixtures/`. No server-side case database or login is implemented.

## Getting started

### Prerequisites

- Node.js **20.19+ or 22.12+** (Vite 8's published engine range; Node 24 was used during development), and npm. Use a current npm compatible with your Node installation.
- A [Firebase project](https://console.firebase.google.com/) with a registered Web app and [Firebase AI Logic](https://firebase.google.com/docs/ai-logic/get-started?platform=web) set up for the Gemini Developer API.
- For real **on-device** AI: a compatible **desktop Chrome** installation and device, with the model/Prompt API prerequisites in the [Firebase Web hybrid guide](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started) and [Chrome Prompt API documentation](https://developer.chrome.com/docs/ai/prompt-api). Other browsers can be used for manual case work but are not claimed to support this local model.

### Install and configure

```bash
git clone https://github.com/abburanger-hub/dueproof.git
cd dueproof
npm ci
cp .env.example .env.local
```

In [Firebase console → Project settings → General → Your apps](https://console.firebase.google.com/), copy the **Web app config** into the six corresponding entries in `.env.local`:

```text
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET
VITE_FIREBASE_MESSAGING_SENDER_ID
VITE_FIREBASE_APP_ID
```

See [`.env.example`](.env.example) for the exact template. Vite embeds these public Web app identifiers in its client bundle; hiding them in `.env.local` is **not** an access-control mechanism. Never commit `.env.local`, service-account credentials or App Check debug tokens.

In the Firebase console, follow the [AI Logic setup guide](https://firebase.google.com/docs/ai-logic/get-started?platform=web) to enable the Gemini Developer API, then register the Web app with [App Check](https://firebase.google.com/docs/ai-logic/app-check). During local development, the first AI initialization prints an **App Check debug token** in the browser console. Register it in **Firebase console → App Check → Apps → Manage debug tokens** for your Web app; never share or commit it. Do not treat a debug token as a production attestation provider.

For a **production build**, the code expects `VITE_APP_CHECK_RECAPTCHA_SITE_KEY` (a reCAPTCHA Enterprise site key) and a correctly registered production App Check provider. Configure and test the deployed domain before offering AI features publicly; the variable alone does not prove production attestation works. The key is a client-side site key, **not** a secret service-account key.

### Run locally

```bash
npm run dev
```

Open the URL shown by Vite in desktop Chrome. Follow the current Chrome/Firebase instructions for the Prompt API configuration, then click **Prepare on-device model** in **Evidence facts** while online. The browser may need to download a model before the first local inference. You can still create cases and add manual facts without it. Restart the dev server after changing `.env.local`.

## Try the fictional sample

1. Click **New case**, give it a title and choose **INR**. The new case opens in **Case overview**.
2. Open **Documents**, import [`meridian-traders-sample.txt`](public/samples/meridian-traders-sample.txt) with **Import files** or drag-and-drop, then click **View extracted text**. Check its line references.
3. Open **Evidence facts**. Click **Prepare on-device model** if necessary, then **Extract facts** for the document. Inspect the source quote, and **Confirm**, **Reject** or **Edit** each suggestion as appropriate. If extraction produces no useful suggestions, use **Add a fact manually**; manual entries are your statements, not automatically source-verified facts.
4. Open **Account & timeline**. The ₹14,000 example requires a reviewed *invoice* for ₹24,000 and a reviewed *payment* for ₹10,000. Other mentions of ₹24,000 are not automatically counted as extra charges. Use **Refresh** if you have changed facts in another view.
5. Optionally open **Cloud analysis**. Click **Choose facts** if you want to limit disclosure, **Build preview**, read **Exact payload**, **Approve and unlock analysis**, then **Run cloud analysis**. Use *only fictional data* while evaluating provider configuration and terms. **This provider path has not yet been confirmed in a live browser run**; an automated test with a fake reconciler is not proof it works on your project.
6. Open **Report**. Edit the letter (or **Seed from reviewed record**), **Compose report**, then **Export PDF**. Check the downloaded PDF yourself. **Settings** or **Privacy & data** offers a local JSON case export; there is no implemented JSON restore or cross-device synchronization.

For OCR, import a synthetic image or scanned PDF from [`tests/fixtures/`](tests/fixtures/) and inspect the extracted text before asking on-device AI to suggest facts. Image quality and the browser model both affect results.

## Privacy and limitations

- Originals, parsed text and OCR output are stored and processed locally by default; approved cloud analysis sends a *selected derived payload*, not original files. **Approved fact statements can still be sensitive.** Check the [Gemini API data-use terms](https://ai.google.dev/gemini-api/terms) before using real confidential information, especially on an unpaid tier.
- IndexedDB is **not an encrypted vault**. Browser data may be cleared or evicted, and there is no account sync. A downloaded JSON backup includes originals; PDF/JSON exports may contain sensitive information. Local deletion cannot retract earlier cloud requests or files you shared.
- OCR currently targets English printed text. Poor scans, handwriting and short PDF pages may produce incomplete text; OCR line references are approximate. The in-app viewer shows extracted text rather than the original file image or PDF page.
- AI may return no suggestions or incorrect suggestions. Quotes are matched to extracted text, but source matching does not establish authenticity; missing records do not prove an event did not occur. The ledger excludes ambiguous, foreign-currency and unreviewed amounts from totals rather than guessing.
- On-device model support depends on Chrome and hardware. Cloud analysis requires connectivity, App Check and explicit consent. A prior short synthetic on-device check reported local execution; **a live provider cloud run, production-domain App Check, and the complete deployed user journey remain unverified**. Automated tests do not establish model accuracy.
- Report snapshots are in memory until export and may disappear on reload. Exported PDFs print source names/pages/lines; they cannot open IndexedDB files on another device. DueProof cannot establish legal entitlement or guarantee recovery.

## Tests and development

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run preview
```

These commands exist in [`package.json`](package.json). Vitest covers domain rules and selected storage/adapter behavior using fixtures, fake IndexedDB and injected model/OCR fakes; it does not replace real Chrome model testing, an actual cloud request, or production App Check checks. Use `npm run preview` after building to inspect the production bundle locally; AI requests there need the production App Check configuration above. No test count or deployed performance claim is implied by this list.

## License and acknowledgements

DueProof is distributed under the [Apache License 2.0](LICENSE). Bundled fonts are accompanied by the [Noto Sans SIL Open Font License](public/fonts/OFL.txt). Bundled OCR assets include [Tesseract's license](public/ocr/TESSERACT-LICENSE.txt), [Tesseract core's license](public/ocr/CORE-LICENSE.txt) and the [English language package's MIT notice](public/ocr/LANGUAGE-PACKAGE.json). The application also uses [Geist Sans](https://www.npmjs.com/package/@fontsource/geist-sans) through its installed package.

Technical references: [Firebase AI Logic Hybrid Inference](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started) · [Firebase App Check for AI Logic](https://firebase.google.com/docs/ai-logic/app-check) · [Chrome Prompt API requirements](https://developer.chrome.com/docs/ai/prompt-api).
