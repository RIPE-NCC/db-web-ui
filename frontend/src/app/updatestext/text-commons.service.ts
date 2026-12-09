import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { EMPTY, of, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { PropertiesService } from '../properties.service';
import { AlertsService } from '../shared/alert/alerts.service';
import { WhoisMetaService } from '../shared/whois-meta.service';
import { WhoisResourcesService } from '../shared/whois-resources.service';
import { IAttributeModel, IMntByModel } from '../shared/whois-response-type.model';
import { MntnerService } from '../updatesweb/mntner.service';
import { ModalAuthenticationSSOPrefilledComponent } from '../updatesweb/modal-authentication-sso-prefilled.component';
import { ModalSsoRequiredAuthenticationComponent } from '../updatesweb/modal-sso-required-authentication.component';
import { ObjectUtilService } from '../updatesweb/object-util.service';

@Injectable({ providedIn: 'root' })
export class TextCommonsService {
    private router = inject(Router);
    private whoisResourcesService = inject(WhoisResourcesService);
    private whoisMetaService = inject(WhoisMetaService);
    private alertService = inject(AlertsService);
    private mntnerService = inject(MntnerService);
    private modalService = inject(NgbModal);
    properties = inject(PropertiesService);

    public enableNonAuthUpdates: boolean;

    constructor() {
        const properties = this.properties;
        // Security property, this should never be enabled in PROD
        this.enableNonAuthUpdates = properties.isEnableNonAuthUpdates();
    }

    public enrichWithDefaults(objectSource: string, attributes: IAttributeModel[]) {
        // This does only add value if attribute exist
        this.whoisResourcesService.setSingleAttributeOnName(attributes, 'source', objectSource);
        this.whoisResourcesService.setSingleAttributeOnName(attributes, 'nic-hdl', 'AUTO-1');
        this.whoisResourcesService.setSingleAttributeOnName(attributes, 'organisation', 'AUTO-1');
        this.whoisResourcesService.setSingleAttributeOnName(attributes, 'org-type', 'OTHER'); // other org-types only settable with override

        // Remove unneeded optional attrs
        this.whoisResourcesService.removeAttributeWithName(attributes, 'created');
        this.whoisResourcesService.removeAttributeWithName(attributes, 'last-modified');
        this.whoisResourcesService.removeAttributeWithName(attributes, 'changed');
    }

    public validate(objectType: string, attributes: IAttributeModel[], errors?: any) {
        const unknownAttrs = attributes.filter((attr) => {
            return this.whoisMetaService.findMetaAttributeOnObjectTypeAndName(objectType, attr.name) === undefined;
        });
        if (unknownAttrs.length !== 0) {
            (unknownAttrs ?? []).forEach((attr) => {
                const msg = attr.name + ': Unknown attribute';
                if (errors === undefined) {
                    this.alertService.addGlobalError(msg);
                } else {
                    errors.push({ plainText: msg });
                }
            });
            return;
        }

        let errorCount = 0;
        const mandatoryAtrs = this.whoisMetaService.getMetaAttributesOnObjectType(objectType, true);
        (mandatoryAtrs ?? []).forEach((meta) => {
            if (
                (attributes ?? []).some((attr: IAttributeModel) => {
                    return attr.name === meta.name;
                }) === false
            ) {
                const msg = meta.name + ': Missing mandatory attribute';
                if (errors === undefined) {
                    this.alertService.addGlobalError(msg);
                } else {
                    errors.push({ plainText: msg });
                }
                errorCount++;
            }
        });

        const enrichedAttributes = this.whoisResourcesService.wrapAndEnrichAttributes(objectType, attributes);
        if (!this.whoisResourcesService.validate(enrichedAttributes)) {
            (enrichedAttributes ?? []).forEach((item) => {
                if (item.$$error) {
                    // Note: keep it lower-case to be consistent with server-side error reports
                    const msg = item.name + ': ' + item.$$error;
                    if (errors === undefined) {
                        this.alertService.addGlobalError(msg);
                    } else {
                        errors.push({ plainText: msg });
                    }
                }
            });
            errorCount++;
        }
        return errorCount === 0;
    }

    public authenticate(
        method: string,
        objectSource: string,
        objectType: string,
        objectName: string | undefined,
        ssoMaintainers: any,
        attributes: any,
        override: string | undefined,
    ) {
        const needsAuth = false;
        if (override === undefined) {
            // show SSO popup if needed
            const objectMntners = this._getObjectMntners(attributes);
            const originalMntners = method === 'Create' ? [] : objectMntners;
            if (this.mntnerService.needsAuthentication(ssoMaintainers, originalMntners, objectMntners)) {
                return this.performAuthentication(
                    method,
                    objectSource,
                    objectType,
                    objectName,
                    ssoMaintainers,
                    objectMntners,
                    ObjectUtilService.isLirObject(attributes, objectType),
                );
            }
        }
        if (needsAuth === false) {
            console.debug('No authentication needed');
            return of(true);
        }
        return EMPTY;
    }

    public stripEmptyAttributes(attributes: any) {
        return this.whoisResourcesService.removeNullAttributes(attributes);
    }

    public navigateToDisplayPage(source: string, objectType: string, objectName: string, operation: string) {
        this.router.navigateByUrl(`webupdates/display/${source}/${objectType}/${encodeURIComponent(objectName)}?method=${operation}`);
    }

    public navigateToDelete(objectSource: string, objectType: string, objectName: string, onCancel: any) {
        this.router.navigateByUrl(`webupdates/delete/${objectSource}/${objectType}/${encodeURIComponent(objectName)}?onCancel=${onCancel}`);
    }

    public uncapitalize(attributes: IAttributeModel[]) {
        return this.whoisResourcesService.validateAttributes(
            attributes.map((attr) => {
                attr.name = attr.name.toLowerCase();
                return attr;
            }),
        );
    }

    public capitaliseMandatory(attributes: IAttributeModel[]) {
        (attributes ?? []).forEach((attr) => {
            if (attr.$$meta !== undefined && attr.$$meta.$$mandatory) {
                attr.name = attr.name.toUpperCase();
            }
        });
    }

    private performAuthentication(
        method: string,
        objectSource: string,
        objectType: string,
        objectName: string | undefined,
        ssoMntners: IMntByModel[],
        objectMntners: any[],
        isLirObject: boolean,
    ) {
        const object = {
            name: objectName,
            source: objectSource,
            type: objectType,
        };
        const mntnersForAuthentication = this.mntnerService.getMntnersForAuthentication(ssoMntners, [], objectMntners);
        const allowForcedDelete = !(objectMntners ?? []).find((o) => {
            return this.mntnerService.isAnyNccMntner(o.key);
        });

        const modalRef = this.modalService.open(
            !this.enableNonAuthUpdates ? ModalSsoRequiredAuthenticationComponent : ModalAuthenticationSSOPrefilledComponent,
        );
        modalRef.componentInstance.resolve = {
            method: method,
            objectType: object.type,
            objectName: object.name,
            mntners: mntnersForAuthentication,
            allowForcedDelete: !!allowForcedDelete,
            isLirObject: !!isLirObject,
            source: object.source,
        };
        return modalRef.closed.pipe(
            map((result) => {
                this.alertService.clearAlertMessages();
                const authenticatedMntner = result.$value.selectedItem;
                if (this._isMine(authenticatedMntner)) {
                    // has been successfully associated in authentication modal
                    ssoMntners.push(authenticatedMntner);
                }
                console.debug('Authentication succeeded');
                return true;
            }),
            catchError(() => {
                console.debug('Authentication failed');
                return throwError(() => false);
            }),
        );
    }

    private _isMine(mntner: IMntByModel) {
        if (!mntner.mine) {
            return false;
        } else {
            return mntner.mine;
        }
    }

    private _getObjectMntners(attributes: any) {
        return this.whoisResourcesService.getAllAttributesWithValueOnName(attributes, 'mnt-by').map((objMntner: any) => {
            // Notes:
            // - RPSL attribute values can contain leading and trailing spaces, so the must be trimmed
            // - Assume maintainers have SSO, so prevent unmodifiable error
            return { type: 'mntner', key: objMntner.value?.trim(), auth: ['SSO'] };
        });
    }
}
