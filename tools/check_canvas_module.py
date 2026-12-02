"""Compile one generated module and replay it with the project's pinned Rocq kernel."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

cfg = json.loads((Path(__file__).resolve().parents[1] / "configs/toolchain.json").read_text())
prefix = [] if os.environ.get("AUTOVISA_ISOLATED_CHECKER") else ["opam", "exec", "--root=" + cfg["opam_root"], "--switch=" + cfg["switch"], "--"]
env = {k: v for k, v in os.environ.items() if k not in ("COQPATH", "ROCQPATH", "COQFLAGS", "ROCQFLAGS")}
env["LC_ALL"] = "C"
source = json.load(sys.stdin)["source"]
with tempfile.TemporaryDirectory(prefix="autovisa-canvas-") as wd:
    Path(wd, "CanvasProof.v").write_text(source, encoding="utf8")
    def run(args):
        return subprocess.run(prefix + args, cwd=wd, env=env, stdout=subprocess.PIPE,
                              stderr=subprocess.STDOUT, text=True, timeout=120)
    version = run(["rocq", "--version"])
    if version.returncode or "version " + cfg["expected_packages"]["rocq-core"] not in version.stdout:
        raise RuntimeError("Configured Rocq version unavailable")
    compilation = run(["rocq", "compile", "-q", "CanvasProof.v"])
    kernel = run(["rocqchk", "-silent", "CanvasProof"]) if compilation.returncode == 0 else None
    print(json.dumps(dict(ok=kernel is not None and kernel.returncode == 0,
                          version=version.stdout.strip(), compiler=compilation.stdout.strip()[-4000:],
                          kernel=None if kernel is None else kernel.returncode,
                          digest=hashlib.sha256(source.encode()).hexdigest())))
