#!/usr/bin/env python3
"""Convert a LinkedIn Shares.csv export into clean per-post Markdown files for Cloudflare AI Search."""

from __future__ import annotations

import argparse
import csv
import hashlib
import html
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path

QUOTE_CHARS = "\"'“”‘’«»《》"
POST_ID_RE = re.compile(r"(\d{6,})(?:$|[/?#])")
URL_RE = re.compile(r"https?://\S+")
HASHTAG_RE = re.compile(r"#\w+")
WHITESPACE_RE = re.compile(r"\s+")
MULTI_NEWLINE_RE = re.compile(r"\n{3,}")
SLUG_TOKEN_RE = re.compile(r"[a-z0-9]+")


def clean_commentary(raw: str) -> str:
    """Unescape LinkedIn multiline CSV quote wrapping, HTML entities, and whitespace noise."""
    if not raw:
        return ""

    text = raw.replace("\r\n", "\n")
    if "\n" in text:
        lines = text.split("\n")
        if lines[0].endswith('"') and lines[-1].startswith('"'):
            cleaned_lines: list[str] = []
            last_idx = len(lines) - 1
            for idx, ln in enumerate(lines):
                if idx == 0:
                    ln = ln[:-1]
                elif idx == last_idx:
                    ln = ln[1:]
                elif ln.startswith('"') and ln.endswith('"') and len(ln) >= 2:
                    ln = ln[1:-1]
                cleaned_lines.append(ln.replace("\r", "").rstrip())
            text = "\n".join(cleaned_lines)
        else:
            text = "\n".join(ln.replace("\r", "").rstrip() for ln in lines)
    else:
        text = text.replace("\r", "")

    text = html.unescape(text)
    text = text.replace("\u00a0", " ").replace("\u202f", " ").replace("\u200b", "")
    text = MULTI_NEWLINE_RE.sub("\n\n", text)
    return text.strip()


def measure_substantive_length(body: str) -> int:
    """Measure non-URL, non-hashtag character count of cleaned post text."""
    without_urls = URL_RE.sub("", body)
    without_tags = HASHTAG_RE.sub("", without_urls)
    collapsed = WHITESPACE_RE.sub(" ", without_tags).strip()
    return len(collapsed)


def extract_post_id(share_link: str) -> str:
    """Extract numeric post ID from a LinkedIn ShareLink, falling back to a short hash."""
    match = POST_ID_RE.search(share_link)
    if match:
        return match.group(1)
    return hashlib.sha1(share_link.encode("utf-8")).hexdigest()[:8]


DANGLING_TAIL_WORDS = {
    "to", "of", "for", "with", "from", "the", "a", "an", "and", "or", "who",
    "that", "which", "when", "your", "our", "my", "its", "by", "on", "at", "as",
    "is", "are", "was", "were", "be", "being", "about", "into", "according", "because",
    "but", "than", "in", "their", "his", "her", "this", "these", "those", "will",
    "can", "would", "could", "should", "have", "has", "had", "do", "does", "did",
    "not", "just", "very", "still", "he", "she", "they", "bad",
}

SENTENCE_END_RE = re.compile(r'(.+?[.!?]["\'”’)]?)(?:\s+|$)')


def _strip_dangling_tail(title: str) -> str:
    cleaned = title.rstrip(" :,;-–—")
    words = cleaned.split()
    while len(words) > 3:
        tail = re.sub(r"[^a-z']", "", words[-1].lower())
        if tail not in DANGLING_TAIL_WORDS:
            break
        words.pop()
    return " ".join(words).rstrip(" :,;-–—")


def _clean_line_for_title(line: str) -> str:
    title = line.strip(QUOTE_CHARS + " ")
    while title and not title[0].isalnum():
        title = title[1:]
    title = title.strip(QUOTE_CHARS + " ")
    title = re.sub(r"#(\w+)", r"\1", title)
    title = title.replace("[", "(").replace("]", ")")
    return WHITESPACE_RE.sub(" ", title).strip()


