# Mediplus

Mobile app for entering medicine purchase bills: scan, extract, match, review, submit.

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

The parser uses OCR positions and common table headings. Unreadable numbers remain blank; ambiguous product matches require manual selection. Review every page and compare totals against the source invoice. Free quantity, discounts and tax percentages must be explicitly confirmed. Vendor layouts and ERP calculation rules still need real invoice testing.

## Parser and validation regression tests

Requires Node.js 22.18+ (native TypeScript type stripping):

```bash
node --test tests/ocr.test.mjs
```

