import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertsService } from '../shared/alert/alerts.service';

@Component({
    selector: 'sso-added',
    templateUrl: './sso-added.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: true,
})
export class SsoAddedComponent implements OnInit, OnDestroy {
    private activatedRoute = inject(ActivatedRoute);
    private alertsService = inject(AlertsService);
    router = inject(Router);

    public mntnerKey: string | null = null;
    public user: any;

    public ngOnInit() {
        const paramMap = this.activatedRoute.snapshot.paramMap;
        const mntnerKey = paramMap.get('mntnerKey');
        if (!mntnerKey) {
            void this.router.navigate(['/not-found']);
            return;
        }
        this.mntnerKey = mntnerKey;
        this.user = paramMap.get('user');
        this.alertsService.setGlobalSuccess('Success!');
    }

    public ngOnDestroy() {
        this.alertsService.clearAlertMessages();
    }
}
