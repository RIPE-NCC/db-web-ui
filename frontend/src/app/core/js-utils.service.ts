import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class JsUtilService {
    /**
     * Checks the types of args against an array of expected JS types and throws a
     * TypeError if not. Uses the types returned by JsUtilService.typeOf(obj) rather
     * than Javascript's own.
     *
     * @param args JS built-in "arguments"
     * @param types String array of type names returned by typeOf
     */
    public checkTypes(args: any[], types: any) {
        args = [].slice.call(args);
        for (let i = 0; i < types.length; ++i) {
            if (this.typeOf(args[i]) !== types[i]) {
                throw new TypeError(['checkTypes: param ', i, ' must be of type ', types[i], ' but was ', this.typeOf(args[i])].join(''));
            }
        }
    }

    /**
     * Returns a string describing the internal JavaScript type tag of an object,
     * rather than the result of `typeof`. This allows identification of a wider
     * range of types, such as Array, Date and RegExp.
     *
     * @param obj Any JavaScript value
     * @returns Lowercase description of the JavaScript type
     */
    public typeOf(obj: unknown): string {
        return Object.prototype.toString.call(obj).slice(8, -1).toLowerCase();
    }
}
