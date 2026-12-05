import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  NomadPathLeg,
  NomadPathService,
} from '../../services/nomad-path.service';
import { ErrorModal } from '../error-modal/error-modal.component';

interface ProjectedWaypoint {
  leg: NomadPathLeg;
  x: number;
  y: number;
}

const SVG_WIDTH = 800;
const SVG_HEIGHT = 400;

@Component({
  selector: 'app-nomad-path',
  imports: [DatePipe, DecimalPipe, ErrorModal],
  templateUrl: './nomad-path.component.html',
  styleUrl: './nomad-path.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NomadPathComponent {
  private readonly nomadPath = inject(NomadPathService);
  private readonly router = inject(Router);

  protected readonly legs = this.nomadPath.pathLegs;
  protected readonly totalDistanceKm = this.nomadPath.totalDistanceKm;
  protected readonly dateRange = this.nomadPath.dateRange;
  protected readonly missingLocationPhoto = computed(() => {
    const pending = this.nomadPath.pendingLocationPhoto();
    return pending?.showErrorModal ? pending : null;
  });
  protected readonly missingLocationMessage = computed(() => {
    const pending = this.missingLocationPhoto();
    if (!pending) {
      return '';
    }
    return `The photo "${pending.fileName}" does not contain geolocation data. Choose a location on the map to place this stop, or cancel.`;
  });

  protected readonly longitudeGrid = [-120, -60, 0, 60, 120].map((lon) => ({
    lon,
    x: ((lon + 180) / 360) * SVG_WIDTH,
  }));

  protected readonly latitudeGrid = [-60, -30, 0, 30, 60].map((lat) => ({
    lat,
    y: ((90 - lat) / 180) * SVG_HEIGHT,
  }));

  protected readonly waypoints = computed<ProjectedWaypoint[]>(() =>
    this.legs().map((leg) => ({
      leg,
      x: Math.round(((leg.record.longitude + 180) / 360) * SVG_WIDTH * 10) / 10,
      y: Math.round(((90 - leg.record.latitude) / 180) * SVG_HEIGHT * 10) / 10,
    }))
  );

  protected readonly polylinePoints = computed(() =>
    this.waypoints()
      .map((point) => `${point.x},${point.y}`)
      .join(' ')
  );

  protected removeStop(id: string): void {
    this.nomadPath.removeRecord(id);
  }

  protected clearAll(): void {
    this.nomadPath.clearRecords();
  }

  protected restoreSamples(): void {
    this.nomadPath.resetSampleRecords();
  }

  protected goToMapLocationPicker(): void {
    this.nomadPath.dismissLocationErrorModal();
    void this.router.navigate(['/pick-location']);
  }

  protected cancelMissingLocation(): void {
    this.nomadPath.clearPendingLocationPhoto();
  }
}
