# Lumina Pro Studio v3 — Native Offline AI Portrait Edition

## What's Fixed in v3
- **Real Native Android AI Portrait Segmentation (Google ML Kit Selfie Segmentation):** Bundled directly inside the APK (`com.google.mlkit:segmentation-selfie:16.0.0-beta6`). Works 100% offline with zero WebView `file://` WASM blocking—cleanly separates cap, hair, ears, shoulders, hands & clothing from complex tree/sky backgrounds.
- **Tight Hair-Level Guided Filter + Anti-Halo:** Snaps neural mask onto exact pixel edges without smearing, and prevents foreground dark/color bleeding into the bokeh background.
- **True 3D Foreground-Separated Depth Map + 36-Sample Vogel Spiral DSLR Bokeh:** Smooth optical bokeh with clean subject plane vs progressive background depth.
- **Zero-Error Chunked Export (JPG, PNG, DNG 1.4, WebP)** + **Kotlin BOM Build Fix** already included in `app/build.gradle`.
