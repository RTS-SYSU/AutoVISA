"""Data-only library. Extension code is never imported or evaluated as Python."""
from __future__ import annotations

from copy import deepcopy
import re

from .base import (ROOT, Invalid, Unknown, digest, ident, integer, need,
                   read, shape, validate_json)
from .contracts import graph
from . import service_profile

CORE = ROOT/"library"/"core.json"
SLOTS = {"machine", "pause", "resources", "readiness", "order", "work",
         "policy", "tie", "preemption", "dispatch"}
# All quantities here are nonnegative integers in canonical ticks, except index.
FIELDS = {"policy": {"release", "deadline", "D", "T", "C"},
          "arrival": {"gap", "T"}, "assumption": {"cost", "C", "D", "T", "release"}}
ARITHMETIC = {"min": min, "max": max, "plus": lambda a,b: a+b,
              "monus": lambda a,b: max(0, a-b)}
PREDICATES = {"le": lambda a,b: a<=b, "lt": lambda a,b: a<b,
              "eq": lambda a,b: a==b, "multiple": lambda a,b: b>0 and a%b==0}


def expression(node, fields, depth=0):
    """Type inference plus evaluation. The same interpreter runs examples and model rules."""
    need(depth < 10, "expression_depth")
    if type(node) is int:
        return "ticks", integer(node, "constant")
    if isinstance(node, str):
        need(node in fields, "unknown_field", node)
        return "ticks", fields[node]
    need(isinstance(node, list) and len(node) == 3 and isinstance(node[0], str),
         "invalid_expression")
    op, x, y = node
    sx, a = expression(x, fields, depth+1)
    sy, b = expression(y, fields, depth+1)
    if op in {"and", "or"}:
        need(sx == sy == "prop", "expression_sort")
        return "prop", (a and b) if op == "and" else (a or b)
    need(sx == sy == "ticks", "expression_sort")
    if op in ARITHMETIC:
        return "ticks", ARITHMETIC[op](a, b)
    need(op in PREDICATES, "unknown_operator")
    return "prop", PREDICATES[op](a, b)


def evaluate(item, fields):
    if item.get("profile")==service_profile.VERSION:
        return service_profile.matches(item["expr"],fields["cost"],fields["events"])
    return expression(item["expr"], {k: fields[k] for k in FIELDS[item["slot"]]})[1]


def reference(key, path=""):
    need(isinstance(key, str) and re.fullmatch(
        r"[a-z][a-z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+@[1-9][0-9]{0,7}", key),
        "unversioned_reference", path)
    return key


def presentation(spec):
    # Only this optional field can be exposed in the researcher's menu. Do
    # not derive a title from the source, operator notes or private summary.
    if "public_name" in spec:
        title=spec["public_name"]
        need(isinstance(title,str) and title==title.strip() and
             re.fullmatch(r"[\w\-+ /·.,，。()（）]+",title) and 1<=len(title)<=60,
             "public_name")


def prepare(spec):
    """Generate a deterministic proposal, with a typed distinguishing test obligation."""
    validate_json(spec)
    shape(spec, ["key", "slot", "expr", "summary", "examples", "source"],["public_name"])
    presentation(spec)
    key, slot = reference(spec["key"]), spec["slot"]
    need(key.startswith("custom.") and isinstance(slot, str) and slot in FIELDS, "extension_kind")
    for k in ("source", "summary"):
        need(isinstance(spec[k], str) and 0 < len(spec[k].strip()) <= 1000, "missing_rationale", k)
    expected = "ticks" if slot == "policy" else "prop"
    examples = spec["examples"]
    need(isinstance(examples, list) and 2 <= len(examples) <= 128, "boundary_cases_required")
    outcomes = set()
    segmented=service_profile.profile(spec["expr"])
    if segmented:
        need(slot=="assumption","profile_slot")
        service_profile.validate(spec["expr"])
    for row in examples:
        shape(row, ["fields", "expect"])
        if segmented:
            result=service_profile.matches(spec["expr"],*service_profile.plan(row["fields"]))
            need(type(row["expect"]) is bool and row["expect"]==result,"example_disagrees")
            outcomes.add(result)
            continue
        shape(row["fields"], FIELDS[slot])
        for k, n in row["fields"].items():
            integer(n, k, 1 if k in {"T","D","C"} else 0)
        fields = row["fields"]
        if slot == "policy":
            need(fields["deadline"] == fields["release"]+fields["D"], "incoherent_example")
        if slot == "assumption":
            need(fields["cost"] <= fields["C"], "incoherent_example")
        if slot == "arrival":
            need(fields["gap"] >= fields["T"], "outside_sporadic_base")
        sort, result = expression(spec["expr"], fields)
        need(sort == expected, "extension_sort")
        need(type(row["expect"]) is type(result) and row["expect"] == result,
             "example_disagrees")
        outcomes.add(result)
    need(len(outcomes) >= 2, "non_distinguishing_examples")
    # Arrival extensions refine sporadic spacing. Assumptions only narrow explicit task domains.
    item = {"slot":slot, "role":"defines" if slot == "policy" else "constrains",
            "target":"rank" if slot == "policy" else "environment",
            "reads":sorted(FIELDS[slot]), "scope":"system" if slot == "policy" else "task",
            "summary":spec["summary"], "expr":deepcopy(spec["expr"]),
            "refs":[], "requires":[]}
    if segmented:
        item.update(profile=service_profile.VERSION,reads=["cost","suspension"],
                    bounds=service_profile.bounds(spec["expr"]))
    return {"key":key, "component":item, "spec":deepcopy(spec),
            "fingerprint":digest(spec), "status":"proposal"}


