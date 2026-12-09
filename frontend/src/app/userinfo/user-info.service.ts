import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { CookieService } from 'ngx-cookie-service';
import { Observable, of, Subject, throwError } from 'rxjs';
import { catchError, map, share, tap, timeout } from 'rxjs/operators';
import { IUserInfoOrganisation, UserOidc, UserOrgsAndRegistrations } from '../dropdown/org-data-type.model';

@Injectable({ providedIn: 'root' })
export class UserInfoService {
    private http = inject(HttpClient);
    private cookies = inject(CookieService);

    private userInfo: UserOrgsAndRegistrations | undefined;
    private selectedOrganisation: IUserInfoOrganisation | undefined;
    private userOrgsAndRolesSubject = new Subject<UserOrgsAndRegistrations>();
    userOrgsAndRoles$ = this.userOrgsAndRolesSubject.asObservable();

    user = signal<UserOidc | null>(null);

    isLoggedIn = computed(() => !!this.user());

    getLoggedInOidc(): Observable<UserOidc> {
        return this.http.get<UserOidc>('api/user-oidc/me').pipe(
            timeout(30000),
            share(),
            tap((user) => this.user.set(user)),
            catchError((error: unknown) => {
                console.error('authenticate error:', error);
                if (error instanceof HttpErrorResponse && error.status === 401) {
                    this.user.set(null);
                }
                return throwError(() => error);
            }),
        );
    }

    getUserOrgsAndRoles(): Observable<UserOrgsAndRegistrations> {
        if (this.userInfo) {
            return of(this.userInfo);
        }
        return this.http.get<UserOrgsAndRegistrations>('api/whois-internal/api/user/info').pipe(
            timeout(30000),
            share(),
            tap((response) => {
                this.userInfo = response;
                this.userOrgsAndRolesSubject.next(response);
            }),
            catchError((error: unknown) => {
                console.error('authenticate error:', error);
                return throwError(() => error);
            }),
        );
    }

    clearUser(): void {
        this.user.set(null);
    }

    public getSelectedOrganisation(): Observable<IUserInfoOrganisation> {
        const storedSelectionId = this.getSelectedOrgFromCookie();
        return this.getUserOrgsAndRoles().pipe(
            map((userInfo: UserOrgsAndRegistrations) => {
                if (storedSelectionId) {
                    if (Array.isArray(userInfo.organisations)) {
                        for (const org of userInfo.organisations) {
                            if ('org:' + org.orgObjectId === storedSelectionId.toString()) {
                                this.selectedOrganisation = org;
                                break;
                            }
                        }
                    }
                    if (Array.isArray(userInfo.members)) {
                        for (const org of userInfo.members) {
                            if (org.membershipId.toString() === storedSelectionId.toString()) {
                                this.selectedOrganisation = org;
                                break;
                            }
                        }
                    }
                }
                if (!this.selectedOrganisation) {
                    let orgs: IUserInfoOrganisation[] = [];
                    if (userInfo.organisations) {
                        orgs = orgs.concat(userInfo.organisations);
                    }
                    if (userInfo.members) {
                        orgs = orgs.concat(userInfo.members);
                    }
                    orgs.sort((o1, o2) => {
                        return o1.organisationName.localeCompare(o2.organisationName);
                    });
                    this.selectedOrganisation = orgs[0];
                }
                return this.selectedOrganisation;
            }),
        );
    }

    setSelectedOrganisation(selected: any) {
        this.selectedOrganisation = selected;
        this.cookies.set(
            'activeMembershipId',
            selected.membershipId !== undefined ? selected.membershipId : 'org:' + selected.orgObjectId,
            1,
            '/',
            '.ripe.net',
            true,
        );
        localStorage.removeItem('selectedOrg');
    }

    private getSelectedOrgFromCookie(): string {
        return this.cookies.get('activeMembershipId');
    }
}
