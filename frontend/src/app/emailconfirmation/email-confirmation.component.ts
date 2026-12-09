import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoadingIndicatorComponent } from '../shared/loadingindicator/loading-indicator.component';
import { EmailConfirmationService } from './email-confirmation.service';

@Component({
    selector: 'email-confirmation',
    templateUrl: './email-confirm.component.html',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [LoadingIndicatorComponent],
})
export class EmailConfirmationComponent implements OnInit {
    emailConfirmationService = inject(EmailConfirmationService);
    activatedRoute = inject(ActivatedRoute);
    router = inject(Router);

    public token: string | null = null;
    public validEmail: boolean = false;
    public loading: boolean = true;

    public ngOnInit() {
        const token = this.activatedRoute.snapshot.queryParamMap.get('t');
        if (!token) {
            void this.router.navigate(['/not-found']);
            return;
        }
        this.token = token;

        this.emailConfirmationService.confirmEmail(this.token).subscribe({
            next: () => {
                this.loading = false;
                this.validEmail = true;
            },
            error: () => {
                this.loading = false;
            },
        });
    }
}
