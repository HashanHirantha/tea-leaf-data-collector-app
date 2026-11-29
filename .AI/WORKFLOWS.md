# Core Workflows — TeaField Capture

## Workflow A: Single-Phone Paired Leaf Capture (`teafield_capture/`)
1. Opening **New Leaf Sample** creates a `CaptureViewModel` draft immediately and persists a `leaf_samples` row (`sample_uuid`, generated `TEA-YYYYMMDD-XXXX-NNNNN` `sample_code`, current `project_code`, `created_by_device_id`).
2. `LocationService.getCurrentGpsFix()` attempts a foreground GPS fix (`LocationAccuracy.high`, `12s` timeout). Failure marks status (`permission_denied`, `service_disabled`, `timeout`, `unavailable`) without blocking capture.
3. On `NewSampleScreen`, tapping **Take upper photo** or **Take lower photo** opens `/camera/:sampleUuid/:leafSide` (`CameraScreen`), returning an `XFile`.
4. `FileStorageService.saveCapturedPhoto()` copies raw unmodified bytes to `<app_documents>/teafield/photos/<sample_uuid>/<photo_uuid>_<side>.jpg`, extracts width/height via `ui.instantiateImageCodec`, and computes `sha256`.
5. `DeviceInfoService.getDeviceMetadata()` and a per-photo GPS fix populate the `LeafPhoto` record; `PhotoRepository.savePhoto()` marks any previous primary photo on that side `is_primary = 0` and recalculates `sample_status` (`incomplete` vs `ready_for_review` based on both sides or `allowSingleSideComplete` setting).

## Workflow B: Two-Phone Offline QR Pairing & ZIP Merge (`teafield_capture/`)
1. **Phone A** creates a sample, captures one surface, enters shared estate/label details, and opens `/show-qr/:sampleUuid` (`ShowSampleQrScreen`). `QrPairingService.generateQrPayload` encodes `app`, `version`, `project_code`, `sample_uuid`, and `sample_code` (no GPS/PII).
2. **Phone B** opens `/join-sample` (`JoinSampleScreen` / `JoinSampleViewModel`), scans the QR via `mobile_scanner`, validates `project_code` and UUIDv4 format, creates or loads the local `LeafSample` stub with the matching `sample_uuid`, selects `upper` or `lower`, and captures its own photo + provenance locally offline.
3. **Export:** Either phone uses `ExportScreen` (`ExportViewModel` → `PackageTransferService`) to produce a full archival ZIP (`exportResearchZip`) or standalone CSV (`exportSampleSummaryCsv` / `exportImageLevelCsv`), with an optional **Omit GPS** toggle that sets `sample_gps_status`/`gps_status = 'redacted'` and nulls coordinates in exported artifacts without touching local SQLite.
4. **Merge:** On the receiving phone (`ImportScreen` → `ImportViewModel` → `PackageTransferService.importZipPackage`):
   - Validates every ZIP entry path against traversal (`validateSafeRelativePath`), verifies every file hash in `checksums.sha256`, and checks `project_code` match.
   - Merges samples by `sample_uuid` (fills only blank metadata fields; never overwrites existing conflicting `field_label` or `expert_label` values; surfaces differing fields as `ImportConflict` items).
   - Deduplicates photos by `photo_uuid` OR matching `(sample_uuid, sha256)` (`PhotoRepository.isPhotoDuplicate`), verifies photo byte SHA-256, writes image bytes to private storage, and logs to `import_history`.

## Workflow C: Manual Google Drive Backup (`teafield_capture/`)
1. Triggered only from `/drive-backup` (`DriveBackupScreen` / `DriveBackupViewModel`); capture paths never invoke network calls.
2. Startup hook in `lib/main.dart` calls `BackupRepository().recoverInterruptedUploads()` to convert orphaned `preparing`/`uploading` rows into retryable `failed` batches.
3. Collector picks **All active records**, **Selected samples**, or **New or changed records** (`GoogleDriveBackupService.getChangedOrUnbackedSamples` compares `SampleRepository.computeSampleContentSha256` against the latest `uploaded` `drive_backup_items`).
4. On explicit upload tap:
   - `GoogleDriveAuthService.authorizeForDrive()` obtains `drive.file` access token in memory.
   - `PackageTransferService.exportResearchZip()` builds the timestamped ZIP archive.
   - Batch + per-sample checksums insert into `drive_backup_batches` / `drive_backup_items` (`preparing` → `uploading`).
   - `GoogleDriveBackupService` ensures `My Drive/TeaField Capture/<PROJECT_CODE>/backups/`, uploads via multipart (`<= 5 MB`) or `512 KB` chunked resumable upload (`> 5 MB`), and persists `drive_file_id` + `uploaded` status only after Drive confirms creation.
   - Failed uploads retain local ZIP/records and can be retried from `DriveBackupHistoryScreen` (`retryBatch`).

