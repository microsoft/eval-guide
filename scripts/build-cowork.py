#!/usr/bin/env python3
"""Build eval-guide for Microsoft Copilot Cowork and check it against Cowork's limits.

    python scripts/build-cowork.py            # writes dist/cowork/
    python scripts/build-cowork.py --check    # builds in a temp folder, validates, writes nothing

Output in dist/cowork/:
    eval-guide-cowork-<version>.zip   Microsoft 365 app package with all six skills (manifest.json,
                                      icons, skills/). Upload it in Cowork (Plugins > Add > Upload),
                                      share it with wiqd, or publish it in the Microsoft 365 admin center.
    skills/<name>.zip                 One skill per archive, SKILL.md at the root, for uploading a
                                      single skill (Plugins > Add > Upload).
    skills/<name>/                    The same skills unpacked, for copying into
                                      OneDrive/Documents/Cowork/skills/.

What changes for Cowork (the repo's skills stay as they are):
    * Each SKILL.md loses the Claude Code `preamble:` update check and its handling comment, and gets
      cowork/host-notes.md right after the front matter.
    * Install-path lookups ("$(ls ~/.claude/... | head -1)") become paths inside the skill's own folder.
    * A standalone skill that cites skills/eval-guide/<file> gets that file as references/<file>, so every
      skill works when uploaded on its own.
    * The eval-guide skill ships only what Cowork can use: no eval runner (it needs network access, an API
      key and npm), no example data, no maintainer scripts.

Limits checked come from https://learn.microsoft.com/copilot/cowork/cowork-plugin-development and
https://learn.microsoft.com/copilot/cowork/cowork-customize (December 2026).

Python standard library only.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import struct
import sys
import tempfile
import zipfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKILLS = ROOT / "skills"
COWORK = ROOT / "cowork"
ORCHESTRATOR = "eval-guide"

# Files of the eval-guide skill that stay out of the Cowork build (paths relative to skills/eval-guide/).
EXCLUDE = (
    "scripts/",                    # eval-runner.js: needs network, ANTHROPIC_API_KEY and npm install
    "dashboard/examples/",         # example data for maintainers
    "dashboard/build-orient.py",   # rebuilds orient-dashboard.html; maintainers only
    "USAGE.md",                    # human guide to running the skill in Claude Code / GitHub Copilot
)

# Cowork limits
MAX_SKILLS_PER_PACKAGE = 20
MAX_COMPANIONS = 20
MAX_COMPANION_BYTES = 5 * 1024 * 1024
MAX_COMPANION_TOTAL = 10 * 1024 * 1024
MAX_SKILL_MD_BYTES = 1024 * 1024
MAX_NAME = 64
MAX_DESCRIPTION = 1024
MAX_UPLOAD_FILES = 100
MAX_UPLOAD_ZIPPED = 10 * 1024 * 1024
MAX_UPLOAD_UNZIPPED = 50 * 1024 * 1024
BODY_WORDS_ADVICE = 3000   # Cowork's advice: move detail to references/ past ~3,000 words

KEBAB = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
SAFE_SEGMENT = re.compile(r"^[A-Za-z0-9 ._!-]+$")
RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}


class Problems:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.notes: list[str] = []

    def error(self, msg: str) -> None:
        self.errors.append(msg)

    def note(self, msg: str) -> None:
        self.notes.append(msg)


# ---------------------------------------------------------------------------
# SKILL.md handling
# ---------------------------------------------------------------------------

def split_front_matter(text: str) -> tuple[list[str], str]:
    if not text.startswith("---\n"):
        raise ValueError("SKILL.md does not start with a --- front matter block")
    end = text.find("\n---\n", 4)
    if end < 0:
        raise ValueError("SKILL.md front matter is not closed with ---")
    return text[4:end].split("\n"), text[end + 5:]


def drop_key(lines: list[str], key: str) -> list[str]:
    """Remove a top-level key and any indented lines that belong to it."""
    out, skipping = [], False
    for line in lines:
        if re.match(rf"^{re.escape(key)}\s*:", line):
            skipping = True
            continue
        if skipping and (line.startswith((" ", "\t")) or not line.strip()):
            continue
        skipping = False
        out.append(line)
    return out


def scalar(lines: list[str], key: str) -> str | None:
    for i, line in enumerate(lines):
        m = re.match(rf"^{re.escape(key)}\s*:\s*(.*)$", line)
        if not m:
            continue
        value = m.group(1).strip()
        if value in ("|", ">", "|-", ">-"):
            block = []
            for nxt in lines[i + 1:]:
                if nxt.startswith((" ", "\t")) or not nxt.strip():
                    block.append(nxt.strip())
                else:
                    break
            return (" " if value.startswith(">") else "\n").join(block).strip()
        if len(value) >= 2 and value[0] == value[-1] == "'":
            return value[1:-1].replace("''", "'")
        if len(value) >= 2 and value[0] == value[-1] == '"':
            return json.loads(value)
        return value
    return None


LOOKUP = re.compile(r'"\$\(ls ~/\.claude/skills/eval-guide/(?P<path>[^\s"]+) 2>/dev/null[^"]*?\)"')


def adapt_skill_md(name: str, text: str, host_notes: str, references: dict[str, str]) -> str:
    fm, body = split_front_matter(text)
    fm = drop_key(fm, "preamble")
    body = re.sub(r"\A\s*<!-- VERSION CHECK INSTRUCTIONS.*?-->\s*", "\n", body, flags=re.S)

    if name == ORCHESTRATOR:
        body = LOOKUP.sub(lambda m: f'"<this skill\'s folder>/{m.group("path")}"', body)
        # Repo-relative paths become skill-relative; paths under ~/.claude or <path-to>/ stay as written.
        body = re.sub(r"(?<![\w/~.-])skills/eval-guide/(?=[\w.-])", "", body)
        body = re.sub(r"(?<![\w/~.-])skills/eval-guide/(?![\w.-])", "this skill's folder", body)
        # Review dashboards: Cowork can't run the localhost server, so every launch uses handoff mode.
        body = re.sub(r'(serve\.py"? [^\n`]*?)--serve\b', r"\1--handoff", body)
    else:
        for src, dst in references.items():
            body = body.replace(f"skills/eval-guide/{src}", dst)

    # Host notes go right after the first heading when there is one, so the skill still opens with its title.
    m = re.match(r"\A(\s*# [^\n]*\n)", body)
    if m:
        body = m.group(1) + "\n" + host_notes.strip() + "\n\n" + body[m.end():].lstrip("\n")
    else:
        body = "\n" + host_notes.strip() + "\n\n" + body.lstrip("\n")
    return "---\n" + "\n".join(fm) + "\n---\n" + body


def orchestrator_files() -> list[Path]:
    base = SKILLS / ORCHESTRATOR
    files = []
    for f in sorted(base.rglob("*")):
        if not f.is_file() or f.name == "SKILL.md" or "__pycache__" in f.parts or f.suffix == ".pyc":
            continue
        rel = f.relative_to(base).as_posix()
        if any(rel == e or rel.startswith(e) for e in EXCLUDE):
            continue
        files.append(f)
    return files


def referenced_docs(text: str) -> set[str]:
    """Top-level eval-guide docs a standalone skill cites, followed one level deeper through those docs."""
    base = SKILLS / ORCHESTRATOR
    available = {p.name for p in base.glob("*.md") if p.name not in ("SKILL.md", "USAGE.md")}
    found = set(re.findall(r"skills/eval-guide/([\w.-]+\.md)", text)) & available
    queue = list(found)
    while queue:
        doc = (base / queue.pop()).read_text(encoding="utf-8")
        for other in set(re.findall(r"(?<![\w/.-])([\w-]+\.md)\b", doc)) & available:
            if other not in found:
                found.add(other)
                queue.append(other)
    return found


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------

def check_path(rel: str, where: str, problems: Problems) -> None:
    for seg in rel.split("/"):
        if seg in ("", ".", ".."):
            problems.error(f"{where}: path {rel!r} has an empty, '.' or '..' segment")
        elif seg.startswith("."):
            problems.error(f"{where}: {rel!r} is a hidden file or folder")
        elif not SAFE_SEGMENT.match(seg):
            problems.error(f"{where}: {rel!r} uses characters Cowork rejects")
        elif seg.split(".")[0].upper() in RESERVED:
            problems.error(f"{where}: {rel!r} uses a Windows reserved name")


def validate_skill(folder: Path, problems: Problems, host_notes: str = "") -> None:
    where = f"skills/{folder.name}"
    md = folder / "SKILL.md"
    if not md.exists():
        problems.error(f"{where}: no SKILL.md")
        return
    raw = md.read_bytes()
    if len(raw) > MAX_SKILL_MD_BYTES:
        problems.error(f"{where}: SKILL.md is {len(raw):,} bytes; Cowork allows 1 MB")
    try:
        fm, body = split_front_matter(raw.decode("utf-8"))
    except ValueError as e:
        problems.error(f"{where}: {e}")
        return
    name, desc = scalar(fm, "name"), scalar(fm, "description")
    if not name:
        problems.error(f"{where}: front matter has no name")
    else:
        if name != folder.name:
            problems.error(f"{where}: name {name!r} does not match the folder name")
        if not KEBAB.match(name) or len(name) > MAX_NAME:
            problems.error(f"{where}: name {name!r} must be kebab-case, 1-{MAX_NAME} characters")
    if not desc:
        problems.error(f"{where}: front matter has no description")
    elif len(desc) > MAX_DESCRIPTION:
        problems.error(f"{where}: description is {len(desc)} characters; Cowork allows {MAX_DESCRIPTION}")
    if "~/.claude" in body.replace(host_notes.strip(), ""):
        problems.note(f"{where}: SKILL.md still mentions ~/.claude; the host notes tell Cowork to ignore it")
    words = len(body.split())
    if words > BODY_WORDS_ADVICE:
        problems.note(f"{where}: SKILL.md body is {words:,} words; Cowork advises moving detail past "
                      f"~{BODY_WORDS_ADVICE:,} words into references/")

    companions = [f for f in folder.rglob("*") if f.is_file() and f != md]
    if len(companions) > MAX_COMPANIONS:
        problems.error(f"{where}: {len(companions)} companion files; Cowork allows {MAX_COMPANIONS}")
    total = 0
    for f in companions:
        size = f.stat().st_size
        total += size
        rel = f.relative_to(folder).as_posix()
        if size > MAX_COMPANION_BYTES:
            problems.error(f"{where}: {rel} is {size:,} bytes; Cowork allows 5 MB per file")
        check_path(rel, where, problems)
    if total > MAX_COMPANION_TOTAL:
        problems.error(f"{where}: companion files total {total:,} bytes; Cowork allows 10 MB")


def validate_zip(path: Path, problems: Problems) -> None:
    with zipfile.ZipFile(path) as z:
        infos = [i for i in z.infolist() if not i.is_dir()]
        unzipped = sum(i.file_size for i in infos)
    zipped = path.stat().st_size
    if len(infos) > MAX_UPLOAD_FILES:
        problems.error(f"{path.name}: {len(infos)} files; Cowork upload allows {MAX_UPLOAD_FILES}")
    if zipped > MAX_UPLOAD_ZIPPED:
        problems.error(f"{path.name}: {zipped:,} bytes zipped; Cowork upload allows 10 MB")
    if unzipped > MAX_UPLOAD_UNZIPPED:
        problems.error(f"{path.name}: {unzipped:,} bytes unzipped; Cowork upload allows 50 MB")


# ---------------------------------------------------------------------------
# Icons (solid PNGs drawn with the standard library)
# ---------------------------------------------------------------------------

def png(width: int, height: int, pixel) -> bytes:
    rows = b"".join(b"\x00" + b"".join(bytes(pixel(x, y)) for x in range(width)) for y in range(height))

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")


def bars(size: int):
    """Three rising bars, the eval-guide mark: returns a function telling whether (x, y) is on a bar."""
    left, bottom, width, gap = size * 0.22, size * 0.78, size * 0.14, size * 0.06
    heights = (0.22, 0.38, 0.54)

    def on(x: int, y: int) -> bool:
        for i, h in enumerate(heights):
            x0 = left + i * (width + gap)
            if x0 <= x < x0 + width and bottom - size * h <= y < bottom:
                return True
        return False

    return on


def write_icons(out: Path, accent: str) -> None:
    rgb = tuple(int(accent.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    on = bars(192)
    (out / "color.png").write_bytes(png(192, 192, lambda x, y: (255, 255, 255, 255) if on(x, y) else (*rgb, 255)))
    on = bars(32)
    (out / "outline.png").write_bytes(png(32, 32, lambda x, y: (255, 255, 255, 255) if on(x, y) else (0, 0, 0, 0)))


# ---------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------

def zip_dir(src: Path, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(src.rglob("*")):
            if f.is_file():
                z.write(f, f.relative_to(src).as_posix())


def build(out: Path, problems: Problems) -> dict:
    version = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
    host_notes = (COWORK / "host-notes.md").read_text(encoding="utf-8")
    settings = json.loads((COWORK / "manifest-settings.json").read_text(encoding="utf-8"))

    if out.exists():
        shutil.rmtree(out)
    staged = out / "skills"
    package = out / "package"
    names = sorted(p.parent.name for p in SKILLS.glob("*/SKILL.md"))

    for name in names:
        src_text = (SKILLS / name / "SKILL.md").read_text(encoding="utf-8")
        dest = staged / name
        dest.mkdir(parents=True)
        if name == ORCHESTRATOR:
            references: dict[str, str] = {}
            for f in orchestrator_files():
                target = dest / f.relative_to(SKILLS / name)
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(f, target)
        else:
            references = {doc: f"references/{doc}" for doc in sorted(referenced_docs(src_text))}
            for doc in references:
                (dest / "references").mkdir(exist_ok=True)
                shutil.copy2(SKILLS / ORCHESTRATOR / doc, dest / "references" / doc)
        (dest / "SKILL.md").write_text(adapt_skill_md(name, src_text, host_notes, references), encoding="utf-8")
        validate_skill(dest, problems, host_notes)
        zip_dir(dest, out / "skills" / f"{name}.zip")
        validate_zip(out / "skills" / f"{name}.zip", problems)

    if len(names) > MAX_SKILLS_PER_PACKAGE:
        problems.error(f"{len(names)} skills; a Cowork package allows {MAX_SKILLS_PER_PACKAGE}")

    manifest = {
        "$schema": "https://developer.microsoft.com/json-schemas/teams/v1.28/MicrosoftTeams.schema.json",
        "manifestVersion": "1.28",
        "version": version,
        "id": settings["id"],
        "developer": settings["developer"],
        "name": settings["name"],
        "description": settings["description"],
        "icons": {"color": "color.png", "outline": "outline.png"},
        "accentColor": settings["accentColor"],
        "agentSkills": [{"folder": f"./skills/{n}"} for n in names],
    }
    if len(manifest["name"]["short"]) > 30 or len(manifest["name"]["full"]) > 100:
        problems.error("manifest name: short must be at most 30 characters and full at most 100")
    if len(manifest["description"]["short"]) > 80 or len(manifest["description"]["full"]) > 4000:
        problems.error("manifest description: short must be at most 80 characters and full at most 4000")

    package.mkdir()
    (package / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    write_icons(package, settings["accentColor"])
    shutil.copytree(staged, package / "skills", ignore=shutil.ignore_patterns("*.zip"))
    plugin_zip = out / f"eval-guide-cowork-{version}.zip"
    zip_dir(package, plugin_zip)
    validate_zip(plugin_zip, problems)
    shutil.rmtree(package)

    return {"version": version, "skills": names, "plugin_zip": plugin_zip}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--out", type=Path, default=ROOT / "dist" / "cowork", help="output folder (default dist/cowork)")
    parser.add_argument("--check", action="store_true", help="build in a temporary folder and only report problems")
    args = parser.parse_args()

    problems = Problems()
    if args.check:
        with tempfile.TemporaryDirectory() as tmp:
            result = build(Path(tmp) / "cowork", problems)
    else:
        result = build(args.out.resolve(), problems)

    for n in problems.notes:
        print(f"note   {n}")
    for e in problems.errors:
        print(f"ERROR  {e}")
    if problems.errors:
        print(f"build-cowork: {len(problems.errors)} problem(s)")
        return 1
    where = "checked only" if args.check else f"wrote {result['plugin_zip'].relative_to(ROOT) if result['plugin_zip'].is_relative_to(ROOT) else result['plugin_zip']}"
    print(f"build-cowork: OK (version {result['version']}, {len(result['skills'])} skills, {where})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
