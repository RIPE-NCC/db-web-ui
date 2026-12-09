import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { ActivatedRoute, Router } from '@angular/router';
import { NgLabelTemplateDirective, NgOptionTemplateDirective, NgSelectComponent } from '@ng-select/ng-select';
import { Observable, Subject, concat, of } from 'rxjs';
import { catchError, distinctUntilChanged, switchMap, tap } from 'rxjs/operators';
import { PropertiesService } from 'src/app/properties.service';
import { AlertsService } from '../shared/alert/alerts.service';
import { DescriptionSyntaxComponent } from '../shared/descriptionsyntax/description-syntax.component';
import { FilteroutAttributeByNamePipe } from '../shared/filterout-attribute-by-name.pipe';
import { SubmittingAgreementComponent } from '../shared/submitting-agreement.component';
import { WhoisMetaService } from '../shared/whois-meta.service';
import { WhoisResourcesService } from '../shared/whois-resources.service';
import { IAttributeModel } from '../shared/whois-response-type.model';
import { UserInfoService } from '../userinfo/user-info.service';
import { ErrorReporterService } from './error-reporter.service';
import { LinkService } from './link.service';
import { MessageStoreService } from './message-store.service';
import { RestService } from './rest.service';

interface IAdminCItem {
    type: string;
    key: string | null;
}

interface IAdminC {
    object: IAdminCItem[];
    alternatives$: Observable<IAttributeModel[]> | undefined;
}

@Component({
    selector: 'create-self-maintained-maintainer',
    templateUrl: './create-self-maintained-maintainer.component.html',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
        NgSelectComponent,
        FormsModule,
        NgLabelTemplateDirective,
        NgOptionTemplateDirective,
        DescriptionSyntaxComponent,
        SubmittingAgreementComponent,
        MatButton,
        AsyncPipe,
        FilteroutAttributeByNamePipe,
    ],
})
export class CreateSelfMaintainedMaintainerComponent implements OnInit {
    whoisResourcesService = inject(WhoisResourcesService);
    whoisMetaService = inject(WhoisMetaService);
    private userInfoService = inject(UserInfoService);
    private restService = inject(RestService);
    messageStoreService = inject(MessageStoreService);
    private errorReporterService = inject(ErrorReporterService);
    private linkService = inject(LinkService);
    alertsService = inject(AlertsService);
    activatedRoute = inject(ActivatedRoute);
    propertiesService = inject(PropertiesService);
    router = inject(Router);

    submitInProgress = false;
    adminC: IAdminC = {
        object: [],
        alternatives$: undefined,
    };
    maintainerAttributes: any;
    source!: string;
    alternativesInput$ = new Subject<string>();
    loading = false;
    isAdminCHelpShown: boolean = false;
    showAttrsHelp: Record<string, boolean> = {};
    private readonly MNT_TYPE: string = 'mntner';

    ngOnInit() {
        this.adminCAutocomplete();
        this.alertsService.clearAlertMessages();

        this.maintainerAttributes = this.whoisResourcesService.wrapAndEnrichAttributes(
            this.MNT_TYPE,
            this.whoisMetaService.getMandatoryAttributesOnObjectType(this.MNT_TYPE),
        );

        const paramMap = this.activatedRoute.snapshot.paramMap;
        this.source = paramMap.get('source') ?? this.propertiesService.SOURCE;
        this.maintainerAttributes = this.whoisResourcesService.setSingleAttributeOnName(this.maintainerAttributes, 'source', this.source);

        this.showAttrsHelp = Object.fromEntries(this.maintainerAttributes.map((attr: IAttributeModel) => [attr.name, false]));

        const queryParamMap = this.activatedRoute.snapshot.queryParamMap;
        if (queryParamMap.has('admin')) {
            const item = { type: 'person', key: queryParamMap.get('admin') };
            this.adminC.object.push(item);
            this.onAdminCAdded(item);
        }

        const user = this.userInfoService.user();

        if (user) {
            this.maintainerAttributes = this.whoisResourcesService.setSingleAttributeOnName(this.maintainerAttributes, 'upd-to', user.email);
            this.maintainerAttributes = this.whoisResourcesService.setSingleAttributeOnName(this.maintainerAttributes, 'auth', 'SSO ' + user.email);
        } else {
            this.alertsService.setGlobalError('Error fetching SSO information');
        }
    }

