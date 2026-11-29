/**
 * HTTP API client for TeaField Capture Backend (`/api`).
 * Supports JSON requests, multipart form uploads, and binary file downloads.
 */

const BASE = '/api';

async function parseJsonResponse(res) {
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(text);
    }
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  photoFileUrl(photoUuid) {
    return `${BASE}/photos/${encodeURIComponent(photoUuid)}/file`;
  },

  async getHealth() {
    return parseJsonResponse(await fetch(`${BASE}/health`));
  },

  async getMeta() {
    return parseJsonResponse(await fetch(`${BASE}/meta`));
  },

  async getDashboard() {
    return parseJsonResponse(await fetch(`${BASE}/dashboard`));
  },

  async listSamples(filters = {}) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) {
      if (v !== undefined && v !== null && v !== '' && v !== 'all') {
        params.set(k, String(v));
      }
    }
    const qs = params.toString();
    return parseJsonResponse(await fetch(`${BASE}/samples${qs ? `?${qs}` : ''}`));
  },

  async createSample(payload) {
    return parseJsonResponse(
      await fetch(`${BASE}/samples`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    );
  },

  async getSampleDetail(uuid) {
    return parseJsonResponse(
      await fetch(`${BASE}/samples/${encodeURIComponent(uuid)}`),
    );
  },

  async updateSample(uuid, patch) {
    return parseJsonResponse(
      await fetch(`${BASE}/samples/${encodeURIComponent(uuid)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }),
    );
  },

  async submitExpertReview(uuid, review) {
    return parseJsonResponse(
      await fetch(`${BASE}/samples/${encodeURIComponent(uuid)}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(review),
      }),
    );
  },

  async getSampleQr(uuid) {
    return parseJsonResponse(
      await fetch(`${BASE}/samples/${encodeURIComponent(uuid)}/qr`),
    );
  },

  async uploadSamplePhoto(uuid, { leafSide, file, metadata = {} }) {
    const form = new FormData();
    form.append('leaf_side', leafSide);
    form.append('photo', file);
    for (const [k, v] of Object.entries(metadata)) {
      if (v !== undefined && v !== null && v !== '') {
        form.append(k, String(v));
      }
    }
    return parseJsonResponse(
      await fetch(`${BASE}/samples/${encodeURIComponent(uuid)}/photos`, {
        method: 'POST',
        body: form,
      }),
    );
  },

  async setPrimaryPhoto(photoUuid) {
    return parseJsonResponse(
      await fetch(`${BASE}/photos/${encodeURIComponent(photoUuid)}/set-primary`, {
        method: 'POST',
      }),
    );
  },

  async movePhotoToTrash(photoUuid) {
    return parseJsonResponse(
      await fetch(`${BASE}/photos/${encodeURIComponent(photoUuid)}/trash`, {
        method: 'POST',
      }),
    );
  },

  async inspectZipPackage(file) {
    const form = new FormData();
    form.append('package', file);
    return parseJsonResponse(
      await fetch(`${BASE}/packages/inspect`, {
        method: 'POST',
        body: form,
      }),
    );
  },

  async importZipPackage(file) {
    const form = new FormData();
    form.append('package', file);
    return parseJsonResponse(
      await fetch(`${BASE}/packages/import`, {
        method: 'POST',
        body: form,
      }),
    );
  },

  async listImports() {
    return parseJsonResponse(await fetch(`${BASE}/imports`));
  },

  async listConflicts() {
    return parseJsonResponse(await fetch(`${BASE}/conflicts`));
  },

  async resolveConflict(conflictId, body) {
    return parseJsonResponse(
      await fetch(`${BASE}/conflicts/${encodeURIComponent(conflictId)}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
  },

  async downloadExportZip(options) {
    const res = await fetch(`${BASE}/export/zip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options),
    });
    if (!res.ok) {
      await parseJsonResponse(res);
    }
    return extractFileDownload(res, 'teafield_export.zip');
  },

  async downloadExportCsv(options) {
    const res = await fetch(`${BASE}/export/csv`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options),
    });
    if (!res.ok) {
      await parseJsonResponse(res);
    }
    return extractFileDownload(res, 'teafield_export.csv');
  },

  async listTrash() {
    return parseJsonResponse(await fetch(`${BASE}/trash`));
  },

  async moveSampleToTrash(uuid) {
    return parseJsonResponse(
      await fetch(`${BASE}/samples/${encodeURIComponent(uuid)}/trash`, {
        method: 'POST',
      }),
    );
  },

  async restoreSample(uuid) {
    return parseJsonResponse(
      await fetch(`${BASE}/trash/samples/${encodeURIComponent(uuid)}/restore`, {
        method: 'POST',
      }),
    );
  },

  async permanentlyDeleteSample(uuid) {
    return parseJsonResponse(
      await fetch(`${BASE}/trash/samples/${encodeURIComponent(uuid)}`, {
        method: 'DELETE',
      }),
    );
  },

  async restorePhoto(photoUuid) {
    return parseJsonResponse(
      await fetch(
        `${BASE}/trash/photos/${encodeURIComponent(photoUuid)}/restore`,
        { method: 'POST' },
      ),
    );
  },

  async permanentlyDeletePhoto(photoUuid) {
    return parseJsonResponse(
      await fetch(`${BASE}/trash/photos/${encodeURIComponent(photoUuid)}`, {
        method: 'DELETE',
      }),
    );
  },

  async getSettings() {
    return parseJsonResponse(await fetch(`${BASE}/settings`));
  },

  async updateSettings(patch) {
    return parseJsonResponse(
      await fetch(`${BASE}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }),
    );
  },

  async seedDemoData() {
    return parseJsonResponse(
      await fetch(`${BASE}/data-management/seed`, { method: 'POST' }),
    );
  },

  async resetAllData(confirmation) {
    return parseJsonResponse(
      await fetch(`${BASE}/data-management/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmation }),
      }),
    );
  },
};

async function extractFileDownload(res, fallbackName) {
  const disp = res.headers.get('Content-Disposition') || '';
  const match = disp.match(/filename="?([^"]+)"?/i);
  const fileName = match ? match[1] : fallbackName;
  const sha256 = res.headers.get('X-TeaField-Sha256') || '';
  const blob = await res.blob();

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);

  return { fileName, sha256, sizeBytes: blob.size };
}
