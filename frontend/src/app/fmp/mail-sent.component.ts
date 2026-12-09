import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertsService } from '../shared/alert/alerts.service';

@Component({
    selector: 'mail-sent',
    templateUrl: './mail-sent.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: true,
})
export class MailSentComponent implements OnInit, OnDestroy {
    private alertsService = inject(AlertsService);
    private router = inject(Router);
    activatedRoute = inject(ActivatedRoute);

    public email: string | null = null;

    public ngOnInit() {
        const email = this.activatedRoute.snapshot.paramMap.get('email');
        if (!email) {
            void this.router.navigate(['/not-found']);
            return;
        }
        this.email = email;
        this.alertsService.setGlobalSuccess('Success!');
    }

    public ngOnDestroy() {
        this.alertsService.clearAlertMessages();
    }
}
