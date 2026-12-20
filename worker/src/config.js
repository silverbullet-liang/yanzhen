/* Configuration loading and validation for Yanzhen worker. */

export const DEFAULTS = Object.freeze({
  paths: { site: '/eb32/site', peer: '/eb32/peer' },
  sendTimeoutMs: 300,
  sendBudgetMs: 2000,
  ttl: 240,
  mirrorSet: 0,
  reportIntervalS: 300,
  nodeLimits: { maxConnections: 64, timeoutS: 30, bandwidthKbps: 5000 },
  tunnelPrefer: ['cloudflared', 'frp', 'ngrok', 'manual'],
});

export function parseRedirectRuleId(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const parts = value.split('/').map((x) => x.trim()).filter(Boolean);
  if (parts.length !== 3) return null;
  return { zoneId: parts[0], rulesetId: parts[1], ruleId: parts[2] };
}

export function normalizeConfig(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('config must be an object');
  const sites = Array.isArray(raw.sites) ? raw.sites : [];
  for (const s of sites) {
    if (!Number.isInteger(s.id) || s.id < 0 || s.id > 0xffff) throw new Error('site id must be uint16');
    if (!s.secret || typeof s.secret !== 'string') throw new Error('site secret required');
  }
  const partners = (Array.isArray(raw.partners) ? raw.partners : []).map((p, index) => {
    if (!p.url || !/^https:\/\//i.test(p.url)) throw new Error('partner url must be https');
    const type = p.type || 'dynamic-server';
    if (!['html', 'dynamic-server', 'cli'].includes(type)) throw new Error('invalid partner type');
    const weight = p.weight === undefined ? 1 : Number(p.weight);
    if (!Number.isInteger(weight) || weight < 0 || weight > 1000) throw new Error('invalid partner weight');
    return {
      id: String(p.id || `partner-${index}`),
      url: p.url,
      weight,
      type,
      enabled: p.enabled !== false,
    };
  });
  const mirrors = Array.isArray(raw.mirrors) ? raw.mirrors.filter((u) => /^https:\/\//i.test(String(u))) : [];
  if (mirrors.length < 2) throw new Error('at least two https mirrors required');
  const display = raw.display && typeof raw.display === 'object' ? raw.display : {};
  return {
    ...raw,
    sites,
    partners,
    mirrors,
    redirect_rule_id: raw.redirect_rule_id || '',
    network_secret: raw.network_secret || '',
    auth_keys: Array.isArray(raw.auth_keys) ? raw.auth_keys : [],
    display: {
      title: String(display.title || '内容正在整理'),
      subtitle: String(display.subtitle || ''),
      body: String(display.body || '站点正在恢复中，请稍后再试。'),
      theme: display.theme === 'dark' ? 'dark' : 'light',
      links: Array.isArray(display.links) ? display.links : [],
      html: String(display.html || ''),
    },
    actions: raw.actions && typeof raw.actions === 'object' ? raw.actions : null,
    webhook_url: raw.webhook_url || '',
    partner_type_actions: raw.partner_type_actions || null,
  };
}

export function publicConfig(cfg) {
  return {
    name: 'yanzhen',
    version: '0.1.0',
    display: cfg.display,
    node: {
      limits: cfg.nodeLimits || DEFAULTS.nodeLimits,
      report_interval_s: cfg.reportIntervalS || DEFAULTS.reportIntervalS,
      tunnel_prefer: cfg.tunnelPrefer || DEFAULTS.tunnelPrefer,
    },
    paths: {
      join: '/cli/join',
      report: '/cli/report',
    },
    actions: cfg.actions || null,
  };
}

export function defaultActions(eventType) {
  switch (eventType) {
    case 0x01:
      return ['log', 'enable_redirect'];
    case 0x02:
    case 0x03:
    case 0x04:
    case 0x00:
    default:
      return ['log'];
  }
}
