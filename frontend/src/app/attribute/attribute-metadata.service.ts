import { Injectable, inject } from '@angular/core';
import { Address4 } from 'ip-address';
import { JsUtilService } from '../core/js-utils.service';
import { PrefixService } from '../domainobject/prefix.service';
import { PrefixServiceUtils } from '../domainobject/prefix.service.utils';
import { IpAddressService } from '../myresources/ip-address.service';
import { ICardinality, IObjectTypeAttribute, TObjectTypesMap, WhoisMetaService } from '../shared/whois-meta.service';
import { WhoisResourcesService } from '../shared/whois-resources.service';
import { IAttributeModel } from '../shared/whois-response-type.model';
import { ScreenLogicInterceptorService } from '../updatesweb/screen-logic-interceptor.service';
import { AttributeSharedService } from './attribute-shared.service';

export interface IExistingDomain {
    domainsInTheWay: number;
    hierarchyFlag?: 'exact' | 'all-more';
}

export interface IAttributeMetadata extends Partial<IObjectTypeAttribute> {
    invalid?: TMetadataValue;
    hidden?: TMetadataValue;
    readOnly?: boolean | TMetadataCallback;
}

export type TObjectMetadata = Record<string, Record<string, IAttributeMetadata>>;

export type TMetadataCallback = (objectType: string, attributes: IAttributeModel[], attribute: IAttributeModel) => boolean;

export interface IMetadataConditions {
    invalid?: TMetadataValue;
    hidden?: TMetadataValue;
    readOnly?: TMetadataValue;
}

export type TMetadataValue = boolean | string | RegExp | TMetadataCallback | TMetadataValue[] | IMetadataConditions;

@Injectable({ providedIn: 'root' })
export class AttributeMetadataService {
    private jsUtils = inject(JsUtilService);
    private prefixService = inject(PrefixService);
    private whoisMetaService = inject(WhoisMetaService);
    private whoisResourcesService = inject(WhoisResourcesService);
    private attributeSharedService = inject(AttributeSharedService);

    public hostnameRe = /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/;
    // Notes on metadata structure:
    //
    // Example 1
    // ---------
    //
    // 'admin-c': {minOccurs: 1, refs: ['person', 'role'], hidden: {invalid: ['prefix', 'nserver']}},
    //
    // should be read: admin-c is a mandatory field which can be added as many times as you like
    // (minOccurs:1,  [by default]).
    //
    // It uses an autocomplete mechanism which refers to 'person' and 'role' objects.
    //
    // It should be hidden when EITHER the prefix OR any nserver values are invalid
    //
    // Example 2
    // ---------
    // nserver: {..., invalid: new RegExp('^[a-z]{2,999}$'), hidden: testFunction}
    //
    // Attribute value is invalid if it does NOT match the RegExp, i.e. the regex should
    // match a valid value.
    //
    // Attribute will be hidden if the function 'testFunction' returns true. The function
    // will be invoked like this:
    //
    //     result = testFunction(objectType, attributes, attribute);
    //
    public objectMetadata: TObjectMetadata;

    /*
     * Metadata evaluation functions
     *
     * If there is an existing domain within the specified prefix, display an error.
     * Find any domain objects for a given prefix, using TWO queries:
     *
     * (1) exact match: -d --exact -T domain -r 193.0.0.0 - 193.0.0.255
     *
     * (2) ALL more specific (excluding exact match) : -d --all-more -T domain -r ...
     *
     * If any domain objects are returned from either query, then display an error.
     */
    public existingDomains: Record<string, IExistingDomain> = {};
    public existingDomainTo: any;
    private lastPrefix: any;

    constructor() {
        this.objectMetadata = this.makeObjectMetadata();
    }

    // Defaults:
    // * attributes are shown
    // * attribute values are valid -except-
    // * empty primary key values are invalid
    // * when attribute cardinality is 1..* and it's not on the form, or value is empty

    // The flags used in the metadata contradict the defaults, e.g. you have to set an
    // attribute to "hidden" if you don't want to show it. This means the metadata only
    // has to provide overrides and can therefore be pretty small
    public determineAttributesForNewObject(objectType: string): IAttributeModel[] {
        const attributes: IAttributeModel[] = [];
        const metadata = this.getAllMetadata(objectType);

        for (const [name, { minOccurs = 0 }] of Object.entries(metadata)) {
            for (let i = 0; i < minOccurs; i++) {
                attributes.push({ name, value: '' });
            }
        }

        return attributes;
    }

