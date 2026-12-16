# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **血压小本 (xueya-book)**, please **do not** disclose it in a public GitHub issue.

Instead, please report it privately via **GitHub Security Advisories** ("Security" → "Advisories" → "Report a vulnerability" in this repository). Include:
- A clear description of the vulnerability and potential impact;
- Steps to reproduce or a minimal proof of concept;
- Suggested remediation if you have one.

We will acknowledge your report promptly and work on a fix before public disclosure.

## Privacy & Security Best Practices

- **Local-First Storage**: All blood pressure logs, pending photo queues, and settings are stored strictly on-device in IndexedDB (`bp_tracker_db`). There is no backend server or user account telemetry.
- **API Key Hygiene**: Vision LLM API keys configured in the app are stored locally and masked in the UI; they are sent only to the OpenAI-compatible endpoint you configure. Never hardcode API keys into source files, commits, or screenshots.
- **Android Signing Keys**: Never commit `*.keystore`, `*.jks`, `local.properties`, or `google-services.json` to version control. Use GitHub Secrets when automating signed release builds.
- **Medical Disclaimer**: This app is a personal health logging convenience tool and does not constitute medical advice or diagnosis. Always consult a qualified physician for medical decisions.
