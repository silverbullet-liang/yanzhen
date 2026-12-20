#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Yanzhen (雁阵) CLI node. Python 3.9+, stdlib only."""

import argparse
import hashlib
import html
import json
import os
import platform
import re
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

VERSION = "0.1.0"
HOME = Path(os.environ.get("YANZHEN_HOME", str(Path.home() / ".yanzhen")))
CONFIG_PATH = HOME / "config.json"
CONSENT_PATH = HOME / "consent.json"
NODE_PATH = HOME / "node.json"
PID_PATH = HOME / "server.pid"
LOG_PATH = HOME / "node.log"

LEGAL_SUMMARY = """\
雁阵 CLI 节点 用户协议 / 隐私政策 / 免责声明 摘要

1. 自愿参与：节点运行在你的设备上，参与完全自愿，可随时 stop 或 uninstall。
2. 节点行为：仅用于防御性分流、静态熔断页、证据记录与限速；不得用于攻击、扫描、开放代理、挖矿或任何违法活动。
3. 资源占用：节点会持续占用 CPU、内存、带宽与电量，移动设备可能出现耗电异常、发热、卡顿、系统崩溃或数据丢失。
4. 被攻击风险：节点暴露到公网后可能遭受扫描、探测、拒绝服务攻击、IP 暴露、骚扰或定向攻击。
5. 费用与第三方：带宽、流量、隧道服务商（Cloudflare/frp/ngrok 等）可能产生费用或中断，运营方不保证可用性。
6. 隐私：不上传访客个人数据，只上报聚合计数与节点状态；隧道与运营商的日志可能被第三方获取。
7. 责任：用户应确保参与行为符合所在地法律与网络服务条款；运营方按现状提供，不承担间接损失与第三方索赔。
8. 协议版本变更时需重新确认。

完整文本见仓库 docs/USER_AGREEMENT.md、PRIVACY_POLICY.md、DISCLAIMER.md 及对应 .zh-CN.md 中文版。
输入 AGREE 表示你已阅读、理解并同意上述内容；输入其他内容退出。
"""


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def sha256_text(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def ensure_home():
    HOME.mkdir(parents=True, exist_ok=True)


def load_json(path, default=None):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except Exception:
        return default


def save_json(path, data):
    ensure_home()
    Path(path).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def detect_os():
    if os.environ.get("TERMUX_VERSION") or os.path.isdir("/data/data/com.termux"):
        return "termux"
    if os.name == "nt" or sys.platform.startswith("win"):
        return "windows"
    if sys.platform.startswith("linux"):
        return "linux"
    return sys.platform


def require_consent():
    consent = load_json(CONSENT_PATH)
    if consent and consent.get("version") == VERSION and consent.get("hash") == sha256_text(LEGAL_SUMMARY):
        return True
    print(LEGAL_SUMMARY)
    try:
        answer = input("> ").strip()
    except EOFError:
        return False
    if answer != "AGREE":
        print("未确认协议，已退出。")
        return False
    save_json(CONSENT_PATH, {
        "version": VERSION,
        "hash": sha256_text(LEGAL_SUMMARY),
        "agreed_at": now_iso(),
    })
    return True


def http_json(url, method="GET", body=None, headers=None, timeout=10):
    data = None
    hdrs = {"User-Agent": f"yanzhen-cli/{VERSION}"}
    if headers:
        hdrs.update(headers)
    if body is not None:
        if isinstance(body, (dict, list)):
            data = json.dumps(body).encode("utf-8")
            hdrs.setdefault("Content-Type", "application/json")
        else:
            data = body
    req = urllib.request.Request(url, data=data, method=method, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
        try:
            return json.loads(raw.decode("utf-8"))
        except Exception:
            return {"raw": raw.decode("utf-8", errors="replace")}


def ping_worker(worker):
    return http_json(worker.rstrip("/") + "/cli/ping", timeout=8)


def fetch_config(worker):
    data = http_json(worker.rstrip("/") + "/cli/config", timeout=8)
    if not data.get("ok"):
        raise RuntimeError("worker config fetch failed")
    return data.get("config") or {}


def render_display(display):
    display = display or {}
    if display.get("html"):
        return str(display["html"])
    title = html.escape(str(display.get("title") or "内容正在整理"))
    subtitle = html.escape(str(display.get("subtitle") or ""))
    body = html.escape(str(display.get("body") or "站点正在恢复中，请稍后再试。"))
    links = display.get("links") or []
    theme = "dark" if display.get("theme") == "dark" else "light"
    bg = "#0b1220" if theme == "dark" else "#ffffff"
    fg = "#e5e7eb" if theme == "dark" else "#111827"
    muted = "#9ca3af" if theme == "dark" else "#6b7280"
    link_html = "".join(
        f'<a href="{html.escape(str(x.get("href") or "#"))}">{html.escape(str(x.get("label") or "链接"))}</a>'
        for x in links if isinstance(x, dict)
    )
    return f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<style>
body{{margin:0;background:{bg};color:{fg};font-family:system-ui,-apple-system,"Segoe UI",sans-serif;
display:flex;min-height:100vh;align-items:center;justify-content:center}}
main{{max-width:640px;padding:32px}}
h1{{font-size:28px;margin:0 0 8px}} .sub{{color:{muted};margin:0 0 20px}}
p{{line-height:1.7}} a{{color:#007AFF;margin-right:16px;text-decoration:none}}
</style></head><body><main>
<h1>{title}</h1>{f'<p class="sub">{subtitle}</p>' if subtitle else ''}
<p>{body}</p><div>{link_html}</div>
</main></body></html>"""


class Stats:
    def __init__(self):
        self.lock = threading.Lock()
        self.total = 0
        self.minute = 0
        self.errors = 0
        self._minute_ts = int(time.time() // 60)

    def hit(self, error=False):
        with self.lock:
            now_min = int(time.time() // 60)
            if now_min != self._minute_ts:
                self.minute = 0
                self._minute_ts = now_min
            self.total += 1
            self.minute += 1
            if error:
                self.errors += 1

    def snapshot(self):
        with self.lock:
            now_min = int(time.time() // 60)
            if now_min != self._minute_ts:
                self.minute = 0
                self._minute_ts = now_min
            return {"requests_total": self.total, "requests_per_min": self.minute, "errors": self.errors}


def make_handler(display, stats):
    page = render_display(display).encode("utf-8")

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path.split("?")[0] == "/health":
                payload = json.dumps({"ok": True, "name": "yanzhen-cli", "version": VERSION}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
                stats.hit()
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(page)))
            self.end_headers()
            self.wfile.write(page)
            stats.hit()

        def do_POST(self):
            stats.hit(error=True)
            self.send_response(405)
            self.end_headers()

        def log_message(self, fmt, *args):
            try:
                with LOG_PATH.open("a", encoding="utf-8") as f:
                    f.write(f"{now_iso()} {self.address_string()} {fmt % args}\n")
            except Exception:
                pass

    return Handler


def start_local_server(port, display, stats):
    server = ThreadingHTTPServer(("127.0.0.1", int(port)), make_handler(display, stats))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server


def start_report_thread(worker, token, stats, interval):
    interval = max(30, int(interval or 300))

    def loop():
        while True:
            try:
                snap = stats.snapshot()
                http_json(
                    worker.rstrip("/") + "/cli/report",
                    method="POST",
                    body=snap,
                    headers={"x-yz-node-token": token},
                    timeout=8,
                )
            except Exception as exc:
                try:
                    with LOG_PATH.open("a", encoding="utf-8") as f:
                        f.write(f"{now_iso()} report failed: {exc}\n")
                except Exception:
                    pass
            time.sleep(interval)

    t = threading.Thread(target=loop, daemon=True)
    t.start()
    return t


def start_tunnel(port, prefer):
    """Try cloudflared quick tunnel, then ngrok; return (public_url, proc)."""
    prefer = prefer or ["cloudflared", "frp", "ngrok", "manual"]
    for provider in prefer:
        if provider == "cloudflared":
            exe = shutil.which("cloudflared")
            if not exe:
                continue
            try:
                proc = subprocess.Popen(
                    [exe, "tunnel", "--url", f"http://127.0.0.1:{port}", "--no-autoupdate"],
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                )
                deadline = time.time() + 30
                url = None
                while time.time() < deadline:
                    line = proc.stderr.readline() if proc.stderr else ""
                    if not line:
                        if proc.poll() is not None:
                            break
                        time.sleep(0.2)
                        continue
                    m = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", line)
                    if m:
                        url = m.group(0)
                        break
                if url:
                    return url, proc
                proc.terminate()
            except Exception:
                pass
        elif provider == "ngrok":
            exe = shutil.which("ngrok")
            if not exe:
                continue
            try:
                proc = subprocess.Popen([exe, "http", str(port)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                time.sleep(2)
                data = http_json("http://127.0.0.1:4040/api/tunnels", timeout=4)
                for t in data.get("tunnels", []):
                    if t.get("public_url", "").startswith("https://"):
                        return t["public_url"], proc
                proc.terminate()
            except Exception:
                pass
        elif provider == "manual":
            continue
    return None, None


def write_log(msg):
    ensure_home()
    try:
        with LOG_PATH.open("a", encoding="utf-8") as f:
            f.write(f"{now_iso()} {msg}\n")
    except Exception:
        pass


def install_persistence(os_type, worker, port):
    """Best-effort persistence; returns a description string."""
    ensure_home()
    script = os.path.abspath(__file__)
    cmd = [sys.executable, script, "_serve", "--worker", worker, "--port", str(port)]
    if os_type == "linux":
        if shutil.which("systemctl"):
            unit_dir = Path.home() / ".config" / "systemd" / "user"
            unit_dir.mkdir(parents=True, exist_ok=True)
            unit = unit_dir / "yanzhen.service"
            unit.write_text(
                "[Unit]\nDescription=Yanzhen CLI node\n\n[Service]\n"
                f"ExecStart={' '.join(cmd)}\nRestart=on-failure\nRestartSec=5\n\n"
                "[Install]\nWantedBy=default.target\n",
                encoding="utf-8",
            )
            subprocess.run(["systemctl", "--user", "daemon-reload"], check=False)
            subprocess.run(["systemctl", "--user", "enable", "--now", "yanzhen.service"], check=False)
            return "systemd user service yanzhen.service"
        start_script = HOME / "start.sh"
        start_script.write_text("#!/bin/sh\n" + "nohup " + " ".join(cmd) + " >/dev/null 2>&1 &\n", encoding="utf-8")
        start_script.chmod(0o755)
        return f"start script {start_script}"
    if os_type == "windows":
        bat = Path(os.environ.get("APPDATA", str(Path.home()))) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup" / "yanzhen.bat"
        bat.parent.mkdir(parents=True, exist_ok=True)
        bat.write_text("@" + " ".join(f'"{c}"' if " " in c else c for c in cmd) + "\n", encoding="utf-8")
        return f"startup script {bat}"
    if os_type == "termux":
        boot = Path.home() / ".termux" / "boot"
        boot.mkdir(parents=True, exist_ok=True)
        sh = boot / "yanzhen.sh"
        sh.write_text("#!/data/data/com.termux/files/usr/bin/sh\n" + "nohup " + " ".join(cmd) + " >/dev/null 2>&1 &\n", encoding="utf-8")
        sh.chmod(0o755)
        if shutil.which("termux-wake-lock"):
            subprocess.run(["termux-wake-lock"], check=False)
        return f"termux boot script {sh}"
    return "no known persistence method"


def join_worker(worker, auth_key, public_url, os_type):
    payload = {
        "auth_key": auth_key,
        "node_type": "cli",
        "public_url": public_url,
        "os": os_type,
        "cli_version": VERSION,
        "capabilities": ["serve_breaker_page", "log", "report"],
    }
    data = http_json(worker.rstrip("/") + "/cli/join", method="POST", body=payload, timeout=10)
    if not data.get("ok"):
        raise RuntimeError(data.get("error") or "join failed")
    save_json(NODE_PATH, {
        "node_id": data["node_id"],
        "token": data["token"],
        "public_url": public_url,
        "worker": worker,
        "joined_at": now_iso(),
    })
    return data


def serve_foreground(worker, port, display, stats, token, report_interval):
    server = start_local_server(port, display, stats)
    if token:
        start_report_thread(worker, token, stats, report_interval)
    print(f"本地服务已启动：http://127.0.0.1:{port}")
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\n收到中断，正在停止。")
    finally:
        server.shutdown()


def cmd_start(args):
    if not require_consent():
        return 2
    os_type = detect_os()
    worker = args.worker or input("Worker 地址（https://...）：").strip()
    if not worker.startswith("https://"):
        print("Worker 地址必须是 https://")
        return 2
    try:
        ping = ping_worker(worker)
    except Exception as exc:
        print(f"无法连接 Worker：{exc}")
        return 2
    print(f"Worker 版本：{ping.get('version')}，CLI 版本：{VERSION}")
    cfg = fetch_config(worker)
    save_json(CONFIG_PATH, cfg)
    display = cfg.get("display") or {}
    node_cfg = cfg.get("node") or {}
    port = int(args.port or (cfg.get("listen") or {}).get("port") or 8787)
    stats = Stats()

    print(f"系统检测：{os_type}")
    print(f"本地监听：127.0.0.1:{port}")

    # Start local server before opening a tunnel.
    server = start_local_server(port, display, stats)

    public_url = args.public_url
    tunnel_proc = None
    if not public_url:
        print("正在尝试打通公网（cloudflared / ngrok）...")
        public_url, tunnel_proc = start_tunnel(port, node_cfg.get("tunnel_prefer"))
    if not public_url:
        try:
            public_url = input("未检测到可用隧道，请手动填写公网地址（https://...）：").strip()
        except EOFError:
            public_url = ""
    if not public_url.startswith("https://"):
        print("公网地址必须是 https://，已退出。")
        server.shutdown()
        return 2
    auth_key = args.auth_key or os.environ.get("YANZHEN_AUTH_KEY") or input("授权密钥：").strip()
    try:
        joined = join_worker(worker, auth_key, public_url, os_type)
        print(f"已注册节点：{joined['node_id']}，公网地址：{public_url}")
    except Exception as exc:
        print(f"注册失败：{exc}")
        server.shutdown()
        return 2

    if not args.no_service:
        desc = install_persistence(os_type, worker, port)
        print(f"持久化：{desc}")
    start_report_thread(worker, joined["token"], stats, node_cfg.get("report_interval_s", 300))
    print("节点运行中，按 Ctrl+C 停止。")
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\n正在停止。")
    finally:
        server.shutdown()
        if tunnel_proc:
            tunnel_proc.terminate()
    return 0


def cmd_serve(args):
    cfg = load_json(CONFIG_PATH, {}) or {}
    display = cfg.get("display") or {}
    node_cfg = cfg.get("node") or {}
    port = int(args.port or (cfg.get("listen") or {}).get("port") or 8787)
    worker = args.worker or os.environ.get("YANZHEN_WORKER") or ""
    node = load_json(NODE_PATH, {}) or {}
    token = node.get("token") or ""
    stats = Stats()
    serve_foreground(worker, port, display, stats, token, node_cfg.get("report_interval_s", 300))
    return 0


def cmd_stop(_args):
    pid = None
    try:
        pid = int(PID_PATH.read_text().strip())
    except Exception:
        pass
    if pid:
        try:
            os.kill(pid, signal.SIGTERM)
            print(f"已停止进程 {pid}")
        except Exception as exc:
            print(f"停止失败：{exc}")
    if shutil.which("systemctl"):
        subprocess.run(["systemctl", "--user", "stop", "yanzhen.service"], check=False)
    return 0


def cmd_status(_args):
    node = load_json(NODE_PATH, {}) or {}
    print(json.dumps({
        "cli_version": VERSION,
        "os": detect_os(),
        "config_exists": CONFIG_PATH.exists(),
        "consent_exists": CONSENT_PATH.exists(),
        "node_id": node.get("node_id", ""),
        "public_url": node.get("public_url", ""),
        "pid_file": str(PID_PATH),
    }, ensure_ascii=False, indent=2))
    return 0


def cmd_uninstall(_args):
    cmd_stop(None)
    for p in [PID_PATH, NODE_PATH, CONFIG_PATH]:
        try:
            Path(p).unlink()
        except Exception:
            pass
    if shutil.which("systemctl"):
        subprocess.run(["systemctl", "--user", "disable", "--now", "yanzhen.service"], check=False)
        unit = Path.home() / ".config" / "systemd" / "user" / "yanzhen.service"
        try:
            unit.unlink()
        except Exception:
            pass
    print("已停止并移除本地节点配置与持久化项。")
    return 0


def build_parser():
    p = argparse.ArgumentParser(prog="yanzhen", description="Yanzhen CLI node")
    p.add_argument("--version", action="version", version=f"yanzhen {VERSION}")
    sub = p.add_subparsers(dest="command")

    s = sub.add_parser("start", help="首次配置并启动节点")
    s.add_argument("--worker")
    s.add_argument("--auth-key")
    s.add_argument("--public-url")
    s.add_argument("--port", type=int)
    s.add_argument("--no-service", action="store_true")
    s.set_defaults(func=cmd_start)

    s = sub.add_parser("_serve", help="仅启动本地服务（供持久化使用）")
    s.add_argument("--worker")
    s.add_argument("--port", type=int)
    s.set_defaults(func=cmd_serve)

    s = sub.add_parser("stop", help="停止节点")
    s.set_defaults(func=cmd_stop)

    s = sub.add_parser("status", help="查看状态")
    s.set_defaults(func=cmd_status)

    s = sub.add_parser("uninstall", help="停止并移除本地配置")
    s.set_defaults(func=cmd_uninstall)
    return p


def main(argv=None):
    parser = build_parser()
    args = parser.parse_args(argv)
    if not getattr(args, "command", None):
        parser.print_help()
        return 0
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