def attest(action, subject, actor, reason, expected):
    """A local review receipt. A trusted operator controls this API, not the model."""
    need(action in ("register", "confirm", "reject", "freeze"), "review_action")
    need(isinstance(actor, str) and 0 < len(actor.strip()) <= 100, "actor")
    need(isinstance(reason, str) and 0 < len(reason.strip()) <= 2000, "reason")
    need(digest(subject) == expected, "stale_review")
    return {"action":action, "subject":expected, "actor":actor, "reason":reason}


def verify_receipt(receipt, action, subject):
    shape(receipt, ["action","subject","actor","reason"])
    need(receipt == attest(action, subject, receipt["actor"], receipt["reason"],
                           receipt["subject"]), "wrong_review")
    return True


class Library:
    def __init__(self, bundles=()):
        self.core = read(CORE)
        self.items = deepcopy(self.core["components"])
        self.templates = deepcopy(self.core["templates"])
        self.receipts = {}
        self.specs = {}
        for bundle in bundles:
            self.install(bundle)

    def find(self, slot, words=""):
        if slot=="template":
            return [k for k in sorted(self.templates) if not words or words.lower() in k.lower()]
        return [k for k,c in sorted(self.items.items()) if c["slot"] == slot and
                (not words or words.lower() in (k+" "+c["summary"]).lower())]

    def draft(self, spec):
        if isinstance(spec,dict) and spec.get("slot")=="template":
            validate_json(spec)
            shape(spec,["key","slot","components","summary","source"],["public_name"])
            presentation(spec)
            key = reference(spec["key"])
            need(key.startswith("custom."),"extension_kind")
            for name in ("source","summary"):
                need(isinstance(spec[name],str) and 0<len(spec[name].strip())<=1000,
                     "missing_rationale",name)
            selected = self.select({"components":spec["components"]})
            need(set(selected)==SLOTS,"incomplete_template")
            return {"key":key,"spec":deepcopy(spec),"status":"proposal","bindings":selected,
                    "fingerprint":digest(spec),"graph":graph(self,selected),
                    "alternatives":self.find("template"),
                    "same_expression":[k for k in sorted(self.templates)
                                       if sorted(self.templates[k])==sorted(spec["components"])]}
        p = prepare(spec)
        item = p["component"]
        p["alternatives"] = self.find(item["slot"])
        p["same_expression"] = [k for k in p["alternatives"]
                                if self.items[k].get("expr") == item["expr"]]
        return p

    def install(self, bundle):
        shape(bundle, ["spec", "review"])
        p = self.draft(bundle["spec"])
        verify_receipt(bundle["review"], "register", p["spec"])
        key = p["key"]
        need(key not in self.items and key not in self.templates, "immutable_version", key)
        if p["spec"]["slot"]=="template":
            self.templates[key]=deepcopy(p["spec"]["components"])
        else:
            self.items[key] = p["component"]
        self.specs[key]=p["spec"]
        self.receipts[key] = deepcopy(bundle["review"])

    def get(self, key, slot=None):
        reference(key)
        if key not in self.items:
            raise Unknown("missing_version", key)
        item = self.items[key]
        need(not slot or item["slot"] == slot, "wrong_slot", key)
        return item

    def select(self, model):
        """Only explicit replacements change a template. Two owners must be resolved."""
        shape(model, [], ["template","replace","components","priority"], "/model")
        need(("template" in model) != ("components" in model), "selection_mode", "/model")
        tpl = model.get("template")
        if "template" in model:
            reference(tpl)
            if tpl not in self.templates:
                raise Unknown("missing_template", tpl)
            keys = self.templates[tpl]
        else:
            keys = model["components"]
        need(isinstance(keys, list) and all(isinstance(k,str) for k in keys), "component_list")
        bindings = {}
        for key in sorted(keys):
            item = self.get(key)
            slot = item["slot"]
            need(slot in SLOTS, "wrong_scope", key)
            need(slot not in bindings, "duplicate_slot", slot)
            bindings[slot] = key
        replacements = model.get("replace", {})
        need(isinstance(replacements, dict), "replacement_map")
        for slot,key in sorted(replacements.items()):
            need(slot in bindings, "unbound_replacement", slot)
            self.get(key, slot)
            bindings[slot] = key
        graph(self,bindings,allow_partial=set(bindings)!=SLOTS)
        return dict(sorted(bindings.items()))

    def lock(self, used, template=None):
        selected = sorted(set(used))
        return {"semantics":self.core["semantics"], "prosa":self.core["prosa"],
                "templates":{template:digest(self.templates[template])} if template else {},
                "components":{key:digest(self.get(key)) for key in selected},
                "registrations":{k:digest(self.receipts[k]) for k in selected+([template] if template else [])
                                 if k in self.receipts}}

    def check(self, lock):
        shape(lock, ["semantics","prosa","templates","components","registrations"])
        need(isinstance(lock["templates"],dict) and len(lock["templates"])<=1
             and set(lock["templates"]) <= self.templates.keys()
             and isinstance(lock["components"],dict), "invalid_lock")
        need(self.lock(lock["components"],next(iter(lock["templates"]),None)) == lock, "stale_lock")
