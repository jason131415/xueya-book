# Contributing to 血压小本 (xueya-book)

Thank you for your interest in contributing to **血压小本 (xueya-book)**!

## Development Setup

### Prerequisites
- [Node.js](https://nodejs.org/) 24+ (required by Capacitor 9 CLI)
- Optional (for Android APK builds): Android Studio / JDK 21 + Android SDK

### Quick Local Run

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`). In **设置 → 数据管理与复诊信息**, you can load 10 built-in demo records to preview charts, exports, and layout modes immediately.

## Coding & Design Guidelines

- **Elder-friendly UX first**: Preserve large touch targets, high contrast, clear Chinese copy, and responsive scaling across all three font modes (`standard` / `large` / `elderly`).
- **Keep domain logic testable**: Place pure logic (BP classification, EXIF parsing, Vision response parsing, CSV/JSON/report helpers) under `src/lib/` with Vitest unit tests (`*.test.ts`).
- **Offline-first & zero-backend**: Avoid introducing mandatory cloud servers or login walls; keep core recording, trend viewing, and exports functional offline.
- **No secrets or personal medical data**: Never commit API keys, Android signing keystores (`*.keystore`, `*.jks`), `android/local.properties`, or real family health backups.

## Verification Before Opening a PR

```bash
npm run typecheck
npm test
npm run build
```

If your changes affect Capacitor plugins or native Android configuration, also verify:

```bash
npm run cap:sync
```

## Submitting Changes

1. Fork the repository and create a focused feature branch (`feat/...` or `fix/...`).
2. Keep commits concise with clear messages.
3. Open a Pull Request describing the motivation, UX or behavior changes, and verification steps.
