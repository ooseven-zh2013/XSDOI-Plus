#!/usr/bin/env python3
"""把已有的 GitHub Release（正文 + 附件）批量补传到 GitCode。

供 sync-gitcode-releases.yml 的 workflow_dispatch 使用；也可本地跑：
  GH_TOKEN=... GITCODE_TOKEN=... python3 sync_gitcode_releases.py            # 全部
  GH_TOKEN=... GITCODE_TOKEN=... python3 sync_gitcode_releases.py --tags V4.12.0,V4.11.0
"""
import argparse
import json
import os
import re
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gitcode_release import ApiError, sync_release  # noqa: E402

GH_REPO = os.environ.get("GH_REPO", "ooseven-zh2013/XSDOI-Plus")
GITCODE_OWNER = "stdc_"
GITCODE_REPO = "XSDOI-Plus"
BODY_PREFIX = (
    "> 本 Release 与附件由 GitHub Actions 从 GitHub 自动同步，与 GitHub 版完全一致，"
    "方便国内下载。\n\n"
)
UA = "XSDOI-Plus-release-sync"


def gh_get(path, token):
    url = f"https://api.github.com/repos/{GH_REPO}{path}"
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": UA,
    }
    req = urllib.request.Request(url, headers=headers)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code >= 500 and attempt < 2:
                time.sleep(2 * (attempt + 1))
                continue
            raw = e.read().decode("utf-8", "replace")
            raise RuntimeError(f"GitHub GET {path} -> HTTP {e.code}: {raw[:300]}") from None
        except urllib.error.URLError as e:
            if attempt < 2:
                time.sleep(2 * (attempt + 1))
                continue
            raise RuntimeError(f"GitHub GET {path} -> {e.reason}") from None


def download_asset(asset, dest_dir):
    name = asset["name"]
    url = asset.get("browser_download_url")
    if not url:
        raise RuntimeError(f"附件 {name} 没有 browser_download_url")
    out = os.path.join(dest_dir, name)
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=180) as r, open(out, "wb") as f:
                while True:
                    chunk = r.read(64 * 1024)
                    if not chunk:
                        break
                    f.write(chunk)
            break
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt < 2:
                time.sleep(2 * (attempt + 1))
                continue
            raise RuntimeError(f"下载 {name} 失败: {e}") from None
    size = os.path.getsize(out)
    expect = asset.get("size")
    if expect is not None and size != int(expect):
        raise RuntimeError(f"下载 {name} 大小不对：{size} != {expect}")
    return out


def list_releases(tags_input, gh_token):
    if tags_input.strip():
        tags = [t for t in re.split(r"[,\s，]+", tags_input.strip()) if t]
        out = []
        for tag in tags:
            rel = gh_get(f"/releases/tags/{urllib.parse.quote(tag, safe='')}", gh_token)
            if rel.get("draft"):
                raise RuntimeError(f"{tag} 是草稿 Release，跳过")
            out.append(rel)
        return out
    out, page = [], 1
    while True:
        batch = gh_get(f"/releases?per_page=100&page={page}", gh_token)
        if not batch:
            break
        out.extend(r for r in batch if not r.get("draft"))
        if len(batch) < 100:
            break
        page += 1
    out.reverse()  # 旧 → 新，最新版最后同步
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tags", default="", help="逗号/空格分隔的 tag；留空 = 全部")
    ap.add_argument("--force", action="store_true", help="即使附件已存在也删除重传")
    args = ap.parse_args()

    gh_token = (os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN") or "").strip()
    gitcode_token = os.environ.get("GITCODE_TOKEN", "").strip()
    if not gh_token:
        print("::error::缺少 GH_TOKEN", file=sys.stderr)
        sys.exit(1)
    if not gitcode_token:
        print("::error::缺少 GITCODE_TOKEN（仓库 secret 没配）", file=sys.stderr)
        sys.exit(1)

    releases = list_releases(args.tags, gh_token)
    print(f"共 {len(releases)} 个 Release 待同步到 {GITCODE_OWNER}/{GITCODE_REPO}")
    ok = fail = 0
    failures = []
    with tempfile.TemporaryDirectory() as tmp:
        for rel in releases:
            tag = rel["tag_name"]
            print(f"\n=== {tag} ===", flush=True)
            try:
                body = rel.get("body") or ""
                name = rel.get("name") or tag
                assets = rel.get("assets") or []
                if not assets:
                    print(f"{tag} 在 GitHub 上没有附件，只同步 Release 说明")
                d = os.path.join(tmp, tag.replace("/", "_"))
                os.makedirs(d, exist_ok=True)
                paths = [download_asset(a, d) for a in assets]
                sync_release(
                    GITCODE_OWNER, GITCODE_REPO, gitcode_token, tag, name,
                    BODY_PREFIX + body, target_commitish=rel.get("target_commitish") or None,
                    asset_paths=paths, force=args.force,
                )
                ok += 1
            except (ApiError, RuntimeError) as e:
                fail += 1
                failures.append(tag)
                print(f"::error::{tag} 同步失败: {e}", file=sys.stderr, flush=True)
    print(f"\n完成：成功 {ok}，失败 {fail}" + (f"（{', '.join(failures)}）" if failures else ""))
    if fail:
        sys.exit(1)


if __name__ == "__main__":
    main()
