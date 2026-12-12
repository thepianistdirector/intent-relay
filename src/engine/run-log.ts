import {
  closeSync, fstatSync, fsyncSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { canonicalizeJson, type JsonValue } from "../contracts/index.js";
import { transition, type Move, type State } from "./state.js";

export interface RunEvent extends Move {
  readonly step: string;
  readonly detail?: string;
}

function replay(text: string) {
  const states = new Map<string, State>();
  const events: RunEvent[] = [];
  if (text && !text.endsWith("\n")) throw new Error("Incomplete run record");
  for (const line of text.split("\n").slice(0, -1)) {
    const entry = JSON.parse(line) as RunEvent;
    if (typeof entry?.step !== "string" || !entry.step.trim() ||
        (entry.detail !== undefined && typeof entry.detail !== "string")) {
      throw new Error("Invalid run record");
    }
    states.set(entry.step, transition(states.get(entry.step) ?? "pending", entry));
    events.push(entry);
  }
  return { states, events };
}

/**
 * One file per run, one writer per file on a local POSIX filesystem.
 * Preserve the published prefix byte-for-byte. Sync the replacement and its
 * directory before acknowledging an append. Ignore orphaned temporary files.
 */
export class RunLog {
  readonly #path: string;
  readonly #write: (fd: number, text: string) => void;

  readonly #syncDirectory: (fd: number) => void;

  constructor(path: string, write: (fd: number, text: string) => void = writeFileSync,
      syncDirectory: (fd: number) => void = fsyncSync) {
    this.#syncDirectory = syncDirectory;
    this.#path = path;
    this.#write = write;
  }

  #contents(): string {
    try {
      // Retain a BOM as input and reject malformed bytes before rebuilding the file.
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(this.#path));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
      throw error;
    }
  }

  read() {
    return replay(this.#contents());
  }

  append(event: RunEvent) {
    const text = this.#contents() + canonicalizeJson(event as unknown as JsonValue) + "\n";
    const next = replay(text);
    const tmp = this.#path + "." + randomUUID() + ".tmp";
    const fd = openSync(tmp, "wx", 0o600);
    try {
      try {
        this.#write(fd, text);
        if (fstatSync(fd).size !== Buffer.byteLength(text)) throw new Error("short write");
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      renameSync(tmp, this.#path);
    } catch (error) {
      unlinkSync(tmp);
      throw error;
    }
    try {
      const directory = openSync(dirname(this.#path), "r");
      try {
        this.#syncDirectory(directory);
      } finally {
        closeSync(directory);
      }
    } catch (cause) {
      throw new Error("Record published but durability unknown. Re-read before retrying.", { cause });
    }
    return next;
  }
}
