#!/usr/bin/env python3
"""
Deterministic generator that converts ../src/*Tabs.h into typed Rust const arrays
in sam-next/src/tabs/*.rs without modifying any original C files.
"""

from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent
SRC_C = ROOT.parent / "src"
OUT_DIR = ROOT / "src" / "tabs"


def strip_comments(text: str) -> str:
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"//.*", "", text)
    return text


def eval_c_byte_expr(expr: str) -> int:
    expr = expr.strip()
    # Replace char literals like 'A', '\\', '\''
    def char_repl(m: re.Match[str]) -> str:
        ch = m.group(1)
        if len(ch) == 2 and ch[0] == "\\":
            esc = {"n": 10, "r": 13, "t": 9, "0": 0, "\\": 92, "'": 39, '"': 34}
            return str(esc.get(ch[1], ord(ch[1])))
        return str(ord(ch))

    expr = re.sub(r"'((?:\\.|[^'\\]))'", char_repl, expr)
    if not re.fullmatch(r"[\d\s+\-*/|&^~()xXa-fA-F]+", expr):
        raise ValueError(f"Unsupported C expression: {expr!r}")
    val = eval(expr, {"__builtins__": {}}, {})
    return val & 0xFF


def eval_c_int_expr(expr: str) -> int:
    expr = expr.strip()
    if not re.fullmatch(r"[\d\s+\-*/|&^~()xXa-fA-F]+", expr):
        raise ValueError(f"Unsupported C int expression: {expr!r}")
    return int(eval(expr, {"__builtins__": {}}, {}))


def parse_arrays(path: Path) -> list[tuple[str, str, str]]:
    raw = path.read_text(encoding="utf-8")
    clean = strip_comments(raw)
    pattern = re.compile(
        r"(?:const\s+)?(unsigned\s+char|signed\s+char|char|unsigned\s+short|short|int|unsigned\s+int)\s+"
        r"(\w+)\s*(?:\[[^\]]*\])?\s*=\s*\{(.*?)\}\s*;",
        flags=re.S,
    )
    results = []
    for m in pattern.finditer(clean):
        c_type = " ".join(m.group(1).split())
        name = m.group(2)
        body = m.group(3)
        results.append((c_type, name, body))
    return results


def to_snake(name: str) -> str:
    # Keep tabXXXXX style readable in Rust screaming snake case
    s = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", name)
    return s.upper()


def split_c_items(body: str) -> list[str]:
    items = []
    cur = []
    in_quote = False
    escape = False
    for ch in body:
        if escape:
            cur.append(ch)
            escape = False
            continue
        if in_quote:
            cur.append(ch)
            if ch == "\\":
                escape = True
            elif ch == "'":
                in_quote = False
            continue
        if ch == "'":
            in_quote = True
            cur.append(ch)
        elif ch == ",":
            tok = "".join(cur).strip()
            if tok:
                items.append(tok)
            cur = []
        else:
            cur.append(ch)
    tok = "".join(cur).strip()
    if tok:
        items.append(tok)
    return items


def emit_rust_file(header_name: str, out_name: str) -> None:
    src_path = SRC_C / header_name
    arrays = parse_arrays(src_path)
    lines = [
        f"// Auto-generated from src/{header_name} by sam-next/tools/gen_tabs.py.",
        "// Do not edit manually.",
        "",
    ]
    for c_type, name, body in arrays:
        rs_name = to_snake(name)
        items = split_c_items(body)
        if c_type == "unsigned char":
            rs_type = "u8"
            vals = [f"0x{eval_c_byte_expr(x):02X}" for x in items]
        elif c_type in ("signed char", "char"):
            rs_type = "i8"
            vals = []
            for x in items:
                v = eval_c_int_expr(x)
                if v > 127:
                    v -= 256
                vals.append(str(v))
        elif c_type == "unsigned short":
            rs_type = "u16"
            vals = [str(eval_c_int_expr(x)) for x in items]
        elif c_type == "short":
            rs_type = "i16"
            vals = [str(eval_c_int_expr(x)) for x in items]
        else:
            rs_type = "i32"
            vals = [str(eval_c_int_expr(x)) for x in items]

        lines.append(f"pub const {rs_name}: [{rs_type}; {len(vals)}] = [")
        for i in range(0, len(vals), 12):
            lines.append("    " + ", ".join(vals[i : i + 12]) + ",")
        lines.append("];")
        lines.append("")

    out_path = OUT_DIR / out_name
    out_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"Generated {out_path} ({len(arrays)} arrays)")


def emit_ts_file(out_path: Path) -> None:
    lines = [
        "// Auto-generated from src/*Tabs.h by sam-next/tools/gen_tabs.py.",
        "// Do not edit manually.",
        "",
    ]
    for header_name in ("ReciterTabs.h", "SamTabs.h", "RenderTabs.h"):
        src_path = SRC_C / header_name
        arrays = parse_arrays(src_path)
        lines.append(f"// --- {header_name} ---")
        for c_type, name, body in arrays:
            ts_name = to_snake(name)
            items = split_c_items(body)
            if c_type == "unsigned char":
                ctor = "Uint8Array"
                vals = [f"0x{eval_c_byte_expr(x):02X}" for x in items]
            elif c_type in ("signed char", "char"):
                ctor = "Int8Array"
                vals = []
                for x in items:
                    v = eval_c_int_expr(x)
                    if v > 127:
                        v -= 256
                    vals.append(str(v))
            elif c_type == "unsigned short":
                ctor = "Uint16Array"
                vals = [str(eval_c_int_expr(x)) for x in items]
            elif c_type == "short":
                ctor = "Int16Array"
                vals = [str(eval_c_int_expr(x)) for x in items]
            else:
                ctor = "Int32Array"
                vals = [str(eval_c_int_expr(x)) for x in items]

            lines.append(f"export const {ts_name} = new {ctor}([")
            for i in range(0, len(vals), 12):
                lines.append("  " + ", ".join(vals[i : i + 12]) + ",")
            lines.append("]);")
            lines.append("")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"Generated {out_path}")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    emit_rust_file("ReciterTabs.h", "reciter_tabs.rs")
    emit_rust_file("SamTabs.h", "sam_tabs.rs")
    emit_rust_file("RenderTabs.h", "render_tabs.rs")
    emit_ts_file(ROOT / "ts" / "src" / "tabs.ts")


if __name__ == "__main__":
    main()
