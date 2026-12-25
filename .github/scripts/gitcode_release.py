#!/usr/bin/env python3
"""把 Release 和附件同步到 GitCode（只用标准库）。

用法（由 GitHub Actions 调用，token 放环境变量 GITCODE_TOKEN）：
  python3 gitcode_release.py sync --tag V1.2.3 --name V1.2.3 \
      --body-file notes.md --target-commitish <sha> --asset a.crx --asset b.zip
"""
import argparse
import base64
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://api.gitcode.com/api/v5"
UA = "XSDOI-Plus-release-sync"
BODY_PREFIX = (
    "> 本 Release 与附件由 GitHub Actions 自动同步，与 "
    "[GitHub Release](https://github.com/ooseven-zh2013/XSDOI-Plus/releases) 完全一致，"
    "方便国内下载。\n\n"
)


class ApiError(RuntimeError):
    pass


def _request(method, url, data=None, headers=None, timeout=120):
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        raise ApiError(f"HTTP {e.code}: {raw[:600]}") from None
    except urllib.error.URLError as e:
        raise ApiError(f"网络错误: {e.reason}") from None


def api(method, path, token, query=None, body=None, timeout=120):
    """调用 GitCode API。path 不含 /repos/...；错误信息里不带 token。"""
    q = dict(query or {})
    q["access_token"] = token
    url = f"{API}{path}?{urllib.parse.urlencode(q)}"
    headers = {"Accept": "application/json", "User-Agent": UA}
    data = None
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json; charset=utf-8"
    try:
        _status, raw = _request(method, url, data=data, headers=headers, timeout=timeout)
    except ApiError as e:
        # 只报 method + 路径（不含 access_token）
        raise ApiError(f"{method} {path} -> {e}") from None
    if not raw:
        return None
    text = raw.decode("utf-8", "replace")
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return text


def repo_path(owner, repo):
    return f"/repos/{urllib.parse.quote(owner, safe='')}/{urllib.parse.quote(repo, safe='')}"


def get_release(owner, repo, token, tag):
    path = f"{repo_path(owner, repo)}/releases/{urllib.parse.quote(tag, safe='')}"
    try:
        return api("GET", path, token)
    except ApiError as e:
        if "HTTP 404" in str(e):
            return None
        raise


def _asset_matches(asset, size, sha256):
    if asset.get("size") is not None and int(asset["size"]) != size:
        return False
    digest = (asset.get("digest") or "").strip()
    if not digest:
        return True  # 没给摘要，只能按文件名 + 大小认
    val = digest.split(":", 1)[-1].lower()
    if val == sha256:
        return True
    try:
        if base64.b64decode(val, validate=True).hex() == sha256:
            return True
    except Exception:
        pass
    return False


