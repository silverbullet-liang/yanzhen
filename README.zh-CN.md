<p align="center">
  <img src="assets/logo.svg" width="120" alt="雁阵 Logo">
</p>

# 雁阵（Yanzhen）

[![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Python](https://img.shields.io/badge/Python-%3E%3D3.9-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Status](https://img.shields.io/badge/status-v0.1.0--preview-yellow.svg)](CHANGELOG.md)
[![PRs](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

> 给小站点用的边缘熔断联动架构：Cloudflare Worker 把访客 302 到预托管的静态页，向合作 Worker 顺序发送 32 字节签名信号，且从不自动解除重定向规则。

[English](README.md) · **简体中文** · [架构](docs/ARCHITECTURE.md) · [部署](docs/DEPLOY.md) · [CLI 手册](docs/CLI.md)

## 为什么需要雁阵

小站点被打时，最先耗尽的往往不是带宽，而是主机商的每日点击配额、CPU 限制或入口进程。雁阵把「接收」这件事挪到边缘：

- **6 字节源站上报**——状态、请求总数、每分钟请求数。
- **32 字节 Worker 信号**——定长布局、HMAC-SHA256 截断 8 字节，支持任意数量合作节点与权重。
- **按权重顺序发送**——逐个发送，总预算 2 秒，高权重先收到。
- **规则层 302**——Single Redirects 启用后访客不再调用 Worker、不回源。
- **解除只能人工**——必须由人在 Cloudflare 控制面板删除规则，Worker 没有自动禁用能力。
- **自带 CLI 节点**——纯 Python 3 标准库；自动识别 Linux / Windows / Termux，从 Worker 拉取展示内容，启动持久服务、打通公网、用授权密钥注册入列。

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

服务器展示内容属于 Worker 配置的 `display` 字段。CLI 通过 `/cli/config` 拉取，所以所有 CLI 节点显示的熔断页都由 Worker 统一控制。

## 快速开始

### 1. 部署 Worker

```bash
cd worker
cp wrangler.toml.example wrangler.toml   # 填写 KV 命名空间 id
wrangler kv namespace create YANZHEN_KV
wrangler kv key put --binding=YANZHEN_KV "yz:config" --path=config.example.json
wrangler secret put CF_API_TOKEN
wrangler secret put YANZHEN_AUTH_KEY
wrangler deploy
```

再在 WAF 加一条自定义规则：`/eb32/site` 与 `/eb32/peer` 必须带 `x-yz-key`，否则 403，请求到不了 Worker。详见 [docs/DEPLOY.md](docs/DEPLOY.md)。

### 2. 运行 CLI 节点

```bash
curl -L -o yanzhen-cli.zip https://github.com/silverbullet-liang/yanzhen/releases/latest/download/yanzhen-cli.zip
unzip yanzhen-cli.zip && cd yanzhen-cli
python3 yanzhen.py start --worker https://<your-worker>.workers.dev
```

Windows 用 `yanzhen.cmd`，Termux 用 `sh yanzhen.sh`。首次运行会要求你阅读并输入 `AGREE` 同意用户协议、隐私政策与免责声明。详见 [docs/CLI.md](docs/CLI.md)。

## 文档

- [架构说明](docs/ARCHITECTURE.md) — 信号布局、状态机、动作表。
- [部署手册](docs/DEPLOY.md) — Worker、KV、WAF、Single Redirect 配置。
- [CLI 手册](docs/CLI.md) — 安装、持久化、隧道、注册、卸载。
- [用户协议](docs/USER_AGREEMENT.zh-CN.md) · [隐私政策](docs/PRIVACY_POLICY.zh-CN.md) · [免责声明](docs/DISCLAIMER.zh-CN.md)（[English](docs/USER_AGREEMENT.md)）
- [贡献指南](CONTRIBUTING.md) · [更新日志](CHANGELOG.md)

## 安全须知

- 本架构只做防御性流量吸收与证据记录，不是报复性攻击，不得用于攻击他人。
- Worker 永不自动禁用重定向规则，恢复必须人工操作。
- 公开复盘时绝不能写源站 IP、数据库地址或主机凭据。
- `docs/` 下的法律文本是模板，正式使用前必须由合格法律人员审阅。

## 社区

- 站点：https://kimi-game-rank.de5.net
- 仓库：https://github.com/silverbullet-liang/yanzhen

## 许可

AGPL-3.0-only，见 [LICENSE](LICENSE)。