## Workflow D: Two-Stage Trash & Full Project Reset
1. **Soft delete:** Setting `deleted_at_utc` inside a transaction hides samples/photos from normal queries while leaving image files intact. Deleting one photo promotes the newest remaining non-deleted photo on that side (if any) to `is_primary = 1` and recalculates `sample_status`.
2. **Trash management (`/trash`):** Lists trashed samples and singly-trashed photos with **Restore** and **Permanently delete** actions.
3. **Permanent sample deletion:** Deletes DB rows, removes local image files via `FileStorageService` / `trashService.js`, and on mobile checks `getAffectedDriveBatches` so shared Drive ZIPs containing other samples are never deleted silently.
4. **Full project reset:** Mobile (`/data-management`) and Web (`/trash`) require typing `DELETE ALL DATA` before deleting stored photos, exports, imports, and database rows (mobile also queues tracked `drive_file_id` deletions through `pending_cloud_deletions`).

## Workflow E: Companion Web Research Hub (`backend/` + `frontend/`)
1. Start backend (`cd backend && npm start` → Express API + `node:sqlite` at `http://localhost:4000`, persisted in `backend/storage/teafield_web.db`) and frontend (`cd frontend && npm run dev` → Vite at `http://localhost:5173`, proxying `/api`).
2. **Capture & Upload (`/capture`):** Create samples directly in the hub, capture browser camera frames via `WebcamCaptureModal`, or upload upper/lower image files (`PhotoSlotPanel` → `POST /api/samples/:uuid/photos`). Retakes automatically append to the audit trail without deleting earlier captures.
3. **Expert Review & Geospatial Audit (`/review`, `/samples/:uuid`):** Reviewers inspect paired upper/lower photos, view plotted plantation GPS points (`GeoMapPlot`), and submit `expert_label`, `label_status` (`confirmed` / `rejected_or_relabelled`), and `expert_reviewer_code` (`POST /api/samples/:uuid/review`).
4. **Research ZIP Round-Trip & Conflict Queue (`/packages`):** Field collectors upload phone-exported `.zip` files (`POST /api/packages/inspect` preview → `POST /api/packages/import` merge). Any conflicting sample metadata/labels are persisted in `import_conflicts` and resolved explicitly via `POST /api/conflicts/:id/resolve`. Filtered research ZIPs and one-row-per-leaf CSVs can be exported back out (`POST /api/export/zip`, `POST /api/export/csv`) with optional GPS redaction.

## Workflow F: CI/CD Release Builds (`.github/workflows/`)
1. **Android APK (`build_android.yml`):** Manually triggered via `workflow_dispatch` on `ubuntu-latest` with `run_tests` (default `true`) and `split_per_abi` (default `false` for universal APK).
   - Configures Temurin JDK `21` (`actions/setup-java@v5`), `gradle/actions/setup-gradle@v4`, and `~/.gradle/init.d/maven-mirror.gradle` (rewrites `repo.maven.apache.org` / `repo1.maven.org` URLs in-place to `https://maven-central.storage-download.googleapis.com/maven2/` and prepends GCS mirror in `settingsEvaluated` for `gradlePluginPortal()`-only builds like `:gradle`, while skipping `p.repositories` when `RepositoriesMode != PREFER_PROJECT`).
   - Installs Flutter `3.50.1`, runs `flutter pub get`, optionally runs `flutter analyze` & `flutter test`, scales `-Xmx8G` to `-Xmx4G` on `< 10 GB` RAM runners, and uploads either `teafield_capture_release.apk` (`teafield-capture-android-apk`) or split APKs (`teafield-capture-android-apk-split`).
2. **iOS Unsigned IPA (`build_ios.yml`):** Manually triggered via `workflow_dispatch` on `macos-latest` with `run_tests`.
   - Sets up Flutter `3.50.1`, runs `flutter pub get`, optionally runs `flutter analyze` & `flutter test`, builds `flutter build ios --release --no-codesign`, packages `build/ios/iphoneos/Runner.app` into `Payload/` → `teafield_capture_unsigned.ipa`, and uploads `teafield-capture-ios-unsigned` for personal device signing (e.g., Sideloadly).
