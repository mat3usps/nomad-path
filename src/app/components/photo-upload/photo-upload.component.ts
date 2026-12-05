import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { ExtractedPhotoMetadata } from '../../models/nomad-record.model';
import { ExifExtractorService } from '../../services/exif-extractor.service';
import { NomadPathService } from '../../services/nomad-path.service';

interface QueuedPhoto extends ExtractedPhotoMetadata {
  queueId: string;
}

@Component({
  selector: 'app-photo-upload',
  templateUrl: './photo-upload.component.html',
  styleUrl: './photo-upload.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoUploadComponent {
  private readonly exifExtractor = inject(ExifExtractorService);
  private readonly nomadPath = inject(NomadPathService);
  private nextQueueId = 1;

  protected readonly isExtracting = signal(false);
  protected readonly queuedPhotos = signal<QueuedPhoto[]>([]);
  protected readonly activeQueueId = signal<string | null>(null);
  protected readonly statusMessage = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly label = signal('');
  protected readonly latitude = signal('');
  protected readonly longitude = signal('');
  protected readonly datetime = signal('');
  protected readonly activePhotoName = signal<string | undefined>(undefined);
  protected readonly activePhotoPreviewUrl = signal<string | undefined>(
    undefined
  );
  protected readonly activeAltitudeMeters = signal<number | undefined>(
    undefined
  );

  protected readonly validQueuedCount = computed(
    () =>
      this.queuedPhotos().filter(
        (item) =>
          item.latitude !== null &&
          item.longitude !== null &&
          Boolean(item.datetime)
      ).length
  );

  protected readonly canSubmit = computed(() => {
    const lat = Number(this.latitude());
    const lng = Number(this.longitude());
    return (
      this.label().trim().length > 0 &&
      this.latitude().trim().length > 0 &&
      this.longitude().trim().length > 0 &&
      Number.isFinite(lat) &&
      lat >= -90 &&
      lat <= 90 &&
      Number.isFinite(lng) &&
      lng >= -180 &&
      lng <= 180 &&
      this.datetime().trim().length > 0
    );
  });

  constructor() {
    effect(() => {
      const resolvedId = this.nomadPath.resolvedQueueId();
      if (!resolvedId) {
        return;
      }

      const exists = this.queuedPhotos().some(
        (item) => item.queueId === resolvedId
      );
      if (exists) {
        this.removeFromQueue(resolvedId, false);
        this.errorMessage.set(null);
        this.statusMessage.set('Added photo stop using selected map location.');
      }
    });
  }

  async onFilesSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement | null;
    const files = input?.files ? Array.from(input.files) : [];
    if (files.length === 0) {
      return;
    }

    this.isExtracting.set(true);
    this.errorMessage.set(null);
    this.statusMessage.set(null);

    try {
      const extractedList: QueuedPhoto[] = [];
      for (const file of files) {
        const metadata = await this.exifExtractor.extractMetadata(file);
        extractedList.push({
          ...metadata,
          queueId: `queue-${this.nextQueueId++}`,
        });
      }

      this.queuedPhotos.update((current) => [...current, ...extractedList]);

      if (extractedList.length > 0) {
        this.loadIntoForm(extractedList[0]);
      }

      const missingGeoPhoto = extractedList.find(
        (item) =>
          !item.hasExifGps || item.latitude === null || item.longitude === null
      );
      if (missingGeoPhoto) {
        this.nomadPath.requestLocationForPhoto({
          queueId: missingGeoPhoto.queueId,
          fileName: missingGeoPhoto.fileName,
          datetime: missingGeoPhoto.datetime,
          altitudeMeters: missingGeoPhoto.altitudeMeters,
          previewUrl: missingGeoPhoto.previewUrl,
        });
      }

      const gpsCount = extractedList.filter((item) => item.hasExifGps).length;
      this.statusMessage.set(
        `Processed ${extractedList.length} file(s): ${gpsCount} with EXIF geolocation.`
      );
    } finally {
      this.isExtracting.set(false);
      if (input) {
        input.value = '';
      }
    }
  }

  loadIntoForm(photo: QueuedPhoto): void {
    this.activeQueueId.set(photo.queueId);
    this.label.set(this.stripFileExtension(photo.fileName));
    this.latitude.set(
      photo.latitude !== null ? String(photo.latitude) : ''
    );
    this.longitude.set(
      photo.longitude !== null ? String(photo.longitude) : ''
    );
    this.datetime.set(photo.datetime ?? '');
    this.activePhotoName.set(photo.fileName);
    this.activePhotoPreviewUrl.set(photo.previewUrl || undefined);
    this.activeAltitudeMeters.set(photo.altitudeMeters ?? undefined);
    this.errorMessage.set(photo.warning);
  }

  addQueuedPhotoDirectly(photo: QueuedPhoto): void {
    if (
      photo.latitude === null ||
      photo.longitude === null ||
      !photo.datetime
    ) {
      this.loadIntoForm(photo);
      if (photo.latitude === null || photo.longitude === null) {
        this.nomadPath.requestLocationForPhoto({
          queueId: photo.queueId,
          fileName: photo.fileName,
          datetime: photo.datetime,
          altitudeMeters: photo.altitudeMeters,
          previewUrl: photo.previewUrl,
        });
      }
      return;
    }

    const record = this.nomadPath.addRecord({
      label: this.stripFileExtension(photo.fileName),
      latitude: photo.latitude,
      longitude: photo.longitude,
      datetime: photo.datetime,
      source: 'photo',
      photoName: photo.fileName,
      photoPreviewUrl: photo.previewUrl || undefined,
      altitudeMeters: photo.altitudeMeters ?? undefined,
    });

    this.removeFromQueue(photo.queueId, false);
    this.statusMessage.set(`Added "${record.label}" to the nomad path.`);
  }

  addAllValidQueued(): void {
    const current = this.queuedPhotos();
    const valid = current.filter(
      (item) =>
        item.latitude !== null &&
        item.longitude !== null &&
        Boolean(item.datetime)
    );

    if (valid.length === 0) {
      return;
    }

    for (const photo of valid) {
      this.nomadPath.addRecord({
        label: this.stripFileExtension(photo.fileName),
        latitude: photo.latitude!,
        longitude: photo.longitude!,
        datetime: photo.datetime!,
        source: 'photo',
        photoName: photo.fileName,
        photoPreviewUrl: photo.previewUrl || undefined,
        altitudeMeters: photo.altitudeMeters ?? undefined,
      });
    }

    const validIds = new Set(valid.map((item) => item.queueId));
    this.queuedPhotos.update((list) =>
      list.filter((item) => !validIds.has(item.queueId))
    );

    if (this.activeQueueId() && validIds.has(this.activeQueueId()!)) {
      this.resetForm();
    }

    this.statusMessage.set(
      `Added ${valid.length} photo record(s) to the nomad path.`
    );
  }

  removeFromQueue(queueId: string, revokeUrl = true): void {
    const target = this.queuedPhotos().find((item) => item.queueId === queueId);
    if (
      revokeUrl &&
      target?.previewUrl &&
      target.previewUrl.startsWith('blob:') &&
      typeof URL !== 'undefined' &&
      typeof URL.revokeObjectURL === 'function'
    ) {
      URL.revokeObjectURL(target.previewUrl);
    }

    this.queuedPhotos.update((list) =>
      list.filter((item) => item.queueId !== queueId)
    );

    if (this.activeQueueId() === queueId) {
      this.resetForm();
    }
  }

  onSubmit(event: Event): void {
    event.preventDefault();

    const lat = Number(this.latitude());
    const lng = Number(this.longitude());
    const trimmedLabel = this.label().trim();
    const trimmedDatetime = this.datetime().trim();

    if (
      !trimmedLabel ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      !Number.isFinite(lng) ||
      lng < -180 ||
      lng > 180 ||
      !trimmedDatetime
    ) {
      this.errorMessage.set(
        'Provide a valid label, latitude (-90 to 90), longitude (-180 to 180), and date/time.'
      );
      return;
    }

    const isFromPhoto = Boolean(this.activePhotoName());
    const created = this.nomadPath.addRecord({
      label: trimmedLabel,
      latitude: Math.round(lat * 1_000_000) / 1_000_000,
      longitude: Math.round(lng * 1_000_000) / 1_000_000,
      datetime: trimmedDatetime,
      source: isFromPhoto ? 'photo' : 'manual',
      photoName: this.activePhotoName(),
      photoPreviewUrl: this.activePhotoPreviewUrl(),
      altitudeMeters: this.activeAltitudeMeters(),
    });

    const activeId = this.activeQueueId();
    if (activeId) {
      this.removeFromQueue(activeId, false);
    } else {
      this.resetForm();
    }

    this.errorMessage.set(null);
    this.statusMessage.set(`Added "${created.label}" to the nomad path.`);
  }

  protected onLabelInput(event: Event): void {
    this.label.set((event.target as HTMLInputElement).value);
  }

  protected onLatitudeInput(event: Event): void {
    this.latitude.set((event.target as HTMLInputElement).value);
  }

  protected onLongitudeInput(event: Event): void {
    this.longitude.set((event.target as HTMLInputElement).value);
  }

  protected onDatetimeInput(event: Event): void {
    this.datetime.set((event.target as HTMLInputElement).value);
  }

  private resetForm(): void {
    this.activeQueueId.set(null);
    this.label.set('');
    this.latitude.set('');
    this.longitude.set('');
    this.datetime.set('');
    this.activePhotoName.set(undefined);
    this.activePhotoPreviewUrl.set(undefined);
    this.activeAltitudeMeters.set(undefined);
  }

  private stripFileExtension(fileName: string): string {
    return fileName.replace(/\.[^/.]+$/, '') || fileName;
  }
}
