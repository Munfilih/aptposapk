import { Buffer } from 'buffer';
import { vfsDeleteFile, vfsExists, vfsReadFile, vfsWriteFile } from './vfsStore';

// Ensure global Buffer exists for server/db.ts helpers
if (typeof globalThis !== 'undefined' && !(globalThis as Record<string, unknown>).Buffer) {
  (globalThis as Record<string, unknown>).Buffer = Buffer;
}

export function existsSync(p: string): boolean {
  return vfsExists(p);
}

export function mkdirSync(_p: string, _opts?: unknown): void {
  // Virtual directories are always available
}

export function readFileSync(p: string, encoding?: string | { encoding?: string }): Buffer | string {
  const bytes = vfsReadFile(p);
  const enc = typeof encoding === 'string' ? encoding : encoding?.encoding;
  if (enc) {
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(bytes);
}

export function writeFileSync(p: string, data: Uint8Array | Buffer | string): void {
  vfsWriteFile(p, data);
}

export function copyFileSync(src: string, dst: string): void {
  const bytes = vfsReadFile(src);
  vfsWriteFile(dst, bytes);
}

export function unlinkSync(p: string): void {
  vfsDeleteFile(p);
}

export function readdirSync(_p: string): string[] {
  return [];
}

export function statSync(p: string): { size: number; mtimeMs: number; isFile: () => boolean } {
  const bytes = vfsReadFile(p);
  return { size: bytes.byteLength, mtimeMs: Date.now(), isFile: () => true };
}

export default {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  unlinkSync,
  readdirSync,
  statSync,
};
