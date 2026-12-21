#!/usr/bin/env python3
"""Release checks on an exported public tree.

  python3 -I scripts/release/check-public-tree.py <tree> [--inventory <file.json>]

Checks: reproducibility files listed in repro/MANIFEST.json are present; relative Markdown links resolve; e-mail
addresses are organisational or example addresses; no string from $PRIVATE_PATTERNS (comma-separated, supplied by
the owner at run time, never stored) occurs; images carry no EXIF metadata. Writes a file inventory with SHA-256.
Exit code 1 if a check fails.
"""
import hashlib, json, os, re, sys

root = sys.argv[1]
inv_path = sys.argv[sys.argv.index("--inventory") + 1] if "--inventory" in sys.argv else None
problems, notes = [], {}
SKIP = {".git", "node_modules", ".output"}

files = []
for d, dirs, fs in os.walk(root):
    dirs[:] = [x for x in dirs if x not in SKIP]
    for f in fs:
        files.append(os.path.relpath(os.path.join(d, f), root))
files.sort()

# 1. Reproducibility files.
m = json.load(open(os.path.join(root, "repro/MANIFEST.json")))
need = [f["path"] for f in m["files"]] + [m["expected"]["path"]] + [p["path"] for p in m.get("previous_results", [])] + [p["manifest"] for p in m.get("previous_results", [])]
missing = [p for p in need if not os.path.exists(os.path.join(root, "repro", p))]
for extra in ["repro/selection.json", "repro/expected/v1-to-v2-differences.json", "repro/expected/v2-to-v3-differences.json", "scripts/replay.ts", "bun.lock", "LICENSE", "NOTICE.md", "CITATION.cff", "codemeta.json", "release/emb3d-allowlist.json"]:
    if not os.path.exists(os.path.join(root, extra)): missing.append(extra)
if missing: problems.append(f"missing reproducibility or release files: {missing}")
notes["manifest_files_present"] = len(need) - len([p for p in need if not os.path.exists(os.path.join(root, 'repro', p))])

# 2. Relative Markdown links.
link = re.compile(r"\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
broken = []
for f in files:
    if not f.endswith(".md"): continue
    text = open(os.path.join(root, f), encoding="utf-8", errors="replace").read()
    text = re.sub(r"```.*?```", "", text, flags=re.S)
    for target in link.findall(text):
        if re.match(r"^[a-z]+:", target) or target.startswith("#"): continue
        path = target.split("#")[0]
        if not path: continue
        full = os.path.normpath(os.path.join(root, os.path.dirname(f), path)) if not path.startswith("/") else os.path.join(root, path.lstrip("/"))
        if not os.path.exists(full): broken.append(f"{f} -> {target}")
if broken: problems.append(f"broken relative links: {broken}")
notes["markdown_files"] = sum(1 for f in files if f.endswith(".md"))

# 3. E-mail addresses and owner-supplied private strings.
email = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
allowed_domains = ("example.org", "example.com", "invalid", "mitre.org", "anthropic.com", "users.noreply.github.com", "resend.dev")
private = [p.strip().lower() for p in os.environ.get("PRIVATE_PATTERNS", "").split(",") if p.strip()]
found, private_hits = {}, []
for f in files:
    p = os.path.join(root, f)
    try: text = open(p, encoding="utf-8").read()
    except (UnicodeDecodeError, IsADirectoryError): continue
    for e in email.findall(text):
        if re.search(r"\.(png|jpe?g|svg|webp|gif|js|css)$", e): continue  # file names such as icon@2x.png
        found.setdefault(e.lower(), set()).add(f)
    low = text.lower()
    for s in private:
        if s in low: private_hits.append(f)
bad = {e: sorted(v) for e, v in found.items() if not e.split("@")[1].endswith(allowed_domains)}
if bad: problems.append(f"e-mail addresses outside the allowed domains: {bad}")
if private_hits: problems.append(f"owner-supplied private strings found in: {sorted(set(private_hits))}")
notes["email_addresses"] = {e: len(v) for e, v in sorted(found.items())}
notes["private_patterns_checked"] = len(private)

# 4. Image metadata.
try:
    from PIL import Image
    exif = []
    for f in files:
        if re.search(r"\.(png|jpe?g|webp)$", f, re.I):
            with Image.open(os.path.join(root, f)) as im:
                if len(im.getexif()): exif.append(f)
    if exif: problems.append(f"images with EXIF metadata: {exif}")
    notes["images_checked"] = sum(1 for f in files if re.search(r"\.(png|jpe?g|webp)$", f, re.I))
except ImportError:
    notes["images_checked"] = "skipped (Pillow not installed)"

# 5. Inventory.
inv = []
for f in files:
    b = open(os.path.join(root, f), "rb").read()
    inv.append({"path": f, "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest()})
by_top = {}
for i in inv:
    top = i["path"].split("/")[0] if "/" in i["path"] else "(root)"
    t = by_top.setdefault(top, {"files": 0, "bytes": 0}); t["files"] += 1; t["bytes"] += i["bytes"]
if inv_path: json.dump({"files": len(inv), "bytes": sum(i["bytes"] for i in inv), "by_top_level": by_top, "inventory": inv}, open(inv_path, "w"), indent=1)
notes["files"] = len(inv); notes["bytes"] = sum(i["bytes"] for i in inv); notes["by_top_level"] = by_top
print(json.dumps({"notes": notes, "problems": problems}, indent=2, default=list))
sys.exit(1 if problems else 0)
