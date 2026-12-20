"""Local versioned Input registry. Concrete execution rights are fixed in code."""
from __future__ import annotations
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from .agent import CONFIG
from .base import ROOT, Invalid, digest, encode, integer, need, parse, read, shape, validate_json
from .library import Library, attest, reference

# All stores are selected by the trusted launcher. No path is accepted from a browser.
DEFAULT="input-researcher"
SKILLS={"inspect":"prosa-inspect","mapping":"prosa-check-mapping"}
KINDS=("library","skill","agent")
MODES=("draft","active","inactive","deleted")
LIMIT=128


def connect(path,create=False):
    path=Path(path).resolve()
    if create:
        path.parent.mkdir(parents=True,exist_ok=True)
        db=sqlite3.connect(path,timeout=2,isolation_level=None)
    else:
        need(path.is_file(),"registry_unavailable")
        db=sqlite3.connect(path.as_uri()+"?mode=ro",timeout=2,isolation_level=None,uri=True)
    db.row_factory=sqlite3.Row
    db.execute("PRAGMA trusted_schema=OFF")
    if create:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS registry(
          position INTEGER PRIMARY KEY, kind TEXT NOT NULL, name TEXT UNIQUE NOT NULL,
          spec TEXT NOT NULL, fingerprint TEXT NOT NULL, state TEXT NOT NULL, activation TEXT
        ) STRICT;
        CREATE TABLE IF NOT EXISTS history(
          revision INTEGER PRIMARY KEY, changed TEXT NOT NULL, actor TEXT NOT NULL, operation TEXT NOT NULL,
          name TEXT NOT NULL, fingerprint TEXT NOT NULL, reason TEXT NOT NULL
        ) STRICT;
        CREATE INDEX IF NOT EXISTS history_name ON history(name,revision);
        CREATE TABLE IF NOT EXISTS av_catalog_changes(
          revision INTEGER PRIMARY KEY,changed TEXT NOT NULL,actor TEXT NOT NULL,reason TEXT NOT NULL,
          kind TEXT NOT NULL,name TEXT NOT NULL,operation TEXT NOT NULL,active TEXT NOT NULL
        ) STRICT;
        """)
    return db


def text(v,n,code):
    need(type(v) is str and 0<len(v.strip())<=n and "\0" not in v,code)
    return v


def validate(kind,spec,lib,skills):
    validate_json(spec)
    need(kind in KINDS,"registry_kind")
    need(isinstance(spec,dict) and len(encode(spec).encode())<=65536,"registry_size")
    key=reference(spec.get("key"))
    need(key.startswith("custom."),"custom_name")
    if kind=="library":
        lib.draft(spec)
    elif kind=="skill":
        shape(spec,["key","context","summary","guidance"])
        need(spec["context"] in ("mapping","inspect"),"skill_context")
        text(spec["summary"],240,"summary")
        text(spec["guidance"],6000,"guidance")
    else:
        shape(spec,["key","summary","instructions","skills","max_attempts"])
        text(spec["summary"],240,"summary")
        text(spec["instructions"],3000,"instructions")
        integer(spec["max_attempts"],"/max_attempts",1,read(CONFIG)["max_attempts"])
        shape(spec["skills"],SKILLS)
        for role,base in SKILLS.items():
            k=spec["skills"][role]
            need(isinstance(k,str) and (k==base or k in skills and skills[k]["context"]==role),
                 "missing_skill",role)
    return key


def all_rows(db):
    results=[]
    for row in db.execute("SELECT kind,name,spec,fingerprint,state,activation FROM registry ORDER BY position"):
        spec=parse(row["spec"])
        need(row["state"] in MODES and row["kind"] in KINDS and spec.get("key")==row["name"]
             and digest(spec)==row["fingerprint"],"registry_drift")
        results.append({"kind":row["kind"],"key":row["name"],"spec":spec,"id":row["fingerprint"],
                        "state":row["state"],"activation":parse(row["activation"]) if row["activation"] else None})
    return results


def compose(rows):
    """Reconstruct all active dependencies. Reject dangling or modified definitions."""
    lib=Library()
    skills={}
    profile=None
    for r in rows:
        if r["state"]!="active":
            continue
        spec,kind=r["spec"],r["kind"]
        validate(kind,spec,lib,skills)
        receipt=r["activation"]
        shape(receipt,["action","subject","actor","reason"])
        need(receipt==attest("register",spec,receipt["actor"],receipt["reason"],receipt["subject"]),
             "activation_invalid")
        if kind=="library":
            lib.install({"spec":spec,"review":receipt})
        elif kind=="skill":
            skills[r["key"]]=spec
        else:
            need(profile is None,"multiple_agents")
            selected={role:skills[k] for role,k in spec["skills"].items() if k!=SKILLS[role]}
            profile={"agent":spec,"skills":selected}
    return lib,profile,skills


def attach_publication(profile,envelope):
    """The published text is data only. Authority and the validation contracts stay in code."""
    from .base import sha
    shape(envelope,["payload","signature"])
    raw=envelope["payload"]
    need(isinstance(raw,str) and sha(raw.encode("utf8"))==envelope["signature"],"invalid_release")
    plan=parse(raw)
    shape(plan,["format","revision","attempts","contexts"])
    need(plan["format"] in ("av.guidance/1","av.guidance/2"),"invalid_release")
    integer(plan["revision"],"/revision",0)
    integer(plan["attempts"],"/attempts",1,read(CONFIG)["max_attempts"])
    shape(plan["contexts"],["inspect","mapping","author","distinguish"])
    for row in plan["contexts"].values():
        keys=["skill","version","body","instructions"]
        if plan["format"]=="av.guidance/2":
            shape(row,keys+["skills","agent","attempts"])
            integer(row["attempts"],"/attempts",1,plan["attempts"])
            ids=row["skills"]
            need(isinstance(ids,list) and all(isinstance(k,str) and 0<len(k)<=120 for k in ids)
                 and len(set(ids))==len(ids),"invalid_release")
            if row["agent"] is not None:
                text(row["agent"],120,"invalid_release")
            if ids:
                integer(row["version"],"/version",1)
                text(row["skill"],96,"invalid_release")
                need(ids[0]==row["skill"]+"@"+str(row["version"]),"invalid_release")
                text(row["body"],900000,"invalid_release")
            else:
                need(row["skill"] is None and row["version"] is None and row["body"]=="","invalid_release")
        else:
            shape(row,keys)
            integer(row["version"],"/version",1)
            text(row["skill"],96,"invalid_release")
            text(row["body"],90000,"invalid_release")
        need(isinstance(row["instructions"],str) and len(row["instructions"])<=900000,"invalid_release")
    return {**(profile or {}),"publication":plan}


def publication_number(db):
    """Both writers allocate numbers inside BEGIN IMMEDIATE. Drafts and accounts are separate."""
    tables={r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    return max([0]+[db.execute("SELECT coalesce(max(revision),0) FROM "+table).fetchone()[0]
                    for table in ("ai_publications","av_catalog_changes") if table in tables])


def runtime(path,*,with_release=False):
    db=connect(path)
    try:
        db.execute("BEGIN")
        regular=db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='registry'").fetchone()
        table=db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ai_publications'").fetchone()
        need(regular or table,"registry_unavailable")
        lib,profile,_=compose(all_rows(db) if regular else [])
        if table:
            release=db.execute("SELECT revision,guidance,signature FROM ai_publications ORDER BY revision DESC LIMIT 1").fetchone()
            if release:
                profile=attach_publication(profile,{"payload":release["guidance"],"signature":release["signature"]})
                need(profile["publication"]["revision"]==release["revision"],"invalid_release")
        revision=publication_number(db)
        if profile and "publication" in profile:
            profile["publication"]["revision"]=revision
        return (lib,profile,revision) if with_release else (lib,profile)
    finally:
        db.close()


def core_info():
    lib=Library()
    items=[{"key":k,"kind":"library","slot":v["slot"],"summary":v["summary"],"spec":v,
            "state":"builtin","id":digest(v)} for k,v in sorted(lib.items.items())]
    descriptions={
        "global.edf@1":"全局 EDF，按绝对截止期排序。适用于无挂起、无锁的普通作业。",
        "global.fp@1":"全局固定优先级，按任务次序排序。适用于无挂起、无锁的普通作业。",
        "graph.edf@1":"按绝对截止期排序。判断就绪时考虑前驱、挂起和锁。"}
    for key,ids in sorted(lib.templates.items()):
        items.append({"key":key,"slot":"template","kind":"library","state":"builtin",
                      "spec":lib.select({"template":key}),"summary":descriptions.get(key,key),"id":digest(ids)})
    for role,key in SKILLS.items():
        body=(ROOT.parent/"skills"/key/"SKILL.md").read_text(encoding="utf8")
        items.append({"key":key,"kind":"skill","state":"builtin","slot":role,
                      "summary":"定义解读" if role=="inspect" else "原文与映射核对",
                      "spec":{"context":role,"guidance":body},"id":digest(body)})
    config=read(CONFIG)
    data={"configuration":config,"instructions":(ROOT/"agents/system.md").read_text(encoding="utf8")}
    items.append({"key":config["id"],"kind":"agent","state":"builtin","slot":"agent",
                  "spec":data,"id":digest(data),"summary":"单个 Agent，分离解读和映射上下文"})
    return items


def version(db):
    return db.execute("SELECT COALESCE(MAX(revision),0) FROM history").fetchone()[0]


def inventory(db):
    rows=all_rows(db)
    lib,profile,_=compose(rows)
    for row in rows:
        s=row["spec"]
        row.update(slot=s.get("slot",s.get("context",row["kind"])),summary=s["summary"])
        row["recent"]=[dict(event) for event in db.execute(
            "SELECT changed,actor,operation,reason FROM history WHERE name=? ORDER BY revision DESC LIMIT 3",
            (row["key"],))]
    events=[dict(r) for r in db.execute("SELECT * FROM history ORDER BY revision DESC LIMIT 100")]
    current=profile["agent"]["key"] if profile else DEFAULT
    return {"revision":version(db),"publication":publication_number(db),"builtins":core_info(),"rows":rows,"events":events,
            "profile":current,"signature":digest([lib.core,lib.specs]),"limit":LIMIT}

def detach_extra(db,rows,key,confirmed,lib,skills,actor,reason):
    """Fork the active legacy profile, keeping its other supplemental context."""
    active=[r for r in rows if r["kind"]=="agent" and r["state"]=="active"
            and key in r["spec"]["skills"].values()]
    if not active:
        return
    need(confirmed==[r["key"] for r in active],"required_by_active_record")
    need(len(rows)<LIMIT,"registry_capacity")
    for old in active:
        prefix=old["key"].rsplit("@",1)[0]+"@"
        version=max(int(r["key"].rsplit("@",1)[1]) for r in rows if r["key"].startswith(prefix))+1
        spec={**old["spec"],"key":prefix+str(version),
              "skills":{role:SKILLS[role] if k==key else k for role,k in old["spec"]["skills"].items()}}
        name=validate("agent",spec,lib,skills)
        fp=digest(spec)
        proof=attest("register",spec,actor,reason,fp)
        db.execute("UPDATE registry SET state='inactive' WHERE name=?",(old["key"],))
        db.execute("INSERT INTO registry(kind,name,spec,fingerprint,state,activation) VALUES('agent',?,?,?,'active',?)",
                   (name,encode(spec),fp,encode(proof)))
        for action,item,checksum in (("disable",old["key"],old["id"]),("enable",name,fp)):
            db.execute("INSERT INTO history(changed,actor,operation,name,fingerprint,reason) VALUES(?,?,?,?,?,?)",
                       (datetime.now(timezone.utc).isoformat(timespec="seconds"),actor,action,item,checksum,reason))


def apply(db,op,body):
    rows=all_rows(db)
    lib,_,skills=compose(rows)
    expected=["actor","revision","reason"]
    shape(body,expected+(["kind","spec"] if op=="create" else ["key","id"]),["publication","detach"])
    if "publication" in body:
        need(integer(body["publication"],"/publication")==publication_number(db),"stale_registry")
    need(integer(body["revision"],"revision")==version(db),"stale_registry")
    actor=text(body["actor"],80,"actor")
    reason=text(body["reason"],600,"reason")
    if op=="create":
        need(len(rows)<LIMIT,"registry_capacity")
        spec=body["spec"]
        kind=body["kind"]
        key=validate(kind,spec,lib,skills)
        need(not any(r["key"]==key for r in rows),"immutable_version")
        fp=digest(spec)
        db.execute("INSERT INTO registry(kind,name,spec,fingerprint,state) VALUES(?,?,?,?,'draft')",
                   (kind,key,encode(spec),fp))
    else:
        key=reference(body["key"])
        selected=next((r for r in rows if r["key"]==key),None)
        need(selected and selected["id"]==body["id"],"stale_record")
        fp=selected["id"]
        if op in ("disable","delete") and selected["kind"]=="skill":
            detach_extra(db,rows,key,body.get("detach"),lib,skills,actor,reason)
        if op in ("delete","restore"):
            need(selected["kind"] in ("skill","agent"),"registry_kind")
            need((selected["state"]=="deleted")==(op=="restore"),"stale_record")
            # Restore into the disabled list. Never silently re-activate an old profile.
            db.execute("UPDATE registry SET state=? WHERE name=?",("inactive" if op=="restore" else "deleted",key))
        elif op=="enable":
            need(selected["state"]!="deleted","restore_first")
            need(selected["state"]!="active","already_active")
            if selected["kind"]=="agent":
                # The swap is atomic. A failed activation restores the original profile.
                for old in rows:
                    if old["kind"]=="agent" and old["state"]=="active":
                        db.execute("INSERT INTO history(changed,actor,operation,name,fingerprint,reason) "
                                   "VALUES(?,?,?,?,?,?)",
                                   (datetime.now(timezone.utc).isoformat(timespec="seconds"),actor,
                                    "disable",old["key"],old["id"],"切换到 "+key+"。"+reason))
                db.execute("UPDATE registry SET state='inactive' WHERE kind='agent' AND state='active'")
            activation=attest("register",selected["spec"],actor,reason,fp)
            db.execute("UPDATE registry SET state='active',activation=? WHERE name=?",(encode(activation),key))
        else:
            need(op=="disable" and selected["state"]=="active","not_active")
            db.execute("UPDATE registry SET state='inactive' WHERE name=?",(key,))
        try:
            compose(all_rows(db))
        except Invalid as exc:
            raise Invalid("required_by_active_record" if op in ("disable","delete") else "missing_dependency") from exc
        # Keep a compact, immutable reference to the active versions. Their definitions
        # already live in the append-only registry. One profile swap is one publication.
        active=sorted(r["key"] for r in all_rows(db) if r["state"]=="active")
        db.execute("INSERT INTO av_catalog_changes VALUES(?,?,?,?,?,?,?,?)",
                   (publication_number(db)+1,datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
                    actor,reason,selected["kind"],key,op,encode(active)))
    db.execute("INSERT INTO history(changed,actor,operation,name,fingerprint,reason) VALUES(?,?,?,?,?,?)",
              (datetime.now(timezone.utc).isoformat(timespec="seconds"),actor,op,key,fp,reason))


def dispatch(path,op,body):
    need(op in ("inventory","enable","disable","create","delete","restore"),"unknown_operation")
    validate_json(body)
    if op=="inventory":
        shape(body,[])
    db=connect(path,True)
    try:
        db.execute("BEGIN" if op=="inventory" else "BEGIN IMMEDIATE")
        if op!="inventory":
            apply(db,op,body)
        response=inventory(db)
        need(len(encode(response).encode())<=2200000,"registry_capacity")
        db.execute("COMMIT")
        return response
    finally:
        db.close()
