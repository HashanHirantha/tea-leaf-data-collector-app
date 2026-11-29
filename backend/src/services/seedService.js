import zlib from 'node:zlib';

/**
 * Pure-JS CRC-32 + zlib PNG generator for synthetic Sri Lankan tea leaf specimens.
 * Generates valid RGB PNG images (with leaf silhouette, midrib/veins, upper/lower tones,
 * and disease lesion overlays) so demo/seed data works seamlessly in browsers & ZIP exports.
 */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function renderTeaLeafPng({ side = 'upper', disease = 'healthy', seed = 1, width = 320, height = 240 }) {
  const raw = Buffer.alloc((width * 3 + 1) * height);

  // Leaf base colors (upper adaxial is deeper glossy emerald; lower abaxial is matte pale sage)
  const bg = side === 'upper' ? [238, 243, 236] : [233, 238, 234];
  const baseLeaf = side === 'upper' ? [42, 118, 56] : [86, 148, 88];
  const veinColor = side === 'upper' ? [118, 178, 94] : [160, 198, 142];

  // Deterministic spots based on disease class
  const spots = [];
  const spotCount =
    disease === 'healthy'
      ? 0
      : disease === 'blister_blight'
        ? 6
        : disease === 'algal_leaf_spot'
          ? 9
          : disease === 'gray_blight'
            ? 4
            : 5;

  for (let i = 0; i < spotCount; i++) {
    const t = ((seed * 37 + i * 73) % 100) / 100;
    const u = ((seed * 53 + i * 29) % 100) / 100;
    const sx = width * (0.28 + t * 0.44);
    const sy = height * (0.3 + u * 0.4);
    const radius =
      disease === 'gray_blight'
        ? 14 + (i % 3) * 5
        : disease === 'blister_blight'
          ? 9 + (i % 3) * 4
          : 5 + (i % 4) * 2;
    spots.push({ sx, sy, radius });
  }

  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 3 + 1);
    raw[rowStart] = 0; // filter none

    const ny = (y - height / 2) / (height * 0.34);
    for (let x = 0; x < width; x++) {
      const nx = (x - width / 2) / (width * 0.38);
      const px = rowStart + 1 + x * 3;

      // Tapered elliptic tea leaf silhouette with serrated hint
      const leafWidthAtX =
        Math.abs(nx) <= 1.0
          ? 0.92 * Math.sqrt(Math.max(0, 1 - nx * nx)) * (1 - 0.16 * nx)
          : 0;
      const inLeaf =
        Math.abs(nx) <= 0.96 &&
        Math.abs(ny) <=
          leafWidthAtX + 0.025 * Math.sin(nx * 28);

      let r = bg[0];
      let g = bg[1];
      let b = bg[2];

      if (inLeaf) {
        // Subtle shade gradient
        const grad = Math.round(ny * -10 + nx * 8);
        r = Math.max(0, Math.min(255, baseLeaf[0] + grad));
        g = Math.max(0, Math.min(255, baseLeaf[1] + grad));
        b = Math.max(0, Math.min(255, baseLeaf[2] + grad));

        // Central midrib & angled lateral veins
        const distMidrib = Math.abs(ny);
        const lateralPhase = Math.abs(
          ((nx + 1.0) * 6 - Math.abs(ny) * 3.8) % 1 - 0.5,
        );
        if (distMidrib < 0.032 || (lateralPhase < 0.035 && Math.abs(ny) > 0.05)) {
          r = veinColor[0];
          g = veinColor[1];
          b = veinColor[2];
        }

        // Disease lesion overlays
        for (const s of spots) {
          const dist = Math.hypot(x - s.sx, y - s.sy);
          if (dist < s.radius) {
            if (disease === 'blister_blight') {
              // White-pale velvety underside blister or translucent top ring
              if (side === 'lower') {
                r = 235;
                g = 238;
                b = 224;
              } else {
                r = dist < s.radius * 0.65 ? 186 : 132;
                g = dist < s.radius * 0.65 ? 196 : 160;
                b = dist < s.radius * 0.65 ? 92 : 52;
              }
            } else if (disease === 'algal_leaf_spot') {
              // Rust-orange powdery disc
              r = 194;
              g = 96;
              b = 34;
            } else if (disease === 'gray_blight') {
              // Concentric gray-brown necrotic patch
              r = dist < s.radius * 0.7 ? 138 : 96;
              g = dist < s.radius * 0.7 ? 128 : 74;
              b = dist < s.radius * 0.7 ? 120 : 62;
            } else {
              // Mixed / other dark necrotic spots
              r = 124;
              g = 86;
              b = 48;
            }
          }
        }
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const DEMO_SAMPLES = [
  {
    estate_name: 'Pedro Estate',
    region: 'Up Country',
    district: 'Nuwara Eliya',
    bush_plot_code: 'PED-BLK-A04',
    collector_code: 'COL-TRI-01',
    field_label: 'blister_blight',
    expert_label: 'blister_blight',
    label_status: 'confirmed',
    expert_reviewer_code: 'PATH-01',
    severity: 4,
    symptom_notes: 'Translucent pale yellow circular lesions on young flush; white spores visible on abaxial side.',
    lat: 6.9688,
    lon: 80.7852,
    sample_status: 'verified',
    sides: ['upper', 'lower'],
    deviceModel: 'Pixel 7 Pro',
    platform: 'android',
  },
  {
    estate_name: 'Talawakelle TRI',
    region: 'Up Country',
    district: 'Nuwara Eliya',
    bush_plot_code: 'TLK-PLOT-B12',
    collector_code: 'COL-TRI-02',
    field_label: 'healthy',
    expert_label: 'healthy',
    label_status: 'confirmed',
    expert_reviewer_code: 'PATH-01',
    severity: 1,
    symptom_notes: 'Clean two-and-a-bud control leaf, glossy adaxial cuticle, zero fungal spots.',
    lat: 6.9351,
    lon: 80.6602,
    sample_status: 'verified',
    sides: ['upper', 'lower'],
    deviceModel: 'iPhone X',
    platform: 'ios',
  },
  {
    estate_name: 'Hantana Research Plot',
    region: 'Mid Country',
    district: 'Kandy',
    bush_plot_code: 'HAN-TER-09',
    collector_code: 'COL-KND-04',
    field_label: 'gray_blight',
    expert_label: null,
    label_status: 'pending',
    severity: 3,
    symptom_notes: 'Concentric brownish-gray necrotic blotches advancing from leaf margin.',
    lat: 7.2602,
    lon: 80.6251,
    sample_status: 'ready_for_review',
    sides: ['upper', 'lower'],
    deviceModel: 'Samsung Galaxy A54',
    platform: 'android',
  },
  {
    estate_name: 'Ratnapura TRI',
    region: 'Low Country',
    district: 'Ratnapura',
    bush_plot_code: 'RAT-LOW-C02',
    collector_code: 'COL-LOW-03',
    field_label: 'algal_leaf_spot',
    expert_label: 'algal_leaf_spot',
    label_status: 'confirmed',
    expert_reviewer_code: 'PATH-02',
    severity: 3,
    symptom_notes: 'Velvety rust-orange Cephaleuros parasiticus circular discs scattered on mature upper surface.',
    lat: 6.6828,
    lon: 80.3992,
    sample_status: 'verified',
    sides: ['upper', 'lower'],
    deviceModel: 'Redmi Note 11',
    platform: 'android',
  },
  {
    estate_name: 'Passara TRI',
    region: 'Uva',
    district: 'Badulla',
    bush_plot_code: 'PAS-UVA-E11',
    collector_code: 'COL-UVA-01',
    field_label: 'not_sure',
    expert_label: 'mixed_symptoms',
    label_status: 'rejected_or_relabelled',
    expert_reviewer_code: 'PATH-01',
    severity: 4,
    symptom_notes: 'Overlapping necrotic patches and chlorotic halo along main midrib.',
    lat: 6.9432,
    lon: 81.1524,
    sample_status: 'verified',
    sides: ['upper', 'lower'],
    deviceModel: 'Pixel 7 Pro',
    platform: 'android',
  },
  {
    estate_name: 'Dambatenne Estate',
    region: 'Uva',
    district: 'Badulla',
    bush_plot_code: 'DAM-HIL-07',
    collector_code: 'COL-UVA-02',
    field_label: 'blister_blight',
    expert_label: null,
    label_status: 'pending',
    severity: 2,
    symptom_notes: 'Early pinpoint sunken blisters after morning mist.',
    lat: 6.7838,
    lon: 80.9854,
    sample_status: 'ready_for_review',
    sides: ['upper', 'lower'],
    deviceModel: 'iPhone X',
    platform: 'ios',
  },
  {
    estate_name: 'Kottawa Estate',
    region: 'Low Country',
    district: 'Galle',
    bush_plot_code: 'KOT-GAL-03',
    collector_code: 'COL-LOW-05',
    field_label: 'other_unknown',
    expert_label: null,
    label_status: 'pending',
    severity: 2,
    symptom_notes: 'Lower surface captured by Phone B via QR pairing; awaiting upper image sync.',
    lat: 6.1035,
    lon: 80.3094,
    sample_status: 'incomplete',
    sides: ['lower'],
    deviceModel: 'Samsung Galaxy A54',
    platform: 'android',
  },
  {
    estate_name: 'Haputale Estate',
    region: 'Uva',
    district: 'Badulla',
    bush_plot_code: 'HAP-SLOPE-18',
    collector_code: 'COL-UVA-01',
    field_label: 'healthy',
    expert_label: null,
    label_status: 'pending',
    severity: 1,
    symptom_notes: 'Healthy shade-grown clonal bush specimen; upper only pending lower side.',
    lat: 6.7689,
    lon: 80.9597,
    sample_status: 'incomplete',
    sides: ['upper'],
    deviceModel: 'iPhone X',
    platform: 'ios',
  },
];

/**
 * Populates initial realistic Sri Lankan tea plantation research data
 * using valid generated leaf specimen PNGs.
 * @param {{ sampleService: any, photoService: any }} services
 */
export function seedDemoDataset({ sampleService, photoService }) {
  const created = [];

  for (let idx = 0; idx < DEMO_SAMPLES.length; idx++) {
    const item = DEMO_SAMPLES[idx];
    const sample = sampleService.createSample({
      estate_name: item.estate_name,
      region: item.region,
      district: item.district,
      bush_plot_code: item.bush_plot_code,
      collector_code: item.collector_code,
      field_label: item.field_label,
      expert_label: item.expert_label,
      label_status: item.label_status,
      expert_reviewer_code: item.expert_reviewer_code || null,
      expert_reviewed_at_utc: item.expert_reviewer_code
        ? new Date().toISOString()
        : null,
      severity: item.severity,
      symptom_notes: item.symptom_notes,
      sample_latitude: item.lat,
      sample_longitude: item.lon,
      sample_gps_accuracy_m: 4.5 + idx,
      sample_gps_status: 'captured',
      sample_status: item.sample_status,
    });

    for (const side of item.sides) {
      const pngBuffer = renderTeaLeafPng({
        side,
        disease: item.expert_label || item.field_label,
        seed: idx + 1,
      });

      photoService.saveUploadedPhoto({
        sampleUuid: sample.sample_uuid,
        leafSide: side,
        buffer: pngBuffer,
        originalFileName: `${sample.sample_code}_${side}.png`,
        metadata: {
          device_platform: item.platform,
          device_model: item.deviceModel,
          device_manufacturer: item.platform === 'ios' ? 'Apple' : 'Field Handset',
          latitude: item.lat,
          longitude: item.lon,
          gps_accuracy_m: 4.5 + idx,
          gps_status: 'captured',
        },
      });
    }

    // Re-apply explicit verified status if seed row represents already-reviewed sample
    if (item.sample_status === 'verified') {
      sampleService.updateSample(sample.sample_uuid, {
        sample_status: 'verified',
        label_status: item.label_status,
        expert_label: item.expert_label,
        expert_reviewer_code: item.expert_reviewer_code,
        expert_reviewed_at_utc: new Date().toISOString(),
      });
    }

    created.push(sample.sample_uuid);
  }

  return { seededCount: created.length, sampleUuids: created };
}
