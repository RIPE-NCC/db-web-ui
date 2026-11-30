import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class MessageStoreService {
    private messages = new Map<string, unknown>();

    public add<T>(key: string, value: T): void {
        this.messages.set(key, value);
    }

    public get<T>(key: string): T | undefined {
        const value = this.messages.get(key);
        this.messages.delete(key);

        return value as T | undefined;
    }
}
