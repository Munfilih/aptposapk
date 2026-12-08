import { Buffer } from 'buffer';
import { gunzipSync as fflateGunzip, gzipSync as fflateGzip } from 'fflate';

export function randomBytes(size: number): Buffer {
  const arr = new Uint8Array(size);
  crypto.getRandomValues(arr);
  return Buffer.from(arr);
}

export function gzipSync(data: Uint8Array | Buffer): Buffer {
  const input = data instanceof Uint8Array ? data : new Uint8Array(data);
  return Buffer.from(fflateGzip(input));
}

export function gunzipSync(data: Uint8Array | Buffer): Buffer {
  const input = data instanceof Uint8Array ? data : new Uint8Array(data);
  return Buffer.from(fflateGunzip(input));
}

export default { randomBytes, gzipSync, gunzipSync };