def build_title(body: str, date_ymd: str) -> str:
    """Derive a clean, sentence-aware single-line Markdown heading title from the post opening."""
    lines = [ln.strip() for ln in body.splitlines() if ln.strip()]
    if not lines:
        return f"LinkedIn Post ({date_ymd})"

    first_line = _clean_line_for_title(lines[0])
    if not first_line:
        return f"LinkedIn Post ({date_ymd})"

    # If the opening line is already a short standalone heading/sentence, keep it verbatim.
    if len(first_line) <= 135 and re.search(r'[.!?]["\'”’)]?$', first_line):
        # Avoid cutting a very short opener if sentence 1 alone is complete on its own line.
        return first_line

    # Inspect sentence boundaries within the opening line (or joined with sentence continuation on next line).
    match = SENTENCE_END_RE.match(first_line)
    if match:
        sent1 = match.group(1).strip()
        rest = first_line[match.end():].strip()
        if 25 <= len(sent1) <= 135:
            return sent1
        if sent1 and len(sent1) < 25 and rest:
            match2 = SENTENCE_END_RE.match(rest)
            if match2:
                combined = f"{sent1} {match2.group(1).strip()}"
                if len(combined) <= 135:
                    return combined
            elif len(f"{sent1} {rest}") <= 135:
                return f"{sent1} {rest}"
            return sent1

    # No sentence terminator within the first line: try cutting at a clean clause boundary.
    if len(first_line) > 135:
        window = first_line[:125]
        breaks = [
            window.rfind(": "),
            window.rfind("; "),
            window.rfind(" — "),
            window.rfind(" - "),
            window.rfind(", "),
        ]
        valid = [idx for idx in breaks if idx >= 45]
        if valid:
            return _strip_dangling_tail(window[:max(valid)])
        last_space = window.rfind(" ")
        cut = window[:last_space] if last_space >= 45 else window
        return _strip_dangling_tail(cut)

    return _strip_dangling_tail(first_line) or f"LinkedIn Post ({date_ymd})"


def build_slug(title: str, max_len: int = 55) -> str:
    """Build an ASCII lowercase hyphenated filename slug capped at max_len characters."""
    ascii_title = (
        unicodedata.normalize("NFKD", title)
        .encode("ascii", "ignore")
        .decode("ascii")
        .lower()
    )
    tokens = SLUG_TOKEN_RE.findall(ascii_title)
    if not tokens:
        return "post"

    parts: list[str] = []
    current_len = 0
    for tok in tokens:
        added_len = len(tok) if not parts else len(tok) + 1
        if current_len + added_len > max_len:
            break
        parts.append(tok)
        current_len += added_len

    if not parts:
        return tokens[0][:max_len]
    return "-".join(parts)


def clear_existing_markdown(directory: Path) -> None:
    """Ensure target directory exists and remove stale .md files before regenerating."""
    directory.mkdir(parents=True, exist_ok=True)
    for md_file in directory.glob("*.md"):
        md_file.unlink()


