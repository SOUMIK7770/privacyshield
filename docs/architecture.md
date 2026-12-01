# PrivacyShield Architecture

> Zero PII ever leaves your device, and you can prove it.

## Data-Flow & Trust Boundaries

```mermaid
flowchart LR
  subgraph Page["Page / Untrusted Web Origin"]
    UI["Prompt Input / File Upload"]
    MW["MAIN-World Interceptor\n(fetch, XHR, beacon, WS)"]
  end

  subgraph Ext["Extension / PWA Trusted Sandbox (100% On-Device)"]
    CS["Content Bridge\n(Nonce-Validated postMessage)"]
    BG["Background / Web Workers"]
    CORE["@privacyshield/core\n(Validators, Regex, Gazetteer, Image, Vault)"]
    MODELS["Local Bundled Assets\n(BlazeFace TFLite/WASM, Tesseract WASM)"]
    AUDIT["Session Audit Ring Buffer\n(Salted 6-char SHA-256, Zero Raw PII)"]
  end

  subgraph Cloud["External AI Server (Untrusted)"]
    AI["Cloud AI Endpoint"]
  end

  UI -->|"Text / Image"| CS
  MW -->|"Nonce + Body"| CS
  CS --> BG
  BG --> CORE
  CORE --> MODELS
  CORE --> AUDIT
  CORE -->|"Masked Payload Only"| MW
  MW -->|"Sanitized Request"| AI
```

## Execution Tiers

| Tier | Capabilities | Target Hardware |
| --- | --- | --- |
| `fast` | Regex + Verhoeff/Luhn/GSTIN checksums + Gazetteer NER | Low-end laptops, `saveData`, <= 2 cores or <= 2 GB RAM |
| `balanced` | `fast` + MediaPipe BlazeFace face detection | Mid-tier laptops & modern phones |
| `deep` | `balanced` + Tesseract.js OCR + Card region heuristics | High-end devices with WebGPU, >= 8 cores, >= 8 GB RAM |

## Bundled Models & Assets

| Component | Model / Asset | Approx. Size | License |
| --- | --- | --- | --- |
| Face Detection | MediaPipe BlazeFace (`blaze_face_short_range.tflite`, float16) + Tasks Vision WASM | ~224 KB model + ~14 MB WASM | Apache-2.0 |
| OCR | Tesseract.js v7 worker + SIMD LSTM WASM + `eng.traineddata` (`tessdata_fast`) | ~3.9 MB traineddata + ~2.7 MB WASM | Apache-2.0 |
| NER | Bundled Indian Names Gazetteer + Rule Patterns | ~2 KB | MIT |
