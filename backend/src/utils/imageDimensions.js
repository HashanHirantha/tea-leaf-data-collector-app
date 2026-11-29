/**
 * Pure-JS image header parser for PNG, JPEG, and WebP dimensions.
 * Avoids native C++ dependencies while keeping exact width_px / height_px metadata.
 * @param {Buffer} buf
 * @returns {{ widthPx: number|null, heightPx: number|null, ext: string }}
 */
export function parseImageMetadata(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) {
    return { widthPx: null, heightPx: null, ext: '.jpg' };
  }

  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf.length >= 24
  ) {
    return {
      widthPx: buf.readUInt32BE(16),
      heightPx: buf.readUInt32BE(20),
      ext: '.png',
    };
  }

  // WebP signature: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP' &&
    buf.length >= 30
  ) {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buf.length >= 30) {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return { widthPx: width, heightPx: height, ext: '.webp' };
    }
    return { widthPx: null, heightPx: null, ext: '.webp' };
  }

  // JPEG signature: FF D8
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buf[offset + 1];
      // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof) {
        const height = buf.readUInt16BE(offset + 5);
        const width = buf.readUInt16BE(offset + 7);
        return { widthPx: width, heightPx: height, ext: '.jpg' };
      }
      if (marker === 0xd9 || marker === 0xda) break;
      const len = buf.readUInt16BE(offset + 2);
      if (len < 2) break;
      offset += 2 + len;
    }
    return { widthPx: null, heightPx: null, ext: '.jpg' };
  }

  return { widthPx: null, heightPx: null, ext: '.jpg' };
}
