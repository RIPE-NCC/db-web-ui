import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class RpkiValidatorService {
    private http = inject(HttpClient);

    hasRoa(origin: string, route: string) {
        const params = new HttpParams().set('origin', origin).set('route', route);
        return this.http.get<any>(`api/whois-internal/public/rpki/roa`, { params });
    }

    getRoas(type: string, prefix: string): Observable<string[]> {
        return this.http.get<string[]>(`api/whois-internal/api/resources/${type}/${prefix}/roas`);
    }
}
