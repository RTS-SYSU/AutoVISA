"""Run in a selected opam switch. Fail closed on any missing tool or stale artifact."""
import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0,str(ROOT))
from avinput.base import digest, encode, need, read, sha
from avinput.prosa import prepare
from avinput.readiness import SNAPSHOT

VERSIONS = {"ocaml":"4.14.4","rocq-core":"9.2.0","rocq-stdlib":"9.2.0",
            "rocq-prosa":"0.7","rocq-metarocq-template":"1.5.1+9.2",
            "rocq-mathcomp-algebra":"2.6.0","rocq-mathcomp-zify":"1.7.0+2.4+9.0"}


def run(args,cwd,fail=False):
    r = subprocess.run(args,cwd=cwd,capture_output=True,encoding="utf-8",timeout=300)
    if fail:
        need(r.returncode!=0 and "Error:" in r.stderr and
             ("expected" in r.stderr or "has type" in r.stderr),"mutation_not_rejected")
    elif r.returncode:
        raise RuntimeError((r.stdout+r.stderr)[-1800:])
    return r.stdout


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("archive",type=Path)
    parser.add_argument("--emit",type=Path,help="Write an independent evidence set to a new folder")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as d:
        temp = Path(d)
        packages = run(["opam","list","--installed","--short","--columns=name,version",
                        "--separator=|","--color=never"],temp)
        installed = dict([v.strip() for v in row.split("|")] for row in packages.splitlines()
                         if row.count("|")==1)
        for pkg,version in VERSIONS.items():
            need(installed.get(pkg)==version,"switch_version",pkg)
        where = Path(run(["rocq","c","-where"],temp).strip())/"user-contrib"/"prosa"
        shutil.copyfile(HERE/"Inspect.v",temp/"Inspect.v")
        out = run(["rocq","c","Inspect.v"],temp)
        src,idx,v = prepare(args.archive,out)
        # The release tarball and installed Prosa sources must agree on the indexed modules.
        modules = set()
        for node in idx["nodes"].values():
            if "source" in node:
                ref = node["source"]
                file = where/ref["file"]
                need(file.is_file() and sha(file.read_bytes())==ref["hash"],
                     "installed_source_mismatch",ref["file"])
                modules.add(ref["file"])
        need(v==(HERE/"CheckMapping.v").read_text(encoding="utf-8"),"regenerate_certificate")
        (temp/"CheckMapping.v").write_text(v,encoding="utf-8")
        ok = run(["rocq","c","CheckMapping.v"],temp)
        need(ok.count("Closed under the global context")==8,"certificate_context")
        mutations = [("job_ready sched j t -> prior_jobs_complete",
                      "job_ready sched j t = prior_jobs_complete"),
                     ("task_arrivals_between arr_seq tsk 0 t :=",
                      "task_arrivals_between arr_seq tsk 0 (S t) :=")]
        for a,b in mutations:
            need(v.count(a)==1,"mutation_site")
            (temp/"Mutant.v").write_text(v.replace(a,b),encoding="utf-8")
            run(["rocq","c","Mutant.v"],temp,fail=True)
        scripts = ["formal/Inspect.v","formal/CheckMapping.v.in","formal/CheckMapping.v",
                   "formal/rebuild.py","avinput/quotation.py","avinput/prosa.py",
                   "avinput/readiness.py"]
        record = {"archive":SNAPSHOT,"index":digest(idx),"modules":len(src["modules"]),
                  "source_candidates":len(src["names"]),"source_graph":digest(src),
                  "source_modules_checked":sorted(modules),"versions":VERSIONS,
                  "positive":8,"negative":len(mutations),
                  "negative_cases":["one-way to boolean equality","exclusive to inclusive endpoint"],
                  "roots":len(idx["root_closures"]),"declarations":len(idx["nodes"]),
                  "code":{p:sha((ROOT/p).read_bytes().replace(b"\r\n",b"\n")) for p in scripts}}
    lock = {"format":"av.prosa-lock/1",
            **{k:record[k] for k in ("archive","index","code","versions","source_graph")}}
    artifacts = {"index.json":idx,"verification.json":record,"prosa-lock.json":lock}
    if args.emit:
        args.emit.mkdir(parents=True,exist_ok=False)
        for file,data in artifacts.items():
            (args.emit/file).write_text(encode(data,True)+"\n",encoding="utf-8")
        (args.emit/"sources.json").write_text(encode(src)+"\n",encoding="utf-8")
    else:
        for file,data in artifacts.items():
            target=ROOT/"library"/file if file=="prosa-lock.json" else HERE/file
            if file=="verification.json" and not target.exists():
                continue
            need(read(target)==data,"formal_replay_changed",file)
        need(digest(read(HERE/"sources.json"))==lock["source_graph"],"source_replay_changed")
    print(encode({k:record[k] for k in ("positive","negative","modules","source_candidates",
                                        "roots","declarations","index")}))


if __name__=="__main__":
    main()
