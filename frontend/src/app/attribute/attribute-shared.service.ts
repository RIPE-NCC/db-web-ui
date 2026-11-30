import { EventEmitter, Injectable } from '@angular/core';
import { IAttributeModel } from '../shared/whois-response-type.model';

@Injectable({ providedIn: 'root' })
export class AttributeSharedService {
    public attributeStateChanged$: EventEmitter<IAttributeModel>;
    public domainPrefixOk$: EventEmitter<string>;

    constructor() {
        this.attributeStateChanged$ = new EventEmitter();
        this.domainPrefixOk$ = new EventEmitter();
    }

    public stateChanged(attr: any): void {
        this.attributeStateChanged$.emit(attr);
    }

    public prefixOk(domainPrefix: string): void {
        this.domainPrefixOk$.emit(domainPrefix);
    }
}