def convert_shares_csv(
    input_csv: Path,
    out_dir: Path,
    min_year: int = 2024,
    min_chars: int = 120,
) -> dict:
    """Parse LinkedIn Shares.csv, deduplicate/filter posts, and write per-post Markdown files."""
    primary_dir = out_dir / "linkedin-posts"
    archive_dir = out_dir / f"linkedin-posts-archive-pre{min_year}"
    clear_existing_markdown(primary_dir)
    clear_existing_markdown(archive_dir)

    total_rows = 0
    duplicate_rows = 0
    deduped: dict[str, dict[str, str]] = {}

    with input_csv.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            total_rows += 1
            share_link = (row.get("ShareLink") or "").strip()
            if not share_link:
                continue

            date_raw = (row.get("Date") or "").strip()
            commentary = clean_commentary(row.get("ShareCommentary") or "")
            shared_url = (row.get("SharedUrl") or "").strip()

            if share_link in deduped:
                duplicate_rows += 1
                existing = deduped[share_link]
                if not existing["body"] and commentary:
                    existing["body"] = commentary
                if not existing["shared_url"] and shared_url:
                    existing["shared_url"] = shared_url
                continue

            deduped[share_link] = {
                "date": date_raw,
                "share_link": share_link,
                "body": commentary,
                "shared_url": shared_url,
            }

    skipped_empty = 0
    skipped_short = 0
    year_counts_primary: Counter[str] = Counter()
    year_counts_archive: Counter[str] = Counter()
    exported_primary: list[dict[str, object]] = []
    exported_archive: list[dict[str, object]] = []

    for item in deduped.values():
        body = item["body"]
        if not body:
            skipped_empty += 1
            continue

        substantive_len = measure_substantive_length(body)
        if substantive_len < min_chars:
            skipped_short += 1
            continue

        date_raw = item["date"]
        date_ymd = date_raw[:10] if len(date_raw) >= 10 else "0000-00-00"
        year_str = date_ymd[:4]
        try:
            year_int = int(year_str)
        except ValueError:
            year_int = 0

        title = build_title(body, date_ymd)
        slug = build_slug(title)
        post_id = extract_post_id(item["share_link"])
        filename = f"{date_ymd}-{slug}-{post_id}.md"

        md_parts = [
            f"# [{title}]({item['share_link']})",
            "",
            f"Published: {date_ymd} | Author: Radu Stoian | Source: LinkedIn Post",
            "",
            body,
        ]
        shared_url = item["shared_url"]
        if shared_url and shared_url not in body:
            md_parts.extend(["", f"Referenced link: {shared_url}"])
        content = "\n".join(md_parts) + "\n"

        is_primary = year_int >= min_year
        target_dir = primary_dir if is_primary else archive_dir
        target_path = target_dir / filename
        target_path.write_text(content, encoding="utf-8", newline="\n")

        record = {
            "file": filename,
            "date": date_ymd,
            "title": title,
            "url": item["share_link"],
            "substantive_chars": substantive_len,
            "bytes": len(content.encode("utf-8")),
        }
        if is_primary:
            year_counts_primary[year_str] += 1
            exported_primary.append(record)
        else:
            year_counts_archive[year_str] += 1
            exported_archive.append(record)

    manifest = {
        "input_csv": str(input_csv),
        "min_year": min_year,
        "min_chars": min_chars,
        "totals": {
            "total_rows": total_rows,
            "unique_links": len(deduped),
            "duplicate_rows": duplicate_rows,
            "skipped_empty": skipped_empty,
            "skipped_short": skipped_short,
            f"exported_primary_{min_year}_plus": len(exported_primary),
            f"exported_archive_pre{min_year}": len(exported_archive),
        },
        "years": {
            "primary": dict(sorted(year_counts_primary.items())),
            "archive": dict(sorted(year_counts_archive.items())),
        },
        "files": {
            "primary_dir": str(primary_dir),
            "archive_dir": str(archive_dir),
            "primary": exported_primary,
            "archive": exported_archive,
        },
    }

    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Convert LinkedIn Shares.csv into Cloudflare AI Search-friendly Markdown files."
    )
    parser.add_argument("input_csv", type=Path, help="Path to LinkedIn Shares.csv")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=Path("cloudflare-ai-search"),
        help="Output base directory (default: cloudflare-ai-search)",
    )
    parser.add_argument(
        "--min-year",
        type=int,
        default=2024,
        help="Minimum year for primary linkedin-posts/ folder (default: 2024)",
    )
    parser.add_argument(
        "--min-chars",
        type=int,
        default=120,
        help="Minimum non-URL/non-hashtag character count (default: 120)",
    )
    args = parser.parse_args()

    manifest = convert_shares_csv(
        input_csv=args.input_csv,
        out_dir=args.out_dir,
        min_year=args.min_year,
        min_chars=args.min_chars,
    )
    print(json.dumps({"totals": manifest["totals"], "years": manifest["years"]}, indent=2))


if __name__ == "__main__":
    main()
