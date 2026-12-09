import { Directive, DOCUMENT, ElementRef, EventEmitter, HostListener, inject, Output } from '@angular/core';

export function debounce(delay: number = 25): MethodDecorator {
    return function (target: any, propertyKey: string | symbol, descriptor: PropertyDescriptor) {
        let timeout: ReturnType<typeof setTimeout> | null = null;

        const original = descriptor.value;

        descriptor.value = function (...args: any[]) {
            if (timeout) {
                clearTimeout(timeout);
            }

            timeout = setTimeout(() => original.apply(this, args), delay);
        };

        return descriptor;
    };
}

@Directive({ selector: '[table-scroller]', standalone: true })
export class TableScrollerDirective {
    private elRef = inject(ElementRef);
    private document = inject<Document>(DOCUMENT);

    @Output() scrolled = new EventEmitter();

    private lastRemaining = 9999;
    private lengthThreshold = 200;

    @HostListener('scroll', ['$event'])
    @debounce()
    onListenerTriggered(event: UIEvent): void {
        // @ts-ignore
        const remaining = event.target.scrollHeight - (event.target.clientHeight + event.target.scrollTop);

        //if we have reached the threshold
        if (remaining < this.lengthThreshold && remaining - this.lastRemaining < 0) {
            this.scrolled.emit();
        }
        this.lastRemaining = remaining;
    }
}
