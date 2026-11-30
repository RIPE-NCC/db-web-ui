export interface INvPair {
    name: string;
    value: string;
}

export interface IStrNvPair {
    str: INvPair;
}

export interface IIntNvPair {
    int: INvPair;
}

export interface IArrNvPair {
    name: string;
    arr: {
        name: string;
        str: INvPair;
    };
}
export interface IDocNvPair {
    doc: {
        strs: IStrNvPair[];
    };
}
export interface ILstObj {
    lst: {
        name: string;
        arrs: IArrNvPair[];
        ints: IIntNvPair[];
        strs: IStrNvPair[];
        lsts: ILstObj[];
    };
}

export interface ISearchResponseModel {
    result: {
        name: string;
        start: number;
        numFound: number;
        docs: IDocNvPair[];
    };
    lsts: ILstObj[];
}

export interface IResultSummary {
    name: string;
    value: number;
}

export interface IHighlight {
    name: string;
    value: string;
}

export type THighlightMap = Record<string, IHighlight[]>;
export type TAttributeMap = Record<string, string>;

export interface IParsedSearchResult {
    hls: IHighlight[];
    lookupKey: string;
    name: string;
    value: string;
}
