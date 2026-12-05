import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { routes } from '../../app.routes';
import { NomadPathService } from '../../services/nomad-path.service';
import { MapLocationPickerComponent } from './map-location-picker.component';

describe('MapLocationPickerComponent', () => {
  let nomadPath: NomadPathService;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MapLocationPickerComponent],
      providers: [provideRouter(routes)],
    }).compileComponents();

    nomadPath = TestBed.inject(NomadPathService);
    router = TestBed.inject(Router);
  });

  it('allows picking coordinates on the map and confirms adding the pending photo to NomadPath', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const initialCount = nomadPath.records().length;

    nomadPath.requestLocationForPhoto({
      queueId: 'queue-99',
      fileName: 'patagonia-trail.jpg',
      datetime: '2026-10-05T11:15:00',
      altitudeMeters: null,
      previewUrl: '',
    });
    nomadPath.dismissLocationErrorModal();

    const fixture = TestBed.createComponent(MapLocationPickerComponent);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const svg = host.querySelector('svg.picker-map') as SVGSVGElement;
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 800,
      height: 400,
      right: 800,
      bottom: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    svg.dispatchEvent(
      new MouseEvent('click', { clientX: 400, clientY: 200, bubbles: true })
    );
    fixture.detectChanges();

    const status = host.querySelector('[role="status"]');
    expect(status?.textContent).toContain('Selected location: 0, 0');

    const form = host.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(nomadPath.records().length).toBe(initialCount + 1);
    const added = nomadPath
      .records()
      .find((record) => record.label === 'patagonia-trail');
    expect(added).toBeDefined();
    expect(added?.latitude).toBe(0);
    expect(added?.longitude).toBe(0);
    expect(added?.source).toBe('photo');
    expect(nomadPath.pendingLocationPhoto()).toBeNull();
    expect(navigateSpy).toHaveBeenCalledWith(['/']);
  });

  it('supports keyboard coordinate selection and cancellation back to NomadPath', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const initialCount = nomadPath.records().length;

    nomadPath.requestLocationForPhoto({
      fileName: 'unknown-spot.jpg',
      datetime: '2026-10-06T08:00:00',
      altitudeMeters: null,
      previewUrl: '',
    });

    const fixture = TestBed.createComponent(MapLocationPickerComponent);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const svg = host.querySelector('svg.picker-map') as SVGSVGElement;
    svg.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowUp',
        shiftKey: true,
        bubbles: true,
      })
    );
    fixture.detectChanges();

    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Selected location: 10, 0'
    );

    const cancelBtn = host.querySelector(
      '.picker-cancel-btn'
    ) as HTMLButtonElement;
    cancelBtn.click();
    fixture.detectChanges();

    expect(nomadPath.records().length).toBe(initialCount);
    expect(nomadPath.pendingLocationPhoto()).toBeNull();
    expect(navigateSpy).toHaveBeenCalledWith(['/']);
  });
});