    public enrich = (objectType: string, attributes: any) => {
        const arg: any[] = [objectType, attributes];
        this.jsUtils.checkTypes(arg, ['string', 'array']);
        for (let i = 0; i < attributes.length; i++) {
            attributes[i].$$invalid = this.isInvalid(objectType, attributes, attributes[i]);
            attributes[i].$$hidden = this.isHidden(objectType, attributes, attributes[i]);
            attributes[i].$$disable = this.isReadOnly(objectType, attributes, attributes[i]);
            attributes[i].$$error = ScreenLogicInterceptorService.setErrorForNonLatin1SupportedAttributes(attributes[i]);
            attributes[i].$$id = 'attr-' + i;
        }
    };

    public isHidden = (objectType: string, attributes: IAttributeModel[], attribute: IAttributeModel) => {
        const arg: any[] = [objectType, attributes, attribute];
        this.jsUtils.checkTypes(arg, ['string', 'array', 'object']);
        const md = this.getMetadata(objectType, attribute.name);
        if (!md || !md.hidden) {
            return false;
        }
        return this.evaluateMetadata(objectType, attributes, attribute, md.hidden);
    };

    public isInvalid = (objectType: string, attributes: IAttributeModel[], attribute: IAttributeModel) => {
        const arg: any[] = [objectType, attributes, attribute];
        this.jsUtils.checkTypes(arg, ['string', 'array', 'object']);
        const md = this.getMetadata(objectType, attribute.name);
        if (md) {
            if (md.invalid) {
                // use invalid to check it
                return this.evaluateMetadata(objectType, attributes, attribute, md.invalid);
            } else if (md.primaryKey || (md.minOccurs ?? 0) > 0) {
                // pks and mandatory must have value
                return !attribute.value;
            }
        }
        return false;
    };

    public getAllMetadata(objectType: string): Record<string, IAttributeMetadata> {
        const objectTypeLowerCase = objectType.toLowerCase();
        this.jsUtils.checkTypes([objectTypeLowerCase], ['string']);
        if (!this.objectMetadata[objectTypeLowerCase.toLowerCase()]) {
            throw Error('There is no metadata for ' + objectTypeLowerCase);
        }
        return this.objectMetadata[objectTypeLowerCase.toLowerCase()];
    }

    public getMetadata(objectType: string, attributeName: string): IAttributeMetadata | undefined {
        const objectTypeLowerCase = objectType.toLowerCase();
        const arg: any[] = [objectTypeLowerCase, attributeName];
        this.jsUtils.checkTypes(arg, ['string', 'string']);
        if (!this.objectMetadata[objectTypeLowerCase]) {
            throw Error('There is no metadata for ' + objectTypeLowerCase);
        }
        return this.objectMetadata[objectTypeLowerCase][attributeName];
    }

    public getCardinality(objectType: string, attributeName: string): ICardinality {
        const arg: any[] = [objectType, attributeName];
        this.jsUtils.checkTypes(arg, ['string', 'string']);

        const result = {
            maxOccurs: -1,
            minOccurs: 0,
        };

        const md = this.getMetadata(objectType, attributeName);
        if (md?.minOccurs != null && md.minOccurs > 0) {
            result.minOccurs = Math.max(md.minOccurs, 0);
        }
        if (md?.maxOccurs != null && md.maxOccurs > 0) {
            result.maxOccurs = Math.max(md.maxOccurs, -1);
        }
        return result;
    }

    public resetDomainLookups(prefix: unknown): void {
        if (typeof prefix === 'string') {
            delete this.existingDomains[prefix];
        }
    }

    public setLinkToQueryPage(flag: string, prefix: string): string {
        if (prefix !== '') {
            const link = `query?bflag=true&dflag=true&hierarchyFlag=${flag}&rflag=true&searchtext=${prefix}&source=RIPE&types=domain`;
            return `Domain(s) <a href="${link}" target='_blank'>already exist</a> under this prefix`;
        }
        return prefix;
    }

