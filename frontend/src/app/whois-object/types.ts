import { IAttributeModel } from 'src/app/shared/whois-response-type.model';

export interface IDefaultMaintainer {
    objects: {
        object: IWhoisObjectBaseModel[];
    };
}

export interface IWhoisObjectBaseModel {
    type: string;
    link?: {
        type: string;
        href: string;
    };
    source: {
        id: string;
    };
    'primary-key': {
        attribute: IAttributeModel[];
    };
    attributes: {
        attribute: IAttributeModel[];
    };
}
