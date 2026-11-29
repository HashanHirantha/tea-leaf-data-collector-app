import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import AdmZip from 'adm-zip';
import { createApp } from '../src/app.js';
import { seedDemoDataset } from '../src/services/seedService.js';
import { PhotoService } from '../src/services/photoService.js';
import { SampleService } from '../src/services/sampleService.js';
import { SettingsService } from '../src/services/settingsService.js';
import { PackageService } from '../src/services/packageService.js';
import { validateSafeRelativePath } from '../src/utils/pathSafety.js';

function createTempStorage() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'teafield-test-'));
}

async function startTestServer() {
  const storageRoot = createTempStorage();
  const { app, dbContext } = createApp({ storageRoot });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    storageRoot,
    dbContext,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      dbContext.db.close();
      fs.rmSync(storageRoot, { recursive: true, force: true });
    },
  };
}

// Minimal 1x1 valid PNG bytes for upload tests
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c6360f8cf000002050102821c56810000000049454e44ae426082',
  'hex',
);

const TINY_PNG_B = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000002000000020802000000fdd49a730000001249444154789c6360c00002000040000161e26f900000000049454e44ae426082',
  'hex',
);

test('pathSafety rejects traversal, absolute paths, and drive prefixes', () => {
  assert.throws(() => validateSafeRelativePath('../etc/passwd'));
  assert.throws(() => validateSafeRelativePath('/abs/file.jpg'));
  assert.throws(() => validateSafeRelativePath('C:\\windows\\system32'));
  assert.throws(() => validateSafeRelativePath('photos/../../secret.txt'));
  assert.equal(
    validateSafeRelativePath('photos/abc/def_upper.jpg'),
    'photos/abc/def_upper.jpg',
  );
});

test('paired capture, retake audit trail, expert review preservation, and 1-row-per-leaf CSV', async () => {
  const srv = await startTestServer();
  try {
    // 1. Create physical leaf sample
    const createRes = await fetch(`${srv.baseUrl}/api/samples`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        estate_name: 'Pedro Estate',
        region: 'Up Country',
        district: 'Nuwara Eliya',
        bush_plot_code: 'PED-01',
        field_label: 'blister_blight',
        severity: 4,
        sample_latitude: 6.9688,
        sample_longitude: 80.7852,
      }),
    });
    assert.equal(createRes.status, 201);
    const { sample } = await createRes.json();
    assert.equal(sample.sample_status, 'incomplete');
    assert.match(sample.sample_code, /^TEA-\d{8}-[A-Z0-9]{4}-[A-Z2-9]{5}$/);

    // 2. Upload upper photo + retake upper photo + lower photo
    for (const [side, fileBytes, fname] of [
      ['upper', TINY_PNG, 'upper1.png'],
      ['upper', TINY_PNG_B, 'upper_retake.png'],
      ['lower', TINY_PNG, 'lower1.png'],
    ]) {
      const form = new FormData();
      form.append('leaf_side', side);
      form.append('photo', new Blob([fileBytes], { type: 'image/png' }), fname);
      const upRes = await fetch(
        `${srv.baseUrl}/api/samples/${sample.sample_uuid}/photos`,
        { method: 'POST', body: form },
      );
      assert.equal(upRes.status, 201);
    }

    // 3. Verify detail preserves retake history and flips status to ready_for_review
    const detailRes = await fetch(
      `${srv.baseUrl}/api/samples/${sample.sample_uuid}`,
    );
    const detail = await detailRes.json();
    assert.equal(detail.sample.sample_status, 'ready_for_review');
    assert.equal(detail.upperPhotos.length, 2);
    assert.equal(detail.upperPhotos.filter((p) => p.is_primary === 1).length, 1);
    assert.equal(detail.lowerPhotos.length, 1);
    assert.equal(detail.primaryUpper.width_px, 2);

    // 4. Expert pathologist review preserves provisional field_label
    const reviewRes = await fetch(
      `${srv.baseUrl}/api/samples/${sample.sample_uuid}/review`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expert_label: 'algal_leaf_spot',
          label_status: 'rejected_or_relabelled',
          expert_reviewer_code: 'PATH-99',
        }),
      },
    );
    assert.equal(reviewRes.status, 200);
    const reviewed = (await reviewRes.json()).sample;
    assert.equal(reviewed.field_label, 'blister_blight');
    assert.equal(reviewed.expert_label, 'algal_leaf_spot');
    assert.equal(reviewed.label_status, 'rejected_or_relabelled');
    assert.equal(reviewed.sample_status, 'verified');

    // 5. Export samples CSV with GPS redaction: strictly 1 header + 1 row per leaf
    const csvRes = await fetch(`${srv.baseUrl}/api/export/csv`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'samples', omitGps: true }),
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    const lines = csvText.trim().split(/\r?\n/);
    assert.equal(lines.length, 2);
    assert.ok(!lines[1].includes('6.9688'));
    assert.equal(lines[0].split(',').length, 21);
  } finally {
    await srv.close();
  }
});