    public static splitAttrsCommentsFromValue(attributes: IAttributeModel[], edited?: boolean) {
        attributes.forEach((attribute: IAttributeModel) => {
            let commentCharacter = '#';
            let commentIndex = 1;
            if (attribute.value) {
                if (attribute.name.toLowerCase() === 'contact') {
                    //signal contains /#p/ in the middle of the URL
                    commentCharacter = ' #';
                    commentIndex = 2;
                }
                if (attribute.value.indexOf(commentCharacter) > -1) {
                    attribute.comment = attribute.value.substring(attribute.value.indexOf(commentCharacter) + commentIndex, attribute.value.length).trim();
                    attribute.value = attribute.value.substring(0, attribute.value.indexOf(commentCharacter)).trim();
                } else if (edited) {
                    attribute.comment = undefined;
                }
            }
        });
    }

    public domainsAlreadyExist = (objectType: string, attributes: IAttributeModel[], attribute: IAttributeModel) => {
        if (!attribute.value) {
            attribute.$$info = '';
            attribute.$$error = '';
            return true;
        }
        const existing = this.existingDomains[attribute.value];
        if (typeof existing?.domainsInTheWay === 'number') {
            if (existing.hierarchyFlag) {
                attribute.$$info = '';
                attribute.$$error = this.setLinkToQueryPage(existing.hierarchyFlag, attribute.value);
            } else {
                attribute.$$info = 'Prefix looks OK';
                attribute.$$error = '';
            }
            return !!existing.hierarchyFlag;
        }
        const doCall = () => {
            // otherwise, find the domains and put them in the cache
            this.prefixService.findExistingDomainsForPrefix(attribute.value).subscribe({
                next: (results: any[]) => {
                    let domainsInTheWay = 0;
                    let hierarchyFlag: IExistingDomain['hierarchyFlag'];

                    (results ?? []).forEach((result: any) => {
                        if (result?.body?.objects) {
                            domainsInTheWay += result.body.objects.object.length;
                            hierarchyFlag = result.url.includes('flags=drx') ? 'exact' : 'all-more';
                        }
                    });

                    this.existingDomains[attribute.value] = {
                        domainsInTheWay,
                        hierarchyFlag,
                    };
                    // Let the evaluation engine know that we've got a new value
                    this.attributeSharedService.stateChanged(attribute);
                },
                error: () => {
                    this.existingDomains[attribute.value] = {
                        domainsInTheWay: 0,
                    };
                },
            });
        };
        if (this.existingDomainTo) {
            clearTimeout(this.existingDomainTo);
        }
        this.existingDomainTo = setTimeout(doCall, 600);
        return true;
    };

    public prefixIsInvalid = (objectType: string, attributes: IAttributeModel[], attribute: IAttributeModel): boolean => {
        if (!attribute.value) {
            attribute.$$info = '';
            attribute.$$error = '';
            return true;
        }

        if (this.lastPrefix === attribute.value) {
            // don't bother. it's just an extraneous evaluation of the prefix
            return false;
        }

        if (PrefixServiceUtils.isValidPrefix(attribute.value)) {
            this.lastPrefix = attribute.value;
            this.attributeSharedService.prefixOk(attribute.value);
            attribute.$$info = 'Prefix looks OK';
            attribute.$$error = '';
            return false;
        }

        attribute.$$info = '';
        const cidrAddress = IpAddressService.getCidrAddress(attribute.value);
        if (cidrAddress instanceof Address4 && cidrAddress.subnetMask > 24) {
            attribute.$$error = "Please use the <a target='_blank' href='syncupdates'>Syncupdates page</a> to create a domain object smaller than /24";
        } else if (cidrAddress instanceof Address4 && cidrAddress.subnetMask < 16) {
            attribute.$$error = 'Cannot create domain objects for prefixes larger than /16';
        } else {
            attribute.$$error = 'Invalid prefix notation';
        }
        return true;
    };

    isReadOnly = (objectType: string, attributes: IAttributeModel[], attribute: IAttributeModel): boolean => {
        const arg: any[] = [objectType, attributes, attribute];
        this.jsUtils.checkTypes(arg, ['string', 'array', 'object']);
        const md = this.getMetadata(objectType, attribute.name);
        if (!md || !md.readOnly) {
            return false;
        }
        return this.evaluateMetadata(objectType, attributes, attribute, md.readOnly);
    };

