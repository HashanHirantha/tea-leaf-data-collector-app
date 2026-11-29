# Architecture — TeaField Capture

## 1. Repository Layout

The repository contains four top-level functional areas:

1. [`teafield_capture/`](../teafield_capture/) — Offline-first Flutter app (**54 Dart files**: `52` under `lib/`, `2` under `test/`), plus generated `android/`, `ios/`, and `windows/` runners.
2. [`backend/`](../backend/) — Companion Express 5 + `node:sqlite` REST server and ZIP/CSV merge engine.
3. [`frontend/`](../frontend/) — Companion React 19 + Vite 6 research dashboard, capture, review, and package workbench.
4. [`.github/workflows/`](../.github/workflows/) — GitHub Actions CI workflows for release Android APKs (`build_android.yml`) and unsigned iOS IPAs (`build_ios.yml`).

### 1A. Flutter Mobile Application (`teafield_capture/`)

```text
teafield_capture/
├── pubspec.yaml                  # Flutter >=3.16.0, Dart >=3.2.0 <4.0.0 (CI uses Flutter 3.50.1)
├── pubspec.lock                  # Tracked lockfile for reproducible builds
├── analysis_options.yaml         # flutter_lints + const/single-quote/no-print rules
├── README.md                     # Setup & Google Drive OAuth instructions
├── assets/models/README.md       # Placeholder for Phase 2 frozen LiteRT/TFLite model
├── android/
│   ├── settings.gradle.kts       # Flutter plugin loader 1.0.0, AGP 9.3.1, Kotlin 2.4.20
│   ├── build.gradle.kts          # Shared build dir & compileSdk >= 36 library subproject compatibility
│   ├── gradle.properties         # -Xmx8G, android.useAndroidX=true, android.newDsl=false, android.builtInKotlin=false
│   ├── gradle/wrapper/gradle-wrapper.properties  # Gradle 9.5.0
│   └── app/
│       ├── build.gradle.kts      # compileSdk >= 36, Java/Kotlin 17 target, lint release disabled
│       └── src/main/AndroidManifest.xml
├── ios/
│   ├── Podfile                   # platform :ios, '15.5' + deployment target >= 15.5 post_install
│   └── Runner/Info.plist
├── windows/                      # Generated Windows desktop runner scaffold
├── test/
│   ├── models_and_csv_test.dart
│   └── qr_pairing_service_test.dart
└── lib/
    ├── main.dart                 # Init DB, device_id, recover interrupted Drive uploads
    ├── app.dart                  # TeaFieldApp (MaterialApp.router, Material 3, seed #2E7D32)
    ├── router.dart               # GoRouter configuration (14 routes)
    ├── core/
    │   ├── constants/{app_constants.dart, disease_classes.dart}
    │   ├── services/
    │   │   ├── camera_service.dart
    │   │   ├── device_info_service.dart
    │   │   ├── file_storage_service.dart
    │   │   ├── google_drive_auth_service.dart
    │   │   ├── google_drive_backup_service.dart
    │   │   ├── location_service.dart
    │   │   ├── package_transfer_service.dart
    │   │   ├── qr_pairing_service.dart
    │   │   ├── sample_deletion_service.dart
    │   │   └── settings_service.dart
    │   └── utils/{app_date_utils.dart, checksum.dart, id_generator.dart}
    ├── data/
    │   ├── database/{app_database.dart, database_migrations.dart}
    │   ├── models/{drive_backup_batch.dart, import_record.dart, leaf_photo.dart, leaf_sample.dart, project_config.dart, transfer_manifest.dart}
    │   └── repositories/{backup_repository.dart, photo_repository.dart, sample_repository.dart}
    └── features/
        ├── camera/screens/camera_screen.dart
        ├── dashboard/{dashboard_view_model.dart, screens/dashboard_screen.dart}
        ├── data_management/{data_management_view_model.dart, screens/data_management_screen.dart}
        ├── drive_backup/{drive_backup_view_model.dart, screens/{drive_backup_screen.dart, drive_backup_history_screen.dart}}
        ├── export/{transfer_view_model.dart, screens/export_screen.dart}
        ├── import/screens/import_screen.dart
        ├── sample/
        │   ├── {capture_view_model.dart, pairing_view_model.dart, sample_view_model.dart}
        │   ├── screens/{join_sample_screen.dart, new_sample_screen.dart, sample_detail_screen.dart, sample_list_screen.dart, show_sample_qr_screen.dart}
        │   └── widgets/photo_slot_card.dart
        ├── settings/{settings_view_model.dart, screens/settings_screen.dart}
        └── trash/screens/trash_screen.dart
```

### 1B. Companion Web Backend (`backend/`)

