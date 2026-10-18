/**
 * Zero-dependency, specification-compliant ZIP archive generator.
 * Produces standard uncompressed (STORE) ZIP files compatible with
 * Windows Explorer, macOS Archive Utility, Linux unzip, Python zipfile, etc.
 */

function crc32(buf: Uint8Array): number {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ -1) >>> 0;
}

export function createZip(files: Record<string, string | Uint8Array>): Uint8Array {
  const fileEntries: Array<{
    nameBytes: Uint8Array;
    crc: number;
    size: number;
    offset: number;
    time: number;
    date: number;
  }> = [];

  let offset = 0;
  const parts: Uint8Array[] = [];

  const now = new Date();
  const time =
    ((now.getHours() << 11) |
      (now.getMinutes() << 5) |
      Math.floor(now.getSeconds() / 2)) &
    0xffff;
  const date =
    (((now.getFullYear() - 1980) << 9) |
      ((now.getMonth() + 1) << 5) |
      now.getDate()) &
    0xffff;

  const enc = new TextEncoder();

  for (const [name, content] of Object.entries(files)) {
    if (content === undefined || content === null) continue;
    const nameBytes = enc.encode(name);
    const contentBytes =
      typeof content === 'string' ? enc.encode(content) : content;
    const crc = crc32(contentBytes);
    const size = contentBytes.length;

    // Local file header (30 bytes + name length + content length)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(localHeader.buffer);
    view.setUint32(0, 0x04034b50, true); // Local header signature
    view.setUint16(4, 10, true); // Version needed to extract (1.0 / default)
    view.setUint16(6, 0x0800, true); // General purpose bit flag (Bit 11: UTF-8)
    view.setUint16(8, 0, true); // Compression method: 0 = STORE (uncompressed)
    view.setUint16(10, time, true);
    view.setUint16(12, date, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, size, true); // Compressed size
    view.setUint32(22, size, true); // Uncompressed size
    view.setUint16(26, nameBytes.length, true); // File name length
    view.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    parts.push(localHeader, contentBytes);

    fileEntries.push({
      nameBytes,
      crc,
      size,
      offset,
      time,
      date,
    });

    offset += localHeader.length + contentBytes.length;
  }

  const cdOffset = offset;
  let cdSize = 0;

  for (const entry of fileEntries) {
    const cdHeader = new Uint8Array(46 + entry.nameBytes.length);
    const view = new DataView(cdHeader.buffer);
    view.setUint32(0, 0x02014b50, true); // Central directory header signature
    view.setUint16(4, 20, true); // Version made by (2.0)
    view.setUint16(6, 10, true); // Version needed to extract (1.0)
    view.setUint16(8, 0x0800, true); // UTF-8
    view.setUint16(10, 0, true); // STORE
    view.setUint16(12, entry.time, true);
    view.setUint16(14, entry.date, true);
    view.setUint32(16, entry.crc, true);
    view.setUint32(20, entry.size, true);
    view.setUint32(24, entry.size, true);
    view.setUint16(28, entry.nameBytes.length, true);
    view.setUint16(30, 0, true); // Extra field length
    view.setUint16(32, 0, true); // Comment length
    view.setUint16(34, 0, true); // Disk number start
    view.setUint16(36, 0, true); // Internal attributes
    view.setUint32(38, 0, true); // External attributes
    view.setUint32(42, entry.offset, true); // Offset of local header
    cdHeader.set(entry.nameBytes, 46);

    parts.push(cdHeader);
    cdSize += cdHeader.length;
  }

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const view = new DataView(eocd.buffer);
  view.setUint32(0, 0x06054b50, true); // EOCD signature
  view.setUint16(4, 0, true); // Disk number
  view.setUint16(6, 0, true); // Disk with central directory
  view.setUint16(8, fileEntries.length, true); // Entries on this disk
  view.setUint16(10, fileEntries.length, true); // Total entries
  view.setUint32(12, cdSize, true); // Central directory size
  view.setUint32(16, cdOffset, true); // Central directory offset
  view.setUint16(20, 0, true); // Comment length
  parts.push(eocd);

  const totalLength = parts.reduce((acc, p) => acc + p.length, 0);
  const result = new Uint8Array(totalLength);
  let pos = 0;
  for (const part of parts) {
    result.set(part, pos);
    pos += part.length;
  }
  return result;
}

export function downloadZip(files: Record<string, string | Uint8Array>, filename: string): void {
  const safeFilename = filename.endsWith('.zip') ? filename : `${filename}.zip`;
  const zipBytes = createZip(files);
  const blob = new Blob([zipBytes], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFilename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
