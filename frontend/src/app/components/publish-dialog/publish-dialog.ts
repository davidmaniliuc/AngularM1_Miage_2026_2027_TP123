import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { CatalogGame, RIGHTS_DECLARATION } from '../../shared/models/catalog.model';
import { Game } from '../../shared/models/game.model';
import { CatalogService } from '../../shared/services/catalog.service';

const MIN_RIGHTS_SOURCE = 3;
const MAX_RIGHTS_SOURCE = 500;

function trimmedLength(min: number, max: number) {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    const length = control.value.trim().length;
    if (length === 0) return { required: true };
    if (length < min) return { minlength: { requiredLength: min, actualLength: length } };
    if (length > max) return { maxlength: { requiredLength: max, actualLength: length } };
    return null;
  };
}

/**
 * Dialog to publish one of my games to the public catalogue. Requires checking
 * RIGHTS_DECLARATION and filling in where distribution permission comes from.
 * Closes with the created CatalogGame.
 */
@Component({
  selector: 'app-publish-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  template: `
    <h2 mat-dialog-title>Publier dans le catalogue</h2>

    <form mat-dialog-content id="publish-form" [formGroup]="form" (submit)="$event.preventDefault(); submit()">
      <p class="note">
        La fiche, la pochette et le fichier du jeu deviennent visibles par tous les comptes. Vos BIOS, sauvegardes et
        statut de test restent privés.
      </p>

      <mat-form-field appearance="outline" class="full">
        <mat-label>D'où vient l'autorisation de partager</mat-label>
        <textarea
          matInput
          formControlName="rightsSource"
          data-testid="rights-source"
          rows="3"
          required
          placeholder="Ex. : homebrew sous licence CC BY 4.0, lien vers la page de l'auteur…"
        ></textarea>
        <mat-hint align="end" class="mono">
          {{ form.controls.rightsSource.value.trim().length }} / {{ maxRightsSource }}
        </mat-hint>
        @if (form.controls.rightsSource.hasError('required')) {
          <mat-error>Indiquez d'où vient l'autorisation de partager</mat-error>
        } @else if (form.controls.rightsSource.hasError('minlength')) {
          <mat-error>{{ minRightsSource }} caractères minimum</mat-error>
        } @else if (form.controls.rightsSource.hasError('maxlength')) {
          <mat-error>{{ maxRightsSource }} caractères maximum</mat-error>
        }
      </mat-form-field>

      <mat-checkbox formControlName="rightsConfirmed" data-testid="rights-checkbox" class="declaration">
        {{ rightsDeclaration }}
      </mat-checkbox>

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
        form="publish-form"
        data-testid="confirm-publish"
        [disabled]="form.invalid || saving()"
      >
        {{ saving() ? 'Publication…' : 'Publier' }}
      </button>
    </div>
  `,
  styles: `
    form { display: grid; gap: 10px; width: min(480px, 84vw); }
    .note {
      margin: 0 0 4px;
      padding: 10px 12px;
      border: 1px solid var(--gpc-edge-soft);
      border-radius: 3px;
      background: var(--gpc-case);
      color: var(--gpc-ink-soft);
      font-size: 13.5px;
      line-height: 1.45;
    }
    .full { width: 100%; }
    .declaration { margin: 2px 0 4px; }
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
export class PublishDialogComponent {
  private readonly service = inject(CatalogService);
  private readonly dialogRef = inject(MatDialogRef<PublishDialogComponent, CatalogGame>);
  readonly game = inject<Game>(MAT_DIALOG_DATA);

  readonly rightsDeclaration = RIGHTS_DECLARATION;
  readonly minRightsSource = MIN_RIGHTS_SOURCE;
  readonly maxRightsSource = MAX_RIGHTS_SOURCE;

  readonly form = new FormGroup({
    rightsSource: new FormControl('', {
      nonNullable: true,
      validators: [trimmedLength(MIN_RIGHTS_SOURCE, MAX_RIGHTS_SOURCE)],
    }),
    rightsConfirmed: new FormControl(false, {
      nonNullable: true,
      validators: [Validators.requiredTrue],
    }),
  });

  readonly saving = signal(false);
  readonly serverError = signal('');

  submit(): void {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    const rightsSource = this.form.controls.rightsSource.value.trim();
    this.saving.set(true);
    this.serverError.set('');
    this.service.publish(this.game.id, rightsSource).subscribe({
      next: (published) => {
        console.debug('[PublishDialog] Jeu publié', published.id);
        this.dialogRef.close(published);
      },
      error: (error) => {
        console.error('[PublishDialog] Publication impossible', error);
        this.saving.set(false);
        this.serverError.set(
          error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
            ? error.error.message
            : 'La publication a échoué. Réessayez.',
        );
      },
    });
  }
}
