import { Injectable } from '@angular/core';
import { ExtractedPhotoMetadata } from '../models/nomad-record.model';

interface ParsedExifData {
  latitude: number | null;
  longitude: number | null;
  altitudeMeters: number | null;
  datetime: string | null;
}

const TIFF_TAG_DATE_TIME = 0x0132;
const TIFF_TAG_EXIF_IFD = 0x8769;
const TIFF_TAG_GPS_IFD = 0x8825;

const EXIF_TAG_DATE_TIME_ORIGINAL = 0x9003;
const EXIF_TAG_DATE_TIME_DIGITIZED = 0x9004;

const GPS_TAG_LATITUDE_REF = 0x0001;
const GPS_TAG_LATITUDE = 0x0002;
const GPS_TAG_LONGITUDE_REF = 0x0003;
const GPS_TAG_LONGITUDE = 0x0004;
const GPS_TAG_ALTITUDE_REF = 0x0005;
const GPS_TAG_ALTITUDE = 0x0006;
const GPS_TAG_TIMESTAMP = 0x0007;
const GPS_TAG_DATESTAMP = 0x001d;

const TIFF_TYPE_SIZES: Record<number, number> = {
  1: 1, // BYTE
  2: 1, // ASCII
  3: 2, // SHORT
  4: 4, // LONG
  5: 8, // RATIONAL
  7: 1, // UNDEFINED
  9: 4, // SLONG
  10: 8, // SRATIONAL
};

@Injectable({
  providedIn: 'root',
})
export class ExifExtractorService {
  async extractMetadata(file: File): Promise<ExtractedPhotoMetadata> {
    const previewUrl = this.createPreviewUrl(file);
    let parsed: ParsedExifData = {
      latitude: null,
      longitude: null,
      altitudeMeters: null,
      datetime: null,
    };

    try {
      const buffer = await file.arrayBuffer();
      parsed = this.parseExifFromBuffer(buffer);
    } catch {
      // Fall back to file metadata when binary parsing fails
    }

    let datetime = parsed.datetime;
    let datetimeSource: ExtractedPhotoMetadata['datetimeSource'] = datetime
      ? 'exif'
      : 'none';

    if (!datetime && file.lastModified > 0) {
      datetime = this.formatTimestampForInput(file.lastModified);
      datetimeSource = 'file-modified';
    }

    const hasExifGps =
      parsed.latitude !== null && parsed.longitude !== null;

    let warning: string | null = null;
    if (!hasExifGps && datetimeSource !== 'exif') {
      warning =
        'No EXIF geolocation or capture date found in this file. Enter coordinates manually to add it.';
    } else if (!hasExifGps) {
      warning =
        'No EXIF GPS coordinates found in this photo. Enter latitude and longitude manually to add it.';
    } else if (datetimeSource === 'file-modified') {
      warning =
        'EXIF capture date was missing; using the file modification date instead.';
    }

    return {
      fileName: file.name,
      latitude: parsed.latitude,
      longitude: parsed.longitude,
      altitudeMeters: parsed.altitudeMeters,
      datetime,
      datetimeSource,
      hasExifGps,
      warning,
      previewUrl,
    };
  }

  parseExifFromBuffer(buffer: ArrayBuffer): ParsedExifData {
    const view = new DataView(buffer);
    const tiffOffset = this.findTiffHeaderOffset(view);
    if (tiffOffset === null) {
      return {
        latitude: null,
        longitude: null,
        altitudeMeters: null,
        datetime: null,
      };
    }

    return this.parseTiff(view, tiffOffset);
  }

  private createPreviewUrl(file: File): string {
    if (
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      return URL.createObjectURL(file);
    }
    return '';
  }

  private findTiffHeaderOffset(view: DataView): number | null {
    if (view.byteLength < 12) {
      return null;
    }

    // JPEG starts with 0xFFD8
    if (view.getUint16(0, false) === 0xffd8) {
      return this.findJpegExifOffset(view);
    }

    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    if (
      view.getUint32(0, false) === 0x89504e47 &&
      view.getUint32(4, false) === 0x0d0a1a0a
    ) {
      return this.findPngExifOffset(view);
    }

    // Raw TIFF header ("II*\0" or "MM\0*")
    const byteOrder = view.getUint16(0, false);
    if (byteOrder === 0x4949 || byteOrder === 0x4d4d) {
      return 0;
    }

    return null;
  }

