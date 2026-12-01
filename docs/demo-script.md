# PrivacyShield 60-Second Demo Script & Slides Outline

## 60-Second Live Demo Script
- **0:00** — Open `http://localhost:3000` (`demo/kyc.html`) with PrivacyShield paused: click **Send to AI Assistant** and show the raw fake Aadhaar + PII leaking in `"What the AI server received"`.
- **0:10** — Enable PrivacyShield and resend: the Shadow DOM review modal opens with highlighted before/after diff, per-finding toggles, and mask style selector; click **Send masked** and show the mock server received only masked text.
- **0:25** — Upload a screenshot or `demo/assets/demo-id-card.svg` (place a real photo at `demo/assets/face-photo.jpg` and re-run `demo/generate-assets.ts` for face detection; OCR redacts the Aadhaar/PAN text either way).
- **0:40** — Open the **Proof Dashboard**: show `Unmasked PII Sent: 0`, the per-type SVG chart, and export the zero-PII audit JSON.
- **0:50** — Turn Wi-Fi off (or DevTools Offline) and open the **PWA**: redact an image completely offline.
- **0:55** — Show measured Node benchmark numbers (`1 MB = 77.22 ms`) and `1.0000` Precision/Recall on our 2,200-sample synthetic test set.

## 10-Slide Pitch Outline
1. **Problem**: Users and browser agents leak Indian IDs, cards, secrets, and faces to cloud AI.
2. **Solution**: PrivacyShield — on-device MV3 extension + offline PWA sitting between page and AI.
3. **Live Demo**: Synthetic Bank KYC page -> masked payload + redacted ID screenshot.
4. **3 Defense Layers**: DOM/Paste interception, Image pipeline (BlazeFace + OCR), Network Firewall.
5. **India-First Checksums**: Verhoeff (Aadhaar), Luhn (Cards/RuPay), GSTIN mod-36, UPI, PAN, IFSC, Gazetteer NER.
6. **Privacy Proof**: Zero network calls, salted 6-char SHA-256 audit log, `audit-urls.mjs` verification.
7. **Slim Laptops & Phones**: Hardware-aware tiers (`fast`/`balanced`/`deep`), Web Workers, idle termination.
8. **Accuracy**: `1.0000` Precision & Recall at default threshold `0.50` across our 2,200-sample synthetic test set with hard negatives.
9. **Threat Model & Limits**: Honest scope—protects against accidental/agent leakage, not OS keyloggers.
10. **Roadmap**: Local quantized ONNX NER expansion, enterprise policy presets, Firefox/Safari ports.
