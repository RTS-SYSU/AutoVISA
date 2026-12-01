"""Pin the Prosa source declarations used by the readable Analysis IR importer."""
import hashlib
import json
import re
import sys
from pathlib import Path

# @var root Installed Prosa tree in the selected opam switch.
root = Path(sys.argv[1]).resolve()
prefix = root.parents[3]
if not (prefix / ".opam-switch/packages/rocq-prosa.0.6").is_dir():
    raise SystemExit("Expected the project's installed rocq-prosa.0.6 switch.")
# @var modules Exported declarations paired with human-readable search aliases.
modules = {
    "model/task/concept": {
        "JobTask": ["job to task", "jobs of a task", "sequence of jobs", "jobs released", "jobs it generates"],
        "TaskDeadline": ["relative deadline", "constrained deadline"],
        "TaskCost": ["worst-case execution", "execution requirement", "execution demand"],
        "TaskSet": ["finite set of tasks", "task set", "workload"],
        "valid_job_cost": ["execution cost bound", "requires at most", "execution requirement"]},
    "model/task/arrival/sporadic": {
        "SporadicModel": ["sporadic", "separation", "inter-arrival"],
        "respects_sporadic_task_model": ["sporadic", "at least", "release separation"]},
    "model/priority/edf": {"EDF": ["edf", "earliest deadline", "absolute deadlines"]},
    "model/task/absolute_deadline": {"job_deadline_from_task_deadline": ["absolute deadline", "after release", "after arrival"]},
    "analysis/definitions/demand_bound_function": {
        "task_demand_bound_function": ["dbf", "demand bound", "demand-bound"],
        "total_demand_bound_function": ["total demand", "sum of demand", "task-set demand"]},
    "analysis/facts/model/dbf": {
        "total_demand_within_le_total_dbf": ["demand bound", "total demand", "dbf"]},
}
entries = []
for module, aliases in modules.items():
    file = root / (module + ".v")
    text = file.read_text()
    clean = re.sub(r"\(\*[\s\S]*?\*\)", lambda m: "\n" * m[0].count("\n"), text)
    for name, terms in aliases.items():
        declaration = re.search(r"\b(Definition|Class|Instance|Lemma)\s+" + name + r"\b[\s\S]*?\.(?=\s|$)", clean)
        if not declaration:
            raise ValueError((module, name))
        entries.append(dict(name=name, qualified="prosa."+module.replace("/",".")+"."+name,
          module=module, kind=declaration[1], aliases=terms, declaration=declaration[0].strip(),
          line=1+clean.count("\n",0,declaration.start()), sha256=hashlib.sha256(file.read_bytes()).hexdigest()))
destination = Path(__file__).resolve().parents[1] / "configs/prosa-ir-catalog.json"
destination.write_text(json.dumps(dict(version="0.6", entries=entries),indent=2)+"\n")