    private evaluateMetadata = (objectType: string, attributes: IAttributeModel[], attribute: IAttributeModel, attrMetadata: TMetadataValue): boolean => {
        this.jsUtils.checkTypes([objectType, attributes, attribute], ['string', 'array', 'object']);
        if (typeof attrMetadata === 'boolean') {
            return attrMetadata;
        }
        if (typeof attrMetadata === 'function') {
            try {
                attribute.$$error = '';
                return attrMetadata(objectType, attributes, attribute);
            } catch (e) {
                attribute.$$error = e instanceof Error ? e.message : String(e);
                return true;
            }
        }
        if (attrMetadata instanceof RegExp) {
            if (typeof attribute.value !== 'string') {
                return true;
            }
            // Negate because the regex matches a valid value.
            return !attrMetadata.test(attribute.value);
        }
        if (Array.isArray(attrMetadata)) {
            // Evaluate all metadata conditions; any true result means invalid.
            return attrMetadata.some((item) => {
                if (typeof item === 'string') {
                    // TODO: clarify how string entries are resolved.
                    return false;
                }

                return this.evaluateMetadata(objectType, attributes, attribute, item);
            });
        }
        if (typeof attrMetadata !== 'object' || attrMetadata === null || !(attrMetadata.invalid || attrMetadata.hidden || attrMetadata.readOnly)) {
            return false;
        }
        // Evaluate the invalid condition.
        if (typeof attrMetadata.invalid === 'string') {
            const targets = attributes.filter((item) => item.name === attrMetadata.invalid);

            for (const target of targets) {
                target.$$invalid = this.isInvalid(objectType, attributes, target);

                if (target.$$invalid) {
                    return true;
                }
            }
        } else if (Array.isArray(attrMetadata.invalid)) {
            return attrMetadata.invalid.some((attrName) => {
                if (typeof attrName !== 'string') {
                    return false;
                }

                const targets = attributes.filter((item) => item.name === attrName);

                for (const target of targets) {
                    target.$$invalid = this.isInvalid(objectType, attributes, target);

                    if (target.$$invalid) {
                        return true;
                    }
                }

                return false;
            });
        }
        // TODO: "hidden" and "readOnly" - string and array
        return false;
    };

    private nserverIsInvalid = (objectType: string, attributes: IAttributeModel[], attribute: IAttributeModel) => {
        if (!attribute.value) {
            return true;
        }

        const reverseZone = (attributes ?? []).find((item) => {
            return item.name === 'reverse-zone';
        });

        if (!reverseZone || !reverseZone.value.length) {
            // no zones?
            attribute.$$info = '';
            attribute.$$error = 'No reverse zones';
            return true;
        }

        if (attribute.value && IpAddressService.getCidrAddress(attribute.value)) {
            attribute.$$info = '';
            attribute.$$error = 'IP notation not allowed, use a fully qualified domain name';
            return true;
        }
        // check it looks something like a hostname
        if (!this.hostnameRe.exec(attribute.value)) {
            attribute.$$info = '';
            attribute.$$error = '';
            return true;
        }
        const sameValList = (attributes ?? []).filter((attr: IAttributeModel) => {
            return attribute.name === attr.name && attribute.value === attr.value;
        });
        if (sameValList.length > 1) {
            // should have found itself once, otherwise it's a duplicate
            attribute.$$info = '';
            attribute.$$error = 'Duplicate value';
            return true;
        }
        return false;
    };

    private isModifyMode(_objectType: string, attributes: IAttributeModel[]): boolean {
        // If "created" is filled, we're modifying
        const created = attributes.find((item) => item.name.toUpperCase() === 'CREATED');
        return typeof created?.value === 'string' && created.value.length > 0;
    }

    private isComaintained = (objectType: string, attributes: any): boolean => {
        return this.whoisResourcesService.isComaintained(attributes);
    };

    private isNetnameDisabled = (objectType: string, attributes: any): boolean => {
        return this.whoisResourcesService.isComaintainedWithNccHmMntner(attributes);
    };

