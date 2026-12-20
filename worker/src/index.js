/* Yanzhen (雁阵) Cloudflare Worker entrypoint. */

import {
  decodeReport,
  decodeSignal,
  encodeSignal,
  REPORT_STATUS,
  EVENT_TYPE,
  FLAG,
} from './codec.js';
import { DEFAULTS, normalizeConfig, publicConfig } from './config.js';
import { enableRedirectRule } from './rules.js';
import { logEvent, runActions } from './actions.js';

const VERSION = '0.1.0';

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extra,
    },
  });
}

function randomHex(bytes = 16) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesFromRequest(request) {
  return request.arrayBuffer().then((b) => new Uint8Array(b));
}

function header(request, name) {
  return request.headers.get(name) || '';
}

async function readConfig(env) {
  if (env.YANZHEN_KV) {
    const raw = await env.YANZHEN_KV.get('yz:config');
    if (raw) return normalizeConfig(JSON.parse(raw));
  }
  if (env.YANZHEN_CONFIG) return normalizeConfig(JSON.parse(env.YANZHEN_CONFIG));
  throw new Error('YANZHEN_CONFIG or KV key yz:config is required');
}

function pickMirror(cfg, seed = 0) {
  const mirrors = cfg.mirrors || [];
  if (!mirrors.length) return '';
  const idx = Math.abs(Number(seed) || 0) % mirrors.length;
  return mirrors[idx];
}

async function kvJson(env, key, fallback = null) {
  if (!env.YANZHEN_KV) return fallback;
  const raw = await env.YANZHEN_KV.get(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

async function loadPartners(env, cfg) {
  const out = (cfg.partners || []).filter((p) => p.enabled !== false && p.weight > 0);
  if (env.YANZHEN_KV && cfg.include_cli_nodes !== false) {
    try {
      const list = await env.YANZHEN_KV.list({ prefix: 'yz:nodes:' });
      for (const key of list.keys || []) {
        const node = await kvJson(env, key.name, null);
        if (node && node.public_url && node.enabled !== false) {
          out.push({
            id: node.node_id,
            url: node.public_url,
            weight: Number(node.weight) || 1,
            type: node.node_type || 'cli',
            enabled: true,
          });
        }
      }
    } catch (_) {
      /* KV list failure must not break signal dispatch */
    }
  }
  return out.sort((a, b) => b.weight - a.weight || String(a.id).localeCompare(String(b.id)));
}

async function sendSequential(env, cfg, partners, signalFields) {
  const deadline = Date.now() + (cfg.sendBudgetMs || DEFAULTS.sendBudgetMs);
  const timeoutMs = cfg.sendTimeoutMs || DEFAULTS.sendTimeoutMs;
  const results = [];
  const total = partners.length;
  for (let i = 0; i < total; i++) {
    if (Date.now() > deadline) {
      results.push({ index: i, skipped: true, reason: 'budget_exhausted' });
      break;
    }
    const p = partners[i];
    const flags = (signalFields.flags || 0) | (i === total - 1 ? FLAG.LAST : 0);
    let body;
    try {
      body = await encodeSignal(
        { ...signalFields, flags, shardId: i },
        cfg.network_secret,
      );
    } catch (err) {
      results.push({ index: i, ok: false, reason: `encode: ${err.message}` });
      continue;
    }
    const started = Date.now();
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetch(p.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-yz-key': cfg.network_secret,
          'User-Agent': `yanzhen-worker/${VERSION}`,
        },
        body,
        signal: ac.signal,
      });
      results.push({ index: i, id: p.id, ok: res.ok, status: res.status, ms: Date.now() - started });
    } catch (err) {
      results.push({ index: i, id: p.id, ok: false, ms: Date.now() - started, reason: String(err && err.message ? err.message : err) });
    } finally {
      clearTimeout(timer);
    }
  }
  return results;
}

async function handleSiteReport(request, env, cfg) {
  const siteIdRaw = header(request, 'x-yz-site-id');
  if (!/^\d+$/.test(siteIdRaw)) return json({ ok: false, error: 'missing site id' }, 400);
  const siteId = Number(siteIdRaw);
  const site = (cfg.sites || []).find((s) => Number(s.id) === siteId);
  if (!site) return json({ ok: false, error: 'unknown site' }, 403);
  if (header(request, 'x-yz-key') !== site.secret) return json({ ok: false, error: 'bad site key' }, 403);

  const buf = await bytesFromRequest(request);
  let report;
  try {
    report = decodeReport(buf);
  } catch (err) {
    return json({ ok: false, error: err.message }, 400);
  }

  const stateKey = `yz:state:${siteId}`;
  const prev = await kvJson(env, stateKey, {});
  const seq = (Number(prev.seq) || 0) + 1;
  const peak = Math.max(Number(prev.peak) || 0, report.perMin);
  const eventType = report.status === REPORT_STATUS.NORMAL
    ? EVENT_TYPE.BREAKER_OFF
    : (report.status === REPORT_STATUS.SUSPECTED ? EVENT_TYPE.WARNING : EVENT_TYPE.BREAKER_ON);
  const urgent = report.status === REPORT_STATUS.LIKELY || report.status === REPORT_STATUS.BREAKER;
  const mirror = pickMirror(cfg, siteId);

  const state = {
    on: report.status !== REPORT_STATUS.NORMAL,
    seq,
    status: report.status,
    total: report.total,
    peak,
    perMinn: report.perMin,
    per_min: report.perMin,
    mirror_set: cfg.mirrorSet || DEFAULTS.mirrorSet,
    updated_at: new Date().toISOString(),
  };
  delete state.perMinn;
  if (env.YANZHEN_KV) {
    await env.YANZHEN_KV.put(stateKey, JSON.stringify(state), { expirationTtl: 300 });
  }

  const partners = await loadPartners(env, cfg);
  const sendResult = await sendSequential(env, cfg, partners, {
    eventType,
    keyId: 0,
    flags: urgent ? FLAG.URGENT : 0,
    siteId,
    seq,
    timestamp: Math.floor(Date.now() / 1000),
    ttl: cfg.ttl || DEFAULTS.ttl,
    mirrorSet: cfg.mirrorSet || DEFAULTS.mirrorSet,
    peak,
    perMin: report.perMin,
  });

  let redirect = null;
  if (report.status === REPORT_STATUS.LIKELY || report.status === REPORT_STATUS.BREAKER) {
    redirect = await enableRedirectRule(env, cfg, mirror);
  }

  await logEvent(env, `yz:event:${siteId}:${seq}`, {
    at: new Date().toISOString(),
    report,
    eventType,
    state,
    sent: sendResult,
    redirect,
  });

  return json({ ok: true, seq, eventType, sent: sendResult.length, redirect });
}

