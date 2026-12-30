# Mediplus

Mobile app for reading general and medical purchase bills: scan, extract and preview.

This branch is a **prototype**. Master data is sample data (`src/data/mock.ts`) and it does not call the
Mediplus APIs. Drafts and history are kept in memory only; the review screen saves a session draft, not an ERP purchase. Sample invoices are kept separate from scans.

## Run

```bash
npm install
npx expo run:android
```

Sign in with any user ID and password.

## Layout

- `src/app/` screens (Expo Router)
- `src/components/` shared UI
- `src/store/purchase.ts` bill state, totals and validation
- `src/constants/theme.ts` colours, fonts, spacing

## Bill reading

On-device OCR with Google ML Kit (`rn-mlkit-ocr`). No LLM and no server. ML Kit is free but not open source.

- `src/ocr/recognize.ts`: the OCR engine, replaceable
- `src/ocr/parse-bill.ts`: rules that turn text positions into bill fields

It does not run in Expo Go. Build an APK:

```bash
npx eas-cli@latest build -p android --profile preview
```

Only image files are selectable for now. PDF, persistent offline storage, real login, master lists and purchase submission APIs are not implemented.

After scanning, the extracted-bill preview shows the scanned supplier, invoice number/date, printed grand total and product rows without requiring master matches. Open **Local OCR diagnostics** and select **Raw text** (verbatim native OCR), **Layout text** (positioned text), or **JSON** (parsed/editable fields). Separate pages of different invoices are excluded when their invoice numbers differ.

The parser estimates table skew from positioned header words, recognizes common table headings and two-rate columns, handles quantities with units, wrapped pack descriptions and footer totals/round-off. Merged HSN/pack cells and compact expiry dates are repaired using recognized text. Financial suffix recovery requires the printed quantity/rate/amount to reconcile. An incomplete low-resolution single-page scan can receive one bounded on-device upscale retry; it is accepted only when existing invoice identity and financial fields are preserved. Unreadable numbers remain blank; general products do not require medical-specific fields. Inferred tax or discount values still need user verification. Vendor layouts and ERP calculation rules need real invoice testing; no claims of universal invoice accuracy. Debug data remains in memory and is not uploaded. Development builds print parsed JSON to the JS console under [MEDIPLUS OCR JSON]. Use the optional Print OCR coordinates to terminal button for raw OCR text, positioned layout text, and a geometry trace; redact sensitive invoice details before sharing logs. Release builds do not dump OCR logs. CSV/PDF parsing and ERP API integration are not part of this preview milestone.

## Parser and validation regression tests

Requires Node.js 22.18+ (native TypeScript type stripping):

```bash
node --test tests/ocr.test.mjs
```

