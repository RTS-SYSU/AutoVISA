"""Read a pinned Prosa archive without extraction. Source-only, never a registration."""
import argparse
import hashlib
import itertools
import json
from pathlib import Path
import re
import tarfile

SNAPSHOT = "2edf6b9e8c5072532b4b708bf3759089901bffff34a0d3d1d16d8ecd94ac15aa"
# This small vocabulary is the manually audited boundary, not a list of target formulas.
INTERFACE = "behavior/ready.v"
ROOTS = ("model/readiness/basic.v", "model/readiness/sequential.v",
         "analysis/definitions/readiness.v")
BOOL = {"job_ready": ("sched j t", INTERFACE),
        "pending": ("sched j t", "behavior/service.v"),
        "prior_jobs_complete": ("arr_seq sched j t", "model/task/sequentiality.v")}


class Unsupported(ValueError):
    pass


def read_snapshot(path):
    with path.open("rb") as raw:
        if hashlib.sha256(raw.read()).hexdigest() != SNAPSHOT:
            raise Unsupported("Unreviewed Prosa archive digest")
        raw.seek(0)
        files = {}
        wanted = set(ROOTS) | {path for _, path in BOOL.values()}
        with tarfile.open(fileobj=raw, mode="r:bz2") as tar:
            for item in tar:
                name = item.name.partition("/")[2]
                if item.isfile() and name in wanted:
                    if name in files:
                        raise Unsupported("Duplicate source path")
                    files[name] = tar.extractfile(item).read().decode("utf-8")
        if set(files) != wanted:
            raise Unsupported("Missing sources")
        return files


def mask_comments(text):
    # Nested Rocq comments. Keep every source offset intact.
    chars = list(text)
    depth, start = 0, None
    for m in re.finditer(r"\(\*|\*\)", text):
        if m[0] == "(*":
            if not depth:
                start = m.start()
            depth += 1
        else:
            depth -= 1
            if depth < 0:
                raise Unsupported("Unexpected comment end")
            if not depth:
                for i in range(start, m.end()):
                    if chars[i] != "\n":
                        chars[i] = " "
    if depth:
        raise Unsupported("Open comment")
    return "".join(chars)


def site(path, text, pos):
    return {"file": path, "line": text.count("\n", 0, pos) + 1}


def compact(s):
    return " ".join(s.split())


def parse(s):
    """Only flat Boolean Horn clauses and a Boolean equality with a conjunction."""
    m = re.fullmatch(r"forall sched j t, (.+?) (=|->) (.+)", compact(s))
    if not m:
        raise Unsupported("Unrecognized scope or relation")
    left, op, right = m.groups()

    def atoms(group):
        out = []
        for term in group.split(" && "):
            name, _, args = term.partition(" ")
            if name not in BOOL or BOOL[name][0] != args:
                raise Unsupported("Unchecked symbol or argument order: " + term)
            out.append(name)
        return out

    lhs, rhs = atoms(left), atoms(right)
    return {"forall": ["sched", "j", "t"], "left": lhs, "relation": op, "right": rhs}


def clauses(expr):
    a, b = expr["left"], expr["right"]
    directions = [(a, b)]
    if expr["relation"] == "=":
        directions.append((b, a))
    return [{"if": aa, "then": term} for aa, bb in directions for term in bb]


def holds(rule, values):
    return not all(values[k] for k in rule["if"]) or values[rule["then"]]


def models(rules, names):
    for bits in itertools.product((False, True), repeat=len(names)):
        row = dict(zip(names, bits))
        if all(holds(r, row) for r in rules):
            yield row


def delta(background, expr):
    # Compare each candidate rule with the interface alone, not with its siblings.
    names = sorted({k for r in background + clauses(expr) for k in r["if"] + [r["then"]]})
    baseline = list(models(background, names))
    if not baseline:
        raise Unsupported("Inconsistent Boolean background")
    inherited, additional = [], []
    for rule in clauses(expr):
        witness = next((v for v in baseline if not holds(rule, v)), None)
        if witness is None:
            inherited.append(rule)
        else:
            additional.append({**rule, "abstract_excluded_assignment": witness})
    return {"already_implied": inherited, "additional_if_adopted": additional}


