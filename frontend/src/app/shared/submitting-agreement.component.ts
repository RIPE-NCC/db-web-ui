import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
    selector: 'submitting-agreement',
    template: ` <section>
        By submitting this form you explicitly express your agreement with the
        <a href="https://apps.db.ripe.net/db-web-ui/legal#terms-and-conditions" target="_blank" class="link-color"
            >RIPE Database Terms and Conditions <em class="fa-light fa-arrow-up-right-from-square"></em
        ></a>
    </section>`,
    styles: `section {
        color: #3d3d3d;
        font-size:.875em
    }`,
    standalone: true,
    changeDetection: ChangeDetectionStrategy.Eager,
})
export class SubmittingAgreementComponent {}