  private findJpegExifOffset(view: DataView): number | null {
    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;

      if (marker === 0xffda || marker === 0xffd9) {
        break;
      }

      if ((marker & 0xff00) !== 0xff00) {
        break;
      }

      // Standalone markers without length (RSTn, TEM)
      if (marker === 0xff01 || (marker >= 0xffd0 && marker <= 0xffd7)) {
        continue;
      }

      if (offset + 2 > view.byteLength) {
        break;
      }

      const segmentLength = view.getUint16(offset, false);
      if (segmentLength < 2 || offset + segmentLength > view.byteLength) {
        break;
      }

      // APP1 marker with "Exif\0\0"
      if (marker === 0xffe1 && segmentLength >= 8) {
        const headerStart = offset + 2;
        if (
          headerStart + 6 <= view.byteLength &&
          view.getUint32(headerStart, false) === 0x45786966 &&
          view.getUint16(headerStart + 4, false) === 0x0000
        ) {
          return headerStart + 6;
        }
      }

      offset += segmentLength;
    }
    return null;
  }

  private findPngExifOffset(view: DataView): number | null {
    let offset = 8;
    while (offset + 12 <= view.byteLength) {
      const chunkLength = view.getUint32(offset, false);
      const chunkType = view.getUint32(offset + 4, false);
      const dataStart = offset + 8;

      if (dataStart + chunkLength + 4 > view.byteLength) {
        break;
      }

      // 'eXIf' chunk contains raw TIFF bytes
      if (chunkType === 0x65584966 && chunkLength >= 8) {
        return dataStart;
      }

      offset = dataStart + chunkLength + 4;
    }
    return null;
  }

  private parseTiff(view: DataView, tiffStart: number): ParsedExifData {
    if (tiffStart + 8 > view.byteLength) {
      return {
        latitude: null,
        longitude: null,
        altitudeMeters: null,
        datetime: null,
      };
    }

    const endianMarker = view.getUint16(tiffStart, false);
    const littleEndian = endianMarker === 0x4949;
    if (!littleEndian && endianMarker !== 0x4d4d) {
      return {
        latitude: null,
        longitude: null,
        altitudeMeters: null,
        datetime: null,
      };
    }

    const magic = view.getUint16(tiffStart + 2, littleEndian);
    if (magic !== 42) {
      return {
        latitude: null,
        longitude: null,
        altitudeMeters: null,
        datetime: null,
      };
    }

    const ifd0Relative = view.getUint32(tiffStart + 4, littleEndian);
    const ifd0Entries = this.readIfdEntries(
      view,
      tiffStart,
      tiffStart + ifd0Relative,
      littleEndian
    );

    let rawDateTime = this.readAsciiTag(
      view,
      tiffStart,
      ifd0Entries.get(TIFF_TAG_DATE_TIME),
      littleEndian
    );

    const exifPointer = this.readFirstNumericTag(
      view,
      tiffStart,
      ifd0Entries.get(TIFF_TAG_EXIF_IFD),
      littleEndian
    );

    if (exifPointer !== null) {
      const exifEntries = this.readIfdEntries(
        view,
        tiffStart,
        tiffStart + exifPointer,
        littleEndian
      );
      const original = this.readAsciiTag(
        view,
        tiffStart,
        exifEntries.get(EXIF_TAG_DATE_TIME_ORIGINAL),
        littleEndian
      );
      const digitized = this.readAsciiTag(
        view,
        tiffStart,
        exifEntries.get(EXIF_TAG_DATE_TIME_DIGITIZED),
        littleEndian
      );
      rawDateTime = original ?? digitized ?? rawDateTime;
    }

    let latitude: number | null = null;
    let longitude: number | null = null;
    let altitudeMeters: number | null = null;
    let gpsDateStamp: string | null = null;
    let gpsTimeValues: number[] | null = null;

    const gpsPointer = this.readFirstNumericTag(
      view,
      tiffStart,
      ifd0Entries.get(TIFF_TAG_GPS_IFD),
      littleEndian
    );

    if (gpsPointer !== null) {
      const gpsEntries = this.readIfdEntries(
        view,
        tiffStart,
        tiffStart + gpsPointer,
        littleEndian
      );

      const latRef = this.readAsciiTag(
        view,
        tiffStart,
        gpsEntries.get(GPS_TAG_LATITUDE_REF),
        littleEndian
      );
      const latDms = this.readRationalArray(
        view,
        tiffStart,
        gpsEntries.get(GPS_TAG_LATITUDE),
        littleEndian
      );

      const lngRef = this.readAsciiTag(
        view,
        tiffStart,
        gpsEntries.get(GPS_TAG_LONGITUDE_REF),
        littleEndian
      );
      const lngDms = this.readRationalArray(
        view,
        tiffStart,
        gpsEntries.get(GPS_TAG_LONGITUDE),
        littleEndian
      );

      latitude = this.convertDmsToDecimal(latDms, latRef, 'S', -90, 90);
      longitude = this.convertDmsToDecimal(lngDms, lngRef, 'W', -180, 180);

      const altRef = this.readFirstNumericTag(
        view,
        tiffStart,
        gpsEntries.get(GPS_TAG_ALTITUDE_REF),
        littleEndian
      );
      const altValues = this.readRationalArray(
        view,
        tiffStart,
        gpsEntries.get(GPS_TAG_ALTITUDE),
        littleEndian
      );
      if (altValues && altValues.length >= 1 && Number.isFinite(altValues[0])) {
        const sign = altRef === 1 ? -1 : 1;
        altitudeMeters = Math.round(sign * altValues[0] * 10) / 10;
      }

      gpsDateStamp = this.readAsciiTag(
        view,
        tiffStart,
        gpsEntries.get(GPS_TAG_DATESTAMP),
        littleEndian
      );
      gpsTimeValues = this.readRationalArray(
        view,
        tiffStart,
        gpsEntries.get(GPS_TAG_TIMESTAMP),
        littleEndian
      );
    }

    const datetime =
      this.parseExifDateTime(rawDateTime) ??
      this.parseGpsDateTime(gpsDateStamp, gpsTimeValues);

    return {
      latitude,
      longitude,
      altitudeMeters,
      datetime,
    };
  }

  private readIfdEntries(
    view: DataView,
    tiffStart: number,
    ifdOffset: number,
    littleEndian: boolean
  ): Map<number, { type: number; count: number; valueOffset: number }> {
    const entries = new Map<
      number,
      { type: number; count: number; valueOffset: number }
    >();

    if (ifdOffset < tiffStart || ifdOffset + 2 > view.byteLength) {
      return entries;
    }

    const entryCount = view.getUint16(ifdOffset, littleEndian);
    let cursor = ifdOffset + 2;

    for (let i = 0; i < entryCount; i++) {
      if (cursor + 12 > view.byteLength) {
        break;
      }

      const tag = view.getUint16(cursor, littleEndian);
      const type = view.getUint16(cursor + 2, littleEndian);
      const count = view.getUint32(cursor + 4, littleEndian);
      const valueFieldOffset = cursor + 8;

      const unitSize = TIFF_TYPE_SIZES[type] ?? 1;
      const totalBytes = unitSize * count;
      const valueOffset =
        totalBytes <= 4
          ? valueFieldOffset
          : tiffStart + view.getUint32(valueFieldOffset, littleEndian);

      entries.set(tag, { type, count, valueOffset });
      cursor += 12;
    }

    return entries;
  }

  private readAsciiTag(
    view: DataView,
    tiffStart: number,
    entry: { type: number; count: number; valueOffset: number } | undefined,
    _littleEndian: boolean
  ): string | null {
    if (!entry || entry.count === 0) {
      return null;
    }
    if (
      entry.valueOffset < tiffStart ||
      entry.valueOffset + entry.count > view.byteLength
    ) {
      return null;
    }

    let result = '';
    for (let i = 0; i < entry.count; i++) {
      const code = view.getUint8(entry.valueOffset + i);
      if (code === 0) {
        break;
      }
      result += String.fromCharCode(code);
    }

    const trimmed = result.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private readFirstNumericTag(
    view: DataView,
    tiffStart: number,
    entry: { type: number; count: number; valueOffset: number } | undefined,
    littleEndian: boolean
  ): number | null {
    if (!entry || entry.count === 0) {
      return null;
    }
    if (entry.valueOffset < tiffStart) {
      return null;
    }

    if (entry.type === 1 && entry.valueOffset + 1 <= view.byteLength) {
      return view.getUint8(entry.valueOffset);
    }
    if (entry.type === 3 && entry.valueOffset + 2 <= view.byteLength) {
      return view.getUint16(entry.valueOffset, littleEndian);
    }
    if (entry.type === 4 && entry.valueOffset + 4 <= view.byteLength) {
      return view.getUint32(entry.valueOffset, littleEndian);
    }
    return null;
  }

  private readRationalArray(
    view: DataView,
    tiffStart: number,
    entry: { type: number; count: number; valueOffset: number } | undefined,
    littleEndian: boolean
  ): number[] | null {
    if (!entry || (entry.type !== 5 && entry.type !== 10) || entry.count === 0) {
      return null;
    }
    const byteLength = entry.count * 8;
    if (
      entry.valueOffset < tiffStart ||
      entry.valueOffset + byteLength > view.byteLength
    ) {
      return null;
    }

    const values: number[] = [];
    const signed = entry.type === 10;

    for (let i = 0; i < entry.count; i++) {
      const pos = entry.valueOffset + i * 8;
      const numerator = signed
        ? view.getInt32(pos, littleEndian)
        : view.getUint32(pos, littleEndian);
      const denominator = signed
        ? view.getInt32(pos + 4, littleEndian)
        : view.getUint32(pos + 4, littleEndian);

      if (denominator === 0) {
        return null;
      }
      values.push(numerator / denominator);
    }

    return values;
  }

  private convertDmsToDecimal(
    dms: number[] | null,
    ref: string | null,
    negativeRef: string,
    min: number,
    max: number
  ): number | null {
    if (!dms || dms.length < 3) {
      return null;
    }

    const [degrees, minutes, seconds] = dms;
    if (
      !Number.isFinite(degrees) ||
      !Number.isFinite(minutes) ||
      !Number.isFinite(seconds)
    ) {
      return null;
    }

    let decimal = degrees + minutes / 60 + seconds / 3600;
    if (ref && ref.toUpperCase().startsWith(negativeRef)) {
      decimal = -Math.abs(decimal);
    }

    if (decimal < min || decimal > max) {
      return null;
    }

    return Math.round(decimal * 1_000_000) / 1_000_000;
  }

  private parseExifDateTime(raw: string | null): string | null {
    if (!raw) {
      return null;
    }
    const match = raw.match(
      /^(\d{4})[:\-](\d{2})[:\-](\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?/
    );
    if (!match) {
      return null;
    }

    const [, year, month, day, hour, minute, second = '00'] = match;
    if (year === '0000' || month === '00' || day === '00') {
      return null;
    }
    return `${year}-${month}-${day}T${hour}:${minute}:${second}`;
  }

  private parseGpsDateTime(
    dateStamp: string | null,
    timeValues: number[] | null
  ): string | null {
    if (!dateStamp) {
      return null;
    }
    const match = dateStamp.match(/^(\d{4})[:\-](\d{2})[:\-](\d{2})$/);
    if (!match) {
      return null;
    }

    const [, year, month, day] = match;
    const hours =
      timeValues && timeValues.length >= 1
        ? String(Math.floor(timeValues[0])).padStart(2, '0')
        : '00';
    const minutes =
      timeValues && timeValues.length >= 2
        ? String(Math.floor(timeValues[1])).padStart(2, '0')
        : '00';
    const seconds =
      timeValues && timeValues.length >= 3
        ? String(Math.floor(timeValues[2])).padStart(2, '0')
        : '00';
    return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
  }

  private formatTimestampForInput(timestampMs: number): string {
    const date = new Date(timestampMs);
    if (Number.isNaN(date.getTime())) {
      return '';
    }
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
  }
}
