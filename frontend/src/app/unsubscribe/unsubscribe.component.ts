import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoadingIndicatorComponent } from '../shared/loadingindicator/loading-indicator.component';
import { UnsubscribeService } from './unsubscribe.service';

@Component({
    templateUrl: './unsubscribe.component.html',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [LoadingIndicatorComponent],
})
export class UnsubscribeComponent implements OnInit {
    unsubscribeService = inject(UnsubscribeService);
    router = inject(Router);
    activatedRoute = inject(ActivatedRoute);

    public messageId: string | null = null;
    public email: string | null = null;
    public unsubscribed: boolean = false;
    public loading: boolean = true;

    public ngOnInit() {
        const messageId = this.activatedRoute.snapshot.paramMap.get('messageId');
        if (!messageId) {
            void this.router.navigate(['/not-found']);
            return;
        }
        this.messageId = messageId;
        this.unsubscribeService.unsubscribe(this.messageId).subscribe({
            next: (response: string) => {
                this.email = response;
                this.loading = false;
                this.unsubscribed = true;
            },
            error: () => {
                this.loading = false;
                this.unsubscribed = false;
            },
        });
    }
}
