import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { EMPTY, of } from 'rxjs';
import { PropertiesService } from 'src/app/properties.service';
import { AlertsService } from 'src/app/shared/alert/alerts.service';
import { WhoisMetaService } from 'src/app/shared/whois-meta.service';
import { WhoisResourcesService } from 'src/app/shared/whois-resources.service';
import { DeleteComponent } from 'src/app/updatesweb/delete.component';

describe('DeleteController', () => {
    const OBJECT_TYPE = 'as-block';
    const SOURCE = 'RIPE';
    const ON_CANCEL = 'modify';

    let objectToDisplay: any;
    let multipleObjectsToDisplay: any;
    let whoisObjectWithErrors: any;

    let httpMock: HttpTestingController;
    let component: DeleteComponent;
    let fixture: ComponentFixture<DeleteComponent>;
    let routerMock: any;
    let modalMock: any;
    let paramMapMock: ParamMap;
    let queryParamMock: ParamMap;
    let whoisResourcesService: WhoisResourcesService;

    beforeEach(() => {
        paramMapMock = convertToParamMap({ source: SOURCE, objectType: OBJECT_TYPE, objectName: 'AS1 - AS2' });
        queryParamMock = convertToParamMap({ onCancel: ON_CANCEL });
        routerMock = {
            createUrlTree: vi.fn().mockName('Router.createUrlTree'),
            serializeUrl: vi.fn().mockName('Router.serializeUrl'),
            navigate: vi.fn().mockName('Router.navigate'),
            navigateByUrl: vi.fn().mockName('Router.navigateByUrl'),
            events: vi.fn().mockName('Router.events'),
        };
        routerMock.events = {
            subscribe: () => of(),
        };

        modalMock = {
            open: vi.fn().mockName('NgbModal.open'),
        };
        TestBed.configureTestingModule({
            imports: [DeleteComponent],
            providers: [
                WhoisResourcesService,
                AlertsService,
                WhoisMetaService,
                PropertiesService,
                { provide: NgbModal, useValue: modalMock },
                { provide: Router, useValue: routerMock },
                {
                    provide: ActivatedRoute,
                    useValue: {
                        snapshot: {
                            paramMap: paramMapMock,
                            queryParamMap: queryParamMock,
                        },
                    },
                },
                provideHttpClient(withXhr(), withInterceptorsFromDi()),
                provideHttpClientTesting(),
            ],
        });
        httpMock = TestBed.inject(HttpTestingController);
        fixture = TestBed.createComponent(DeleteComponent);
        component = fixture.componentInstance;
        whoisResourcesService = TestBed.inject(WhoisResourcesService);

        objectToDisplay = whoisResourcesService.validateWhoisResources({
            objects: {
                object: [
                    {
                        'primary-key': { attribute: [{ name: 'as-block', value: 'AS1 - AS2' }] },
                        attributes: {
                            attribute: [
                                { name: 'as-block', value: 'AS1 - AS2' },
                                { name: 'mnt-by', value: 'TEST-MNT' },
                                { name: 'source', value: 'RIPE' },
                            ],
                        },
                    },
                ],
            },
        });

        multipleObjectsToDisplay = whoisResourcesService.validateWhoisResources({
            objects: {
                object: [
                    {
                        'primary-key': { attribute: [{ name: 'as-block', value: 'AS1 - AS2' }] },
                        attributes: {
                            attribute: [
                                { name: 'as-block', value: 'AS1 - AS2' },
                                { name: 'mnt-by', value: 'TEST-MNT' },
                                { name: 'source', value: 'RIPE' },
                            ],
                        },
                    },
                    {
                        'primary-key': { attribute: [{ name: 'as-block', value: 'AS10 - AS20' }] },
                        attributes: {
                            attribute: [
                                { name: 'as-block', value: 'AS10 - AS20' },
                                { name: 'mnt-by', value: 'TEST-MNT' },
                                { name: 'source', value: 'RIPE' },
                            ],
                        },
                    },
                ],
            },
        });

        whoisObjectWithErrors = {
            objects: {
                object: [
                    {
                        'primary-key': { attribute: [{ name: 'as-block', value: 'MY-AS-BLOCK' }] },
                        attributes: {
                            attribute: [
                                { name: 'as-block', value: 'MY-AS-BLOCK' },
                                { name: 'mnt-by', value: 'TEST-MNT' },
                                { name: 'source', value: 'RIPE' },
                            ],
                        },
                    },
                ],
            },
            errormessages: {
                errormessage: [
                    {
                        severity: 'Error',
                        text: 'Unrecognized source: %s',
                        args: [{ value: 'INVALID_SOURCE' }],
                    },
                    {
                        severity: 'Warning',
                        text: 'Not authenticated',
                    },
                    {
                        severity: 'Error',
                        attribute: {
                            name: 'as-block',
                            value: 'MY-AS-BLOCK',
                        },
                        text: "'%s' is not valid for this object type",
                        args: [{ value: 'MY-AS-BLOCK' }],
                    },
                ],
            },
        };
    });

    afterEach(() => {
        httpMock.verify();
    });

    it('should display delete object modal', async () => {
        fixture.detectChanges();
        modalMock.open.mockReturnValue({ componentInstance: {}, closed: of(objectToDisplay), dismissed: EMPTY });
        await fixture.whenStable();

        expect(modalMock.open).toHaveBeenCalled();
        expect(modalMock.open().componentInstance.inputData).toEqual({
            name: 'AS1 - AS2',
            objectType: OBJECT_TYPE,
            onCancelPath: ON_CANCEL,
            source: SOURCE,
        });
    });

    it('should display errors if delete object fail', async () => {
        const error = {
            data: whoisObjectWithErrors,
        };

        modalMock.open.mockReturnValue({
            componentInstance: {},
            closed: EMPTY,
            dismissed: of(whoisResourcesService.wrapError(error)),
        });
        fixture.detectChanges();

        await fixture.whenStable();
        expect(component.alertsService.alerts.errors).toEqual([
            {
                severity: 'Error',
                text: 'Unrecognized source: %s',
                args: [{ value: 'INVALID_SOURCE' }],
                plainText: 'Unrecognized source: INVALID_SOURCE',
            },
        ]);

        expect(routerMock.navigate).not.toHaveBeenCalled();
        expect(routerMock.navigateByUrl).not.toHaveBeenCalled();
    });

    it('should display generic errors if delete object fail without returning a whois object', async () => {
        const error = {
            data: 'just text',
        };

        modalMock.open.mockReturnValue({
            componentInstance: {},
            closed: EMPTY,
            dismissed: of(whoisResourcesService.wrapError(error)),
        });
        fixture.detectChanges();
        await fixture.whenStable();

        expect(component.alertsService.alerts.errors).toEqual([
            {
                severity: 'Error',
                text: 'Unexpected error: please retry later',
                plainText: 'Unexpected error: please retry later',
            },
        ]);

        expect(routerMock.navigate).not.toHaveBeenCalled();
        expect(routerMock.navigateByUrl).not.toHaveBeenCalled();
    });

    it('should populate the ui after delete with 1 object', async () => {
        modalMock.open.mockReturnValue({ componentInstance: {}, closed: of(objectToDisplay), dismissed: EMPTY });

        fixture.detectChanges();
        await fixture.whenStable();

        expect(component.deletedObjects.length).toBe(1);

        const whoisobject = whoisResourcesService.validateAttributes(component.deletedObjects[0].attributes.attribute);
        expect(whoisResourcesService.getSingleAttributeOnName(whoisobject, 'as-block')!.value).toBe('AS1 - AS2');

        expect(routerMock.navigate).not.toHaveBeenCalled();
        expect(routerMock.navigateByUrl).not.toHaveBeenCalled();
    });

    it('should populate the ui from message-store - Multiple objects', async () => {
        modalMock.open.mockReturnValue({ componentInstance: {}, closed: of(multipleObjectsToDisplay), dismissed: EMPTY });

        fixture.detectChanges();
        await fixture.whenStable();

        expect(component.deletedObjects.length).toBe(2);

        const asblock1 = whoisResourcesService.validateAttributes(component.deletedObjects[0].attributes.attribute);
        const asblock2 = whoisResourcesService.validateAttributes(component.deletedObjects[1].attributes.attribute);

        expect(whoisResourcesService.getSingleAttributeOnName(asblock1, 'as-block')!.value).toBe('AS1 - AS2');
        expect(whoisResourcesService.getSingleAttributeOnName(asblock2, 'as-block')!.value).toBe('AS10 - AS20');

        expect(routerMock.navigate).not.toHaveBeenCalled();
        expect(routerMock.navigateByUrl).not.toHaveBeenCalled();
    });

    it('should skip clearing of error if delete object fail', async () => {
        const error = {
            data: whoisObjectWithErrors,
        };
        modalMock.open.mockReturnValue({
            componentInstance: {},
            closed: EMPTY,
            dismissed: of(whoisResourcesService.wrapError(error)),
        });
        fixture.detectChanges();
        await fixture.whenStable();
        expect(component.skipClearError).toBe(true);
    });

    it('should not skip clearing of error if delete object succeeds', async () => {
        modalMock.open.mockReturnValue({ componentInstance: {}, closed: of(objectToDisplay), dismissed: EMPTY });
        fixture.detectChanges();
        await fixture.whenStable();
        expect(component.deletedObjects.length).toBe(1);
        expect(component.skipClearError).toBe(false);
    });
});
