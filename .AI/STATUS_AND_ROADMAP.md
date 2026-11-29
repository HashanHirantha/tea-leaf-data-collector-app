# Project Status & Roadmap

## 1. Current Implementation Status

| Area / Milestone | Scope | Implementation Status | Verified Checks & Pending Steps |
|---|---|---|---|
| 1. Mobile Project Setup | Flutter structure, Material 3 theme, 14 GoRouter routes, `SettingsService`, native `android/` + `ios/` + `windows/` scaffolds | Implemented | `flutter pub get`, `flutter analyze` clean (verified in CI) |
| 2. Mobile Data Layer | `AppDatabase`, 6 SQLite tables, 7 indexes, models, 3 repositories, UUID/SHA-256 utils | Implemented | Verified in `models_and_csv_test.dart` (CI) |
| 3. Single-Screen Capture | `NewSampleScreen`, dual `PhotoSlotCard` (`upper`/`lower`), reusable `CameraScreen`, retake audit trail | Implemented | Pending physical device camera QA |
| 4. Immediate Labeling | `DiseaseClass` provisional field labels, severity, symptom notes, estate/region/district presets | Implemented | Pending physical device QA |
| 5. GPS & Provenance | Foreground `LocationService` (12s timeout, no `0,0`) & `DeviceInfoService` | Implemented | Pending physical device QA |
| 6. Offline QR Pairing | `QrPairingService`, `ShowSampleQrScreen`, `JoinSampleScreen` (`mobile_scanner`) | Implemented | `qr_pairing_service_test.dart` (`4/4` passed in CI); camera scan pending device test |
| 7. Export & Merge | `PackageTransferService` ZIP export/import, path-traversal + SHA-256 checks, `ImportConflict` reporting | Implemented | Pending two-phone physical merge QA |
| 8. Research QA | One-row-per-leaf `samples.csv` (21 cols), `photos.csv` (21 cols), GPS redaction, 2 unit test files | Implemented | All `7/7` Flutter unit tests pass (`flutter test` in CI) |
| 9. Google Drive Backup | `GoogleDriveAuthService` (`google_sign_in` 7.x, `drive.file`), `GoogleDriveBackupService`, multipart + resumable upload | Implemented | Pending GCP OAuth credentials & device test |
| 10. Deletion & Purge | Soft-delete Trash, restore, permanent delete, `DELETE ALL DATA`, `pending_cloud_deletions` queue | Implemented | Pending physical device QA |
| 11. Companion Web Stack | Express 5 + `node:sqlite` REST server (`backend/`), React 19 + Vite 6 workbench (`frontend/`), webcam capture, review queue, geo map, ZIP/CSV sync | Implemented | `frontend` `npm run build` passed; `backend` `test/services.test.js` (`4/4`) + path-safety passed in Node `v22.17.0` (`test/api.test.js` loopback tests require unrestricted loopback network outside sandbox) |
| 12. CI/CD Workflows | GitHub Actions Android release APK (`build_android.yml`, JDK 21, `compileSdk 36`, GCS Maven mirror `init.d`, release lint guard) & macOS unsigned IPA (`build_ios.yml`, iOS `15.5+`) | Implemented | Android `9e13561` & iOS workflows pending final remote GitHub Actions verification run |
| 13. Phase 2 Classifier | Optional LiteRT/TFLite disease prediction & calibration threshold referral UI | **Not started (Phase 2)** | Reserved until model training & source validation complete |

---

## 2. Local Development & Verification Commands

### Mobile (`teafield_capture/`)
```bash
cd teafield_capture
flutter pub get
flutter analyze
flutter test
```
* Note: On CI/local release builds, Android uses `compileSdk >= 36`, Kotlin `2.4.20`, AGP `9.3.1`, Gradle `9.5.0`, and requires **JDK 21** (to avoid AGP 9.3 `LintDriver` `List.removeLast()` `NoSuchMethodError` on JDK 17) alongside `lint { checkReleaseBuilds = false; abortOnError = false }` in `android/app/build.gradle.kts`.
* Note: iOS deployment target is pinned to `15.5` in `ios/Podfile` (`mobile_scanner` / MLKit requirement).

### Companion Web Hub (`backend/` + `frontend/`)
Requires **Node.js `>= 22`** (for built-in `node:sqlite`):
```bash
# Terminal 1 — Backend API (http://localhost:4000)
cd backend
npm install
npm run test:all
npm start

# Terminal 2 — Frontend UI (http://localhost:5173 -> proxies /api to :4000)
cd frontend
npm install
npm run build
npm run dev
```

---

## 3. Pending Setup & QA Checklist Before Field Pilot

1. **Confirm GitHub Actions release artifacts:**
   - Run **Build TeaField Capture Android (Release APK)** on `main` (`9e13561`) via GitHub Actions and download `teafield-capture-android-apk` (or split APKs).
   - Run **Build TeaField Capture iOS (Unsigned IPA)** on `macos-latest` and sideload `teafield_capture_unsigned.ipa` if testing on iPhone (iOS 15.5+).
2. **Configure Google Drive OAuth (required before testing mobile backup/cloud deletion):**
   - Enable **Google Drive API** in Google Cloud Console and add test user emails (`drive.file` scope).
   - Create an **Android OAuth Client** matching `com.example.teafield_capture` (or custom production `applicationId`) + release/debug SHA-1.
   - Create a **Web OAuth Client** and enter its Client ID under **Settings → Google Web Client ID** in the mobile app (`SettingsService.setGoogleServerClientId`).
   - For iOS signed builds, configure an **iOS OAuth Client** and URL scheme in `teafield_capture/ios/Runner/Info.plist`.
3. **Physical Field & Cross-Platform QA:**
   - Verify camera autofocus, JPEG EXIF/rotation, GPS timeout behavior, and offline capture on physical devices.
   - Verify two-phone QR pairing + ZIP export/import (`1` `leaf_samples` row, `2` `leaf_photos` rows), re-import deduplication, and phone ↔ web ZIP/CSV round-trip + conflict resolution.
   - Verify Drive backup upload, interrupted upload recovery across app restart, and offline `pending_cloud_deletions` retry.

---

## 4. Phase 2 Roadmap (Milestone 11 — After Model Training & Validation)

Do **not** block field collection or add inference heuristics before the model is trained and calibrated:

1. Freeze the trained model in **LiteRT / TensorFlow Lite** format alongside a metadata JSON file (version, input size, color channel order, normalization constants, ordered class labels, calibrated confidence threshold) in [`teafield_capture/assets/models/`](../teafield_capture/assets/models/).
2. Preferred Android integration: implement LiteRT natively in a small Android Kotlin module invoked over a Flutter `MethodChannel`.
3. Persist predictions in a separate predictions table/structure (`prediction_id`, `sample_uuid`, `model_version`, `predicted_class`, `raw_confidence`, `calibrated_confidence`, `threshold_used`, `referral_flag`, `inference_device_model`, `inference_duration_ms`, `inference_created_at_utc`).
4. Never silently overwrite `field_label` or `expert_label`; surface **Refer for expert review** when calibrated confidence falls below the source-only validation threshold (never tune thresholds on held-out test estate images).
