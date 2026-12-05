import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ErrorModal } from './error-modal.component';

@Component({
  standalone: true,
  imports: [ErrorModal],
  template: `
    <button type="button" id="trigger-btn">Open</button>
    @if (showModal()) {
      <app-error-modal
        [title]="title"
        [message]="message"
        (closed)="onClosed()"
      />
    }
  `,
})
class TestHostComponent {
  readonly showModal = signal(false);
  title = 'Upload Failed';
  message = 'Could not read EXIF metadata from the selected file.';
  closedCount = 0;

  onClosed(): void {
    this.closedCount++;
    this.showModal.set(false);
  }
}

describe('ErrorModal', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ErrorModal, TestHostComponent],
    }).compileComponents();
  });

  it('renders title and message with proper WAI-ARIA attributes', () => {
    const fixture = TestBed.createComponent(ErrorModal);
    fixture.componentInstance.title = 'Connection Error';
    fixture.componentInstance.message = 'Unable to reach the server.';
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const dialog = host.querySelector('[role="alertdialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');

    const titleId = dialog?.getAttribute('aria-labelledby');
    const messageId = dialog?.getAttribute('aria-describedby');
    expect(titleId).toBeTruthy();
    expect(messageId).toBeTruthy();

    const titleEl = host.querySelector(`#${titleId}`);
    const messageEl = host.querySelector(`#${messageId}`);
    expect(titleEl?.textContent?.trim()).toBe('Connection Error');
    expect(messageEl?.textContent?.trim()).toBe('Unable to reach the server.');

    const iconClose = host.querySelector('.error-modal-icon-close');
    expect(iconClose?.getAttribute('aria-label')).toBe('Close');
  });

  it('closes and emits closed when clicking the footer close button', () => {
    const fixture = TestBed.createComponent(ErrorModal);
    const closedSpy = vi.fn();
    fixture.componentInstance.closed.subscribe(closedSpy);
    fixture.componentInstance.title = 'Error';
    fixture.componentInstance.message = 'Something went wrong.';
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const closeBtn = host.querySelector(
      '.error-modal-action-close'
    ) as HTMLButtonElement;
    closeBtn.click();
    fixture.detectChanges();

    expect(closedSpy).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('closes and emits closed when clicking the header icon close button', () => {
    const fixture = TestBed.createComponent(ErrorModal);
    const closedSpy = vi.fn();
    fixture.componentInstance.closed.subscribe(closedSpy);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const iconCloseBtn = host.querySelector(
      '.error-modal-icon-close'
    ) as HTMLButtonElement;
    iconCloseBtn.click();
    fixture.detectChanges();

    expect(closedSpy).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('closes and emits closed when pressing the Escape key', () => {
    const fixture = TestBed.createComponent(ErrorModal);
    const closedSpy = vi.fn();
    fixture.componentInstance.closed.subscribe(closedSpy);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[role="alertdialog"]')).not.toBeNull();

    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    fixture.detectChanges();

    expect(closedSpy).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('moves focus into the modal on open, traps Tab, and restores focus on close', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const triggerBtn = host.querySelector('#trigger-btn') as HTMLButtonElement;
    triggerBtn.focus();
    expect(document.activeElement).toBe(triggerBtn);

    fixture.componentInstance.showModal.set(true);
    fixture.detectChanges();

    const dialog = host.querySelector('[role="alertdialog"]') as HTMLElement;
    const iconCloseBtn = host.querySelector(
      '.error-modal-icon-close'
    ) as HTMLButtonElement;
    const actionCloseBtn = host.querySelector(
      '.error-modal-action-close'
    ) as HTMLButtonElement;

    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(actionCloseBtn);

    // Tab from last focusable element wraps to first
    dialog.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })
    );
    expect(document.activeElement).toBe(iconCloseBtn);

    // Shift+Tab from first focusable element wraps to last
    dialog.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
      })
    );
    expect(document.activeElement).toBe(actionCloseBtn);

    // Pressing Escape closes modal and restores focus to triggerBtn
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    fixture.detectChanges();

    expect(fixture.componentInstance.closedCount).toBe(1);
    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.activeElement).toBe(triggerBtn);
  });

  it('emits action and closes when clicking the primary action button', () => {
    const fixture = TestBed.createComponent(ErrorModal);
    const actionSpy = vi.fn();
    const closedSpy = vi.fn();
    fixture.componentInstance.actionLabel = 'Choose on map';
    fixture.componentInstance.closeLabel = 'Cancel';
    fixture.componentInstance.action.subscribe(actionSpy);
    fixture.componentInstance.closed.subscribe(closedSpy);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const primaryBtn = host.querySelector(
      '.error-modal-action-primary'
    ) as HTMLButtonElement;
    expect(primaryBtn.textContent?.trim()).toBe('Choose on map');

    primaryBtn.click();
    fixture.detectChanges();

    expect(actionSpy).toHaveBeenCalledTimes(1);
    expect(closedSpy).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
  });
});
