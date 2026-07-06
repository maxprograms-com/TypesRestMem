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

import { randomUUID } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { DOMBuilder, SAXParser, XMLDocument, XMLElement } from "typesxml";
import type { Match } from "typesmatch";
import { I18n } from "./i18n.js";
import { createSingleFileZip } from "./zip.js";
import { RemoteUtils } from "./RemoteUtils.js";

export class RestMemory {

    private server: string;
    private ticket: string;
    private memoryName: string;
    private i18n: I18n;

    private constructor(server: string, ticket: string, memoryName: string) {
        this.server = server;
        this.ticket = ticket;
        this.memoryName = memoryName;
        let moduleDir: string = dirname(fileURLToPath(import.meta.url));
        let resourcesFile: string = join(moduleDir, 'i18n', 'typesrestmem_en.json');
        this.i18n = new I18n(resourcesFile);
    }

    static async open(server: string, user: string, password: string, memoryName: string): Promise<RestMemory> {
        let base: string = RemoteUtils.normalizeServer(server);
        let ticket: string = await RemoteUtils.getTicket(base, user, password);
        let tm: RestMemory = new RestMemory(base, ticket, memoryName);
        await tm.postMessage({ command: 'openMemory', memory: memoryName });
        return tm;
    }

    getName(): string {
        return this.memoryName;
    }

    getType(): string {
        return 'RemoteTM';
    }

    async close(): Promise<void> {
        await this.postMessage({ command: 'closeMemory', memory: this.memoryName });
    }

    async deleteDatabase(): Promise<void> {
        await this.postMessage({ command: 'removeMemory', memory: this.memoryName });
    }

    async commit(): Promise<void> {
        await this.postMessage({ command: 'commit', memory: this.memoryName });
    }

    async searchTranslation(searchStr: string, srcLang: string, tgtLang: string, similarity: number,
        caseSensitive?: boolean): Promise<Match[]> {
        let json: Record<string, unknown> = await this.postMessage({
            command: 'searchTranslation',
            memory: this.memoryName,
            searchStr: searchStr,
            srcLang: srcLang,
            tgtLang: tgtLang,
            similarity: similarity,
            caseSensitive: caseSensitive === true
        });
        let array: Record<string, unknown>[] = json.matches as Record<string, unknown>[];
        let matches: Match[] = [];
        for (let i: number = 0; i < array.length; i++) {
            matches.push(this.toMatch(array[i]));
        }
        return matches;
    }

    async searchAll(searchStr: string, srcLang: string, similarity: number, caseSensitive?: boolean): Promise<XMLElement[]> {
        let json: Record<string, unknown> = await this.postMessage({
            command: 'searchAll',
            memory: this.memoryName,
            searchStr: searchStr,
            srcLang: srcLang,
            similarity: similarity,
            caseSensitive: caseSensitive === true
        });
        return this.toElementList(json.tus as string[]);
    }

    async concordanceSearch(searchStr: string, srcLang: string, limit?: number, isRegexp?: boolean,
        caseSensitive?: boolean): Promise<XMLElement[]> {
        let json: Record<string, unknown> = await this.postMessage({
            command: 'concordanceSearch',
            memory: this.memoryName,
            searchStr: searchStr,
            srcLang: srcLang,
            limit: limit === undefined ? 50 : limit,
            isRegexp: isRegexp === true,
            caseSensitive: caseSensitive === true
        });
        return this.toElementList(json.tus as string[]);
    }

    async storeTu(tu: XMLElement): Promise<void> {
        await this.postMessage({ command: 'storeTu', memory: this.memoryName, tu: tu.toString() });
    }

    async getTu(tuid: string): Promise<XMLElement | undefined> {
        let json: Record<string, unknown> = await this.postMessage({ command: 'getTu', memory: this.memoryName, tuid: tuid });
        if (typeof json.tu === 'string') {
            return this.toElement(json.tu);
        }
        return undefined;
    }

    async removeTu(tuid: string): Promise<void> {
        await this.postMessage({ command: 'removeTu', memory: this.memoryName, tuid: tuid });
    }

    async getAllClients(): Promise<string[]> {
        let json: Record<string, unknown> = await this.postMessage({ command: 'memoryClients', memory: this.memoryName });
        return json.clients as string[];
    }

    async getAllLanguages(): Promise<string[]> {
        let json: Record<string, unknown> = await this.postMessage({ command: 'memoryLanguages', memory: this.memoryName });
        return json.languages as string[];
    }

    async getAllProjects(): Promise<string[]> {
        let json: Record<string, unknown> = await this.postMessage({ command: 'memoryProjects', memory: this.memoryName });
        return json.projects as string[];
    }

    async getAllSubjects(): Promise<string[]> {
        let json: Record<string, unknown> = await this.postMessage({ command: 'memorySubjects', memory: this.memoryName });
        return json.subjects as string[];
    }

