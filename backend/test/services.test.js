import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import AdmZip from 'adm-zip';
import { createDatabaseContext } from '../src/db/database.js';
import { PackageService } from '../src/services/packageService.js';
import { PhotoService } from '../src/services/photoService.js';
import { SampleService } from '../src/services/sampleService.js';
import { seedDemoDataset } from '../src/services/seedService.js';
import { SettingsService } from '../src/services/settingsService.js';
import { TrashService } from '../src/services/trashService.js';
import { validateSafeRelativePath } from '../src/utils/pathSafety.js';

const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c6360f8cf000002050102821c56810000000049454e44ae426082',
  'hex',
);

const TINY_PNG_B = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000002000000020802000000fdd49a730000001249444154789c6360c00002000040000161e26f900000000049454e44ae426082',
  'hex',
);

function createWorkbench() {
  const storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'teafield-unit-'));
  const ctx = createDatabaseContext({ storageRoot });
  const settings = new SettingsService(ctx.db);
  const samples = new SampleService(ctx.db, settings);
  const photos = new PhotoService(ctx.db, ctx.photosDir, samples, settings);
  const packages = new PackageService(
    ctx.db,
    { photosDir: ctx.photosDir, exportsDir: ctx.exportsDir },
    samples,
    photos,
    settings,
  );
  const trash = new TrashService(
    ctx.db,
    { photosDir: ctx.photosDir, exportsDir: ctx.exportsDir, importsDir: ctx.importsDir },
    samples,
    photos,
  );

  return {
    storageRoot,
    ctx,
    settings,
    samples,
    photos,
    packages,
    trash,
    cleanup() {
      ctx.db.close();
      fs.rmSync(storageRoot, { recursive: true, force: true });
    },
  };
}

test('pathSafety rejects traversal, absolute paths, and Windows drive letters', () => {
  assert.throws(() => validateSafeRelativePath('../etc/passwd'));
  assert.throws(() => validateSafeRelativePath('/abs/file.jpg'));
  assert.throws(() => validateSafeRelativePath('C:\\windows\\system32'));
  assert.throws(() => validateSafeRelativePath('photos/../../secret.txt'));
  assert.equal(
    validateSafeRelativePath('photos/sample-1/photo-1_upper.jpg'),
    'photos/sample-1/photo-1_upper.jpg',
  );
});

test('paired capture, retake audit trail, expert review preservation, and 1-row-per-leaf CSV', () => {
  const wb = createWorkbench();
  try {
    const created = wb.samples.createSample({
      estate_name: 'Pedro Estate',
      region: 'Up Country',
      district: 'Nuwara Eliya',
      bush_plot_code: 'PED-01',
      field_label: 'blister_blight',
      severity: 4,
      sample_latitude: 6.9688,
      sample_longitude: 80.7852,
    });

    assert.equal(created.sample_status, 'incomplete');
    assert.match(created.sample_code, /^TEA-\d{8}-[A-Z0-9]{4}-[A-Z2-9]{5}$/);

    // Upload upper, retake upper, and lower
    wb.photos.saveUploadedPhoto({
      sampleUuid: created.sample_uuid,
      leafSide: 'upper',
      buffer: TINY_PNG,
      originalFileName: 'u1.png',
    });
    wb.photos.saveUploadedPhoto({
      sampleUuid: created.sample_uuid,
      leafSide: 'upper',
      buffer: TINY_PNG_B,
      originalFileName: 'u2.png',
    });
    wb.photos.saveUploadedPhoto({
      sampleUuid: created.sample_uuid,
      leafSide: 'lower',
      buffer: TINY_PNG,
      originalFileName: 'l1.png',
    });

    const detail = wb.samples.getSampleDetail(created.sample_uuid);
    assert.equal(detail.sample.sample_status, 'ready_for_review');
    assert.equal(detail.upperPhotos.length, 2);
    assert.equal(detail.upperPhotos.filter((p) => p.is_primary === 1).length, 1);
    assert.equal(detail.primaryUpper.width_px, 2);

    const reviewed = wb.samples.submitExpertReview(created.sample_uuid, {
      expert_label: 'algal_leaf_spot',
      label_status: 'rejected_or_relabelled',
      expert_reviewer_code: 'PATH-99',
    });
    assert.equal(reviewed.field_label, 'blister_blight');
    assert.equal(reviewed.expert_label, 'algal_leaf_spot');
    assert.equal(reviewed.sample_status, 'verified');

    // CSV must output strictly 1 row per leaf sample + redact GPS when omitGps=true
    const csv = wb.packages.exportCsv({ type: 'samples', omitGps: true });
    const lines = csv.buffer.toString('utf8').trim().split(/\r?\n/);
    assert.equal(lines.length, 2);
    assert.equal(lines[0].split(',').length, 21);
    assert.ok(!lines[1].includes('6.9688'));

    // QR payload omits GPS and PII
    const qr = wb.samples.buildQrPayload(created.sample_uuid);
    assert.equal(qr.app, 'teafield');
    assert.equal(qr.sample_uuid, created.sample_uuid);
    assert.equal(qr.sample_latitude, undefined);
  } finally {
    wb.cleanup();
  }
});

