/* Enable a pre-created Cloudflare Single Redirect rule. Never disables it. */

import { parseRedirectRuleId } from './config.js';

const API = 'https://api.cloudflare.com/client/v4';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export async function enableRedirectRule(env, cfg, mirrorUrl) {
  const info = parseRedirectRuleId(cfg.redirect_rule_id);
  if (!info) return { ok: false, skipped: true, reason: 'redirect_rule_id not configured' };
  const token = env.CF_API_TOKEN;
  if (!token) return { ok: false, skipped: true, reason: 'CF_API_TOKEN missing' };

  const url = `${API}/zones/${info.zoneId}/rulesets/${info.rulesetId}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'yanzhen-worker/0.1.0',
  };

  try {
    const getRes = await fetch(url, { headers });
    if (!getRes.ok) return { ok: false, reason: `ruleset get HTTP ${getRes.status}` };
    const getJson = await getRes.json();
    const ruleset = getJson && getJson.result;
    if (!ruleset || !Array.isArray(ruleset.rules)) return { ok: false, reason: 'ruleset body invalid' };

    const rules = clone(ruleset.rules);
    const idx = rules.findIndex((r) => r.id === info.ruleId);
    if (idx < 0) return { ok: false, reason: 'redirect rule id not found' };

    rules[idx].enabled = true;
    if (mirrorUrl) {
      const ap = rules[idx].action_parameters || {};
      const fv = ap.from_value || {};
      const target = fv.target_url || {};
      target.value = mirrorUrl;
      fv.target_url = target;
      ap.from_value = fv;
      rules[idx].action_parameters = ap;
    }

    const putRes = await fetch(url, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ rules }),
    });
    if (!putRes.ok) return { ok: false, reason: `ruleset put HTTP ${putRes.status}` };
    return { ok: true, ruleId: info.ruleId, mirrorUrl: mirrorUrl || '' };
  } catch (err) {
    return { ok: false, reason: String(err && err.message ? err.message : err) };
  }
}
