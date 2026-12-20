import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REPORT_LEN,
  SIGNAL_LEN,
  REPORT_STATUS,
  EVENT_TYPE,
  encodeReport,
  decodeReport,
  encodeSignal,
  decodeSignal,
} from '../worker/src/codec.js';
import { normalizeConfig, defaultActions, publicConfig } from '../worker/src/config.js';

test('6-byte report roundtrip', () => {
  const buf = encodeReport({ status: REPORT_STATUS.BREAKER, total: 98052, perMin: 1234 });
  assert.equal(buf.length, REPORT_LEN);
  const out = decodeReport(buf);
  assert.deepEqual(out, { status: 3, total: 98052, perMin: 1234 });
});

test('6-byte report rejects bad length', () => {
  assert.throws(() => decodeReport(new Uint8Array(5)), /6 bytes/);
});

test('32-byte signal roundtrip and HMAC', async () => {
  const secret = 'test-network-secret';
  const buf = await encodeSignal({
    eventType: EVENT_TYPE.BREAKER_ON,
    siteId: 1001,
    seq: 7,
    timestamp: 1760000000,
    ttl: 240,
    shardId: 3,
    peak: 5000,
    perMin: 1200,
    flags: 0,
  }, secret);
  assert.equal(buf.length, SIGNAL_LEN);
  const out = await decodeSignal(buf, secret);
  assert.equal(out.eventType, EVENT_TYPE.BREAKER_ON);
  assert.equal(out.siteId, 1001);
  assert.equal(out.seq, 7);
  assert.equal(out.peak, 5000);
  assert.equal(out.perMin, 1200);
  assert.equal(out.shardId, 3);
});

test('32-byte signal rejects tampering', async () => {
  const secret = 'test-network-secret';
  const buf = await encodeSignal({ eventType: 1, siteId: 1, seq: 1, peak: 1, perMin: 1 }, secret);
  buf[10] ^= 0xff;
  await assert.rejects(() => decodeSignal(buf, secret), /bad hmac/);
});

test('config keeps display content and defaults', () => {
  const cfg = normalizeConfig({
    sites: [{ id: 1, secret: 's' }],
    partners: [{ url: 'https://a.example/eb32/peer', weight: 10, type: 'cli' }],
    mirrors: ['https://a.example/b.html', 'https://b.example/b.html'],
    display: { title: 'T', body: 'B', links: [{ label: 'L', href: 'https://x.example' }] },
  });
  assert.equal(cfg.display.title, 'T');
  const pub = publicConfig(cfg);
  assert.equal(pub.display.body, 'B');
  assert.equal(pub.node.limits.maxConnections, 64);
  assert.deepEqual(defaultActions(EVENT_TYPE.BREAKER_ON), ['log', 'enable_redirect']);
  assert.deepEqual(defaultActions(REPORT_STATUS.NORMAL), ['log']);
});

test('config rejects missing mirrors', () => {
  assert.throws(() => normalizeConfig({ sites: [], partners: [], mirrors: [] }), /two https mirrors/);
});
