import { computed, Injectable, signal } from '@angular/core';
import { NomadRecord } from '../models/nomad-record.model';

export interface NomadPathLeg {
  index: number;
  record: NomadRecord;
  distanceFromPreviousKm: number;
  cumulativeDistanceKm: number;
}

export interface PendingLocationPhoto {
  queueId?: string;
  fileName: string;
  datetime: string | null;
  altitudeMeters: number | null;
  previewUrl: string;
  showErrorModal: boolean;
}

const INITIAL_RECORDS: NomadRecord[] = [
  {
    id: 'seed-1',
    label: 'Lisbon, Portugal',
    latitude: 38.7223,
    longitude: -9.1393,
    datetime: '2026-03-04T09:15:00',
    source: 'sample',
  },
  {
    id: 'seed-2',
    label: 'Marrakech, Morocco',
    latitude: 31.6295,
    longitude: -7.9811,
    datetime: '2026-04-12T17:40:00',
    source: 'sample',
  },
  {
    id: 'seed-3',
    label: 'Tbilisi, Georgia',
    latitude: 41.7151,
    longitude: 44.8271,
    datetime: '2026-06-21T11:20:00',
    source: 'sample',
  },
  {
    id: 'seed-4',
    label: 'Chiang Mai, Thailand',
    latitude: 18.7883,
    longitude: 98.9853,
    datetime: '2026-09-08T15:05:00',
    source: 'sample',
  },
];

@Injectable({
  providedIn: 'root',
})
export class NomadPathService {
  private readonly _records = signal<NomadRecord[]>(INITIAL_RECORDS);
  private readonly _pendingLocationPhoto =
    signal<PendingLocationPhoto | null>(null);
  private readonly _resolvedQueueId = signal<string | null>(null);
  private nextId = 1;

  readonly records = this._records.asReadonly();
  readonly pendingLocationPhoto = this._pendingLocationPhoto.asReadonly();
  readonly resolvedQueueId = this._resolvedQueueId.asReadonly();

  readonly sortedRecords = computed(() =>
    [...this._records()].sort((a, b) => a.datetime.localeCompare(b.datetime))
  );

  readonly pathLegs = computed<NomadPathLeg[]>(() => {
    const ordered = this.sortedRecords();
    let cumulative = 0;

    return ordered.map((record, index) => {
      const previous = index > 0 ? ordered[index - 1] : null;
      const segmentKm = previous
        ? haversineDistanceKm(
            previous.latitude,
            previous.longitude,
            record.latitude,
            record.longitude
          )
        : 0;
      cumulative += segmentKm;

      return {
        index: index + 1,
        record,
        distanceFromPreviousKm: Math.round(segmentKm * 10) / 10,
        cumulativeDistanceKm: Math.round(cumulative * 10) / 10,
      };
    });
  });

  readonly totalDistanceKm = computed(() => {
    const legs = this.pathLegs();
    return legs.length > 0 ? legs[legs.length - 1].cumulativeDistanceKm : 0;
  });

  readonly dateRange = computed<{ start: string; end: string } | null>(() => {
    const ordered = this.sortedRecords();
    if (ordered.length === 0) {
      return null;
    }
    return {
      start: ordered[0].datetime,
      end: ordered[ordered.length - 1].datetime,
    };
  });

  addRecord(input: Omit<NomadRecord, 'id'>): NomadRecord {
    const created: NomadRecord = {
      ...input,
      id: `record-${this.nextId++}`,
    };
    this._records.update((current) => [...current, created]);
    return created;
  }

  removeRecord(id: string): void {
    const target = this._records().find((record) => record.id === id);
    if (
      target?.photoPreviewUrl &&
      target.photoPreviewUrl.startsWith('blob:') &&
      typeof URL !== 'undefined' &&
      typeof URL.revokeObjectURL === 'function'
    ) {
      URL.revokeObjectURL(target.photoPreviewUrl);
    }
    this._records.update((current) =>
      current.filter((record) => record.id !== id)
    );
  }

  clearRecords(): void {
    for (const record of this._records()) {
      if (
        record.photoPreviewUrl &&
        record.photoPreviewUrl.startsWith('blob:') &&
        typeof URL !== 'undefined' &&
        typeof URL.revokeObjectURL === 'function'
      ) {
        URL.revokeObjectURL(record.photoPreviewUrl);
      }
    }
    this._records.set([]);
  }

  resetSampleRecords(): void {
    this.clearRecords();
    this._records.set(INITIAL_RECORDS);
  }

  requestLocationForPhoto(
    photo: Omit<PendingLocationPhoto, 'showErrorModal'>
  ): void {
    this._pendingLocationPhoto.set({
      ...photo,
      showErrorModal: true,
    });
  }

  dismissLocationErrorModal(): void {
    this._pendingLocationPhoto.update((current) =>
      current ? { ...current, showErrorModal: false } : null
    );
  }

  clearPendingLocationPhoto(): void {
    this._pendingLocationPhoto.set(null);
  }

  confirmPendingLocation(details: {
    label: string;
    latitude: number;
    longitude: number;
    datetime: string;
  }): NomadRecord {
    const pending = this._pendingLocationPhoto();
    const created = this.addRecord({
      label: details.label,
      latitude: details.latitude,
      longitude: details.longitude,
      datetime: details.datetime,
      source: pending ? 'photo' : 'manual',
      photoName: pending?.fileName,
      photoPreviewUrl: pending?.previewUrl || undefined,
      altitudeMeters: pending?.altitudeMeters ?? undefined,
    });

    if (pending?.queueId) {
      this._resolvedQueueId.set(pending.queueId);
    }
    this._pendingLocationPhoto.set(null);
    return created;
  }
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const earthRadiusKm = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusKm * c;
}
