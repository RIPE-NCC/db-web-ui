import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { AttributeMetadataService } from '../attribute/attribute-metadata.service';
import { AttributeRendererComponent } from '../attribute/attribute-renderer.component';
import { PropertiesService } from '../properties.service';
import { AlertsService } from '../shared/alert/alerts.service';
import { FilteroutAttributeByHiddenPipe } from '../shared/filterout-attribute-by-hidden.pipe';
import { FilteroutAttributeByNamePipe } from '../shared/filterout-attribute-by-name.pipe';
import { SubmittingAgreementComponent } from '../shared/submitting-agreement.component';
import { IAttributeModel, IWhoisObjectModel } from '../shared/whois-response-type.model';
import { MessageStoreService } from '../updatesweb/message-store.service';

@Component({
    selector: 'whois-object-editor',
    templateUrl: './whois-object-editor.component.html',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [AttributeRendererComponent, SubmittingAgreementComponent, MatButton, FilteroutAttributeByHiddenPipe, FilteroutAttributeByNamePipe],
})
export class WhoisObjectEditorComponent implements OnInit {
    private attributeMetadataService = inject(AttributeMetadataService);
    private messageStoreService = inject(MessageStoreService);
    private alertsService = inject(AlertsService);
    private properties = inject(PropertiesService);

    @Input()
    public model!: IWhoisObjectModel;
    @Input()
    public disableSubmit?: boolean;
    @Input()
    public deletable?: boolean;

    public objectName!: string;
    public objectType!: string;
    public source!: string;
    public missingMandatoryAttributes: string[] = [];

    public attributes!: IAttributeModel[];

    @Output()
    public cancelClicked = new EventEmitter();
    @Output()
    public updateClicked: EventEmitter<IWhoisObjectModel> = new EventEmitter<IWhoisObjectModel>();
    @Output()
    public deleteClicked = new EventEmitter();

    private originalAttibutes!: IAttributeModel[];

    public ngOnInit() {
        // Assign to short-cut accessor.
        this.attributes = this.model.attributes.attribute;
        this.addCommentsToValueOfAtrributes(this.attributes);

        // the type is always the first attribute
        this.objectName = this.attributes[0].value;
        this.objectType = this.attributes[0].name;

        if (typeof this.model.source !== 'undefined') {
            this.source = this.model.source.id.toUpperCase();
        } else {
            this.source = this.properties.SOURCE;
            this.model.source = {
                id: this.source,
            };
        }
        const createdAttr = this.attributes.filter((attr: IAttributeModel) => {
            return attr.name.toLowerCase() === 'created';
        });
        if (createdAttr && createdAttr.length && createdAttr[0].value) {
            // make a copy of the object in case we need to restore
            this.originalAttibutes = structuredClone(this.attributes);

            // decorate the object
            this.attributeMetadataService.enrich(this.objectType, this.attributes);

            // get the mandatory attributes for this object
            this.missingMandatoryAttributes = this.getMissingMandatoryAttributes();

            // save object for later diff in display-screen
            this.messageStoreService.add('DIFF', structuredClone(this.attributes));
        } else {
            this.originalAttibutes = structuredClone(this.attributes);
            this.attributeMetadataService.enrich(this.objectType, this.attributes);
            this.missingMandatoryAttributes = this.getMissingMandatoryAttributes();
        }
        if (this.missingMandatoryAttributes.length > 0) {
            this.alertsService.setGlobalWarning(`Missing mandatory attribute: ${this.missingMandatoryAttributes.join(', ')}`);
        }
    }

    public btnCancelClicked() {
        this.model.attributes.attribute = this.attributes = structuredClone(this.originalAttibutes);
        this.cancelClicked.emit();
    }

    public btnSubmitClicked() {
        if (this.objectType !== 'domain' && this.objectType !== 'prefix') {
            this.removeEmptyAttributes();
        }
        this.updateClicked.emit(this.model);
    }

    public btnDeleteClicked() {
        this.deleteClicked.emit(this.model);
    }

    public hasErrorAttribute(): boolean {
        return this.attributes.some((attribute) => attribute.$$error !== undefined && attribute.$$error !== '');
    }

    private removeEmptyAttributes() {
        // find indexes of empty attributes, highest index first
        const emptyAttrIndexes = this.attributes
            .map((attr: IAttributeModel, index: number) => {
                if (typeof attr.value !== 'string' || attr.value.trim().length === 0) {
                    return index;
                }
                return -1;
            })
            .filter((index: number) => {
                return index > 0;
            })
            .reverse();

        // remove the empty attributes
        for (const i of emptyAttrIndexes) {
            this.attributes.splice(i, 1);
        }
    }

    private addCommentsToValueOfAtrributes(attributes: IAttributeModel[]) {
        attributes.forEach((attr: IAttributeModel) => {
            if (attr.comment && attr.comment.trim().length > 0) {
                if (attr.value.trim().length === 0) {
                    attr.value += '# ' + attr.comment;
                } else {
                    attr.value += ' # ' + attr.comment;
                }
                attr.comment = undefined;
            }
        });
    }

    private getMissingMandatoryAttributes(): string[] {
        const existingCounts = new Map<string, number>();
        for (const attr of this.attributes ?? []) {
            existingCounts.set(attr.name, (existingCounts.get(attr.name) ?? 0) + 1);
        }
        const requiredAttributes = this.attributeMetadataService.determineAttributesForNewObject(this.objectType);
        const missing: string[] = [];

        for (const { name } of requiredAttributes) {
            const count = existingCounts.get(name) ?? 0;
            if (count > 0) {
                existingCounts.set(name, count - 1);
            } else {
                missing.push(name);
            }
        }
        return missing;
    }

    protected readonly String = String;
}
