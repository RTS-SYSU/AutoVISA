"""Read-only tool. Supply a pinned, qualified name and a question."""
import argparse
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[3]/"input"))
from avinput.base import Invalid, encode
from avinput.prosa import expand

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("symbol")
p.add_argument("question",nargs="?",default="readiness")
p.add_argument("budget",nargs="?",type=int,default=32)
a = p.parse_args()
try:
    out = expand(a.symbol,a.question,a.budget)
except Invalid as e:
    out = {"status":"unknown","reason":e.diagnostic()}
print(encode(out,True))
raise SystemExit(2 if out["status"]=="unknown" else 0)
