import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { ActivatedRoute, Router } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { CookieService } from 'ngx-cookie-service';
import { Subscription } from 'rxjs';
import { IUserInfoOrganisation, IUserInfoRegistration } from '../../dropdown/org-data-type.model';
import { OrgDropDownSharedService } from '../../dropdown/org-drop-down-shared.service';
import { Labels } from '../../label.constants';
import { PropertiesService } from '../../properties.service';
import { AlertsService } from '../../shared/alert/alerts.service';
import { FlagComponent, IFlag } from '../../shared/flag/flag.component';
import { LoadingIndicatorComponent } from '../../shared/loadingindicator/loading-indicator.component';
import { NameFormatterComponent } from '../../shared/name-formatter.component';
import { WhoisResourcesService } from '../../shared/whois-resources.service';
import { IAttributeModel, IWhoisObjectModel, IWhoisResponseModel } from '../../shared/whois-response-type.model';
import { MntnerService } from '../../updatesweb/mntner.service';
import { ModalDeleteObjectComponent } from '../../updatesweb/modal-delete-object.component';
import { PreferenceService } from '../../updatesweb/preference.service';
import { RestService } from '../../updatesweb/rest.service';
import { MaintainersEditorComponent } from '../../whois-object/maintainers-editor.component';
import { WhoisObjectEditorComponent } from '../../whois-object/whois-object-editor.component';
import { WhoisObjectTextEditorComponent } from '../../whois-object/whois-object-text-editor.component';
import { WhoisObjectViewerComponent } from '../../whois-object/whois-object-viewer.component';
import { AssociatedObjectsComponent } from '../associatedobjects/associated-objects.component';
import { HierarchySelectorComponent } from '../hierarchyselector/hierarchy-selector.component';
import { HierarchySelectorService } from '../hierarchyselector/hierarchy-selector.service';
import { IpUsageComponent } from '../ip-usage.component';
import { MoreSpecificsComponent } from '../morespecifics/more-specifics.component';
import { RefreshComponent } from '../refresh/refresh.component';
import { ResourceStatusService } from '../resource-status.service';
import { IResourceDetailsResponseModel, IResourceTickets } from '../resource-type.model';
import { ResourcesDataService } from '../resources-data.service';

@Component({
    selector: 'resource-details',
    templateUrl: './resource-details.component.html',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
        NameFormatterComponent,
        FlagComponent,
        NgClass,
        HierarchySelectorComponent,
        IpUsageComponent,
        MatButton,
        LoadingIndicatorComponent,
        WhoisObjectViewerComponent,
        MaintainersEditorComponent,
        WhoisObjectEditorComponent,
        WhoisObjectTextEditorComponent,
        RefreshComponent,
        MoreSpecificsComponent,
        AssociatedObjectsComponent,
    ],
})
export class ResourceDetailsComponent implements OnDestroy {
    private cookies = inject(CookieService);
    private modalService = inject(NgbModal);
    private mntnerService = inject(MntnerService);
    private properties = inject(PropertiesService);
    private resourceStatusService = inject(ResourceStatusService);
    private resourcesDataService = inject(ResourcesDataService);
    private hierarchySelectorService = inject(HierarchySelectorService);
    private restService = inject(RestService);
    private orgDropDownSharedService = inject(OrgDropDownSharedService);
    private activatedRoute = inject(ActivatedRoute);
    private whoisResourcesService = inject(WhoisResourcesService);
    private alertsService = inject(AlertsService);
    private router = inject(Router);
    private preferenceService = inject(PreferenceService);

    whoisObject: IWhoisObjectModel | undefined;

    resource: any;
    flags: IFlag[] = [];
    show = {
        editor: false,
        viewer: true,
    };

    showUsage: boolean | undefined;

    sponsored = false;
    isEditing = false;
    isDeletable = false;
    isWebEditingMode = true; // alternative is text editor mode
    ipanalyserRedirect = false;
    loadingResource: boolean = false; // true until resources are loaded to tabs
    showRefreshButton: boolean = false;

    private orgId: string | undefined;
    objectName!: string;
    objectType!: string;
    source!: string;
    private subscriptions: any[] = [];

    constructor() {
        const router = this.router;

        const orgSubs: Subscription = this.orgDropDownSharedService.selectedOrgChanged$.subscribe((selected: IUserInfoOrganisation) => {
            const selectedId = this.cookies.get('activeMembershipId');
            if (selected && selectedId) {
                if (selectedId.indexOf('org:') === 0) {
                    if ('org:' + selected.orgObjectId === selectedId) {
                        return;
                    }
                } else if ((selected as IUserInfoRegistration).membershipId + '' === selectedId) {
                    return;
                }
            }
            void router.navigate(['myresources/overview']);
        });
        const routeSubs = this.activatedRoute.params.subscribe(() => {
            this.isEditing = false;
            this.isDeletable = false;
            this.init();
        });
        this.subscriptions.push(routeSubs);
        this.subscriptions.push(orgSubs);
    }

