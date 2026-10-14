#!/usr/bin/env python
"""Extract per-page text from the vMix User Guide PDF.

The guide is a FlateDecode PDF whose text lives in `TJ` arrays with kerning
offsets, so we decompress each content stream and reassemble the parenthesised
string operands. This is a purpose-built extractor for this one document, not a
general PDF parser -- it is used to derive the feature inventory only.
"""
from __future__ import annotations

import re
import sys
import zlib
from pathlib import Path

PDF = Path(sys.argv[1])
OUT = Path(sys.argv[2])

data = PDF.read_bytes()

# Map object number -> decompressed stream bytes, so pages can be ordered by
# their content-stream object reference rather than raw file order.
streams: dict[int, bytes] = {}
for m in re.finditer(rb"(\d+)\s+0\s+obj(.*?)endobj", data, re.S):
    obj_num = int(m.group(1))
    body = m.group(2)
    sm = re.search(rb"stream\r?\n", body)
    if not sm:
        continue
    raw = body[sm.end():]
    end = raw.rfind(b"endstream")
    if end >= 0:
        raw = raw[:end]
    try:
        streams[obj_num] = zlib.decompress(raw)
    except Exception:
        continue

# Page objects, in the order their object definitions appear in the file.
pages: list[tuple[int, bytes]] = []
for m in re.finditer(rb"(\d+)\s+0\s+obj(.*?)endobj", data, re.S):
    num = int(m.group(1))
    body = m.group(2)
    if not re.search(rb"/Type\s*/Page[^s]", body):
        continue
    cm = re.search(rb"/Contents\s+(\d+)\s+0\s+R", body)
    if cm:
        pages.append((num, streams.get(int(cm.group(1)), b"")))

ESC = {b"n": b"\n", b"r": b"\r", b"t": b"\t", b"b": b"\b", b"f": b"\f",
       b"(": b"(", b")": b")", b"\\": b"\\"}


def unescape(s: bytes) -> bytes:
    out = bytearray()
    i = 0
    while i < len(s):
        c = s[i:i + 1]
        if c == b"\\" and i + 1 < len(s):
            nxt = s[i + 1:i + 2]
            if nxt in ESC:
                out += ESC[nxt]
                i += 2
                continue
            if nxt.isdigit():
                m = re.match(rb"[0-7]{1,3}", s[i + 1:])
                out.append(int(m.group(0), 8) & 0xFF)
                i += 1 + len(m.group(0))
                continue
            i += 2
            continue
        out += c
        i += 1
    return bytes(out)


def page_text(content: bytes) -> str:
    """Reassemble TJ/Tj text runs, inserting line breaks on text positioning."""
    chunks: list[str] = []
    # Walk the content stream and emit text, treating Td/TD/T*/TJ-array ends as
    # word boundaries so headings land on their own lines.
    for tm in re.finditer(
        rb"\[(.*?)\]\s*TJ|\((?:[^()\\]|\\.)*\)\s*Tj|(T\*)|(TD|Td)", content, re.S
    ):
        if tm.group(1) is not None:
            parts = re.findall(rb"\((?:[^()\\]|\\.)*\)", tm.group(1))
            text = b"".join(unescape(p[1:-1]) for p in parts)
            # A large negative kern commonly separates words.
            chunks.append(text.decode("latin-1"))
        elif tm.group(0).lstrip().startswith(b"("):
            lit = re.match(rb"\((?:[^()\\]|\\.)*\)", tm.group(0)).group(0)
            chunks.append(unescape(lit[1:-1]).decode("latin-1"))
        else:
            chunks.append("\n")
    joined = "".join(chunks)
    joined = re.sub(r"[ \t]{2,}", "  ", joined)
    joined = re.sub(r"\n{2,}", "\n", joined)
    return joined.strip()


lines = []
for idx, (num, content) in enumerate(pages, start=1):
    if not content:
        continue
    text = page_text(content)
    lines.append(f"\n===== PAGE {idx} (obj {num}) =====\n{text}")

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text("\n".join(lines), encoding="utf-8")
print(f"pages with streams: {len(pages)}")
print(f"pages with text:    {len(lines)}")
print(f"written:            {OUT}  ({OUT.stat().st_size} bytes)")
