/* Action dispatcher for received Yanzhen signals. Action names are a fixed allowlist. */

import { defaultActions } from './config.js';
import { enableRedirectRule } from './rules.js';

export const ALLOWED_ACTIONS = Object.freeze(['log', 'enable_redirect', 'noop', 'webhook']);

export async function logEvent(env, key, value) {
  if (!env.YANZHEN_KV) return;
  try {
    await env.YANZHEN_KV.put(key, JSON.stringify(value), { expirationTtl: 86400 });
  } catch (_) {
    /* logging must never break request handling */
  }
}

export async function runActions(env, cfg, signal, extra = {}) {
  const configured = cfg.actions && Array.isArray(cfg.actions[String(signal.eventType)])
    ? cfg.actions[String(signal.eventType)]
    : (cfg.actions && Array.isArray(cfg.actions[signal.eventType]) ? cfg.actions[signal.eventType] : null);
  const actions = (configured || defaultActions(signal.eventType)).filter((a) => ALLOWED_ACTIONS.includes(a));
  const results = [];
  for (const action of actions) {
    if (action === 'noop') {
      results.push({ action, ok: true });
    } else if (action === 'log') {
      await logEvent(env, `yz:log:${signal.siteId}:${signal.seq}`, {
        eventType: signal.eventType,
        siteId: signal.siteId,
        seq: signal.seq,
        peak: signal.peak,
        perMin: signal.perMin,
        ts: signal.timestamp,
        at: new Date().toISOString(),
      });
      results.push({ action, ok: true });
    } else if (action === 'enable_redirect') {
      const r = await enableRedirectRule(env, cfg, extra.mirrorUrl || (cfg.mirrors && cfg.mirrors[0]));
      results.push({ action, ...r });
    } else if (action === 'webhook') {
      if (!cfg.webhook_url || !/^https:\/\//i.test(cfg.webhook_url)) {
        results.push({ action, ok: false, reason: 'webhook_url not configured' });
      } else {
        try {
          const res = await fetch(cfg.webhook_url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'User-Agent': 'yanzhen-worker/0.1.0' },
            body: JSON.stringify({
              event_type: signal.eventType,
              site_id: signal.siteId,
              seq: signal.seq,
              peak: signal.peak,
              per_min: signal.perMin,
              ts: signal.timestamp,
            }),
          });
          results.push({ action, ok: res.ok, status: res.status });
        } catch (err) {
          results.push({ action, ok: false, reason: String(err && err.message ? err.message : err) });
        }
      }
    }
  }
  return results;
}
