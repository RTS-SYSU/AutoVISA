"""Deterministic transport. No float rounding, implicit keys, or executable input."""
from __future__ import annotations

import hashlib
import json
import os
import re
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAX_BYTES = 4_000_000


class Invalid(ValueError):
    def __init__(self, code, path="", reason=""):
        self.code, self.path, self.reason = code, path, reason
        super().__init__(f"{code} at {path or '/'}" + (f" ({reason})" if reason else ""))

    def diagnostic(self):
        return {"code": self.code, "path": self.path, "reason": self.reason}


class Unknown(Invalid):
    """A capability or budget boundary, not a refutation."""


def need(test, code, at="", reason=""):
    if not test:
        raise Invalid(code, at, reason)


def shape(obj, required, optional=(), at=""):
    need(isinstance(obj, dict), "expected_object", at)
    req, allowed = set(required), set(required) | set(optional)
    need(req <= obj.keys(), "missing_key", at, ",".join(sorted(req-obj.keys())))
    need(obj.keys() <= allowed, "extra_key", at, ",".join(sorted(obj.keys()-allowed)))
    return obj


def integer(n, at, minimum=0, maximum=2**53-1):
    need(type(n) is int and minimum <= n <= maximum, "integer_range", at)
    return n


def ident(s, at=""):
    need(isinstance(s, str) and re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{0,47}", s)
         and s not in {"constructor", "prototype", "__proto__", "unknown"}, "identifier", at)
    return s


def unique(pairs):
    out = {}
    for k, v in pairs:
        need(k not in out, "duplicate_key", k)
        out[k] = v
    return out


def reject_number(_):
    raise Invalid("use_exact_integer_or_unit_string")


def validate_json(value, depth=0):
    need(depth <= 64, "max_depth")
    if type(value) is str:
        need(not re.search(r"[\ud800-\udfff]", value), "unicode_surrogate")
    elif type(value) is int:
        integer(value, "", -(2**53-1))
    elif isinstance(value, dict):
        for k, v in value.items():
            need(isinstance(k, str), "key_type")
            validate_json(k, depth+1)
            validate_json(v, depth+1)
    elif isinstance(value, list):
        for v in value:
            validate_json(v, depth+1)
    else:
        need(value is None or type(value) is bool, "json_type")


def parse(raw):
    try:
        if isinstance(raw, bytes):
            raw = raw.decode("utf-8")
        need(isinstance(raw, str) and len(raw.encode("utf-8")) <= MAX_BYTES, "size_limit")
        obj = json.loads(raw, object_pairs_hook=unique, parse_float=reject_number,
                         parse_constant=reject_number)
        validate_json(obj)
        return obj
    except Invalid:
        raise
    except (ValueError, RecursionError, UnicodeError) as exc:
        raise Invalid("malformed_json") from exc


def read(path):
    with Path(path).open("rb") as stream:
        return parse(stream.read(MAX_BYTES + 1))


def encode(obj, pretty=False):
    validate_json(obj)
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, allow_nan=False,
                      indent=2 if pretty else None, separators=None if pretty else (",", ":"))


def sha(data):
    return hashlib.sha256(data).hexdigest()


def digest(obj):
    return sha(encode(obj).encode("utf-8"))


def write(path, obj, *, replace=False):
    """Publish only a complete file. Existing immutable records cannot be overwritten."""
    dst = Path(path)
    dst.parent.mkdir(parents=True, exist_ok=True)
    content = (encode(obj, True)+"\n").encode("utf-8")
    fd, tmp = tempfile.mkstemp(dir=dst.parent, prefix=".input-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        if replace:
            os.replace(tmp, dst)
        elif os.name == "nt":
            # Windows rename fails on collision. Restricted Windows folders may
            # forbid hard links even when they allow ordinary atomic renames.
            os.rename(tmp, dst)
        else:
            os.link(tmp, dst)
    finally:
        Path(tmp).unlink(missing_ok=True)


def impact(edges, seeds):
    """Reverse closure including the seeds. edges maps consumer → dependencies."""
    changed = set(seeds)
    while True:
        after = changed | {v for v, deps in edges.items() if changed.intersection(deps)}
        if after == changed:
            return sorted(after)
        changed = after


def location(doc, path):
    value = doc
    for k in path.split("/")[1:]:
        if isinstance(value, dict) and k in value:
            value = value[k]
        elif isinstance(value, list) and k.isdecimal() and int(k) < len(value):
            value = value[int(k)]
        else:
            raise Invalid("unknown_path", path)
    return value
