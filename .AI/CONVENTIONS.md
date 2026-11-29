# Conventions, Invariants & Gotchas

## 1. Domain & Research Data Invariants

1. **Physical Leaf Modeling Rule:**
   - One `LeafSample` (`sample_uuid`) = one physical tea leaf.
   - Upper (`adaxial`, `leaf_side = 'upper'`) and lower (`abaxial`, `leaf_side = 'lower'`) photographs are stored as separate `LeafPhoto` rows referencing the same `sample_uuid`.
   - Same-screen UI requirement (mobile & web): both surface photo slots (`upper` and `lower`) stay together on `NewSampleScreen` / `CapturePage`.
   - Summary export (`samples.csv` via `PackageTransferService.buildSamplesCsvString` and `backend/src/utils/csvBuilder.js`) MUST emit **strictly one row per leaf** (21 columns), never duplicating sample rows for two sides. Image auditing belongs in `photos.csv` (21 columns).

2. **Provisional Field Labels vs. Expert Verification:**
   - `DiseaseClass` (`lib/core/constants/disease_classes.dart` and `backend/src/config/constants.js`): `healthy`, `algal_leaf_spot`, `gray_blight`, `blister_blight`, `other_unknown`, `mixed_symptoms`, `not_sure`.
   - `field_label` is always preserved as collected. Expert ground truth is written separately to `expert_label`, `label_status`, `expert_reviewer_code`, and `expert_reviewed_at_utc` (`SampleRepository.updateExpertReview` / `SampleService.submitExpertReview`).
   - Do not silently overwrite `field_label` or an existing `expert_label` during ZIP import. Conflicting non-`not_sure` field labels, estate names, or bush plot codes produce `ImportConflict` items (`import_conflicts` table on backend web) for explicit review.

3. **Immutable Original Photographs & Retake Audit Trail:**
   - Captured/uploaded photos are written directly to private storage without resizing, filtering, or overwriting bytes.
   - Retakes do **not** delete or overwrite earlier rows: `PhotoRepository.savePhoto` / `PhotoService.saveUploadedPhoto` sets `is_primary = 0` on previous active primary photos of that side and inserts the new capture with `is_primary = 1`.
   - Any derived/resized images added in Phase 2 (LiteRT preprocessing) must remain temporary or stored separately without mutating originals.

4. **Human-Readable IDs vs. Internal Keys:**
   - All merging, deduplication, and foreign keys use UUIDv4 (`sample_uuid`, `photo_uuid`, `backup_id`, `import_id`, `conflict_id`, random `device_id`).
   - `sample_code` (`TEA-YYYYMMDD-<4-char-device>-<5-char-alnum>`, excluding ambiguous `I, O, 0, 1`) is only for human field notes/labels—never as a merge key.

5. **Web / Mobile Package Parity:**
   - Any change to ZIP entry paths, `manifest.json` keys, `samples.json`/`photos.json` schemas, `SAMPLES_CSV_HEADERS`, `PHOTOS_CSV_HEADERS`, or `checksums.sha256` format must be mirrored across `teafield_capture/lib/core/services/package_transfer_service.dart`, `backend/src/services/packageService.js`, and `backend/src/utils/csvBuilder.js`.

---

## 2. Privacy, Permissions & Cloud Safety

1. **Foreground-Only Permissions:**
   - `teafield_capture/android/app/src/main/AndroidManifest.xml` declares `CAMERA`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `INTERNET`. **Never add `ACCESS_BACKGROUND_LOCATION`.**
   - `teafield_capture/ios/Runner/Info.plist` provides research-specific usage strings (`NSCameraUsageDescription`, `NSLocationWhenInUseUsageDescription`, `NSPhotoLibraryUsageDescription`).
   - Mobile `LocationService.getCurrentGpsFix()` uses `AppConstants.gpsTimeoutSeconds = 12`, handles permission/service denial cleanly, guards against `(0.0, 0.0)`, and never blocks saving a sample when GPS fails.

2. **No Hardware Identifiers or QR PII:**
   - `DeviceInfoService` and web `seedDefaultSettings` use app-generated random UUIDs. Never read IMEI, serial numbers, or contacts.
   - QR payloads (`QrPairingService` & `SampleService.buildQrPayload`) contain only `app`, `version`, `project_code`, `sample_uuid`, `sample_code`—never GPS coordinates, collector codes, or notes.

3. **Narrow OAuth & In-Memory Tokens (Mobile):**
   - `AppConstants.driveScopes` uses only `https://www.googleapis.com/auth/drive.file`.
   - `GoogleDriveAuthService` keeps `DriveAuthCredentials` (`accessToken`) **strictly in memory** for active requests. Never store tokens in SQLite, `SharedPreferences`, logs, or ZIP exports.
   - Backup requires explicit user action (`Upload`); photo capture, label save, or offline errors never trigger auto-upload or auto-retry.

