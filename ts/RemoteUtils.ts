/*******************************************************************************
 * Copyright (c) 2026 Maxprograms.
 *
 * This program and the accompanying materials
 * are made available under the terms of the Eclipse Public License 1.0
 * which accompanies this distribution, and is available at
 * https://www.eclipse.org/org/documents/epl-v10.html
 *
 * Contributors:
 *     Maxprograms - initial API and implementation
 *******************************************************************************/

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { I18n } from "./i18n.js";

export interface RemoteMemory {
    id: string;
    name: string;
    owner: string;
    project: string;
    subject: string;
    client: string;
    creationDate: number;
    open: boolean;
}

export class RemoteUtils {

    private static i18n: I18n = RemoteUtils.loadI18n();

    private constructor() {
        // static utilities only
    }

    private static loadI18n(): I18n {
        let moduleDir: string = dirname(fileURLToPath(import.meta.url));
        let resourcesFile: string = join(moduleDir, 'i18n', 'typesrestmem_en.json');
        return new I18n(resourcesFile);
    }

    static normalizeServer(server: string): string {
        if (server.endsWith('/')) {
            return server.substring(0, server.length - 1);
        }
        return server.trim();
    }

    static async getTicket(server: string, user: string, password: string): Promise<string> {
        let base: string = RemoteUtils.normalizeServer(server);
        let credentials: string = Buffer.from(user + ':' + password, 'utf-8').toString('base64');
        let response: Response = await fetch(base + '/remote', {
            method: 'GET',
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                'Authorization': 'BASIC ' + credentials
            }
        });
        let json: Record<string, unknown> = await response.json() as Record<string, unknown>;
        if (json.status === 'OK') {
            return json.ticket as string;
        }
        let reason: string = typeof json.reason === 'string' ? json.reason : RemoteUtils.i18n.format(
            RemoteUtils.i18n.getString('remoteUtils', 'authenticationFailed'), [base]);
        throw new Error(reason);
    }

    static async getRemoteMemories(server: string, ticket: string): Promise<RemoteMemory[]> {
        let base: string = RemoteUtils.normalizeServer(server);
        let response: Response = await fetch(base + '/memories', {
            method: 'GET',
            headers: {
                'Session': ticket,
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            }
        });
        let json: Record<string, unknown> = await response.json() as Record<string, unknown>;
        if (json.status === 'OK') {
            return json.memories as RemoteMemory[];
        }
        let reason: string = typeof json.reason === 'string' ? json.reason : RemoteUtils.i18n.format(
            RemoteUtils.i18n.getString('remoteUtils', 'listMemoriesFailed'), [base]);
        throw new Error(reason);
    }
}