    // Notes on metadata structure:
    //
    // Example 1
    // ---------
    //
    // "admin-c": {minOccurs: 1, refs: ["person", "role"], hidden: {invalid: ["prefix", "nserver"]}},
    //
    // should be read: admin-c is a mandatory field which can be added as many times as you like
    // (minOccurs:1,  [by default]).
    //
    // It uses an autocomplete mechanism which refers to "person" and "role" objects.
    //
    // It should be hidden when EITHER the prefix OR any nserver values are invalid
    //
    // Example 2
    // ---------
    // nserver: {..., invalid: new RegExp("^[a-z]{2,999}$"), hidden: testFunction}
    //
    // Attribute value is invalid if it does NOT match the RegExp, i.e. the regex should
    // match a valid value.
    //
    // Attribute will be hidden if the function "testFunction" returns true. The function
    // will be invoked like this:
    //
    //     result = testFunction(objectType, attributes, attribute);
    //

    private convertMeta(obj: TObjectTypesMap): TObjectMetadata {
        const newObj: TObjectMetadata = {};

        for (const [key, objectType] of Object.entries(obj)) {
            const attributes: Record<string, Partial<IObjectTypeAttribute>> = {};
            for (const attribute of objectType.attributes) {
                const metadata: Partial<IObjectTypeAttribute> = {};
                if (attribute.primaryKey) {
                    metadata.primaryKey = true;
                    metadata.maxOccurs = 1;
                    metadata.minOccurs = 1;
                }
                if (attribute.mandatory) {
                    metadata.minOccurs = 1;
                }
                if (!attribute.multiple) {
                    metadata.maxOccurs = 1;
                }
                if (attribute.refs?.length) {
                    metadata.refs = attribute.refs;
                }
                if (attribute.searchable) {
                    metadata.searchable = true;
                }
                if (attribute.isEnum) {
                    metadata.staticList = true;
                }
                attributes[attribute.name] = metadata;
            }
            newObj[key] = attributes;
        }
        return newObj;
    }

    private makeObjectMetadata(): TObjectMetadata {
        const metadata: TObjectMetadata = this.convertMeta(this.whoisMetaService.objectTypesMap);

        // add some custom wizard-related attributes hostname
        metadata.domain.nserver = { minOccurs: 2 };

        metadata.prefix = {
            prefix: {
                hidden: { invalid: ['mnt-by'] },
                invalid: [this.prefixIsInvalid, this.domainsAlreadyExist],
                maxOccurs: 1,
                minOccurs: 1,
                primaryKey: true,
            },
            descr: {},
            nserver: { minOccurs: 2, hidden: { invalid: 'prefix' }, invalid: this.nserverIsInvalid },
            'reverse-zone': { minOccurs: 1, maxOccurs: 1, hidden: { invalid: ['prefix', 'nserver'] } },
            'ds-rdata': {},
            org: { refs: ['organisation'] },
            'admin-c': { minOccurs: 1, refs: ['person', 'role'], hidden: { invalid: ['prefix', 'nserver'] } },
            'tech-c': { minOccurs: 1, refs: ['person', 'role'], hidden: { invalid: ['prefix', 'nserver'] } },
            'zone-c': { minOccurs: 1, refs: ['person', 'role'], hidden: { invalid: ['prefix', 'nserver'] } },
            remarks: {},
            notify: {},
            'mnt-by': { minOccurs: 1, refs: ['mntner'] },
            created: { maxOccurs: 1 },
            'last-modified': { minOccurs: 0, maxOccurs: 1 },
            source: { readOnly: true, minOccurs: 1, maxOccurs: 1, hidden: { invalid: ['mnt-by'] } },
        };

        // Here we assume that the basic rules are the same for these attributes
        const attrs = ['aut-num', 'inetnum', 'inet6num'];
        for (const attrName of attrs) {
            metadata[attrName][attrName].invalid = [];
            metadata[attrName][attrName].hidden = { invalid: ['mnt-by'] };
            metadata[attrName][attrName].readOnly = this.isModifyMode;
            metadata[attrName].org.readOnly = this.isComaintained;
            metadata[attrName]['sponsoring-org'].readOnly = true;
            metadata[attrName].status.readOnly = this.isModifyMode;
            metadata[attrName].source.readOnly = this.isModifyMode;
        }
        metadata.inetnum.netname.readOnly = this.isNetnameDisabled;
        metadata.inet6num.netname.readOnly = this.isNetnameDisabled;
        return metadata;
    }
}