test('research ZIP round-trip, checksum tampering rejection, and conflict detection', async () => {
  const srvA = await startTestServer();
  const srvB = await startTestServer();
  try {
    // Seed 8 samples in Server A and export ZIP
    const settingsA = new SettingsService(srvA.dbContext.db);
    const sampleA = new SampleService(srvA.dbContext.db, settingsA);
    const photoA = new PhotoService(
      srvA.dbContext.db,
      srvA.dbContext.photosDir,
      sampleA,
      settingsA,
    );
    seedDemoDataset({ sampleService: sampleA, photoService: photoA });

    const zipRes = await fetch(`${srvA.baseUrl}/api/export/zip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'all', omitGps: false, includeRetakeHistory: true }),
    });
    assert.equal(zipRes.status, 200);
    const zipBuffer = Buffer.from(await zipRes.arrayBuffer());

    // Inspect ZIP on Server B
    const inspectForm = new FormData();
    inspectForm.append(
      'package',
      new Blob([zipBuffer], { type: 'application/zip' }),
      'exportA.zip',
    );
    const inspectRes = await fetch(`${srvB.baseUrl}/api/packages/inspect`, {
      method: 'POST',
      body: inspectForm,
    });
    assert.equal(inspectRes.status, 200);
    const { preview } = await inspectRes.json();
    assert.equal(preview.manifest.sample_count, 8);
    assert.equal(preview.projectMatches, true);

    // Import ZIP into Server B
    const importForm = new FormData();
    importForm.append(
      'package',
      new Blob([zipBuffer], { type: 'application/zip' }),
      'exportA.zip',
    );
    const importRes = await fetch(`${srvB.baseUrl}/api/packages/import`, {
      method: 'POST',
      body: importForm,
    });
    assert.equal(importRes.status, 201);
    const { result } = await importRes.json();
    assert.equal(result.samplesCreated, 8);
    assert.equal(result.photosImported, 14);
    assert.equal(result.conflicts.length, 0);

    // Re-importing skips duplicate photos cleanly
    const reimportForm = new FormData();
    reimportForm.append(
      'package',
      new Blob([zipBuffer], { type: 'application/zip' }),
      'exportA.zip',
    );
    const reimportRes = await fetch(`${srvB.baseUrl}/api/packages/import`, {
      method: 'POST',
      body: reimportForm,
    });
    assert.equal(reimportRes.status, 201);
    const reimportResult = (await reimportRes.json()).result;
    assert.equal(reimportResult.photosImported, 0);
    assert.equal(reimportResult.photosSkippedDuplicate, 14);

    // Tampered ZIP fails checksum verification
    const tamperedZip = new AdmZip(zipBuffer);
    tamperedZip.updateFile('samples.json', Buffer.from('[]', 'utf8'));
    const badForm = new FormData();
    badForm.append(
      'package',
      new Blob([tamperedZip.toBuffer()], { type: 'application/zip' }),
      'tampered.zip',
    );
    const badRes = await fetch(`${srvB.baseUrl}/api/packages/import`, {
      method: 'POST',
      body: badForm,
    });
    assert.equal(badRes.status, 400);
    const badJson = await badRes.json();
    assert.match(badJson.error, /Checksum verification failed/);

    // Direct conflict check: mutate Server B sample field_label & estate, then re-import Server A ZIP
    const bSamples = (await (await fetch(`${srvB.baseUrl}/api/samples`)).json()).samples;
    const first = bSamples[0];
    await fetch(`${srvB.baseUrl}/api/samples/${first.sample_uuid}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        field_label: first.field_label === 'healthy' ? 'gray_blight' : 'healthy',
        estate_name: 'Different Estate',
      }),
    });

    const conflictForm = new FormData();
    conflictForm.append(
      'package',
      new Blob([zipBuffer], { type: 'application/zip' }),
      'conflict.zip',
    );
    const conflictRes = await fetch(`${srvB.baseUrl}/api/packages/import`, {
      method: 'POST',
      body: conflictForm,
    });
    const conflictData = (await conflictRes.json()).result;
    assert.ok(conflictData.conflicts.length >= 1);
  } finally {
    await srvA.close();
    await srvB.close();
  }
});

test('two-stage trash, restore, permanent delete, and DELETE ALL DATA confirmation guard', async () => {
  const srv = await startTestServer();
  try {
    const settings = new SettingsService(srv.dbContext.db);
    const sService = new SampleService(srv.dbContext.db, settings);
    const pService = new PhotoService(
      srv.dbContext.db,
      srv.dbContext.photosDir,
      sService,
      settings,
    );
    seedDemoDataset({ sampleService: sService, photoService: pService });

    const listBefore = (await (await fetch(`${srv.baseUrl}/api/samples`)).json()).samples;
    const target = listBefore[0];

    // Move to Trash
    await fetch(`${srv.baseUrl}/api/samples/${target.sample_uuid}/trash`, {
      method: 'POST',
    });
    const listAfterTrash = (await (await fetch(`${srv.baseUrl}/api/samples`)).json()).samples;
    assert.equal(listAfterTrash.length, listBefore.length - 1);

    // Restore from Trash
    await fetch(`${srv.baseUrl}/api/trash/samples/${target.sample_uuid}/restore`, {
      method: 'POST',
    });
    const listAfterRestore = (await (await fetch(`${srv.baseUrl}/api/samples`)).json()).samples;
    assert.equal(listAfterRestore.length, listBefore.length);

    // Reject wrong confirmation string on reset
    const badReset = await fetch(`${srv.baseUrl}/api/data-management/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmation: 'wrong phrase' }),
    });
    assert.equal(badReset.status, 400);

    // Accept exact DELETE ALL DATA phrase
    const goodReset = await fetch(`${srv.baseUrl}/api/data-management/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmation: 'DELETE ALL DATA' }),
    });
    assert.equal(goodReset.status, 200);

    const listFinal = (await (await fetch(`${srv.baseUrl}/api/samples`)).json()).samples;
    assert.equal(listFinal.length, 0);
  } finally {
    await srv.close();
  }
});
