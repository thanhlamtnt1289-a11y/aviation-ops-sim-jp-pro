#!/usr/bin/env python3
"""
Đóng gói Aviation Ops Sim JP Pro. Chạy sau mỗi lần sửa code (scripts/check_all.sh cũng tự gọi ở bước cuối).

1. offline-singlefile.html: một file HTML duy nhất chạy không cần mạng. Nhúng mọi src/styles/*.css mà index.html dùng,
   Three.js, GLTFLoader, toàn bộ src/**/*.js (data URI có charset=utf-8 để chữ Nhật/Việt không vỡ) và 4 model .glb.
   Dừng với lỗi nếu còn import hoặc stylesheet nào chưa nhúng được.
2. sw.js: ghi lại danh sách file + mã băm SHA-256 (16 ký tự đầu) để app biết file nào đổi và không chạy lẫn hai bản.

  python3 scripts/build_singlefile.py          # ghi cả hai
  python3 scripts/build_singlefile.py --check  # không ghi, báo lỗi nếu một trong hai đã cũ
"""
import base64
import hashlib
import json
import posixpath
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_FILE = ROOT / "offline-singlefile.html"
SW_FILE = ROOT / "sw.js"

IMPORT_RE = re.compile(r"""(?P<prefix>(?:from|import)\s*\(?\s*)(?P<q>['"])(?P<spec>\.\.?/[^'"]+)(?P=q)""")


def src_js():
    return sorted((ROOT / "src").rglob("*.js"))


def rewrite_imports(code: str, rel_posix: str) -> str:
    base_dir = posixpath.dirname(rel_posix)
    return IMPORT_RE.sub(
        lambda m: f"{m['prefix']}{m['q']}@app/{posixpath.normpath(posixpath.join(base_dir, m['spec']))}{m['q']}", code)


def to_data_uri(js_text: str) -> str:
    # charset=utf-8: không có thì Chrome/Safari đọc module dạng data: theo Latin-1 và chữ Nhật/Việt bị vỡ
    return "data:text/javascript;charset=utf-8;base64," + base64.b64encode(js_text.encode("utf-8")).decode("ascii")


def build_offline() -> str:
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    codes = {
        "three": (ROOT / "vendor/three.module.min.js").read_text(encoding="utf-8"),
        "@app/vendor/BufferGeometryUtils.js": (ROOT / "vendor/BufferGeometryUtils.js").read_text(encoding="utf-8"),
        "three/addons/loaders/GLTFLoader.js": rewrite_imports((ROOT / "vendor/GLTFLoader.js").read_text(encoding="utf-8"), "vendor/GLTFLoader.js"),
    }
    for f in src_js():
        rel = f.relative_to(ROOT).as_posix()
        codes[f"@app/{rel}"] = rewrite_imports(f.read_text(encoding="utf-8"), rel)
    missing = sorted({(name, spec) for name, code in codes.items() if name != "three"
                      for spec in re.findall(r"(?:from|import)\s*\(?\s*['\"](@app/[^'\"]+)['\"]", code) if spec not in codes})
    if missing:
        sys.exit("[FAIL] import trỏ tới file không có: " + "; ".join(f"{n} -> {s}" for n, s in missing))
    import_map = {name: to_data_uri(code) for name, code in codes.items()}
    glb = {g.name: base64.b64encode(g.read_bytes()).decode("ascii") for g in sorted((ROOT / "vendor/models").glob("*.glb"))}

    # Bỏ phông, manifest, icon ngoài; nhúng mọi stylesheet của app
    html = re.sub(r"\s*<!-- Phông chữ tải sau[\s\S]*?-->", "", html)
    html = re.sub(r'<link[^>]+href="https://fonts\.[^"]*"[^>]*/?>\s*', "", html)
    html = re.sub(r'<link[^>]+rel="(?:manifest|icon|apple-touch-icon)"[^>]*/?>\s*', "", html)
    html = re.sub(r'<link rel="stylesheet" href="\./(src/styles/[\w-]+\.css)" />',
                  lambda m: f"<style>\n{(ROOT / m[1]).read_text(encoding='utf-8')}\n</style>", html)
    if re.search(r'<link[^>]+rel="stylesheet"', html):
        sys.exit("[FAIL] còn stylesheet chưa nhúng vào bản offline")
    scripts = (f"<script>window.__APP_GLB_BASE64__={json.dumps(glb, separators=(',', ':'))};</script>\n  "
               f"<script type=\"importmap\">{json.dumps({'imports': import_map}, separators=(',', ':'))}</script>")
    html, n = re.subn(r'<script type="importmap">[\s\S]*?</script>', lambda _: scripts, html, count=1)
    entry = '<script type="module" src="./src/main.js"></script>'
    if n != 1 or entry not in html:
        sys.exit("[FAIL] index.html đổi cấu trúc: không tìm thấy importmap hoặc thẻ chạy src/main.js")
    return html.replace(entry, '<script type="module">import "@app/src/main.js";</script>')


def build_sw() -> str:
    files = [ROOT / "index.html", *sorted((ROOT / "src/styles").glob("*.css")), *sorted((ROOT / "vendor").glob("*.js")), *src_js(),
             *sorted((ROOT / "vendor/models").glob("*.glb")), *[ROOT / "public" / n for n in ("manifest.json", "icon.svg", "icon-192.png", "apple-touch-icon.png")]]
    assets = {"./" + f.relative_to(ROOT).as_posix(): hashlib.sha256(f.read_bytes()).hexdigest()[:16] for f in files}
    sw = SW_FILE.read_text(encoding="utf-8")
    logic = re.sub(r"/\* __ASSETS_START__ \*/[\s\S]*?/\* __ASSETS_END__ \*/", "", sw)
    build = hashlib.sha256((json.dumps(assets, sort_keys=True) + logic).encode()).hexdigest()[:12]
    block = f"/* __ASSETS_START__ */\nconst BUILD = '{build}';\nconst ASSETS = {json.dumps(assets, indent=2)};\n/* __ASSETS_END__ */"
    out, n = re.subn(r"/\* __ASSETS_START__ \*/[\s\S]*?/\* __ASSETS_END__ \*/", lambda _: block, sw, count=1)
    if n != 1:
        sys.exit("[FAIL] sw.js mất dấu mốc __ASSETS_START__ / __ASSETS_END__")
    return out


if __name__ == "__main__":
    offline, sw = build_offline(), build_sw()
    stale = [f.name for f, text in ((OUT_FILE, offline), (SW_FILE, sw)) if not f.exists() or f.read_text(encoding="utf-8") != text]
    if "--check" in sys.argv:
        if stale:
            sys.exit(f"[FAIL] đã cũ: {', '.join(stale)} — chạy python3 scripts/build_singlefile.py")
        print("[OK] offline-singlefile.html và sw.js khớp với mã nguồn")
    else:
        OUT_FILE.write_text(offline, encoding="utf-8")
        SW_FILE.write_text(sw, encoding="utf-8")
        print(f"Built offline-singlefile.html ({len(offline.encode()) / 1048576:.1f} MB) và sw.js ({sw.count(chr(10) + '  ' + chr(34))} file)"
              + (f" — vừa cập nhật {', '.join(stale)}" if stale else " — không có gì đổi"))
