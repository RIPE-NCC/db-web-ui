// jsdom does not implement IntersectionObserver
if (!('IntersectionObserver' in globalThis)) {
    globalThis.IntersectionObserver = class {
        readonly root: Element | Document | null = null;
        readonly rootMargin: string = '';
        readonly thresholds: ReadonlyArray<number> = [];

        observe(_target: Element): void {}
        unobserve(_target: Element): void {}
        disconnect(): void {}

        takeRecords(): IntersectionObserverEntry[] {
            return [];
        }
    } as unknown as typeof IntersectionObserver;
}

// jsdom does not implement scrollIntoView
Element.prototype.scrollIntoView ??= () => {};