def inspect(files, target):
    src = {k: mask_comments(v) for k, v in files.items()}
    # The pinned files have simple top-level declarations and no qualified names in these bodies.
    pattern = r"\bDefinition\s+" + re.escape(target) + r"\b([^.]*)\:=([^.]+)\."
    matches = [(p, m) for p in ROOTS for m in re.finditer(pattern, src[p])]
    if len(matches) != 1:
        raise Unsupported("Need a unique supported definition")
    path, decl = matches[0]
    args, formula = map(compact, decl.groups())
    expr = parse(formula)
    terms = set(expr["left"] + expr["right"])
    # Verify the class is present in the section or the declaration itself.
    context = src[path][:decl.start()].rsplit("Section ", 1)[-1]
    rm = re.findall(r"Variable\s+(\w+)\s*:\s*JobReady Job PState\s*\.", context)
    rm += re.findall(r"\((\w+)\s*:\s*JobReady Job PState\)", args)
    if len(rm) != 1 or "job_ready" not in terms:
        raise Unsupported("No unique local readiness interface")
    if "prior_jobs_complete" in terms and "(arr_seq : arrival_sequence Job)" not in args:
        raise Unsupported("Unresolved arrival sequence")
    owner = re.search(r"\bClass JobReady\b[^{}]*(?:\{[^}]*\}[^{}]*)*?:=\s*\{([^{}]+)\}\.",
                      src[INTERFACE])
    if not owner:
        raise Unsupported("Missing interface")
    fields = [compact(x) for x in owner[1].split(";") if compact(x)]
    if not fields or not fields[0].startswith("job_ready : ") or len(fields) < 2:
        raise Unsupported("Unsupported class shape")
    base = []
    for field in fields[1:]:
        if not field.startswith("_ : forall "):
            raise Unsupported("Unchecked class field")
        base.extend(clauses(parse(field[4:])))
    links = {}
    for term in sorted(terms | {v for c in base for v in c["if"] + [c["then"]]}):
        argspec, p = BOOL[term]
        ref = r"\bjob_ready\s*:" if term == "job_ready" else r"\bDefinition\s+" + term + r"\b"
        hits = list(re.finditer(ref, src[p]))
        if len(hits) != 1:
            raise Unsupported("Missing or ambiguous atom")
        links[term] = {**site(p, src[p], hits[0].start()), "arguments": argspec.split()}
    return {"target": target, "source": site(path, src[path], decl.start()),
            "surface_arguments": args, "local_ready_model": rm[0], "terms": links,
            "formula": expr, "interface": {"type": "JobReady",
            "source": site(INTERFACE, src[INTERFACE], owner.start()), "rules": base},
            **delta(base, expr)}


def report(path, names):
    files = read_snapshot(path)
    entries = []
    for name in names:
        try:
            entries.append({"status": "candidate", **inspect(files, name)})
        except Unsupported as exc:
            entries.append({"target": name, "status": "unknown", "reason": str(exc)})
    return {"snapshot": "Prosa v0.7", "archive_sha256": SNAPSHOT,
            "evidence": "source only, pointwise Boolean abstraction",
            "rocq_checked": False, "registration": "disabled", "entries": entries}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("targets", nargs="+")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    try:
        result = report(args.archive, args.targets)
    except (OSError, Unsupported) as e:
        parser.error(str(e))
    encoded = json.dumps(result, indent=2, ensure_ascii=False) + "\n"
    if args.out:
        with args.out.open("x", encoding="utf-8", newline="\n") as out:
            out.write(encoded)
    else:
        print(encoded, end="")
    return 2 if any(entry["status"] == "unknown" for entry in result["entries"]) else 0


if __name__ == "__main__":
    raise SystemExit(main())
