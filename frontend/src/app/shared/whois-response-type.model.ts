export interface IObjectMessageModel {
    attribute?: IAttributeModel;
    severity?: string;
    text?: string;
    args?: IObjectMessageArgValueModel[];
    plainText?: string;
}

interface IObjectMessageArgValueModel {
    value: string;
}

export interface IWhoisLinkModel {
    type: string;
    href: string;
}

export interface IObjectVersionsModel {
    errormessages?: {
        errormessage: IObjectMessageModel[];
    };
    versions: {
        type: string;
        key: string;
        version: IObjectVersionPreviewModel[];
    };
    version: IVersion;
}

export interface IObjectVersionPreviewModel {
    revision: number;
    date: Date;
    operation: string;
}

export interface IObjectVersionResponse {
    objects: {
        object: IWhoisObjectModel[];
    };
    errormessages?: {
        errormessage: IObjectMessageModel[];
    };
    version: IVersion;
}

export interface IAttributeMeta {
    $$idx?: number;
    $$mandatory?: boolean;
    $$multiple?: boolean;
    $$primaryKey?: boolean;
    $$refs?: string[];
    $$searchable?: boolean;
    $$isEnum?: boolean;
    $$isLir?: boolean;
    $$disable?: boolean;
    $$short?: string;
}

export interface IAttributeModel {
    name: string;
    value?: string | any;
    link?: IWhoisLinkModel;
    'referenced-type'?: string;
    managed?: boolean; // value managed by RIPE NCC
    $$error?: string;
    $$info?: string;
    $$invalid?: boolean;
    $$id?: string;
    comment?: string;
    $$success?: string;
    $$statusOptionList?: IStatusOption[];
    $$hidden?: boolean;
    $$disable?: boolean;
    $$hashKey?: string;
    $$meta?: IAttributeMeta;
}

export interface IStatusOption {
    key: string;
    value: string;
}

// FIXME duplicated IWhoisObject
export interface IWhoisObjectModel {
    type?: string;
    link?: IWhoisLinkModel;
    source: {
        id: string;
    };
    'primary-key'?: {
        attribute: IAttributeModel[];
    };
    attributes: {
        attribute: IAttributeModel[];
    };
    objectmessages?: {
        objectmessage: IObjectMessageModel[];
    };
    'resource-holder'?: {
        key: string;
        name: string;
    };
    'abuse-contact'?: IAbuseCModel;
    managed?: boolean;
    version?: IVersion | number;
}

interface IAbuseCModel {
    key: string;
    email: string;
    suspect?: boolean;
    'org-id'?: string;
}

export interface IVersion {
    version: string;
    timestamp: string;
}

export interface IWhoisResponseModel {
    link?: IWhoisLinkModel;
    errormessages?: {
        errormessage: IObjectMessageModel[];
    };
    service?: {
        name: string;
    };
    parameters?: {
        'inverse-lookup': {};
        'type-filters': {};
        flags: {};
        'query-strings': {
            'query-string': [
                {
                    value: string;
                },
            ];
        };
        sources: {};
    };
    objects?: {
        object: IWhoisObjectModel[];
    };
    'terms-and-conditions'?: any;
    version?: IVersion;
}

export interface IMntByModel {
    auth?: string[];
    key: string;
    mine?: boolean;
    type: string;
    isNew?: boolean;
}

export interface IDeleteObjectResponse {
    link: IWhoisLinkModel;
    objects: {
        object: {
            type: string;
            link: IWhoisLinkModel;
            source: {
                id: string;
            };
            'primary-key': {
                attribute: IAttributeModel[];
            };
            attributes: {
                attribute: IAttributeModel[];
            };
        }[];
    };
    'terms-and-conditions': IWhoisLinkModel;
}
