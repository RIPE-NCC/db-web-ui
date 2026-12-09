import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbTypeahead } from '@ng-bootstrap/ng-bootstrap';
import { Observable, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, map, mergeMap } from 'rxjs/operators';
import { IAttributeModel } from '../shared/whois-response-type.model';
import { CharsetToolsService } from './charset-tools.service';
import { RestService } from './rest.service';

// This component was created because of ngbTypeahead moving from version 9.0.2; cannot handle attribute as parameter in call autocompleteAttribute https://github.com/ng-bootstrap/ng-bootstrap/issues/4055
// TODO delete this component once create-modify.component start using attribute-renderer.component (if that is good solution at all)
@Component({
    selector: 'typeahead',
    template: `<input
        type="text"
        [attr.name]="attribute.name + '$' + idx"
        class="form-control"
        placeholder="{{ placeholder }}"
        autocomplete="off"
        [(ngModel)]="attribute.value"
        [required]="attribute.$$meta?.$$mandatory ?? false"
        [disabled]="attribute.$$meta?.$$disable ?? false"
        (blur)="blurEmit()"
        [ngbTypeahead]="autocompleteAttribute"
        [resultFormatter]="autocompleteAttributeRFormatter"
        [inputFormatter]="autocompleteAttributeIFormatter"
    />`,
    standalone: true,
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [FormsModule, NgbTypeahead],
})
export class TypeaheadComponent {
    private restService = inject(RestService);
    charsetToolsService = inject(CharsetToolsService);

    @Input()
    attribute!: IAttributeModel;
    @Input()
    idx!: number;
    @Input()
    placeholder!: string;
    @Output()
    blurEmitter = new EventEmitter();

    public autocompleteAttribute = (text$: Observable<string>) =>
        // value.key as value.readableName for value in referenceAutocomplete(attribute, $viewValue)
        text$.pipe(
            debounceTime(200),
            distinctUntilChanged(),
            mergeMap((term) => this.referenceAutocomplete(term)),
            map((terms: any[]) => terms.map((term: any) => term)),
        );

    // for chosen item from list put key, otherwise is  value
    public autocompleteAttributeIFormatter = (result: any) => (result.key ? result.key : result);
    public autocompleteAttributeRFormatter = (result: any) => result.readableName;

    public blurEmit() {
        this.blurEmitter.emit(this.attribute);
    }

    public referenceAutocomplete(userInput: string) {
        const attrName = this.attribute.name;
        const refs = this.attribute.$$meta?.$$refs;
        const utf8Substituted = this.warnForNonSubstitutableUtf8(this.attribute, userInput);
        if (utf8Substituted && refs && TypeaheadComponent.isServerLookupKey(refs)) {
            return this.restService.autocompleteAdvanced(of(userInput), refs).pipe(
                map((resp) => this.addNiceAutocompleteName(this.filterBasedOnAttr(resp, attrName), attrName)),
                catchError(() => of([])),
            );
        } else {
            // No suggestions since nohandleSsoResponset a reference
            return of([]);
        }
    }

    private warnForNonSubstitutableUtf8(attribute: any, userInput: string) {
        if (!this.charsetToolsService.isLatin1(userInput)) {
            // see if any chars can be substituted
            const subbedValue = this.charsetToolsService.replaceSubstitutables(userInput);
            if (!this.charsetToolsService.isLatin1(subbedValue)) {
                attribute.$$error = "Input contains illegal characters. These will be converted to '?'";
                return false;
            } else {
                attribute.$$error = '';
                return true;
            }
        }
        return true;
    }

    private static isServerLookupKey(refs: any) {
        return !(refs === undefined || refs.length === 0);
    }

    private addNiceAutocompleteName(items: any[], attrName: string) {
        return items.map((item) => {
            let name = '';
            let separator = ' / ';
            if (item.type === 'person') {
                name = item.person;
            } else if (item.type === 'role') {
                name = item.role;
                if (attrName === 'abuse-c' && typeof item['abuse-mailbox'] === 'string') {
                    name = name.concat(separator + item['abuse-mailbox']);
                }
            } else if (item.type === 'aut-num') {
                // When we're using an as-name then we'll need 1st descr as well (pivotal#116279723)
                name = Array.isArray(item.descr) && item.descr.length ? [item['as-name'], separator, item.descr[0]].join('') : item['as-name'];
            } else if (typeof item['org-name'] === 'string') {
                name = item['org-name'];
            } else if (Array.isArray(item.descr)) {
                name = item.descr.join('');
            } else if (Array.isArray(item.owner)) {
                name = item.owner.join('');
            } else {
                separator = '';
            }
            item.readableName = TypeaheadComponent.escape(item.key + separator + name);
            return item;
        });
    }

    private filterBasedOnAttr(suggestions: any[], attrName: string) {
        return suggestions.filter((item) => {
            if (attrName === 'abuse-c') {
                return item['abuse-mailbox'] != null && item['abuse-mailbox'] !== '';
            }
            return true;
        });
    }

    private static escape(input: string) {
        return input.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
}
