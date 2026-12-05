import { TestBed } from '@angular/core/testing';
import { ExifExtractorService } from './exif-extractor.service';

function createSyntheticJpegWithExif(options: {
  latDeg: [number, number, number];
  latRef: 'N' | 'S';
  lngDeg: [number, number, number];
  lngRef: 'E' | 'W';
  dateTimeOriginal: string;
}): ArrayBuffer {
  // Build a minimal TIFF payload (Little-Endian) inside a JPEG APP1 segment
  const tiff = new Uint8Array(512);
  const view = new DataView(tiff.buffer);

  // TIFF Header: "II", 42, IFD0 offset = 8
  view.setUint16(0, 0x4949, false);
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);

  // IFD0 at offset 8: 2 entries (ExifIFD pointer, GPSIFD pointer)
  const ifd0Offset = 8;
  view.setUint16(ifd0Offset, 2, true);
  const exifIfdOffset = 40;
  const gpsIfdOffset = 80;

  // Entry 0: ExifIFD (0x8769), LONG (4), count 1
  view.setUint16(ifd0Offset + 2, 0x8769, true);
  view.setUint16(ifd0Offset + 4, 4, true);
  view.setUint32(ifd0Offset + 6, 1, true);
  view.setUint32(ifd0Offset + 10, exifIfdOffset, true);

  // Entry 1: GPSIFD (0x8825), LONG (4), count 1
  view.setUint16(ifd0Offset + 14, 0x8825, true);
  view.setUint16(ifd0Offset + 16, 4, true);
  view.setUint32(ifd0Offset + 18, 1, true);
  view.setUint32(ifd0Offset + 22, gpsIfdOffset, true);

  // Next IFD0 offset = 0
  view.setUint32(ifd0Offset + 26, 0, true);

  // ExifIFD at offset 40: 1 entry (DateTimeOriginal 0x9003)
  const dateStringOffset = 180;
  view.setUint16(exifIfdOffset, 1, true);
  view.setUint16(exifIfdOffset + 2, 0x9003, true);
  view.setUint16(exifIfdOffset + 4, 2, true); // ASCII
  view.setUint32(exifIfdOffset + 6, options.dateTimeOriginal.length + 1, true);
  view.setUint32(exifIfdOffset + 10, dateStringOffset, true);
  view.setUint32(exifIfdOffset + 14, 0, true);

  for (let i = 0; i < options.dateTimeOriginal.length; i++) {
    tiff[dateStringOffset + i] = options.dateTimeOriginal.charCodeAt(i);
  }
  tiff[dateStringOffset + options.dateTimeOriginal.length] = 0;

  // GPS IFD at offset 80: 4 entries (LatRef, Lat, LngRef, Lng)
  const latDataOffset = 220;
  const lngDataOffset = 260;

  view.setUint16(gpsIfdOffset, 4, true);

  // GPSLatitudeRef (0x0001), ASCII, count 2, inline
  view.setUint16(gpsIfdOffset + 2, 0x0001, true);
  view.setUint16(gpsIfdOffset + 4, 2, true);
  view.setUint32(gpsIfdOffset + 6, 2, true);
  tiff[gpsIfdOffset + 10] = options.latRef.charCodeAt(0);
  tiff[gpsIfdOffset + 11] = 0;

  // GPSLatitude (0x0002), RATIONAL (5), count 3
  view.setUint16(gpsIfdOffset + 14, 0x0002, true);
  view.setUint16(gpsIfdOffset + 16, 5, true);
  view.setUint32(gpsIfdOffset + 18, 3, true);
  view.setUint32(gpsIfdOffset + 22, latDataOffset, true);

  // GPSLongitudeRef (0x0003), ASCII, count 2, inline
  view.setUint16(gpsIfdOffset + 26, 0x0003, true);
  view.setUint16(gpsIfdOffset + 28, 2, true);
  view.setUint32(gpsIfdOffset + 30, 2, true);
  tiff[gpsIfdOffset + 34] = options.lngRef.charCodeAt(0);
  tiff[gpsIfdOffset + 35] = 0;

  // GPSLongitude (0x0004), RATIONAL (5), count 3
  view.setUint16(gpsIfdOffset + 38, 0x0004, true);
  view.setUint16(gpsIfdOffset + 40, 5, true);
  view.setUint32(gpsIfdOffset + 42, 3, true);
  view.setUint32(gpsIfdOffset + 46, lngDataOffset, true);

  view.setUint32(gpsIfdOffset + 50, 0, true);

  const writeRationalTriple = (offset: number, values: [number, number, number]) => {
    values.forEach((val, idx) => {
      const scale = 100;
      view.setUint32(offset + idx * 8, Math.round(val * scale), true);
      view.setUint32(offset + idx * 8 + 4, scale, true);
    });
  };

  writeRationalTriple(latDataOffset, options.latDeg);
  writeRationalTriple(lngDataOffset, options.lngDeg);

  // Wrap TIFF inside JPEG SOI + APP1 ("Exif\0\0") + EOI
  const app1DataLength = 2 + 6 + tiff.length;
  const jpeg = new Uint8Array(2 + 2 + app1DataLength + 2);
  const jpegView = new DataView(jpeg.buffer);

  jpegView.setUint16(0, 0xffd8, false); // SOI
  jpegView.setUint16(2, 0xffe1, false); // APP1
  jpegView.setUint16(4, app1DataLength, false);
  // "Exif\0\0"
  jpeg[6] = 0x45;
  jpeg[7] = 0x78;
  jpeg[8] = 0x69;
  jpeg[9] = 0x66;
  jpeg[10] = 0x00;
  jpeg[11] = 0x00;
  jpeg.set(tiff, 12);
  jpegView.setUint16(12 + tiff.length, 0xffd9, false); // EOI

  return jpeg.buffer;
}

describe('ExifExtractorService', () => {
  let service: ExifExtractorService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ExifExtractorService);
  });

  it('extracts geolocation and DateTimeOriginal from a JPEG EXIF payload', async () => {
    const buffer = createSyntheticJpegWithExif({
      latDeg: [23, 33, 1.8],
      latRef: 'S',
      lngDeg: [46, 38, 0],
      lngRef: 'W',
      dateTimeOriginal: '2026:07:15 14:22:10',
    });
    const file = new File([buffer], 'sao-paulo.jpg', { type: 'image/jpeg' });

    const metadata = await service.extractMetadata(file);

    expect(metadata.hasExifGps).toBe(true);
    expect(metadata.latitude).toBeCloseTo(-23.5505, 4);
    expect(metadata.longitude).toBeCloseTo(-46.633333, 4);
    expect(metadata.datetime).toBe('2026-07-15T14:22:10');
    expect(metadata.datetimeSource).toBe('exif');
    expect(metadata.warning).toBeNull();
  });

  it('reports a warning and falls back to file modification time when EXIF is absent', async () => {
    const file = new File([new Uint8Array([1, 2, 3, 4])], 'no-exif.jpg', {
      type: 'image/jpeg',
      lastModified: new Date('2026-05-01T10:30:00').getTime(),
    });

    const metadata = await service.extractMetadata(file);

    expect(metadata.hasExifGps).toBe(false);
    expect(metadata.latitude).toBeNull();
    expect(metadata.longitude).toBeNull();
    expect(metadata.datetimeSource).toBe('file-modified');
    expect(metadata.warning).toContain('No EXIF geolocation or capture date');
  });
});
