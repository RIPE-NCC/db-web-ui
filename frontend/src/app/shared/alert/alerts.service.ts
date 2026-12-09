import { EventEmitter, Injectable, Output, inject } from '@angular/core';
import { WhoisResourcesService } from '../whois-resources.service';
import { IAttributeModel, IObjectMessageModel, IWhoisResponseModel } from '../whois-response-type.model';

export interface IAlertMessageModel extends IObjectMessageModel {
    text?: string;
    linkurl?: string;
    linktext?: string;
    hideDismissBtn?: boolean;
}

export interface IAlerts {
    errors: IAlertMessageModel[];
    warnings: IAlertMessageModel[];
    infos: IAlertMessageModel[];
    successes: IAlertMessageModel[];
}

@Injectable({ providedIn: 'root' })
export class AlertsService {
    whoisResourcesService = inject(WhoisResourcesService);

    @Output()
    alertsChanged = new EventEmitter();

    alerts: IAlerts = {
        errors: [],
        warnings: [],
        infos: [],
        successes: [],
    };

    constructor() {
        this.hasErrors();
        this.hasWarnings();
    }

    clearAlertMessages() {
        this.alerts = {
            errors: [],
            warnings: [],
            infos: [],
            successes: [],
        };
        this.alertsChanged.emit(this.alerts);
    }

    hasErrors(): boolean {
        return this.alerts.errors.length > 0;
    }

    hasWarnings(): boolean {
        return this.alerts.warnings.length > 0;
    }

    setErrors(whoisResources: IWhoisResponseModel) {
        this.alerts.errors = [...this.alerts.errors, ...this.whoisResourcesService.getGlobalErrors(whoisResources)];
        this.alerts.warnings = [...this.alerts.warnings, ...this.whoisResourcesService.getGlobalWarnings(whoisResources)];
        this.alerts.infos = [...this.alerts.infos, ...this.whoisResourcesService.getGlobalInfos(whoisResources)];
        this.alertsChanged.emit(this.alerts);
    }

    setAllErrors(whoisResources: IWhoisResponseModel) {
        this.alerts.errors = this.whoisResourcesService.getAllErrors(whoisResources);
        this.filterOutError101();
        this.alerts.warnings = this.whoisResourcesService.getAllWarnings(whoisResources);
        this.alerts.infos = this.whoisResourcesService.getAllInfos(whoisResources);
        this.alertsChanged.emit(this.alerts);
    }

    private filterOutError101() {
        this.alerts.errors = this.alerts.errors.filter((error) => !error.text?.toUpperCase().includes('ERROR:101'));
    }

    addAlertMsgs(whoisResources: IWhoisResponseModel) {
        if (whoisResources === undefined) {
            console.error('AlertService.addAlertMsgs: undefined input');
        } else {
            this.alerts.errors = this.alerts.errors.concat(this.whoisResourcesService.getGlobalErrors(whoisResources));
            this.alerts.warnings = this.alerts.warnings.concat(this.whoisResourcesService.getGlobalWarnings(whoisResources));
            this.alerts.infos = this.alerts.infos.concat(this.whoisResourcesService.getGlobalInfos(whoisResources));
            this.alertsChanged.emit(this.alerts);
        }
    }

    setGlobalError(errorMsg: string, buttonUrl?: string, buttonText?: string) {
        this.clearAlertMessages();
        const error = buttonUrl ? { plainText: errorMsg, linkurl: buttonUrl, linktext: buttonText } : { plainText: errorMsg };
        this.alerts.errors.push(error);
        this.alertsChanged.emit(this.alerts);
    }

    setGlobalWarning(warningMsg: string, buttonUrl?: string, buttonText?: string) {
        const warning = buttonUrl ? { plainText: warningMsg, linkurl: buttonUrl, linktext: buttonText } : { plainText: warningMsg };
        this.alerts.warnings.push(warning);
        this.alertsChanged.emit(this.alerts);
    }

    setGlobalInfo(infoMsg: string) {
        this.alerts.infos.push({ plainText: infoMsg });
        this.alertsChanged.emit(this.alerts);
    }

    setGlobalSuccess(successMsg: string, buttonUrl?: string, buttonText?: string) {
        this.clearAlertMessages();
        const success = buttonUrl ? { plainText: successMsg, linkurl: buttonUrl, linktext: buttonText } : { plainText: successMsg };
        this.alerts.successes.push(success);
        this.alertsChanged.emit(this.alerts);
    }

    addGlobalError(errorMsg: string) {
        this.alerts.errors.push({ plainText: errorMsg });
        this.alertsChanged.emit(this.alerts);
    }

    addGlobalWarning(warningMsg: string, buttonUrl?: string, buttonText?: string) {
        const warning = buttonUrl ? { plainText: warningMsg, linkurl: buttonUrl, linktext: buttonText } : { plainText: warningMsg };
        this.alerts.warnings.push(warning);
        this.alertsChanged.emit(this.alerts);
    }

    addGlobalInfo(infoMsg: string, buttonUrl?: string, buttonText?: string, hideDismissBtn?: boolean) {
        const info = buttonUrl ? { plainText: infoMsg, linkurl: buttonUrl, linktext: buttonText, hideDismissBtn: hideDismissBtn } : { plainText: infoMsg };
        this.alerts.infos.push(info);
        this.alertsChanged.emit(this.alerts);
    }

    addGlobalSuccesses(successMsg: string) {
        this.alerts.successes.push({ plainText: successMsg });
        this.alertsChanged.emit(this.alerts);
    }

    populateFieldSpecificErrors(attrs: IAttributeModel[], whoisResources: IWhoisResponseModel): string | undefined {
        let firstAttrError: string | undefined;

        (attrs ?? []).forEach((attr: IAttributeModel) => {
            // keep existing error messages
            if (!attr.$$error) {
                const errors = this.whoisResourcesService.getErrorsOnAttribute(whoisResources, attr.name, attr.value);
                if (errors?.length) {
                    attr.$$error = errors[0].plainText;
                    if (!firstAttrError) {
                        firstAttrError = attr.name;
                    }
                }
            }
        });
        return firstAttrError;
    }
}