def sync_release(owner, repo, token, tag, name, body, target_commitish=None,
                 asset_paths=(), force=False, log=print):
    base = repo_path(owner, repo)
    qtag = urllib.parse.quote(tag, safe="")
    rel = get_release(owner, repo, token, tag)

    if rel is None:
        payload = {
            "tag_name": tag,
            "name": name,
            "body": body or name,
            "release_status": "latest",
            "prerelease": False,
        }
        if target_commitish:
            payload["target_commitish"] = target_commitish
        try:
            rel = api("POST", f"{base}/releases", token, body=payload)
            log(f"GitCode：已创建 Release {tag}")
        except ApiError:
            rel = get_release(owner, repo, token, tag)
            if rel is None:
                raise
    else:
        log(f"GitCode：Release {tag} 已存在")

    # 标题 / 说明与 GitHub 对齐
    # GitCode 会吞掉末尾换行，比较时两边都 rstrip
    body = body or name
    if rel.get("name") != name or (rel.get("body") or "").rstrip() != body.rstrip():
        patch_body = {"tag_name": tag, "name": name, "body": body or name}
        try:
            rel = api("PATCH", f"{base}/releases/{qtag}", token, body=patch_body)
        except ApiError as first_err:
            rid = rel.get("id")
            if rid is None:
                raise first_err
            rel = api("PATCH", f"{base}/releases/{urllib.parse.quote(str(rid), safe='')}", token, body=patch_body)
        log(f"GitCode：已更新 Release {tag} 的标题/说明")

    for path in asset_paths:
        fname = os.path.basename(path)
        size = os.path.getsize(path)
        with open(path, "rb") as f:
            data = f.read()
        sha256 = hashlib.sha256(data).hexdigest()

        rel = get_release(owner, repo, token, tag)
        existing = [a for a in (rel.get("assets") or []) if a.get("name") == fname]

        if existing and not force and _asset_matches(existing[0], size, sha256):
            log(f"GitCode：附件 {fname} 已存在且内容一致，跳过")
            continue

        for a in existing:
            aid = a.get("id")
            if aid is None:
                raise ApiError(f"附件 {fname} 已存在但接口没有返回 id，无法替换；请先在 GitCode 页面手动删除它")
            api("DELETE", f"{base}/releases/{qtag}/attach_files/{urllib.parse.quote(str(aid), safe='')}", token)
            log(f"GitCode：已删除旧附件 {fname}（id={aid}）")
            for _ in range(30):
                cur = get_release(owner, repo, token, tag)
                if not any(x.get("name") == fname for x in (cur.get("assets") or [])):
                    break
                time.sleep(1)
            else:
                raise ApiError(f"删除旧附件 {fname} 后仍能在 Release 里看到它")

        info = api("GET", f"{base}/releases/{qtag}/upload_url", token, query={"file_name": fname})
        if not isinstance(info, dict) or not info.get("url"):
            raise ApiError(f"upload_url 没有返回 url: {str(info)[:300]}")
        upload_url = info["url"]
        up_headers = {str(k): str(v) for k, v in (info.get("headers") or {}).items()}
        up_headers.setdefault("User-Agent", UA)
        # 云存储预签名地址：原样带上返回的 headers，不要加 Authorization
        status, _ = _request("PUT", upload_url, data=data, headers=up_headers, timeout=300)
        if not (200 <= status < 300):
            raise ApiError(f"PUT 上传 {fname} 返回 HTTP {status}")
        log(f"GitCode：已上传 {fname}（{size} 字节），等待附件登记…")

        for _ in range(45):
            cur = get_release(owner, repo, token, tag)
            hit = [x for x in (cur.get("assets") or []) if x.get("name") == fname]
            if hit:
                a = hit[0]
                log("GitCode：附件已登记 %s -> %s" % (
                    fname,
                    json.dumps({k: a.get(k) for k in ("id", "name", "size", "digest", "type")}, ensure_ascii=False),
                ))
                break
            time.sleep(2)
        else:
            raise ApiError(f"上传完成但 90 秒内附件 {fname} 没出现在 Release 里")

    log(f"GitCode：{tag} 同步完成")
    return get_release(owner, repo, token, tag)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("sync")
    s.add_argument("--owner", default="stdc_")
    s.add_argument("--repo", default="XSDOI-Plus")
    s.add_argument("--tag", required=True)
    s.add_argument("--name")
    s.add_argument("--body-file")
    s.add_argument("--body-prefix", default=None)
    s.add_argument("--target-commitish")
    s.add_argument("--asset", action="append", default=[])
    s.add_argument("--force", action="store_true")
    args = ap.parse_args()

    token = os.environ.get("GITCODE_TOKEN", "").strip()
    if not token:
        print("::error::缺少环境变量 GITCODE_TOKEN（仓库 secret 没配或被清空）", file=sys.stderr)
        sys.exit(1)

    body = ""
    if args.body_file:
        with open(args.body_file, encoding="utf-8") as f:
            body = f.read()
    body = (BODY_PREFIX if args.body_prefix is None else args.body_prefix) + body
    name = args.name or args.tag

    sync_release(args.owner, args.repo, token, args.tag, name, body,
                 target_commitish=args.target_commitish,
                 asset_paths=args.asset, force=args.force)


if __name__ == "__main__":
    try:
        main()
    except ApiError as e:
        print(f"::error::GitCode 同步失败: {e}", file=sys.stderr)
        sys.exit(1)