async function handlePeerSignal(request, env, cfg) {
  if (header(request, 'x-yz-key') !== cfg.network_secret) return json({ ok: false, error: 'bad network key' }, 403);
  const buf = await bytesFromRequest(request);
  let signal;
  try {
    signal = await decodeSignal(buf, cfg.network_secret);
  } catch (err) {
    return json({ ok: false, error: err.message }, 400);
  }

  const seenKey = `yz:seen:${signal.siteId}`;
  const seen = await kvJson(env, seenKey, { seq: 0 });
  if (signal.seq <= Number(seen.seq || 0)) return json({ ok: true, duplicate: true });
  if (env.YANZHEN_KV) {
    await env.YANZHEN_KV.put(seenKey, JSON.stringify({ seq: signal.seq }), { expirationTtl: 86400 });
  }

  const actions = await runActions(env, cfg, signal, { mirrorUrl: pickMirror(cfg, signal.siteId) });
  return json({ ok: true, event_type: signal.eventType, seq: signal.seq, actions });
}

async function handleCliJoin(request, env, cfg) {
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, error: 'invalid json' }, 400);
  }
  const authKey = String(body.auth_key || '');
  const allowed = new Set((cfg.auth_keys || []).map(String));
  if (env.YANZHEN_AUTH_KEY) allowed.add(String(env.YANZHEN_AUTH_KEY));
  if (!authKey || !allowed.has(authKey)) return json({ ok: false, error: 'invalid auth key' }, 403);
  if (!body.public_url || !/^https:\/\//i.test(String(body.public_url))) {
    return json({ ok: false, error: 'public_url must be https' }, 400);
  }
  if (!env.YANZHEN_KV) return json({ ok: false, error: 'KV binding required' }, 500);

  const nodeId = `cli-${randomHex(6)}`;
  const token = randomHex(24);
  const node = {
    node_id: nodeId,
    node_type: 'cli',
    public_url: String(body.public_url),
    os: String(body.os || ''),
    cli_version: String(body.cli_version || ''),
    weight: Number(body.weight) || 1,
    enabled: true,
    token,
    created_at: new Date().toISOString(),
  };
  await env.YANZHEN_KV.put(`yz:nodes:${nodeId}`, JSON.stringify(node));
  await env.YANZHEN_KV.put(`yz:token:${token}`, nodeId, { expirationTtl: 86400 * 30 });
  return json({ ok: true, node_id: nodeId, token, type: 'cli', weight: node.weight });
}

async function handleCliReport(request, env) {
  if (!env.YANZHEN_KV) return json({ ok: false, error: 'KV binding required' }, 500);
  const token = header(request, 'x-yz-node-token');
  if (!token) return json({ ok: false, error: 'missing node token' }, 401);
  const nodeId = await env.YANZHEN_KV.get(`yz:token:${token}`);
  if (!nodeId) return json({ ok: false, error: 'invalid node token' }, 403);
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, error: 'invalid json' }, 400);
  }
  const report = {
    node_id: nodeId,
    at: new Date().toISOString(),
    online: true,
    requests_total: Number(body.requests_total) || 0,
    requests_per_min: Number(body.requests_per_min) || 0,
    errors: Number(body.errors) || 0,
  };
  await env.YANZHEN_KV.put(`yz:report:${nodeId}`, JSON.stringify(report), { expirationTtl: 1800 });
  await env.YANZHEN_KV.put(`yz:node:${nodeId}:seen`, new Date().toISOString(), { expirationTtl: 1800 });
  return json({ ok: true });
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const cfg = await readConfig(env);

  if (path === '/health' && request.method === 'GET') return json({ ok: true, name: 'yanzhen', version: VERSION });
  if (path === '/cli/ping' && request.method === 'GET') {
    return json({ ok: true, name: 'yanzhen', version: VERSION, min_cli_version: '0.1.0' });
  }
  if (path === '/cli/config' && request.method === 'GET') {
    const pub = publicConfig(cfg);
    return json({ ok: true, config: pub });
  }
  if (path === '/cli/join' && request.method === 'POST') return handleCliJoin(request, env, cfg);
  if (path === '/cli/report' && request.method === 'POST') return handleCliReport(request, env);
  if (path === '/eb32/site' && request.method === 'POST') return handleSiteReport(request, env, cfg);
  if (path === '/eb32/peer' && request.method === 'POST') return handlePeerSignal(request, env, cfg);

  return json({ ok: false, error: 'not found' }, 404);
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (err) {
      return json({ ok: false, error: String(err && err.message ? err.message : err) }, 500);
    }
  },
};
