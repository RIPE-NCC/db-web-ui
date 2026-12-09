import { ChangeDetectionStrategy, Component, OnDestroy, inject } from '@angular/core';
import { IUserInfoOrganisation } from '../dropdown/org-data-type.model';
import { OrgDropDownSharedService } from '../dropdown/org-drop-down-shared.service';

@Component({
    selector: 'certificate-info',
    templateUrl: './certificate-info.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: true,
})
export class CertificateInfoComponent implements OnDestroy {
    private orgDropDownSharedService = inject(OrgDropDownSharedService);

    member!: boolean;
    subscription: any;

    constructor() {
        this.subscription = this.orgDropDownSharedService.selectedOrgChanged$.subscribe((selected: IUserInfoOrganisation) => {
            this.isMemberOrg(selected);
        });
    }

    ngOnDestroy() {
        this.subscription.unsubscribe();
    }

    private isMemberOrg(selectedOrg: IUserInfoOrganisation) {
        if (selectedOrg) {
            this.member = !!selectedOrg?.orgObjectId && selectedOrg.roles.includes('LIR');
        } else {
            this.member = false;
        }
    }
}
