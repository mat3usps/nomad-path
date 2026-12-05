export type NomadRecordSource = 'photo' | 'manual' | 'sample';

export interface NomadRecord {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  datetime: string;
  source: NomadRecordSource;
  photoName?: string;
  photoPreviewUrl?: string;
  altitudeMeters?: number;
}

export interface ExtractedPhotoMetadata {
  fileName: string;
  latitude: number | null;
  longitude: number | null;
  altitudeMeters: number | null;
  datetime: string | null;
  datetimeSource: 'exif' | 'file-modified' | 'none';
  hasExifGps: boolean;
  warning: string | null;
  previewUrl: string;
}
