<p align="center">
  <img src="assets/banner.svg" alt="雁阵 Banner" width="100%">
</p>

# 雁阵 · Yanzhen

[![Release](https://img.shields.io/github/v/release/silverbullet-liang/yanzhen?label=release&color=007AFF)](https://github.com/silverbullet-liang/yanzhen/releases/latest)
[![License](https://img.shields.io/github/license/silverbullet-liang/yanzhen?color=blue)](LICENSE)
[![Stars](https://img.shields.io/github/stars/silverbullet-liang/yanzhen?style=flat&color=yellow)](https://github.com/silverbullet-liang/yanzhen/stargazers)
[![Forks](https://img.shields.io/github/forks/silverbullet-liang/yanzhen?style=flat)](https://github.com/silverbullet-liang/yanzhen/forks)
[![Last commit](https://img.shields.io/github/last-commit/silverbullet-liang/yanzhen)](https://github.com/silverbullet-liang/yanzhen/commits/main)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Python](https://img.shields.io/badge/Python-%3E%3D3.9-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![PRs](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[English](README.md) · **简体中文** · [架构](docs/ARCHITECTURE.md) · [部署](docs/DEPLOY.md) · [CLI 手册](docs/CLI.md)

> **给小站点的边缘熔断联动方案：** Cloudflare Worker 把访客 302 到预托管的静态页，用 32 字节签名信号通知合作 Worker；解除必须人工在控制面板删除规则，永不自动放开。

## 为什么值得点 Star

- **先保住配额，再谈带宽。** 小站点最先耗尽的是主机每日点击、CPU 或入口进程，Worker 直接把请求挡在源站之外。
- **协议小到可以肉眼审。** 6 字节源站上报、32 字节 Worker 信号、HMAC-SHA256 截断 8 字节，Worker 之间不用 JSON。
- **小站也能用。** 一个 Worker + Workers KV + 一个能跑在 Linux / Windows / Termux 上的 CLI。
- **解除只能人工。** Worker 只会启用 Single Redirect 规则，从不自动禁用；必须由人在 Cloudflare 控制面板删除。
- **CLI 零依赖。** 单文件 Python 3 标准库，从 Worker 拉取展示页配置，所有节点显示同一份页面。

## 它能做什么

- 接收 6 字节源站上报：状态、请求总数、每分钟请求数。
- 按权重顺序向任意数量合作 Worker 发送 32 字节信号，总预算 2 秒。
- 用 Cloudflare Single Redirects 在规则层做 302，启用后访客不再调用 Worker。
- 支持三种节点标签：`html`、`dynamic-server`、`cli`。
- 自带 CLI：协议确认、系统检测、拉配置、本地静态服务、隧道（cloudflared/ngrok/手动）、授权注册、持久化与聚合上报。

## 快速开始

### 部署 Worker

```bash
cd worker
cp wrangler.toml.example wrangler.toml   # 填 KV 命名空间 id
wrangler kv namespace create YANZHEN_KV
wrangler kv key put --binding=YANZHEN_KV "yz:config" --path=config.example.json
wrangler secret put CF_API_TOKEN
wrangler secret put YANZHEN_AUTH_KEY
wrangler deploy
```

再在 WAF 加规则：`/eb32/site` 与 `/eb32/peer` 必须带 `x-yz-key`，其余请求到不了 Worker。完整步骤见 [docs/DEPLOY.md](docs/DEPLOY.md)。

### 下载并运行 CLI

```bash
curl -L -o yanzhen-cli.zip https://github.com/silverbullet-liang/yanzhen/releases/latest/download/yanzhen-cli.zip
unzip yanzhen-cli.zip && cd yanzhen-cli
python3 yanzhen.py start --worker https://<your-worker>.workers.dev
```

Windows 用 `yanzhen.cmd`，Termux 用 `sh yanzhen.sh`。首次运行会要求输入 `AGREE` 同意法律文本。详见 [docs/CLI.md](docs/CLI.md)。

## 架构

```text
源站（6 字节上报）
        │  x-yz-site-id + x-yz-key
        ▼
  Cloudflare WAF ──► Worker /eb32/site
                        │
                        ├─► Workers KV（状态、序号、日志）
                        ├─► Single Redirect 规则（仅启用）
                        └─► 合作节点（按权重降序、顺序发送 32 字节信号）
                                    │
                                    ▼
                            合作 Worker /eb32/peer
                                    │
                                    └─► 动作表：log / enable_redirect / webhook / noop
```

服务器展示内容在 Worker 配置的 `display` 字段里，CLI 通过 `/cli/config` 拉取，所有节点显示同一份熔断页。

## 文档

- [架构说明](docs/ARCHITECTURE.md)
- [部署手册](docs/DEPLOY.md)
- [CLI 手册](docs/CLI.md)
- [用户协议](docs/USER_AGREEMENT.zh-CN.md)（[English](docs/USER_AGREEMENT.md)）
- [隐私政策](docs/PRIVACY_POLICY.zh-CN.md)（[English](docs/PRIVACY_POLICY.md)）
- [免责声明](docs/DISCLAIMER.zh-CN.md)（[English](docs/DISCLAIMER.md)）
- [贡献指南](CONTRIBUTING.md) · [更新日志](CHANGELOG.md)

## 适合谁

- 用免费主机、受每日点击/入口进程配额限制的个人站点。
- 希望在受攻击时展示静态熔断页的小社区。
- 愿意在 VPS、电脑或 Termux 设备上跑轻量节点的运营者。
- 不适合：攻击他人、报复性反击、开放代理或规避合法管控。

## 关键词

`Cloudflare Workers` · `DDoS 防护` · `边缘熔断` · `WAF` · `Single Redirects` · `Workers KV` · `自部署` · `Termux` · `Python CLI` · `边缘安全`

## 社区

- 站点：https://kimi-game-rank.de5.net
- 仓库：https://github.com/silverbullet-liang/yanzhen
- 如果它哪天救了你的站，点个 Star 能让更多人看到。

## 许可

MIT，见 [LICENSE](LICENSE)。
