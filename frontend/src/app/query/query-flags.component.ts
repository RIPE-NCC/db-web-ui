import { ChangeDetectionStrategy, Component, Input, OnChanges, inject } from '@angular/core';
import { FlagComponent } from '../shared/flag/flag.component';
import { IQueryFlag, QueryFlagsService } from './query-flags.service';

@Component({
    selector: 'query-flags',
    templateUrl: './query-flags.component.html',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [FlagComponent],
})
export class QueryFlagsComponent implements OnChanges {
    private queryFlagsService = inject(QueryFlagsService);

    // whole string entered in search field
    @Input()
    inputTerm!: string;
    // all strings starting with - which user entered; valid and invalid flags
    flags: string[] = [];
    // just valid query flags
    queryFlags: IQueryFlag[] = [];

    ngOnChanges() {
        this.flags = this.queryFlagsService.getFlagsFromTerm(this.inputTerm);
        this.queryFlags = this.flags?.length > 0 ? this.queryFlagsService.getFlags(this.flags) : [];
    }
}