```text
backend/
├── package.json                  # ES module package (express ^5.1.0, adm-zip, archiver, cors, multer)
├── src/
│   ├── app.js                    # createApp({ dbPath, storageRoot }) -> Express app + SQLite context
│   ├── server.js                 # HTTP server on PORT (default 4000), TEAFIELD_STORAGE_DIR (default ./storage)
│   ├── config/constants.js       # Parity domain constants, disease classes, statuses, SL estate/region/district presets
│   ├── db/database.js            # Node built-in node:sqlite (DatabaseSync), WAL + foreign_keys = ON, schema + seed settings
│   ├── routes/api.js             # REST endpoints mounted at /api (multer memory uploads up to 250 MB)
│   ├── scripts/seed.js           # CLI helper to populate demo dataset
│   ├── services/
│   │   ├── sampleService.js      # CRUD, filtering, dashboard stats, QR payload, expert review
│   │   ├── photoService.js       # Photo save/lookup, primary retake rotation, file serving
│   │   ├── packageService.js     # Research ZIP inspect/export/import, SHA-256 verification, conflict tracking/resolution, CSV export
│   │   ├── trashService.js       # Two-stage sample/photo soft-delete, restore, permanent delete, guarded project reset
│   │   ├── settingsService.js    # Persistent project_settings JSON store
│   │   └── seedService.js        # Demo sample/photo generator
│   └── utils/{checksum.js, csvBuilder.js, idGenerator.js, imageDimensions.js, pathSafety.js}
└── test/
    ├── services.test.js          # 4 service-layer unit/integration tests
    └── api.test.js               # 4 HTTP API integration tests (pathSafety + ephemeral Express server)
```

### 1C. Companion Web Frontend (`frontend/`) & CI Workflows (`.github/workflows/`)

```text
frontend/
├── package.json                  # React ^19.1.0, react-router-dom ^7.5.0, lucide-react, qrcode.react, Vite ^6.2.0
├── index.html
├── vite.config.js                # Dev server on port 5173; proxies /api -> http://localhost:4000
└── src/
    ├── main.jsx
    ├── App.jsx                   # BrowserRouter + global meta/dashboard loader + 8 routes
    ├── api/client.js             # HTTP API client (/api/*) including multipart uploads and blob exports
    ├── components/{GeoMapPlot.jsx, Layout.jsx, PhotoSlotPanel.jsx, QrPairingModal.jsx, SampleCard.jsx, WebcamCaptureModal.jsx}
    ├── pages/{CapturePage.jsx, DashboardPage.jsx, PackagesPage.jsx, ReviewQueuePage.jsx, SampleDetailPage.jsx, SamplesPage.jsx, SettingsPage.jsx, TrashPage.jsx}
    ├── styles/{tokens.css, app.css}
    └── utils/formatters.js

.github/workflows/
├── build_android.yml             # ubuntu-latest release APK build (JDK 21, GCS Maven mirror init.d, universal or split APKs)
└── build_ios.yml                 # macos-latest unsigned IPA build (no codesign, Payload/Runner.app zip)
```

---

## 2. Navigation & API Surface

### 2A. Flutter Navigation Routes (`teafield_capture/lib/router.dart`)

| Route Path | Route Name | Screen Class | Parameters / Extra |
|---|---|---|---|
| `/` | `dashboard` | `DashboardScreen` | — |
| `/new-sample` | `new-sample` | `NewSampleScreen` | Query `sampleUuid` (optional) |
| `/camera/:sampleUuid/:leafSide` | `camera` | `CameraScreen` | Path `sampleUuid`, `leafSide` |
| `/join-sample` | `join-sample` | `JoinSampleScreen` | — |
| `/show-qr/:sampleUuid` | `show-qr` | `ShowSampleQrScreen` | Path `sampleUuid` |
| `/samples` | `samples` | `SampleListScreen` | — |
| `/sample/:sampleUuid` | `sample-detail` | `SampleDetailScreen` | Path `sampleUuid` |
| `/export` | `export` | `ExportScreen` | `extra` (`List<String>?` UUIDs) |
| `/import` | `import` | `ImportScreen` | — |
| `/drive-backup` | `drive-backup` | `DriveBackupScreen` | `extra` (`List<String>?` UUIDs) |
| `/drive-backup/history` | `drive-backup-history` | `DriveBackupHistoryScreen` | — |
| `/trash` | `trash` | `TrashScreen` | — |
| `/data-management` | `data-management` | `DataManagementScreen` | — |
| `/settings` | `settings` | `SettingsScreen` | — |

### 2B. Web Frontend Routes (`frontend/src/App.jsx`)

