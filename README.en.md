<div align="center">

# 血压小本 (xueya-book)

### Snap-to-Log, Elder-Friendly Blood Pressure Tracker — AI Screen Reading, Voice Readout & One-Tap Family Sharing

[简体中文](README.md) | **English**

[![CI](https://github.com/jason131415/xueya-book/actions/workflows/ci.yml/badge.svg)](https://github.com/jason131415/xueya-book/actions/workflows/ci.yml)
[![Android APK](https://github.com/jason131415/xueya-book/actions/workflows/android-release.yml/badge.svg)](https://github.com/jason131415/xueya-book/actions/workflows/android-release.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=000000)](package.json)
[![Capacitor 9](https://img.shields.io/badge/Capacitor-9%20Android-119EFF?logo=capacitor&logoColor=white)](capacitor.config.ts)
[![Vision LLM](https://img.shields.io/badge/Vision%20LLM-DeepSeek%20%2F%20OpenAI%20Compatible-0D9488)](src/types/bp.ts)

[Why xueya-book](#-why-xueya-book) · [Screenshots](#-product-tour) · [Quick Start](#-5-minute-quick-start) · [Vision Providers](#-vision-llm-configuration) · [Build Android APK](#-getting--building-the-android-apk) · [Architecture](#-architecture--project-structure) · [Contributing](#-contributing)

<br />

<img src="docs/images/hero-showcase.png" alt="xueya-book Home Dashboard, Trend Charts, and Export Sheet" width="96%" />

</div>

---

## Why xueya-book?

Helping older parents track daily blood pressure is surprisingly hard: paper notebooks get misplaced before doctor visits, while commercial health apps are cluttered with ads, tiny fonts, forced cloud accounts, and tedious manual typing.

**xueya-book (血压小本)** is an open-source, **100% local-first, zero-backend, ad-free** blood pressure logging app designed specifically for elderly parents and their families. A single codebase builds both a standalone **Android APK** (for parents' daily snap-to-log use) and a **Web app** (for family members to inspect interactive trends and import JSON backups on desktop or mobile browsers):

| Everyday Pain Point | How xueya-book Solves It |
|---|---|
| Tiny UI, tedious typing, and accidentally swapping systolic/diastolic values | **Raised center camera button** + **native Chinese TTS voice readout** + **oversized keypad** with physiological guardrails |
| Red-on-black LED monitors (e.g., Omron) show unlit gray "8" ghost segments that fool generic vision models | **Custom LED red-pixel clustering & ghost-segment removal**: sends a 3-view bundle (full shot + cropped closeup + clean glowing strokes) with step-by-step digit verification |
| Offline homes, missing API keys, or importing older photos from the phone gallery | **Offline pending-photo queue** (auto-prompts when back online) + **zero-dependency JPEG EXIF timestamp extraction** |
| Accidental deletion of API keys by seniors, or privacy worries about cloud health servers | **Zero-backend IndexedDB storage**; API settings live behind a hidden **5-tap version trigger** with masked key storage |
| Doctors need clean multi-week logs and remote family members want regular updates | **4-format export**: high-res shareable trend PNG, printable A4 medical PDF, UTF-8 BOM Excel CSV, and lossless JSON backup |

---

## End-to-End Family Workflow

```mermaid
flowchart LR
    A["1. Capture<br/>Camera · Gallery · Big Keypad"] --> B["2. Smart Vision Pipeline<br/>LED Anti-Ghosting · EXIF Time · Vision LLM"]
    B --> C["3. Elder-Friendly Verify<br/>6-Tier Guideline · Guardrails · Voice Readout"]
    C --> D["4. Daily Tracking<br/>Morning/Noon/Evening · Trends · Local Alarms"]
    D --> E["5. Share & Clinic Visit<br/>Trend PNG · A4 PDF · Excel CSV · JSON Backup"]
```

---

## Key Features

- **Monitor-Specific Vision Recognition**: Tuned for both red-on-black LED and gray-on-black LCD 7-segment displays. Automatically detects red LED clusters, crops closeups, removes unlit gray "8" ghosting, ignores timestamps/memory slots, and converts `kPa` to `mmHg` when detected.
- **Offline-First Pending Queue & EXIF Parsing**: Captures stay safely queued in local IndexedDB when offline or unconfigured, with automatic online toast reminders and manual entry fallback. Gallery imports parse JPEG APP1 EXIF (`DateTimeOriginal`) to restore original measurement times.
- **Elder-Friendly Design & Safety Guardrails**:
  - **6-tier classification** following the *Chinese Guidelines for Prevention and Treatment of Hypertension* with a 5-zone color meter;
  - Hard physiological checks (SYS 50–280, DIA 30–180, SYS > DIA) plus narrow pulse-pressure and severe-elevation warnings;
  - Three live font-size modes (**Standard / Large / Elderly**) and native Android TTS readout.
- **3-Slot Daily Check-in & Local Alarms**: Tracks Morning, Noon, and Evening readings on the home dashboard, paired with local daily notification reminders and a built-in **5-second test notification** to verify Android OS notification permissions during setup.
- **4-Format Export & Native Sharing**:
  1. **Trend Summary Long PNG**: Dual-line chart with 140/90 reference lines, averages, high-value highlights, and log rows — one tap to share via WeChat/system sheet;
  2. **Clinic Report (A4 PDF)**: Clean paginated A4 medical summary ready for doctor visits or printing;
  3. **Excel Spreadsheet (CSV)**: UTF-8 with BOM for clean Chinese rendering in Windows Excel;
  4. **Full Backup (JSON)**: Merge or replace import for seamless device migration or family review in the browser.

---

## Product Tour

The hero image above shows the **Home Dashboard**, **Interactive Trend History (7 / 30 / 90 days & All)**, and **4-Format Share/Export Sheet**.

Below: **Elder-friendly Settings** (live 3-tier font scaling, voice readout preview, Morning/Noon/Evening local alarms) alongside **Export Options**:

<div align="center">
  <img src="docs/images/features-settings-export.png" alt="xueya-book Elder-Friendly Settings and Export Sheet" width="76%" />
</div>

---

## 5-Minute Quick Start

### Prerequisites
- [Node.js](https://nodejs.org/) 24+ (required by Capacitor 9 CLI)
- Optional (for local Android APK builds): Android Studio / JDK 21 + Android SDK

### 1. Clone & Start the Web App

```bash
git clone https://github.com/jason131415/xueya-book.git
cd xueya-book
npm install
npm run dev
```

Open **http://localhost:5173** in your browser.

### 2. Preview Immediately Without an API Key

1. Open the **Settings (设置)** tab and expand **Data Management (数据管理与复诊信息)**.
2. Click **Load 10 Demo Records (填充 10 条示例血压记录)**.
3. Explore the **Home**, **Trends**, and **Share** tabs to test charts and PNG/PDF/CSV/JSON exports (demo records can be cleared in one click without touching real data).

### 3. Configure Vision Recognition (Hidden Family Setup)

- **First-time setup**: Tap the amber setup banner at the top of the Home screen.
- **Subsequent changes**: Open **Settings**, scroll to the bottom, and **tap the version label (`血压小本 · v1.0.0`) 5 times** to reveal the Vision API modal.
- Pick a preset (default: DeepSeek `deepseek-flash`), enter your API key, verify with **Test Connection**, and save. Keys are stored only in local IndexedDB and masked in the UI.

---

## Vision LLM Configuration

xueya-book talks directly to any **OpenAI-compatible** `POST /chat/completions` vision endpoint (using native `CapacitorHttp` on Android to avoid CORS issues):

| Provider | Base URL | Default Model | Notes |
|---|---|---|---|
| **DeepSeek (Recommended)** | `https://api.deepseek.com` | `deepseek-flash` | Fast native vision recognition |
| **Alibaba DashScope (Qwen)** | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-vl-plus` | OpenAI-compatible endpoint |
| **Zhipu AI** | `https://open.bigmodel.cn/api/paas/v4` | `glm-4v-flash` | Lightweight vision model |
| **SiliconFlow** | `https://api.siliconflow.cn/v1` | `Qwen/Qwen2.5-VL-72B-Instruct` | Multi-model aggregator |
| **Volcengine Ark (Doubao)** | `https://ark.cn-beijing.volces.com/api/v3` | `doubao-1-5-vision-pro-32k-250115` | Use your activated model or endpoint ID |
| **Custom OpenAI-Compatible** | Any compatible endpoint | Any `image_url`-capable model | Works with proxies or self-hosted VLMs |

---

## Getting & Building the Android APK

### Option A: Automated Cloud Build via GitHub Actions

This repository includes [`.github/workflows/android-release.yml`](.github/workflows/android-release.yml):
- **Manual build**: Trigger **Actions → Android APK Build & Release → Run workflow** to download the built APK artifact directly.
- **Tagged release**: Push a `v*` tag (e.g. `git tag v1.0.0 && git push origin v1.0.0`) to automatically build and attach the APK to a GitHub Release.

### Option B: Local Build

```bash
npm run cap:sync
cd android
./gradlew assembleDebug
```

On Windows PowerShell (adjust `JAVA_HOME` and `ANDROID_HOME` to match your environment):

```powershell
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = 'D:\Program Files\Android SDK'
cd android
.\gradlew.bat assembleDebug
```

The APK is output to `android/app/build/outputs/apk/debug/app-debug.apk`.

---

## Architecture & Project Structure

```text
React 19 + Tailwind CSS 4 + TypeScript (Vite 6)
   ├── Local Persistence: IndexedDB (idb) — Records / Pending Queue / Settings (Zero Backend)
   ├── Vision Pipeline: Image Compression + Red-LED Anti-Ghosting 3-View Bundle + OpenAI Vision API
   ├── Report Engine: Canvas Long PNG / jsPDF A4 Medical Report / UTF-8 BOM CSV / JSON Backup
   └── Capacitor 9 Native Bridge (Android APK)
         ├── @capacitor/camera                Native camera & gallery picker
         ├── @capacitor/core (CapacitorHttp)  Direct native HTTP calls to Vision API
         ├── @capacitor-community/text-to-speech Chinese voice readout
         ├── @capacitor/local-notifications   Morning/Noon/Evening local alarms
         ├── @capacitor/filesystem + share    Save & share directly to WeChat / OS sheet
         └── @capacitor/network + app         Offline detection & Android back-button handling
```

### Verification Commands

```bash
npm run typecheck
npm test
npm run build
```

---

## Roadmap

- [x] Snap-to-log vision recognition with red-LED anti-ghosting preprocessing & 5 built-in presets
- [x] Offline pending-photo queue & zero-dependency JPEG EXIF timestamp extraction
- [x] 3-tier elder-friendly font scaling, TTS voice readout, local alarms & hidden API settings
- [x] 4-format export (Trend PNG, A4 Medical PDF, Excel CSV, JSON Backup)
- [x] GitHub Actions CI + automated Android APK build & release workflow
- [ ] Medication check-in tags & quick note presets
- [ ] Multi-member family profiles on a shared device
- [ ] Optional on-device offline OCR fallback

---

## Contributing

Issues and Pull Requests are welcome! Please review:
- Contributing Guide: [CONTRIBUTING.md](CONTRIBUTING.md)
- Security & Privacy Policy: [SECURITY.md](SECURITY.md)

## Disclaimer & License

> **Medical Disclaimer**: This project is a personal health logging convenience tool and does not provide medical advice or diagnosis. Always consult a qualified physician for medical decisions.

Licensed under the [MIT License](LICENSE).
