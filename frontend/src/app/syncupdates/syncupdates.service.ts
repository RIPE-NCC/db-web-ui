import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class SyncupdatesService {
    private $http = inject(HttpClient);

    public update(rpslObject: string): Observable<string> {
        return this.$http.post('api/syncupdates', encodeURIComponent(rpslObject.trim()), {
            responseType: 'text',
            withCredentials: true,
        });
    }
}
