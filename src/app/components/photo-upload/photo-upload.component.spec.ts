import { TestBed } from '@angular/core/testing';
import { PhotoUploadComponent } from './photo-upload.component';
import { NomadPathService } from '../../services/nomad-path.service';
import { ExifExtractorService } from '../../services/exif-extractor.service';
import { ExtractedPhotoMetadata } from '../../models/nomad-record.model';

describe('PhotoUploadComponent & NomadPathService integration', () => {
  let nomadPath: NomadPathService;
  let exifExtractor: ExifExtractorService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PhotoUploadComponent],
    }).compileComponents();

    nomadPath = TestBed.inject(NomadPathService);
    exifExtractor = TestBed.inject(ExifExtractorService);
  });

  it('extracts photo metadata into Signal form and adds a new record to the path on confirm', async () => {
    const initialCount = nomadPath.records().length;
    const mockMetadata: ExtractedPhotoMetadata = {
      fileName: 'kyoto-shrine.jpg',
      latitude: 35.0116,
      longitude: 135.7681,
      altitudeMeters: 52,
      datetime: '2026-05-10T08:15:45',
      datetimeSource: 'exif',
      hasExifGps: true,
      warning: null,
      previewUrl: '',
    };

    const extractSpy = vi
      .spyOn(exifExtractor, 'extractMetadata')
      .mockResolvedValue(mockMetadata);

    const fixture = TestBed.createComponent(PhotoUploadComponent);
    fixture.detectChanges();

    const file = new File(['dummy'], 'kyoto-shrine.jpg', { type: 'image/jpeg' });
    const fakeEvent = {
      target: { files: [file], value: 'kyoto-shrine.jpg' },
    } as unknown as Event;

    await fixture.componentInstance.onFilesSelected(fakeEvent);
    fixture.detectChanges();

    expect(extractSpy).toHaveBeenCalledWith(file);

    const host = fixture.nativeElement as HTMLElement;
    const labelInput = host.querySelector('#record-label') as HTMLInputElement;
    const latInput = host.querySelector('#record-latitude') as HTMLInputElement;
    const lngInput = host.querySelector('#record-longitude') as HTMLInputElement;
    const dtInput = host.querySelector('#record-datetime') as HTMLInputElement;
    const form = host.querySelector('form') as HTMLFormElement;

    expect(labelInput.value).toBe('kyoto-shrine');
    expect(latInput.value).toBe('35.0116');
    expect(lngInput.value).toBe('135.7681');
    expect(dtInput.value.startsWith('2026-05-10T08:15:45')).toBe(true);

    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(nomadPath.records().length).toBe(initialCount + 1);
    const added = nomadPath
      .sortedRecords()
      .find((record) => record.label === 'kyoto-shrine');
    expect(added).toBeDefined();
    expect(added?.source).toBe('photo');
    expect(added?.latitude).toBe(35.0116);
    expect(added?.longitude).toBe(135.7681);

    // Ensure zero CSS classes or inline styles in PhotoUploadComponent DOM
    expect(host.querySelectorAll('[class]').length).toBe(0);
    expect(host.querySelectorAll('[style]').length).toBe(0);
  });

  it('requests map location selection via NomadPathService when uploaded photo lacks GPS data', async () => {
    const mockNoGpsMetadata: ExtractedPhotoMetadata = {
      fileName: 'lisbon-cafe.jpg',
      latitude: null,
      longitude: null,
      altitudeMeters: null,
      datetime: '2026-05-12T09:30:00',
      datetimeSource: 'file-modified',
      hasExifGps: false,
      warning: 'No EXIF GPS coordinates found in this photo.',
      previewUrl: '',
    };

    vi.spyOn(exifExtractor, 'extractMetadata').mockResolvedValue(
      mockNoGpsMetadata
    );

    const fixture = TestBed.createComponent(PhotoUploadComponent);
    fixture.detectChanges();

    const file = new File(['dummy'], 'lisbon-cafe.jpg', { type: 'image/jpeg' });
    const fakeEvent = {
      target: { files: [file], value: 'lisbon-cafe.jpg' },
    } as unknown as Event;

    await fixture.componentInstance.onFilesSelected(fakeEvent);
    fixture.detectChanges();

    const pending = nomadPath.pendingLocationPhoto();
    expect(pending).not.toBeNull();
    expect(pending?.fileName).toBe('lisbon-cafe.jpg');
    expect(pending?.showErrorModal).toBe(true);
  });
});
