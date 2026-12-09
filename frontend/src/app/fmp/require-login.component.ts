import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

@Component({
    selector: 'require-login',
    templateUrl: './require-login.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: true,
})
export class RequireLoginComponent implements OnInit {
    private activatedRoute = inject(ActivatedRoute);

    public loginUrl: string | undefined;

    public ngOnInit() {
        this.loginUrl = this.getLoginUrl();
    }

    private getLoginUrl(): string {
        return (
            '/db-web-ui/oauth2/authorization/keycloak?next=' +
            encodeURIComponent(location.origin + '/db-web-ui/fmp/' + this.getReturnUrlForForgotMaintainerPassword())
        );
    }

    private getReturnUrlForForgotMaintainerPassword() {
        if (this.activatedRoute.snapshot.queryParamMap.has('mntnerKey')) {
            return (
                'change-auth?mntnerKey=' +
                this.activatedRoute.snapshot.queryParamMap.get('mntnerKey') +
                '&voluntary=' +
                Boolean(this.activatedRoute.snapshot.queryParamMap.get('voluntary'))
            );
        } else {
            return '';
        }
    }
}
