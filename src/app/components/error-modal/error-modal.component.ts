import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

@Component({
  selector: 'app-error-modal',
  standalone: true,
  templateUrl: './error-modal.component.html',
  styleUrl: './error-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscapeKey($event)',
  },
})
export class ErrorModal implements OnDestroy {
  private static nextInstanceId = 0;

  private readonly document = inject(DOCUMENT);
  private readonly instanceId = ErrorModal.nextInstanceId++;
  private readonly dialogElement =
    viewChild<ElementRef<HTMLElement>>('dialogElement');
  private readonly closeButton =
    viewChild<ElementRef<HTMLButtonElement>>('closeButton');
  private readonly primaryActionButton =
    viewChild<ElementRef<HTMLButtonElement>>('primaryActionButton');

  private previouslyFocusedElement: HTMLElement | null = null;

  @Input() title = '';
  @Input() message = '';
  @Input() closeLabel = 'Close';
  @Input() actionLabel = '';

  @Input()
  set open(value: boolean) {
    const nextOpen = Boolean(value);
    const wasOpen = this.isOpen();
    this.isOpen.set(nextOpen);

    if (!nextOpen && wasOpen) {
      this.restoreFocus();
    }
  }

  @Output() readonly closed = new EventEmitter<void>();
  @Output() readonly action = new EventEmitter<void>();

  protected readonly isOpen = signal(true);
  protected readonly titleId = `error-modal-title-${this.instanceId}`;
  protected readonly messageId = `error-modal-message-${this.instanceId}`;

  constructor() {
    effect(() => {
      if (!this.isOpen()) {
        return;
      }

      const dialog = this.dialogElement()?.nativeElement;
      const primaryAction = this.primaryActionButton()?.nativeElement;
      const closeBtn = this.closeButton()?.nativeElement;
      const focusTarget = primaryAction ?? closeBtn ?? dialog;

      if (!focusTarget) {
        return;
      }

      const active = this.document.activeElement;
      if (
        !this.previouslyFocusedElement &&
        active instanceof HTMLElement &&
        !dialog?.contains(active)
      ) {
        this.previouslyFocusedElement = active;
      }

      if (!dialog?.contains(active)) {
        focusTarget.focus();
      }
    });
  }

  ngOnDestroy(): void {
    if (this.isOpen()) {
      this.restoreFocus();
    }
  }

  close(): void {
    if (!this.isOpen()) {
      return;
    }

    this.isOpen.set(false);
    this.closed.emit();
    this.restoreFocus();
  }

  triggerAction(): void {
    if (!this.isOpen()) {
      return;
    }

    this.isOpen.set(false);
    this.action.emit();
    this.restoreFocus();
  }

  protected onEscapeKey(event: Event): void {
    if (!this.isOpen()) {
      return;
    }

    event.preventDefault();
    this.close();
  }

  protected onDialogKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') {
      return;
    }

    const dialog = this.dialogElement()?.nativeElement;
    if (!dialog) {
      return;
    }

    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    );

    if (focusable.length === 0) {
      event.preventDefault();
      dialog.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = this.document.activeElement;

    if (event.shiftKey) {
      if (active === first || !dialog.contains(active)) {
        event.preventDefault();
        last.focus();
      }
      return;
    }

    if (active === last || !dialog.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  private restoreFocus(): void {
    const element = this.previouslyFocusedElement;
    this.previouslyFocusedElement = null;

    if (element && element.isConnected) {
      element.focus();
    }
  }
}