| Route Path | Page Component | Responsibility |
|---|---|---|
| `/` | `DashboardPage` | Overview metrics, disease distribution, and quick navigation |
| `/samples` | `SamplesPage` | Searchable/filterable leaf catalog (`q`, status, estate, label, missing side) |
| `/samples/:uuid` | `SampleDetailPage` | Paired `upper`/`lower` photo audit, metadata editing, QR pairing view |
| `/capture` | `CapturePage` | Web capture via webcam (`WebcamCaptureModal`) or file upload (`PhotoSlotPanel`) |
| `/review` | `ReviewQueuePage` | Expert verification workflow (`expert_label`, `label_status`) & GPS coordinate plot (`GeoMapPlot`) |
| `/packages` | `PackagesPage` | Research ZIP inspection/merge (`import_conflicts` resolution) and ZIP/CSV export |
| `/trash` | `TrashPage` | Soft-deleted samples/photos restore, permanent purge, demo seed, full reset |
| `/settings` | `SettingsPage` | Web `project_settings` configuration (codes, estates, regions, districts, completion policy) |

### 2C. Web Backend REST Endpoints (`backend/src/routes/api.js`, base `/api`)

* **Health & Analytics:** `GET /health`, `GET /meta`, `GET /dashboard`
* **Samples & Review:** `GET /samples`, `POST /samples`, `GET /samples/:uuid`, `PATCH /samples/:uuid`, `POST /samples/:uuid/review`, `GET /samples/:uuid/qr`
* **Photos:** `POST /samples/:uuid/photos` (`multipart/form-data`, field `photo`), `GET /photos/:photoUuid/file`, `POST /photos/:photoUuid/set-primary`
* **Packages & Conflicts:** `POST /packages/inspect`, `POST /packages/import` (`multipart/form-data`, field `package`), `GET /imports`, `GET /conflicts`, `POST /conflicts/:id/resolve`
* **Exports:** `POST /export/zip` (returns ZIP + headers `X-TeaField-Sha256`, `X-TeaField-Samples`, `X-TeaField-Photos`), `POST /export/csv`
* **Trash & Data Management:** `GET /trash`, `POST /samples/:uuid/trash`, `POST /trash/samples/:uuid/restore`, `DELETE /trash/samples/:uuid`, `POST /photos/:photoUuid/trash`, `POST /trash/photos/:photoUuid/restore`, `DELETE /trash/photos/:photoUuid`, `POST /data-management/seed`, `POST /data-management/reset`
* **Settings:** `GET /settings`, `PUT /settings`

---

## 3. Flutter State Management (Riverpod)

| Provider | ViewModel / State | File |
|---|---|---|
| `dashboardViewModelProvider` | `DashboardViewModel` / `DashboardState` | `features/dashboard/dashboard_view_model.dart` |
| `captureViewModelProvider` (`.autoDispose`) | `CaptureViewModel` / `CaptureState` | `features/sample/capture_view_model.dart` |
| `joinSampleViewModelProvider` | `JoinSampleViewModel` / `JoinSampleState` | `features/sample/pairing_view_model.dart` |
| `sampleListViewModelProvider` | `SampleListViewModel` / `SampleListState` | `features/sample/sample_view_model.dart` |
| `sampleDetailViewModelProvider` (`.autoDispose`) | `SampleDetailViewModel` / `SampleDetailState` | `features/sample/sample_view_model.dart` |
| `exportViewModelProvider` (`.autoDispose`) | `ExportViewModel` / `ExportState` | `features/export/transfer_view_model.dart` |
| `importViewModelProvider` | `ImportViewModel` / `ImportState` | `features/export/transfer_view_model.dart` |
| `driveBackupViewModelProvider` (`.autoDispose`) | `DriveBackupViewModel` / `DriveBackupState` | `features/drive_backup/drive_backup_view_model.dart` |
| `dataManagementViewModelProvider` (`.autoDispose`) | `DataManagementViewModel` / `DataManagementState` | `features/data_management/data_management_view_model.dart` |
| `settingsViewModelProvider` | `SettingsViewModel` / `SettingsState` | `features/settings/settings_view_model.dart` |

---

## 4. SQLite Schemas

Both mobile (`teafield_capture.db`) and backend web (`teafield_web.db`, managed by `node:sqlite` `DatabaseSync` with `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`) share identical core research tables:

### Shared Core Tables (`database_migrations.dart` & `backend/src/db/database.js`)

1. **`leaf_samples`** (PK: `sample_uuid`)
   * Identity & provenance: `sample_code`, `project_code`, `created_at_utc`, `updated_at_utc`, `created_by_device_id`, `master_device_id`
   * Field metadata: `estate_name`, `region`, `district`, `bush_plot_code`, `collector_code`
   * Labels: `field_label` (default `'not_sure'`), `expert_label`, `label_status` (`'pending'`, `'confirmed'`, `'rejected_or_relabelled'`), `expert_reviewer_code`, `expert_reviewed_at_utc`, `severity`, `symptom_notes`, `other_notes`
   * Sample GPS: `sample_latitude`, `sample_longitude`, `sample_gps_accuracy_m`, `sample_gps_captured_at_utc`, `sample_gps_status` (default `'not_requested'`)
   * Workflow & Trash: `sample_status` (`'incomplete'`, `'ready_for_review'`, `'verified'`, `'needs_recheck'`), `deleted_at_utc`, `is_imported` (0/1), `source_sample_uuid`
