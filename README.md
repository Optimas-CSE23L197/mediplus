# Mediplus

Mobile app for entering medicine purchase bills: scan, extract, match, review, submit.

This branch is a **UI prototype**. It uses sample data (`src/data/mock.ts`) and does not call the
Mediplus APIs or any AI service. Drafts and history are kept in memory only.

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

## Bill extraction model

Open-source and self-hosted: no GPT or Gemini.

- Start with `Qwen/Qwen3.5-9B` (Apache 2.0, reads images).
- Compare with `Qwen/Qwen4-35B-A3B` on the same bills if accuracy is not enough. It needs a much bigger GPU.

Flow: app -> Mediplus backend -> model server (vLLM). App setting: `.env.example`.
Backend settings: `server/extraction.env.example`. The backend is not built yet.