    submit() {
        this.populateMissingAttributes();

        console.info('submit attrs:' + JSON.stringify(this.maintainerAttributes));

        this.whoisResourcesService.clearErrors(this.maintainerAttributes);
        if (!this.whoisResourcesService.validate(this.maintainerAttributes)) {
            this.errorReporterService.log('Create', this.MNT_TYPE, this.alertsService.alerts.errors, this.maintainerAttributes);
        } else {
            this.createObject();
        }
    }

    isFormValid() {
        this.populateMissingAttributes();
        return this.whoisResourcesService.validateWithoutSettingErrors(this.maintainerAttributes);
    }

    cancel() {
        if (window.confirm('You still have unsaved changes.\n\nPress OK to continue, or Cancel to stay on the current page.')) {
            void this.router.navigate(['webupdates/select']);
        }
    }

    fieldVisited(attr: any) {
        this.restService.autocomplete(attr.name, attr.value, true, []).subscribe((data: any) => {
            if (
                (data ?? []).some((item: any) => {
                    return item.type === attr.name && item.key.toLowerCase() === attr.value.toLowerCase();
                })
            ) {
                attr.$$error = attr.name + ' ' + this.linkService.getModifyLink(this.source, attr.name, attr.value) + ' already exists';
            } else {
                attr.$$error = '';
            }
        });
    }

    trackByFn(item: any) {
        return item.key;
    }

    adminCAutocomplete() {
        this.adminC.alternatives$ = concat(
            of([]), // default items
            this.alternativesInput$.pipe(
                distinctUntilChanged(),
                tap(() => (this.loading = true)),
                switchMap((term) =>
                    this.restService.autocomplete('admin-c', term, true, ['person', 'role']).pipe(
                        catchError(() => of([])), // empty list on error
                        tap(() => (this.loading = false)),
                    ),
                ),
            ),
        );
    }

    hasAdminC() {
        return this.adminC.object.length > 0;
    }

    onAdminCAdded(item: any) {
        console.debug('onAdminCAdded:' + JSON.stringify(item));
        this.maintainerAttributes = this.whoisResourcesService.addAttributeAfterType(
            this.maintainerAttributes,
            { name: 'admin-c', value: item.key },
            { name: 'admin-c' },
        );
        this.maintainerAttributes = this.whoisMetaService.enrichAttributesWithMetaInfo(this.MNT_TYPE, this.maintainerAttributes);
        this.maintainerAttributes = this.whoisResourcesService.validateAttributes(this.maintainerAttributes);
    }

    onAdminCRemoved(item: any) {
        console.debug('onAdminCRemoved:' + JSON.stringify(item));
        for (let i = this.maintainerAttributes.length - 1; i >= 0; i--) {
            if (this.maintainerAttributes[i].name === 'admin-c' && this.maintainerAttributes[i].value === item.key) {
                this.maintainerAttributes.splice(i, 1);
            }
        }
    }

    setVisibilityAttrsHelp(attributeName: string): void {
        this.showAttrsHelp[attributeName] = !this.showAttrsHelp[attributeName];
    }

    private createObject() {
        this.maintainerAttributes = this.whoisResourcesService.removeNullAttributes(this.maintainerAttributes);

        const obj = this.whoisResourcesService.turnAttrsIntoWhoisObject(this.maintainerAttributes);

        this.submitInProgress = true;
        this.restService.createObject(this.source, this.MNT_TYPE, obj, null).subscribe({
            next: (resp: any) => {
                this.submitInProgress = false;

                const primaryKey = this.whoisResourcesService.getPrimaryKey(resp);
                if (primaryKey) {
                    this.messageStoreService.add(primaryKey, resp);
                    void this.router.navigateByUrl(`webupdates/display/${this.source}/${this.MNT_TYPE}/${primaryKey}?method=Create`);
                }
            },
            error: (error: any) => {
                this.submitInProgress = false;
                this.alertsService.addGlobalError(`Creation of ${this.MNT_TYPE} failed, please see below for more details`);
                this.alertsService.populateFieldSpecificErrors(this.maintainerAttributes, error.data);
                this.alertsService.setErrors(error.data);
                this.errorReporterService.log('Create', this.MNT_TYPE, this.alertsService.alerts.errors, this.maintainerAttributes);
            },
        });
    }

    private populateMissingAttributes() {
        this.maintainerAttributes = this.whoisResourcesService.validateAttributes(this.maintainerAttributes);

        const mntner = this.whoisResourcesService.getSingleAttributeOnName(this.maintainerAttributes, this.MNT_TYPE);
        this.whoisResourcesService.setSingleAttributeOnName(this.maintainerAttributes, 'mnt-by', mntner?.value);
    }
}
