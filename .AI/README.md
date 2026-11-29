# .AI Project Context — TeaField Capture

This directory holds AI-assistant-ready technical documentation for **TeaField Capture**, built for the research project:
**"Reliable Tea Leaf Disease Detection Across Sri Lankan Plantations Using Lightweight Deep Learning."**

* **Repository root:** `E:\tea leaf data collector app\`
* **Mobile app (Flutter, offline-first):** [`teafield_capture/`](../teafield_capture/)
* **Web API & storage server (Express 5 + SQLite):** [`backend/`](../backend/)
* **Web research hub UI (React 19 + Vite 6):** [`frontend/`](../frontend/)
* **CI/CD build workflows:** [`.github/workflows/`](../.github/workflows/)
* **Source spec coverage:** Implements Milestones 1–10 (mobile field collection, offline QR pairing, research ZIP/CSV export & merge, manual Google Drive backup, two-stage Trash/purge controls, plus the companion web backend/frontend hub and Android/iOS CI build pipelines). Milestone 11 (on-device LiteRT inference) is reserved for Phase 2 after training and validation.

---

## Index of Files in `.AI/`

| File | Purpose |
|---|---|
| [`README.md`](./README.md) | Directory entry point, workspace overview, and quick developer/AI onboarding |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Mobile & web directory layout, routes, Riverpod providers, SQLite schemas, REST API, and package formats |
| [`CONVENTIONS.md`](./CONVENTIONS.md) | Non-negotiable domain invariants, privacy/cloud safety, Android/iOS/Node toolchain constraints, and dependency APIs |
| [`WORKFLOWS.md`](./WORKFLOWS.md) | End-to-end mechanics for field capture, two-phone QR merge, manual Drive backup, Trash/purge, Web hub, and CI packaging |
| [`STATUS_AND_ROADMAP.md`](./STATUS_AND_ROADMAP.md) | Implemented milestones, verified checks vs. pending CI/device runs, OAuth checklist, and Phase 2 LiteRT plan |

---

## Quick Facts for AI Assistants

1. **One physical leaf = one `LeafSample`.** Upper (`adaxial`, `leaf_side = 'upper'`) and lower (`abaxial`, `leaf_side = 'lower'`) images are separate `LeafPhoto` rows linked via `sample_uuid`. Never model two leaf surfaces as separate samples, and never emit two sample CSV rows for one leaf.
2. **Never auto-upload or silently delete.** All Google Drive uploads and deletions are strictly user-initiated; mobile capture and SQLite persistence work 100% offline.
3. **Check `ARCHITECTURE.md` before adding imports or endpoints.**
   * Flutter separates `data/` (`database/`, `models/`, `repositories/`) from `core/` and `features/`.
   * Web separates Express + `node:sqlite` (`backend/`, default port `4000`) from React + Vite (`frontend/`, dev port `5173` proxying `/api` to `:4000`), sharing the exact ZIP/CSV schema and `sample_uuid`/`photo_uuid` contract with mobile.
4. **Platform & CI setup notes:**
   * Native `android/`, `ios/`, and `windows/` scaffolding and `pubspec.lock` exist under `teafield_capture/`.
   * Android builds require `compileSdk >= 36` (`file_picker: ^10.3.3`) and **JDK 21** on CI for AGP `9.3.1`; iOS requires deployment target `15.5+` (`mobile_scanner`).
   * The web backend uses Node's built-in `node:sqlite` (`DatabaseSync`, verified on Node `v22.17.0`).