4. **Two-Stage Trash & Local/Cloud Separation:**
   - Normal queries MUST filter `deleted_at_utc IS NULL`.
   - Moving a sample or photo to Trash soft-deletes rows inside a transaction while retaining bytes on disk for Restore. Single-photo Trash/purge promotes the newest remaining non-deleted photo on that side to `is_primary = 1`.
   - Local deletion never silently deletes Google Drive archives, and Drive backup deletion never silently deletes local data.
   - Full local project reset requires typing `DELETE ALL DATA` (`SampleDeletionService.deleteAllProjectData` on mobile, `TrashService.resetAllProjectData` on web).

5. **ZIP Security & Research Data `.gitignore`:**
   - `validateSafeRelativePath` and `resolveSafeChildPath` (both Dart and Node) reject empty paths, leading `/`, `:` (drive letters), and `..` segments before reading/extracting ZIP entries. Every hash in `checksums.sha256` and every photo `sha256` is verified on import.
   - `.gitignore` excludes all `*.db*`, `teafield_export_*.zip`, `teafield/` storage, `backend/storage/`, `frontend/dist/`, signing keystores (`*.jks`, `*.keystore`, `key.properties`), and OAuth/secret files—never commit real field photos or databases.

---

## 3. Code Style & Lints

* **Flutter (`teafield_capture/analysis_options.yaml`):** `package:flutter_lints/flutter.yaml` with `prefer_const_constructors: true`, `prefer_const_declarations: true`, `avoid_print: true`, and `prefer_single_quotes: true`. Notice `lib/app.dart` currently imports `package:material_ui/material_ui.dart` (`material_ui: any` in `pubspec.yaml`).
* **Web (`backend/`, `frontend/`):** ES modules (`"type": "module"`), JSDoc type annotations on service/utility functions, single quotes, and explicit HTTP error payloads (`{ error: message }`).

---

## 4. Platform Build Constraints & Verified Dependency APIs

### 4A. Flutter Dependencies (`teafield_capture/pubspec.yaml`)
* **`file_picker: ^10.3.3`** (resolved `10.3.10`) — Upgraded from `^8.1.6` so `:file_picker` builds cleanly with Android `compileSdk` `36` (`flutter_plugin_android_lifecycle` AAR metadata requires `compileSdk >= 36`).
* **`google_sign_in: ^7.1.0`** — Uses singleton `GoogleSignIn.instance`, `initialize(...)`, `authenticationEvents`, `attemptLightweightAuthentication()`, `supportsAuthenticate()`, `authenticate()`, and `account.authorizationClient`. Requires a **Web OAuth Client ID** (`serverClientId`) via Settings on Android Credential Manager.
* **`archive: ^4.0.2`** — Use `ZipFileEncoder` (`create`, `addFile`, `addArchiveFile`, `close`), `ZipDecoder().decodeBytes(...)`, and null-safe `.readBytes()` checks (`_requireArchiveBytes` in `package_transfer_service.dart`).
* **`mobile_scanner: ^6.0.2`** — `MobileScannerController` exposes `ValueListenable<MobileScannerState>` (`controller.value.torchState`).
* **`qr_flutter: ^4.1.0`** — Uses `QrImageView` with `QrVersions.auto`.
* **`geolocator: ^13.0.2`** — Pass `timeLimit` inside `LocationSettings(...)`.

### 4B. Android & iOS Native Build Constraints
* **Android (`teafield_capture/android/`):**
  - Uses Gradle `9.5.0`, AGP `9.3.1`, Kotlin `2.4.20`.
  - `gradle.properties` preserves `android.newDsl=false`, `android.builtInKotlin=false`, and `-Xmx8G` (tuned down in CI on `< 10 GB` RAM runners).
  - `build.gradle.kts` upgrades library subprojects whose `compileSdk` is below `36` via `afterEvaluate`. Never move custom CI Maven mirror URLs into `settings.gradle.kts` or `build.gradle.kts`, and keep Gradle build execution compatible with `:gradle` (`packages/flutter_tools/gradle`) `FAIL_ON_PROJECT_REPOS` checks (rewriting `repo.maven.apache.org` URLs in-place in CI `init.d` instead of adding project repositories).
  - `app/build.gradle.kts` sets `compileSdk >= 36`, Java/Kotlin target `17`, and `lint { checkReleaseBuilds = false; abortOnError = false }` (AGP 9.3's bundled `LintDriver` otherwise invokes JDK 21 `List.removeLast()` during release lint checks and can crash on older JDKs/plugin AARs; CI also runs **JDK 21**).
* **iOS (`teafield_capture/ios/`):**
  - `Podfile` sets `platform :ios, '15.5'` and forces `IPHONEOS_DEPLOYMENT_TARGET >= 15.5` in `post_install` (`mobile_scanner` 6.x / MLKit requirement).

### 4C. Web Backend (`backend/`)
* Uses Node's built-in **`node:sqlite`** (`DatabaseSync`), requiring **Node `>= 22`** (no native `better-sqlite3` C++ build toolchain needed).
* Multipart routes accept `photo` or `package` fields via `multer.memoryStorage()` capped at `250 MB`.