    ngOnDestroy() {
        this.subscriptions.forEach((s) => s.unsubscribe());
        this.alertsService.clearAlertMessages();
    }

    init() {
        this.flags = [];
        if (this.alertsService) {
            this.alertsService.clearAlertMessages();
        }
        this.show = {
            editor: false,
            viewer: true,
        };
        const paramMap = this.activatedRoute.snapshot.paramMap;
        this.objectName = decodeURIComponent(paramMap.get('objectName') ?? '');
        this.objectType = (paramMap.get('objectType') ?? '').toLowerCase();
        this.sponsored = paramMap.get('sponsored') === 'true';
        const queryParamMap = this.activatedRoute.snapshot.queryParamMap;
        const alertMessage = queryParamMap.get('alertMessage');
        if (alertMessage) {
            this.alertsService.addGlobalInfo(alertMessage);
        }
        this.loadingResource = true;
        this.showRefreshButton = false;

        this.resourcesDataService.fetchResource(this.objectName, this.objectType).subscribe({
            next: (response: IResourceDetailsResponseModel) => {
                this.loadingResource = false;
                this.whoisObject = response.object;
                this.showRefreshButton = false;

                this.source = this.whoisObject?.source?.id ?? this.properties.SOURCE;

                // should only be one
                const existingResource = response.resources?.[0];

                if (existingResource) {
                    this.resource = existingResource;
                } else if (this.whoisObject) {
                    const primaryKey = this.whoisObject['primary-key']?.attribute?.[0];

                    if (!primaryKey) {
                        this.showRefreshButton = true;
                        return;
                    }
                    this.resource = {
                        orgName: '',
                        resource: primaryKey.value,
                        type: this.objectType,
                    };
                }
                let hasRipeMaintainer = false;
                for (const attr of this.whoisObject?.attributes?.attribute ?? []) {
                    if (attr.name === 'status') {
                        this.addFlag(attr.value, attr.name);
                        this.showUsage = this.resource.usage && this.resourceStatusService.isResourceWithUsage(this.objectType, attr.value);
                    } else if (attr.name === 'netname' || attr.name === 'as-name') {
                        this.addFlag(attr.value, attr.name);
                    } else if (attr.name === 'org') {
                        this.orgId = attr.value;
                    } else if (attr.name === 'mnt-by' && !hasRipeMaintainer) {
                        if (this.mntnerService.isNccMntner(attr.value)) {
                            hasRipeMaintainer = true;
                        }
                    }
                }
                if (hasRipeMaintainer && typeof this.orgId === 'string' && !this.sponsored) {
                    this.getTicketsAndDates();
                }
                if (!hasRipeMaintainer && response.notUnderContract) {
                    this.addFlag(Labels['flag.noContract.text'], Labels['flag.noContract.title'], 'orange');
                }
                if (response.sponsoredByOther) {
                    this.addFlag(Labels['flag.otherSponsor.text'], Labels['flag.otherSponsor.title'], 'orange');
                }
                if (response.sponsored) {
                    this.addFlag(Labels['flag.sponsored.text'], Labels['flag.sponsored.title'], 'orange');
                }
                if (this.resource.iRR) {
                    this.addFlag(Labels['flag.iRR.text'], Labels['flag.iRR.title'], 'green');
                }
                if (this.resource.rDNS) {
                    this.addFlag(Labels['flag.rDNS.text'], Labels['flag.rDNS.title'], 'green');
                }
            },
            error: () => {
                this.loadingResource = false;
                this.showRefreshButton = true;
            },
        });
    }

    updateButtonClicked(modifiedWhoisObject: any): void {
        this.resetAlertMessages();
        this.clearErrorsOnFields();

        const attributesWithoutDates = modifiedWhoisObject.attributes.attribute.filter(
            (attr: IAttributeModel) => attr.name !== 'last-modified' && attr.name !== 'created',
        );
        const object = { objects: { object: [{ attributes: { attribute: attributesWithoutDates } }] } };
        const pKey = modifiedWhoisObject['primary-key'].attribute[0].value;

        this.restService.modifyObject(this.source, this.objectType, pKey, object).subscribe({
            next: (response: IWhoisResponseModel) => {
                this.onSubmitSuccess(response);
            },
            error: (response: any) => {
                this.onSubmitError(response);
            },
        });
        setTimeout(() => {
            this.show.viewer = !this.show.viewer;
            this.show.editor = !this.show.editor;
        }, 1000);
    }

    submit(whoisResources: IWhoisResponseModel) {
        this.resetAlertMessages();
        if (whoisResources?.errormessages) {
            this.onSubmitError(whoisResources);
        } else {
            this.onSubmitSuccess(whoisResources);
        }
    }

