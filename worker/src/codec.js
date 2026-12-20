/* Yanzhen (雁阵) binary codecs: 6-byte origin report + 32-byte worker signal v3. */

export const REPORT_LEN = 6;
export const SIGNAL_LEN = 32;
export const SIGNAL_VERSION = 0x03;
export const SIGNAL_MAGIC = 0x4b;

export const REPORT_STATUS = Object.freeze({
  NORMAL: 0x00,
  SUSPECTED: 0x01,
  LIKELY: 0x02,
  BREAKER: 0x03,
});

export const EVENT_TYPE = Object.freeze({
  BREAKER_ON: 0x01,
  BREAKER_OFF: 0x02,
  MIRROR_FAIL: 0x03,
  WARNING: 0x04,
});

export const FLAG = Object.freeze({
  ACK: 0x01,
  URGENT: 0x02,
  LAST: 0x04,
});

function readU24(view, off) {
  return (view.getUint8(off) << 16) | (view.getUint8(off + 1) << 8) | view.getUint8(off + 2);
}

function writeU24(view, off, value) {
  const v = Number(value) >>> 0;
  if (v > 0xffffff) throw new RangeError('uint24 overflow');
  view.setUint8(off, (v >>> 16) & 0xff);
  view.setUint8(off + 1, (v >>> 8) & 0xff);
  view.setUint8(off + 2, v & 0xff);
}

export function encodeReport({ status = 0, total = 0, perMin = 0 } = {}) {
  const buf = new Uint8Array(REPORT_LEN);
  const view = new DataView(buf.buffer);
  if (![0, 1, 2, 3].includes(status)) throw new RangeError('invalid report status');
  if (total < 0 || total > 0xffffff) throw new RangeError('total out of range');
  if (perMin < 0 || perMin > 0xffff) throw new RangeError('perMin out of range');
  view.setUint8(0, status);
  writeU24(view, 1, total);
  view.setUint16(4, perMin, false);
  return buf;
}

export function decodeReport(input) {
  const buf = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (buf.length !== REPORT_LEN) throw new RangeError('report must be 6 bytes');
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const status = view.getUint8(0);
  if (![0, 1, 2, 3].includes(status)) throw new RangeError('invalid report status');
  return {
    status,
    total: readU24(view, 1),
    perMin: view.getUint16(4, false),
  };
}

async function hmacKey(secret) {
  const raw = new TextEncoder().encode(String(secret));
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function encodeSignal(fields, secret) {
  const {
    eventType,
    keyId = 0,
    flags = 0,
    siteId = 0,
    seq = 0,
    timestamp = Math.floor(Date.now() / 1000),
    ttl = 240,
    mirrorSet = 0,
    shardId = 0,
    peak = 0,
    perMin = 0,
  } = fields || {};
  if (!Number.isInteger(eventType) || eventType < 0 || eventType > 255) throw new RangeError('eventType invalid');
  if (siteId < 0 || siteId > 0xffff) throw new RangeError('siteId out of range');
  if (seq < 0 || seq > 0xffffff) throw new RangeError('seq out of range');
  if (ttl < 0 || ttl > 255) throw new RangeError('ttl out of range');
  if (shardId < 0 || shardId > 0xffff) throw new RangeError('shardId out of range');
  if (peak < 0 || peak > 0xffffff) throw new RangeError('peak out of range');
  if (perMin < 0 || perMin > 0xffffff) throw new RangeError('perMin out of range');

  const buf = new Uint8Array(SIGNAL_LEN);
  const view = new DataView(buf.buffer);
  view.setUint8(0, SIGNAL_MAGIC);
  view.setUint8(1, SIGNAL_VERSION);
  view.setUint8(2, eventType);
  view.setUint8(3, keyId);
  view.setUint8(4, flags);
  view.setUint16(5, siteId, false);
  writeU24(view, 7, seq);
  view.setUint32(10, timestamp >>> 0, false);
  view.setUint8(14, ttl);
  view.setUint8(15, mirrorSet);
  view.setUint16(16, shardId, false);
  writeU24(view, 18, peak);
  writeU24(view, 21, perMin);

  const key = await hmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf.slice(0, 24)));
  buf.set(sig.slice(0, 8), 24);
  return buf;
}

export function parseSignalHeader(input) {
  const buf = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (buf.length !== SIGNAL_LEN) throw new RangeError('signal must be 32 bytes');
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (view.getUint8(0) !== SIGNAL_MAGIC) throw new RangeError('bad magic');
  if (view.getUint8(1) !== SIGNAL_VERSION) throw new RangeError('bad version');
  return {
    version: view.getUint8(1),
    eventType: view.getUint8(2),
    keyId: view.getUint8(3),
    flags: view.getUint8(4),
    siteId: view.getUint16(5, false),
    seq: readU24(view, 7),
    timestamp: view.getUint32(10, false),
    ttl: view.getUint8(14),
    mirrorSet: view.getUint8(15),
    shardId: view.getUint16(16, false),
    peak: readU24(view, 18),
    perMin: readU24(view, 21),
    hmac: buf.slice(24, 32),
  };
}

export async function decodeSignal(input, secret) {
  const buf = input instanceof Uint8Array ? input : new Uint8Array(input);
  const parsed = parseSignalHeader(buf);
  const key = await hmacKey(secret);
  const expected = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf.slice(0, 24))).slice(0, 8);
  if (!timingSafeEqual(parsed.hmac, expected)) throw new Error('bad hmac');
  return parsed;
}