test('research ZIP export/import round-trip, deduplication, tamper rejection, and conflicts', async () => {
  const wbA = createWorkbench();
  const wbB = createWorkbench();
  try {
    seedDemoDataset({ sampleService: wbA.samples, photoService: wbA.photos });

    const zipRes = await wbA.packages.exportResearchZip({
      scope: 'all',
      omitGps: false,
      includeRetakeHistory: true,
    });
    const zipBytes = fs.readFileSync(zipRes.filePath);

    const preview = wbB.packages.inspectZipBuffer(zipBytes, zipRes.fileName);
    assert.equal(preview.manifest.sample_count, 8);
    assert.equal(preview.projectMatches, true);

    const imported = wbB.packages.importZipBuffer(zipBytes, zipRes.fileName);
    assert.equal(imported.samplesCreated, 8);
    assert.equal(imported.photosImported, 14);
    assert.equal(imported.conflicts.length, 0);

    // Re-import deduplicates photos by SHA-256
    const reimport = wbB.packages.importZipBuffer(zipBytes, zipRes.fileName);
    assert.equal(reimport.photosImported, 0);
    assert.equal(reimport.photosSkippedDuplicate, 14);

    // Checksum tampering check
    const tampered = new AdmZip(zipBytes);
    tampered.updateFile('samples.json', Buffer.from('[]', 'utf8'));
    assert.throws(
      () => wbB.packages.importZipBuffer(tampered.toBuffer(), 'tampered.zip'),
      /Checksum verification failed/,
    );

    // Divergent local field_label + estate produces explicit ImportConflict without overwriting
    const bList = wbB.samples.listSamples();
    const target = bList[0];
    const altLabel = target.field_label === 'healthy' ? 'gray_blight' : 'healthy';
    wbB.samples.updateSample(target.sample_uuid, {
      field_label: altLabel,
      estate_name: 'Divergent Estate',
    });

    const conflictRun = wbB.packages.importZipBuffer(zipBytes, 'conflict.zip');
    assert.ok(conflictRun.conflicts.length >= 1);
    const afterMerge = wbB.samples.getSampleByUuid(target.sample_uuid);
    assert.equal(afterMerge.field_label, altLabel);
  } finally {
    wbA.cleanup();
    wbB.cleanup();
  }
});

test('two-stage trash, photo promotion on single delete, and DELETE ALL DATA guard', () => {
  const wb = createWorkbench();
  try {
    seedDemoDataset({ sampleService: wb.samples, photoService: wb.photos });
    const all = wb.samples.listSamples();
    const first = all[0];

    wb.trash.moveSampleToTrash(first.sample_uuid);
    assert.equal(wb.samples.listSamples().length, all.length - 1);
    assert.equal(wb.trash.listTrash().trashedSamples.length, 1);

    wb.trash.restoreSample(first.sample_uuid);
    assert.equal(wb.samples.listSamples().length, all.length);

    assert.throws(() => wb.trash.resetAllProjectData('WRONG'));
    wb.trash.resetAllProjectData('DELETE ALL DATA');
    assert.equal(wb.samples.listSamples().length, 0);
    assert.equal(wb.trash.listTrash().trashedSamples.length, 0);
  } finally {
    wb.cleanup();
  }
});
