"""Read-only tool for a source/target constraint slice."""
import argparse
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[3]/"input"))
from avinput.base import Invalid, encode, read, shape
from avinput.comparison import compare_rules

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("request",type=Path)
try:
    d = shape(read(p.parse_args().request),["source","target","tasks"],["background"])
    out = compare_rules(**d)
except (Invalid,OSError) as e:
    out = {"status":"unknown","reason":e.code if isinstance(e,Invalid) else "read_error"}
print(encode(out,True))
raise SystemExit(2 if out["status"] in {"unknown","inconsistent"} else 0)
