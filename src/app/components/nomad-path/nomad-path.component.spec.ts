import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { routes } from '../../app.routes';
import { NomadPathComponent } from './nomad-path.component';
import { NomadPathService } from '../../services/nomad-path.service';

describe('NomadPathComponent', () => {
  let nomadPath: NomadPathService;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NomadPathComponent],
      providers: [provideRouter(routes)],
    }).compileComponents();

    nomadPath = TestBed.inject(NomadPathService);
    router = TestBed.inject(Router);
  });

  it('renders chronological path records and SVG route without classes or inline styles', () => {
    nomadPath.clearRecords();
    nomadPath.addRecord({
      label: 'Tokyo',
      latitude: 35.6762,
      longitude: 139.6503,
      datetime: '2026-08-02T12:00:00',
      source: 'photo',
      photoName: 'tokyo.jpg',
    });
    nomadPath.addRecord({
      label: 'Seoul',
      latitude: 37.5665,
      longitude: 126.978,
      datetime: '2026-08-01T09:00:00',
      source: 'manual',
    });

    const fixture = TestBed.createComponent(NomadPathComponent);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const headings = Array.from(host.querySelectorAll('ol li h3')).map((el) =>
      el.textContent?.trim()
    );

    expect(headings).toEqual(['Stop #1: Seoul', 'Stop #2: Tokyo']);
    expect(host.querySelector('svg polyline')).toBeTruthy();
    expect(host.querySelectorAll('svg circle').length).toBe(2);
    expect(nomadPath.totalDistanceKm()).toBeGreaterThan(1100);

    expect(host.querySelectorAll('[class]').length).toBe(0);
    expect(host.querySelectorAll('[style]').length).toBe(0);
  });

  it('opens ErrorModal when a photo lacks geolocation and supports cancel or redirecting to map picker', async () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(NomadPathComponent);
    fixture.detectChanges();

    nomadPath.requestLocationForPhoto({
      queueId: 'queue-1',
      fileName: 'cafe-no-gps.jpg',
      datetime: '2026-07-01T10:00:00',
      altitudeMeters: null,
      previewUrl: '',
    });
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const dialog = host.querySelector('[role="alertdialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('cafe-no-gps.jpg');

    const cancelBtn = host.querySelector(
      '.error-modal-action-close'
    ) as HTMLButtonElement;
    cancelBtn.click();
    fixture.detectChanges();

    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
    expect(nomadPath.pendingLocationPhoto()).toBeNull();
    expect(navigateSpy).not.toHaveBeenCalled();

    nomadPath.requestLocationForPhoto({
      queueId: 'queue-2',
      fileName: 'beach-no-gps.jpg',
      datetime: '2026-07-02T14:00:00',
      altitudeMeters: null,
      previewUrl: '',
    });
    fixture.detectChanges();

    const chooseOnMapBtn = host.querySelector(
      '.error-modal-action-primary'
    ) as HTMLButtonElement;
    chooseOnMapBtn.click();
    fixture.detectChanges();

    expect(navigateSpy).toHaveBeenCalledWith(['/pick-location']);
    expect(nomadPath.pendingLocationPhoto()?.showErrorModal).toBe(false);
    expect(nomadPath.pendingLocationPhoto()?.fileName).toBe('beach-no-gps.jpg');
  });
});
