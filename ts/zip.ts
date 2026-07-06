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

import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";

export async function createSingleFileZip(sourceFile: string, zipPath: string): Promise<void> {
    let content: Buffer = await readFile(sourceFile);
    let compressed: Buffer = deflateRawSync(content);
    let nameBytes: Buffer = Buffer.from(basename(sourceFile), "utf-8");
    let crc: number = crc32(content) >>> 0;
    let stamp: DosDateTime = toDosDateTime(new Date());

    let localHeader: Buffer = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(stamp.time, 10);
    localHeader.writeUInt16LE(stamp.date, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(content.length, 22);
    localHeader.writeUInt16LE(nameBytes.length, 26);
    localHeader.writeUInt16LE(0, 28);

    let localEntry: Buffer = Buffer.concat([localHeader, nameBytes, compressed]);
    let localHeaderOffset: number = 0;

    let centralHeader: Buffer = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(stamp.time, 12);
    centralHeader.writeUInt16LE(stamp.date, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(content.length, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(localHeaderOffset, 42);

    let centralEntry: Buffer = Buffer.concat([centralHeader, nameBytes]);
    let centralDirOffset: number = localEntry.length;

    let eocd: Buffer = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(centralEntry.length, 12);
    eocd.writeUInt32LE(centralDirOffset, 16);
    eocd.writeUInt16LE(0, 20);

    await writeFile(zipPath, Buffer.concat([localEntry, centralEntry, eocd]));
}

interface DosDateTime {
    time: number;
    date: number;
}

function toDosDateTime(input: Date): DosDateTime {
    let time: number = (input.getHours() << 11) | (input.getMinutes() << 5) | Math.floor(input.getSeconds() / 2);
    let date: number = ((input.getFullYear() - 1980) << 9) | ((input.getMonth() + 1) << 5) | input.getDate();
    return { time: time, date: date };
}
