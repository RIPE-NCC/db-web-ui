import { SlicePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { ActivatedRoute, Router } from '@angular/router';
import { PropertiesService } from 'src/app/properties.service';
import { AlertsService } from '../shared/alert/alerts.service';
import { WhoisResourcesService } from '../shared/whois-resources.service';
import { IWhoisObjectModel } from '../shared/whois-response-type.model';
import { MessageStoreService } from '../updatesweb/message-store.service';

export interface IDisplayDomainObjectsResult {
    prefix: string;
    whoisResources: IWhoisObjectModel;
}

@Component({
    selector: 'display-domain-objects',
    templateUrl: './display-domain-objects.component.html',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [MatButton, SlicePipe],
})
export class DisplayDomainObjectsComponent implements OnInit {
    private messageStoreService = inject(MessageStoreService);
    private whoisResourcesService = inject(WhoisResourcesService);
    private alertsService = inject(AlertsService);
    private propertiesService = inject(PropertiesService);
    private activatedRoute = inject(ActivatedRoute);
    private router = inject(Router);

    public source!: string;
    public prefix!: string;
    public objects!: IWhoisObjectModel[];

    public ngOnInit() {
        this.source = this.activatedRoute.snapshot.queryParamMap.get('source') ?? this.propertiesService.SOURCE;

        const result = this.messageStoreService.get<IDisplayDomainObjectsResult>('result');
        if (!result) {
            return;
        }
        this.prefix = result.prefix;

        const whoisResources = this.whoisResourcesService.validateWhoisResources(result.whoisResources);
        this.objects = whoisResources.objects.object;
        this.alertsService.clearAlertMessages();
        this.alertsService.addGlobalSuccesses(`${this.objects.length} object(s) have been successfully created`);
        this.alertsService.addAlertMsgs(whoisResources);
    }

    public navigateToSelect() {
        void this.router.navigate(['webupdates/select']);
    }
}