    showObjectEditor() {
        this.resetAlertMessages();
        this.clearErrorsOnFields();
        this.isEditing = true;
        this.isDeletable = this.isDeletableResource();
        this.isWebEditingMode = this.preferenceService.isWebMode();
        document.querySelector('#editortop')?.scrollIntoView();
    }

    hideObjectEditor() {
        this.resetAlertMessages();
        this.clearErrorsOnFields();
        this.isEditing = false;
        this.isDeletable = false;
    }

    switchToTextMode() {
        this.preferenceService.setTextMode();
        this.isWebEditingMode = false;
    }

    switchToWebMode() {
        this.preferenceService.setWebMode();
        this.isWebEditingMode = true;
    }

    isDeletableResource(): boolean {
        return !this.whoisResourcesService.isComaintained(this.whoisObject?.attributes?.attribute ?? []);
    }

    deleteClicked() {
        const inputData = {
            name: this.objectName,
            objectType: this.objectType,
            onCancelPath: '',
            source: this.source,
        };
        const modalRef = this.modalService.open(ModalDeleteObjectComponent);
        modalRef.componentInstance.inputData = inputData;
        modalRef.closed.subscribe(() => {
            const parent = this.hierarchySelectorService.getParent(this.objectName);
            const params = {
                alertMessage: `The ${this.objectType} for ${this.objectName} has been deleted`,
            };
            void this.router.navigate(['myresources/detail', this.objectType, parent, this.sponsored], { queryParams: params });
        });
        modalRef.dismissed.subscribe(() => {
            void this.router.navigate(['myresources/detail', this.objectType, this.objectName, this.sponsored]);
        });
    }

    private resetAlertMessages() {
        this.alertsService.clearAlertMessages();
    }

    private clearErrorsOnFields() {
        // explicitly clear errors on fields before submitting the form, should probably be done elsewhere
        this.whoisObject?.attributes?.attribute.forEach((a) => {
            a.$$error = '';
            a.$$invalid = false;
        });
    }

    private loadMessages(whoisResources: IWhoisResponseModel): void {
        if (!whoisResources.errormessages || !whoisResources.errormessages.errormessage) {
            return;
        }
        this.alertsService.addAlertMsgs(whoisResources);
    }

    private onSubmitSuccess(whoisResources: IWhoisResponseModel): void {
        const results = whoisResources?.objects?.object;
        if (results) {
            results[0].attributes.attribute = results[0].attributes.attribute.map((attr) => ({
                ...attr,
                value: attr.value.trim(),
            }));
            if (results.length >= 1) {
                this.whoisObject = results[0];
            }
        }
        this.isEditing = false;
        this.isDeletable = false;
        this.loadMessages(whoisResources);
        this.alertsService.addGlobalSuccesses('Your object has been successfully updated.');
        document.querySelector('#editortop')?.scrollIntoView();
    }

    private onSubmitError(whoisResources: IWhoisResponseModel): void {
        const attributeErrors = whoisResources?.errormessages?.errormessage?.filter((e) => e.attribute);
        attributeErrors?.forEach((e) => {
            const attribute = this.whoisObject?.attributes?.attribute?.find((a) => a.name === e.attribute?.name && a.value === e.attribute?.value);

            if (attribute) {
                attribute.$$error = WhoisResourcesService.readableError(e);
            }
        });
        this.loadMessages(whoisResources);
        if (this.alertsService.alerts.errors.length === 0) {
            this.alertsService.addGlobalError('Your object NOT updated, please review issues below');
        }
        document.querySelector('#editortop')?.scrollIntoView();
    }

    private addFlag(textOnFlag: string, tooltip: string, colour?: string) {
        const flag: IFlag = {
            colour,
            tooltip,
            text: textOnFlag,
        };
        if (tooltip === 'status') {
            this.flags.unshift(flag);
        } else {
            this.flags.push(flag);
        }
    }

    // Flags iRR and rDNS have to be last flags
    private moveFlagsIRRNRDNSOnEnd() {
        const indexIRRFlag = this.flags.findIndex((flag) => flag.text === Labels['flag.iRR.text']);
        this.flags = this.flags.concat(this.flags.splice(indexIRRFlag, 1));
        const indexRDNSFlag = this.flags.findIndex((flag) => flag.text === Labels['flag.rDNS.text']);
        this.flags = this.flags.concat(this.flags.splice(indexRDNSFlag, 1));
    }

    private getTicketsAndDates() {
        if (this.orgId) {
            this.resourcesDataService.fetchTicketsAndDates(this.orgId, this.objectName).subscribe((response: IResourceTickets) => {
                if (response?.tickets !== undefined && response.tickets[this.objectName] !== undefined) {
                    for (const ticket of response.tickets[this.objectName]) {
                        this.addFlag(ticket.date, 'Issue date for ' + ticket.resource);
                        this.addFlag(ticket.number, 'Ticket number for ' + ticket.resource);
                    }
                    this.moveFlagsIRRNRDNSOnEnd();
                }
            });
        }
    }
}
