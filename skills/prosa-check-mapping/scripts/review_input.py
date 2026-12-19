"""Read-only field and binding checks. No authorization, generation or registration."""
import argparse
from pathlib import Path
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[3]/"input"))
from avinput.base import Invalid, Unknown, encode, read
from avinput.applicability import agenda
from avinput.compiler import compile_input
from avinput.library import Library
from avinput.textcheck import check_text

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("document",type=Path)
p.add_argument("--source",type=Path)
p.add_argument("--bundle",action="append",type=Path,default=[])
a=p.parse_args()
try:
    lib=Library([read(x) for x in a.bundle])
    doc=read(a.document)
    m=compile_input(doc,lib)
    result={"applicability":agenda(m,{},lib),"unresolved":m["issues"],"permission":"read_only"}
    if a.source:
        result["text_comparison"]=check_text(read(a.source),doc,lib)
    print(encode(result,True))
except (Invalid,OSError) as e:
    print(encode({"status":"unknown" if isinstance(e,(Unknown,OSError)) else "invalid",
                  "reason":e.diagnostic() if isinstance(e,Invalid) else "read_error"}))
    raise SystemExit(2)
