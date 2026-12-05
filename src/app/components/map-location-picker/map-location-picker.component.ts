import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { NomadPathService } from '../../services/nomad-path.service';

const SVG_WIDTH = 800;
const SVG_HEIGHT = 400;

@Component({
  selector: 'app-map-location-picker',
  standalone: true,
  templateUrl: './map-location-picker.component.html',
  styleUrl: './map-location-picker.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapLocationPickerComponent {
  private readonly nomadPath = inject(NomadPathService);
  private readonly router = inject(Router);
  private readonly mapSvg = viewChild<ElementRef<SVGSVGElement>>('mapSvg');

  protected readonly pendingPhoto = this.nomadPath.pendingLocationPhoto;
  protected readonly existingLegs = this.nomadPath.pathLegs;

  protected readonly label = signal('');
  protected readonly latitude = signal('');
  protected readonly longitude = signal('');
  protected readonly datetime = signal('');

  protected readonly longitudeGrid = [-120, -60, 0, 60, 120].map((lon) => ({
    lon,
    x: ((lon + 180) / 360) * SVG_WIDTH,
  }));

  protected readonly latitudeGrid = [-60, -30, 0, 30, 60].map((lat) => ({
    lat,
    y: ((90 - lat) / 180) * SVG_HEIGHT,
  }));

  protected readonly existingMarkers = computed(() =>
    this.existingLegs().map((leg) => ({
      id: leg.record.id,
      label: leg.record.label,
      x: ((leg.record.longitude + 180) / 360) * SVG_WIDTH,
      y: ((90 - leg.record.latitude) / 180) * SVG_HEIGHT,
    }))
  );

  protected readonly selectedCoordinates = computed(() => {
    const latText = this.latitude().trim();
    const lngText = this.longitude().trim();
    if (!latText || !lngText) {
      return null;
    }

    const lat = Number(latText);
    const lng = Number(lngText);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null;
    }

    return {
      latitude: Math.round(lat * 1_000_000) / 1_000_000,
      longitude: Math.round(lng * 1_000_000) / 1_000_000,
      x: Math.round(((lng + 180) / 360) * SVG_WIDTH * 10) / 10,
      y: Math.round(((90 - lat) / 180) * SVG_HEIGHT * 10) / 10,
    };
  });

  protected readonly canConfirm = computed(
    () =>
      this.label().trim().length > 0 &&
      this.selectedCoordinates() !== null &&
      this.datetime().trim().length > 0
  );

  constructor() {
    effect(() => {
      const pending = this.pendingPhoto();
      if (!pending) {
        return;
      }

      this.label.set(this.stripFileExtension(pending.fileName));
      this.datetime.set(pending.datetime ?? this.getCurrentLocalDatetime());
    });
  }

  onMapClick(event: MouseEvent): void {
    const svg = this.mapSvg()?.nativeElement;
    if (!svg) {
      return;
    }

    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }

    const normX = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const normY = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));

    const lng = Math.round((normX * 360 - 180) * 10_000) / 10_000;
    const lat = Math.round((90 - normY * 180) * 10_000) / 10_000;

    this.latitude.set(String(lat));
    this.longitude.set(String(lng));
  }

  onMapKeydown(event: KeyboardEvent): void {
    const step = event.shiftKey ? 10 : 1;
    const current = this.selectedCoordinates() ?? { latitude: 0, longitude: 0 };

    let nextLat = current.latitude;
    let nextLng = current.longitude;

    switch (event.key) {
      case 'ArrowUp':
        nextLat = Math.min(90, current.latitude + step);
        break;
      case 'ArrowDown':
        nextLat = Math.max(-90, current.latitude - step);
        break;
      case 'ArrowRight':
        nextLng = Math.min(180, current.longitude + step);
        break;
      case 'ArrowLeft':
        nextLng = Math.max(-180, current.longitude - step);
        break;
      case 'Enter':
      case ' ':
        break;
      default:
        return;
    }

    event.preventDefault();
    this.latitude.set(String(Math.round(nextLat * 10_000) / 10_000));
    this.longitude.set(String(Math.round(nextLng * 10_000) / 10_000));
  }

  onConfirm(event: Event): void {
    event.preventDefault();
    const coords = this.selectedCoordinates();
    const trimmedLabel = this.label().trim();
    const trimmedDatetime = this.datetime().trim();

    if (!coords || !trimmedLabel || !trimmedDatetime) {
      return;
    }

    this.nomadPath.confirmPendingLocation({
      label: trimmedLabel,
      latitude: coords.latitude,
      longitude: coords.longitude,
      datetime: trimmedDatetime,
    });
    void this.router.navigate(['/']);
  }

  cancel(): void {
    this.nomadPath.clearPendingLocationPhoto();
    void this.router.navigate(['/']);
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

  private stripFileExtension(fileName: string): string {
    return fileName.replace(/\.[^/.]+$/, '') || fileName;
  }

  private getCurrentLocalDatetime(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
  }
}
