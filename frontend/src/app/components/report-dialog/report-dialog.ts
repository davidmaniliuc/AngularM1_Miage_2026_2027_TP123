import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { CatalogGame, REPORT_REASONS, Report, ReportReason } from '../../shared/models/catalog.model';
import { CatalogService } from '../../shared/services/catalog.service';

const MAX_MESSAGE_LENGTH = 500;

/**
 * Dialog to report a public catalogue sheet. Closes with the created Report.
 */
@Component({
  selector: 'app-report-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>Signaler cette fiche</h2>

    <form mat-dialog-content id="report-form" [formGroup]="form" (submit)="$event.preventDefault(); submit()">
      <p class="subject">Fiche concernée : <strong>{{ item.title }}</strong></p>

      <mat-form-field appearance="outline" class="full">
        <mat-label>Motif du signalement</mat-label>
        <mat-select formControlName="reason" data-testid="reason" required>
          @for (reason of reasons; track reason.value) {
            <mat-option [value]="reason.value">{{ reason.label }}</mat-option>
          }
        </mat-select>
        @if (form.controls.reason.hasError('required')) {
          <mat-error>Choisissez un motif</mat-error>
        }
      </mat-form-field>

      <mat-form-field appearance="outline" class="full">
        <mat-label>Précisions (facultatif)</mat-label>
        <textarea
          matInput
          formControlName="message"
          data-testid="message"
          rows="4"
          placeholder="Expliquez brièvement le problème…"
        ></textarea>
        <mat-hint align="end" class="mono">{{ form.controls.message.value.length }} / {{ maxMessageLength }}</mat-hint>
        @if (form.controls.message.hasError('maxlength')) {
          <mat-error>{{ maxMessageLength }} caractères maximum</mat-error>
        }
      </mat-form-field>

      @if (serverError()) {
        <p class="hint-error" role="alert">
          <mat-icon class="icon-fill">error</mat-icon>
          <span>{{ serverError() }}</span>
        </p>
      }
    </form>

    <div mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close [disabled]="saving()">Annuler</button>
      <button
        mat-flat-button
        type="submit"
        form="report-form"
        data-testid="submit-report"
        [disabled]="form.invalid || saving()"
      >
        {{ saving() ? 'Envoi…' : 'Signaler' }}
      </button>
    </div>
  `,
  styles: `
    form { display: grid; gap: 6px; width: min(460px, 82vw); }
    .subject { margin: 0 0 8px; font-size: 14px; color: var(--gpc-ink-soft); }
    .subject strong { color: var(--gpc-ink); }
    .full { width: 100%; }
    .hint-error {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 4px 0 0;
      padding: 8px 10px;
      border: 1px solid color-mix(in srgb, var(--mat-sys-error) 40%, transparent);
      border-radius: 3px;
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
      font-size: 13px;
    }
    .hint-error mat-icon { flex: none; font-size: 18px; width: 18px; height: 18px; color: var(--mat-sys-error); }
  `,
})
export class ReportDialogComponent {
  private readonly service = inject(CatalogService);
  private readonly dialogRef = inject(MatDialogRef<ReportDialogComponent, Report>);
  readonly item = inject<CatalogGame>(MAT_DIALOG_DATA);

  readonly reasons = REPORT_REASONS;
  readonly maxMessageLength = MAX_MESSAGE_LENGTH;
  readonly form = new FormGroup({
    reason: new FormControl<ReportReason | ''>('', { nonNullable: true, validators: [Validators.required] }),
    message: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(MAX_MESSAGE_LENGTH)] }),
  });

  readonly saving = signal(false);
  readonly serverError = signal('');

  submit(): void {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    const { reason, message } = this.form.getRawValue();
    if (!reason) return;

    this.saving.set(true);
    this.serverError.set('');
    this.service.report(this.item.id, reason, message).subscribe({
      next: (created) => {
        console.debug('[ReportDialog] Signalement envoyé', created.id);
        this.dialogRef.close(created);
      },
      error: (error) => {
        console.error('[ReportDialog] Signalement impossible', error);
        this.saving.set(false);
        this.serverError.set(
          error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
            ? error.error.message
            : "L'envoi du signalement a échoué. Réessayez.",
        );
      },
    });
  }
}