2. **`leaf_photos`** (PK: `photo_uuid`, FK: `sample_uuid` → `leaf_samples` `ON DELETE CASCADE`)
   * Media & integrity: `leaf_side` (`CHECK (leaf_side IN ('upper', 'lower'))`), `file_path`, `original_file_name`, `sha256`, `width_px`, `height_px`, `file_size_bytes`, `captured_at_utc`
   * Per-photo device provenance: `device_id`, `device_platform`, `device_manufacturer`, `device_model`, `os_version`, `app_version`
   * Per-photo GPS: `latitude`, `longitude`, `gps_accuracy_m`, `gps_captured_at_utc`, `gps_status`
   * Audit & Trash: `is_primary` (default `1`), `photo_review_status` (default `'accepted'`), `deleted_at_utc`, `created_at_utc`
3. **`import_history`** (PK: `import_id`) — Tracks merged ZIP packages (`source_device_id`, `imported_at_utc`, `package_name`, `package_checksum`, `result_summary`).

Shared indexes (5): `idx_samples_date`, `idx_samples_estate`, `idx_samples_label`, `idx_photos_sample_side`, `idx_photos_hash`.

### Mobile-Only Tables (`teafield_capture.db`, 3 additional tables + 2 indexes; Test hook: `AppDatabase.instance.setTestDatabase(db)`)

4. **`drive_backup_batches`** (PK: `backup_id`) — Manual Drive ZIP uploads.
5. **`drive_backup_items`** (PK: `(backup_id, sample_uuid)`, FK → `drive_backup_batches` `ON DELETE CASCADE`) — Per-sample `sample_content_sha256`.
6. **`pending_cloud_deletions`** (PK: `drive_file_id`) — Offline retry queue for Drive deletions.
* Extra indexes (2): `idx_pending_cloud_deletions_status`, `idx_drive_backup_status`.

### Web-Only Tables (`teafield_web.db`, 2 additional tables)

4. **`import_conflicts`** (PK: `conflict_id`, FK: `sample_uuid` → `leaf_samples` `ON DELETE CASCADE`) — Persists unresolved metadata/label merge conflicts (`conflicting_fields_json`, `local_snapshot_json`, `incoming_snapshot_json`, `status`, `resolution_note`, timestamps).
5. **`project_settings`** (PK: `key`) — Persistent JSON configuration (`project_code`, `collector_code`, `reviewer_code`, `allow_single_side_complete`, `web_device_id`, `estates`, `regions`, `districts`).

---

## 5. File Storage & Exchange Package Formats

### Local Storage Roots
* **Mobile (`FileStorageService`):** `<app_documents>/teafield/{photos/<sample_uuid>/<photo_uuid>_<upper|lower>.jpg, exports/, imports/}`
* **Web Backend (`TEAFIELD_STORAGE_DIR`, default `backend/storage/`):** `storage/{teafield_web.db, photos/, exports/, imports/}`

### Research ZIP Archive (`PackageTransferService` & `backend/src/services/packageService.js`)
```text
teafield_export_<SHORT_DEVICE>_<yyyyMMdd_HHmmss>.zip
├── manifest.json       # schema_version, project_code, export_device_id, export_time_utc, counts, app_version
├── samples.json        # List of LeafSample records
├── photos.json         # List of LeafPhoto records + zip_path
├── samples.csv         # Strictly one row per physical leaf sample (21 columns)
├── photos.csv          # Image-level audit trail (21 columns)
├── checksums.sha256    # "<sha256>  <rel_path>" for every photo and metadata file
└── photos/<sample_uuid>/<photo_uuid>_<side>.<ext>
```

### Compact QR Pairing Payload (`QrPairingService` & `sampleService.buildQrPayload`)
```json
{
  "app": "teafield",
  "version": 1,
  "project_code": "SL_TEA_RESEARCH",
  "sample_uuid": "<uuid-v4>",
  "sample_code": "TEA-YYYYMMDD-XXXX-NNNNN"
}
```

### Google Drive Hierarchy (Mobile `GoogleDriveBackupService`)
```text
My Drive/TeaField Capture/<PROJECT_CODE>/
├── README_backup_contents.txt
└── backups/teafield_<all|selected|changed>_<yyyy-MM-dd_HHmmss>.zip
```
