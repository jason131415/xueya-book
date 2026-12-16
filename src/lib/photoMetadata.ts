export interface ExtractedPhotoTime {
  iso: string;
  source: 'exif' | 'filename' | 'file_mtime' | 'now';
  label: string;
}

/**
 * 解析 EXIF 标准时间字符串，例如 "2026:12:06 07:35:12" 或 "2026-12-06 07:35:12"
 */
export function parseExifDateString(raw: unknown): Date | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\0/g, '');
  const m = trimmed.match(
    /^(\d{4})[:\-/](\d{2})[:\-/](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/
  );
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6] ?? '0');

  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const d = new Date(year, month - 1, day, hour, minute, second);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * 从 Capacitor Camera 返回的 exif 对象提取拍摄时间
 */
export function extractDateFromCapacitorExif(
  exif: Record<string, unknown> | undefined
): ExtractedPhotoTime | null {
  if (!exif || typeof exif !== 'object') return null;
  const candidates = [
    exif.DateTimeOriginal,
    exif.DateTimeDigitized,
    exif.DateTime,
    exif.dateTimeOriginal,
    exif.dateTime,
  ];
  for (const val of candidates) {
    const d = parseExifDateString(val);
    if (d) {
      return {
        iso: d.toISOString(),
        source: 'exif',
        label: '已自动读取照片拍摄时间 (EXIF)',
      };
    }
  }
  return null;
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  const end = Math.min(view.byteLength, offset + length);
  for (let i = offset; i < end; i += 1) {
    const code = view.getUint8(i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

function readIfdDateTags(
  view: DataView,
  tiffStart: number,
  ifdOffset: number,
  littleEndian: boolean
): { dates: Record<number, string>; exifSubIfdOffset?: number } {
  const dates: Record<number, string> = {};
  let exifSubIfdOffset: number | undefined;

  const absIfd = tiffStart + ifdOffset;
  if (absIfd + 2 > view.byteLength) return { dates };
  const entryCount = view.getUint16(absIfd, littleEndian);

  for (let i = 0; i < entryCount; i += 1) {
    const entryOff = absIfd + 2 + i * 12;
    if (entryOff + 12 > view.byteLength) break;
    const tag = view.getUint16(entryOff, littleEndian);
    const type = view.getUint16(entryOff + 2, littleEndian);
    const count = view.getUint32(entryOff + 4, littleEndian);

    // ExifIFDPointer (0x8769)
    if (tag === 0x8769) {
      exifSubIfdOffset = view.getUint32(entryOff + 8, littleEndian);
      continue;
    }

    // DateTime (0x0132), DateTimeOriginal (0x9003), DateTimeDigitized (0x9004)
    if ((tag === 0x0132 || tag === 0x9003 || tag === 0x9004) && type === 2 && count >= 19) {
      const valueOffset = view.getUint32(entryOff + 8, littleEndian);
      const strPos = tiffStart + valueOffset;
      if (strPos + 19 <= view.byteLength) {
        dates[tag] = readAscii(view, strPos, count);
      }
    }
  }

  return { dates, exifSubIfdOffset };
}

/**
 * 轻量纯前端 JPEG APP1 EXIF 拍摄时间解析（零依赖，兼容 Big-Endian / Little-Endian）
 */
export function extractExifDateFromBuffer(buffer: ArrayBuffer): Date | null {
  if (buffer.byteLength < 12) return null;
  const view = new DataView(buffer);
  // JPEG SOI marker: 0xFFD8
  if (view.getUint16(0, false) !== 0xffd8) return null;

  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    if (view.getUint8(offset) !== 0xff) break;
    const marker = view.getUint8(offset + 1);
    offset += 2;

    // SOS (0xDA) or EOI (0xD9): 图像数据开始，不再有元信息段
    if (marker === 0xda || marker === 0xd9) break;
    if (offset + 2 > view.byteLength) break;
    const segmentLen = view.getUint16(offset, false);
    if (segmentLen < 2 || offset + segmentLen > view.byteLength) break;

    // APP1 (0xE1) -> Exif\0\0
    if (marker === 0xe1 && segmentLen >= 16) {
      const header = readAscii(view, offset + 2, 6);
      if (header === 'Exif') {
        const tiffStart = offset + 8;
        if (tiffStart + 8 <= view.byteLength) {
          const byteOrder = view.getUint16(tiffStart, false);
          const littleEndian = byteOrder === 0x4949; // 'II'
          const bigEndian = byteOrder === 0x4d4d; // 'MM'
          if (littleEndian || bigEndian) {
            const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
            const ifd0 = readIfdDateTags(view, tiffStart, firstIfdOffset, littleEndian);
            let subDates: Record<number, string> = {};
            if (ifd0.exifSubIfdOffset !== undefined) {
              subDates = readIfdDateTags(
                view,
                tiffStart,
                ifd0.exifSubIfdOffset,
                littleEndian
              ).dates;
            }
            const candidate =
              subDates[0x9003] ?? subDates[0x9004] ?? ifd0.dates[0x0132];
            const parsed = parseExifDateString(candidate);
            if (parsed) return parsed;
          }
        }
      }
    }

    offset += segmentLen;
  }

  return null;
}

/**
 * 从常见相机/微信/截图文件名中提取时间
 * 支持：IMG_20261206_073512.jpg、Screenshot_2026-12-06-07-35-12.png、mmexport1764977712000.jpg、wx_camera_1764977712000.jpg
 */
export function extractDateFromFilename(fileName: string): Date | null {
  if (!fileName) return null;

  // 1. 微信 / 安卓 13 位毫秒时间戳（如 mmexport1764977712000 / wx_camera_1764977712000）
  const msMatch = fileName.match(/(?:^|\D)(1[5-9]\d{11})(?:\D|$)/);
  if (msMatch?.[1]) {
    const ms = Number(msMatch[1]);
    const d = new Date(ms);
    if (d.getFullYear() >= 2018 && d.getFullYear() <= 2100) {
      return d;
    }
  }

  // 2. YYYYMMDD_HHMMSS 或 YYYY-MM-DD-HH-MM-SS
  const dtMatch = fileName.match(
    /(20\d{2})[-_]?([01]\d)[-_]?([0-3]\d)[-_ T]?([0-2]\d)[-:_]?([0-5]\d)[-:_]?([0-5]\d)?/
  );
  if (dtMatch) {
    const year = Number(dtMatch[1]);
    const month = Number(dtMatch[2]);
    const day = Number(dtMatch[3]);
    const hour = Number(dtMatch[4]);
    const minute = Number(dtMatch[5]);
    const second = Number(dtMatch[6] ?? '0');
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && hour <= 23 && minute <= 59) {
      const d = new Date(year, month - 1, day, hour, minute, second);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  return null;
}

/**
 * 从浏览器 File 对象按四级优先级提取照片真实拍摄时间
 */
export async function extractPhotoTimeFromFile(file: File): Promise<ExtractedPhotoTime> {
  // 1. EXIF 二进制头（仅需读前 128KB 即可覆盖所有标准 APP1 EXIF）
  try {
    const slice = file.slice(0, Math.min(file.size, 131072));
    const buf = await slice.arrayBuffer();
    const exifDate = extractExifDateFromBuffer(buf);
    if (exifDate) {
      return {
        iso: exifDate.toISOString(),
        source: 'exif',
        label: '已自动读取照片拍摄时间 (EXIF)',
      };
    }
  } catch {
    // fallback to filename
  }

  // 2. 文件名时间戳（兼容微信保存图 mmexport / 相机命名）
  const nameDate = extractDateFromFilename(file.name);
  if (nameDate) {
    return {
      iso: nameDate.toISOString(),
      source: 'filename',
      label: '已从照片文件名读取拍摄时间',
    };
  }

  // 3. 文件修改时间
  if (typeof file.lastModified === 'number' && file.lastModified > 946684800000) {
    const mtime = new Date(file.lastModified);
    // 排除未来时间
    if (mtime.getTime() <= Date.now() + 300000) {
      return {
        iso: mtime.toISOString(),
        source: 'file_mtime',
        label: '已自动读取图片文件时间',
      };
    }
  }

  // 4. 保底当前时间
  return {
    iso: new Date().toISOString(),
    source: 'now',
    label: '使用当前时间（可手动修改）',
  };
}