    async storeTMX(tmxFile: string, project?: string, subject?: string, client?: string): Promise<number> {
        let zipPath: string = join(tmpdir(), 'typesrestmem-' + randomUUID() + '.zip');
        await createSingleFileZip(tmxFile, zipPath);
        let uploaded: string;
        try {
            uploaded = await this.upload(zipPath);
        } finally {
            await rm(zipPath, { force: true });
        }
        await this.postMessage({
            command: 'importTMX',
            memory: this.memoryName,
            file: uploaded,
            project: project === undefined ? '' : project,
            subject: subject === undefined ? '' : subject,
            client: client === undefined ? '' : client,
            close: false
        });
        return -1;
    }

    async exportMemory(tmxFile: string, langs: string[], srcLang: string): Promise<void> {
        let params: Record<string, unknown> = { command: 'exportMemory', memory: this.memoryName, srcLang: srcLang };
        if (langs.length > 0) {
            params.languages = langs;
        }
        let json: Record<string, unknown> = await this.postMessage(params);
        await this.download(tmxFile, json.file as string);
    }

    async batchTranslate(params: Record<string, unknown>): Promise<unknown[]> {
        let body: Record<string, unknown> = Object.assign({}, params, { command: 'batchTranslate', memory: this.memoryName });
        let json: Record<string, unknown> = await this.postMessage(body);
        return json.matches as unknown[];
    }

    private toMatch(json: Record<string, unknown>): Match {
        let properties: Record<string, string> = {};
        if (json.properties !== undefined) {
            let rawProperties: Record<string, unknown> = json.properties as Record<string, unknown>;
            let keys: string[] = Object.keys(rawProperties);
            for (let i: number = 0; i < keys.length; i++) {
                properties[keys[i]] = rawProperties[keys[i]] as string;
            }
        }
        return {
            id: typeof json.id === 'string' ? json.id : randomUUID(),
            source: this.toElement(json.source as string),
            target: this.toElement(json.target as string),
            origin: json.origin as string,
            type: 'tm',
            similarity: json.similarity as number,
            properties: properties
        };
    }

    private toElementList(list: string[]): XMLElement[] {
        let result: XMLElement[] = [];
        for (let i: number = 0; i < list.length; i++) {
            result.push(this.toElement(list[i]));
        }
        return result;
    }

    private toElement(text: string): XMLElement {
        let parser: SAXParser = new SAXParser();
        let builder: DOMBuilder = new DOMBuilder();
        parser.setContentHandler(builder);
        parser.parseString(text);
        let document: XMLDocument | undefined = builder.getDocument();
        if (document !== undefined) {
            let root: XMLElement | undefined = document.getRoot();
            if (root !== undefined) {
                return root;
            }
        }
        throw new Error(this.i18n.getString('restMemory', 'noRootElement'));
    }

    private async postMessage(body: Record<string, unknown>): Promise<Record<string, unknown>> {
        let response: Response = await fetch(this.server + '/memories', {
            method: 'POST',
            headers: {
                'Session': this.ticket,
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(body)
        });
        let json: Record<string, unknown> = await response.json() as Record<string, unknown>;
        if (json.status === 'OK') {
            return json;
        }
        let reason: string = typeof json.reason === 'string' ? json.reason : this.i18n.format(
            this.i18n.getString('restMemory', 'requestFailed'), [this.server + '/memories']);
        throw new Error(reason);
    }

    private async upload(zipPath: string): Promise<string> {
        let data: Buffer = await readFile(zipPath);
        let response: Response = await fetch(this.server + '/upload', {
            method: 'POST',
            headers: {
                'Session': this.ticket,
                'Accept': 'application/json',
                'Content-Type': 'application/zip',
                'Content-Length': String(data.length)
            },
            body: Uint8Array.from(data)
        });
        let json: Record<string, unknown> = await response.json() as Record<string, unknown>;
        if (json.status === 'OK') {
            return json.file as string;
        }
        let reason: string = typeof json.reason === 'string' ? json.reason : this.i18n.format(
            this.i18n.getString('restMemory', 'uploadFailed'), [this.server]);
        throw new Error(reason);
    }

    private async download(tmxFile: string, file: string): Promise<void> {
        let url: string = this.server + '/download?session=' + encodeURIComponent(this.ticket) + '&file=' + encodeURIComponent(file);
        let response: Response = await fetch(url, { method: 'GET' });
        if (!response.ok) {
            throw new Error(this.i18n.format(this.i18n.getString('restMemory', 'downloadFailed'), [this.server]));
        }
        let buffer: ArrayBuffer = await response.arrayBuffer();
        await writeFile(tmxFile, Buffer.from(buffer));
    }
}
