# PrivacyShield Threat Model

## What PrivacyShield PROTECTS Against
- **Accidental & agent PII leakage to cloud AI**: Intercepts prompts, pasted text, and `fetch`/`XHR`/`sendBeacon`/`WebSocket` payloads to AI endpoints before they leave the browser.
- **Screenshot & ID image leakage**: Detects and solid-fills faces and OCR-extracted PII on-device before upload or sharing.
- **Secrets in page text**: Catches AWS keys, GitHub/Google/Slack tokens, JWTs, PEM private keys, and high-entropy credentials.
- **Audit-log leakage**: Stores only entity type, offsets, confidence, validator name, and a per-session salted 6-character SHA-256 hash—never raw PII.

## What PrivacyShield DOES NOT Protect Against
- **Malicious pages or extensions with equal privileges**: A malicious extension with host access or a compromised browser can bypass content/main-world hooks.
- **OS-level keyloggers or screen recorders**: Operating-system malware operates below the browser sandbox.
- **Undetected PII formats**: Novel identifiers, handwritten text, or stylized/low-contrast fonts missed by OCR or regex/gazetteer rules.
- **Explicit user override**: Clicking **Send original** (after the second confirmation) or setting Firewall mode to `audit` intentionally permits unmasked traffic.
- **Fail-open timeouts**: Network firewall scans exceeding 500 ms fail open to avoid breaking the page, logging a warning instead.
