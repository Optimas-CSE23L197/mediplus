# Mediplus

Mobile app for entering medicine purchase bills: scan, extract, match, review, submit.

This branch is a **prototype**. Master data is sample data (`src/data/mock.ts`) and it does not call the
Mediplus APIs. Drafts and history are kept in memory only.

## Run

```bash
npm install
npx expo start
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

Not supported yet: PDF files. Vendor and medicine lists are still sample data.
