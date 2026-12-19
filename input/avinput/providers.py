"""Explicit, stateless transports. Secrets are never included in an artifact or diagnostic."""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request

from .base import Invalid, Unknown, need, parse

ADDRESSES = {"gpt":"https://api.openai.com/v1/responses",
             "deepseek":"https://api.deepseek.com/chat/completions"}


def payload(provider, model, prompt):
    need(isinstance(model,str) and bool(model.strip()),"model_required")
    if provider=="gpt":
        return {"model":model,"store":False,"input":prompt,
                "text":{"format":{"type":"json_object"}},"max_output_tokens":4096}
    if provider=="deepseek":
        return {"model":model,"messages":[{"role":"user","content":prompt}],
                "response_format":{"type":"json_object"},"max_tokens":4096,"stream":False}
    raise Unknown("unsupported_provider")


def unpack(provider,body):
    try:
        if provider=="gpt":
            need(body["status"]=="completed","incomplete_response")
            text = [c["text"] for o in body["output"] if o["type"]=="message"
                    for c in o["content"] if c["type"]=="output_text"]
            need(len(text)==1,"missing_output")
            s = text[0]
        elif provider=="deepseek":
            choice = body["choices"][0]
            need(choice["finish_reason"]=="stop","incomplete_response")
            s = choice["message"]["content"]
        else:
            raise Unknown("unsupported_provider")
    except (IndexError,KeyError,TypeError) as e:
        raise Unknown("malformed_provider_envelope") from e
    need(isinstance(s,str) and s.strip(),"empty_response")
    return s


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kw):
        return None


def api(provider,model,prompt,timeout):
    key = os.environ.get("OPENAI_API_KEY" if provider=="gpt" else "DEEPSEEK_API_KEY")
    if not key:
        raise Unknown("credential_unavailable")
    p = payload(provider,model,prompt)
    req = urllib.request.Request(ADDRESSES[provider],data=json.dumps(p).encode(),
            headers={"Authorization":"Bearer "+key,"Content-Type":"application/json"})
    try:
        with urllib.request.build_opener(NoRedirect()).open(req,timeout=timeout) as r:
            body = json.loads(r.read(2_000_000))
    except urllib.error.HTTPError as e:
        raise Unknown("provider_http_"+str(e.code)) from None
    except (OSError,ValueError):
        raise Unknown("provider_io") from None
    return unpack(provider,body)


def codex_bin():
    binary = os.environ.get("AV_CODEX") or shutil.which("codex.exe" if os.name=="nt" else "codex")
    if not binary and os.name=="nt" and os.environ.get("APPDATA"):
        root = Path(os.environ["APPDATA"])/"npm/node_modules/@openai/codex/node_modules/@openai"
        binary = next(root.glob("codex-win32-*/vendor/*/bin/codex.exe"),None)
    if not binary:
        raise Unknown("codex_unavailable")
    return str(Path(binary).resolve())


def cli_request(provider,model,directory,config=None):
    """No shell interpolation. Agent tools are not part of either output contract."""
    env = {k:v for k,v in os.environ.items() if k.upper() in {
        "PATH","PATHEXT","APPDATA","LOCALAPPDATA","USERPROFILE","HOME","TEMP","TMP","TMPDIR",
        "SYSTEMROOT","WINDIR","COMSPEC","HOMEDRIVE","HOMEPATH","PROGRAMFILES","LANG","LC_ALL",
        "HTTP_PROXY","HTTPS_PROXY","NO_PROXY","ALL_PROXY","SSL_CERT_FILE","SSL_CERT_DIR"}}
    if provider=="codex":
        if os.environ.get("CODEX_HOME"):
            env["CODEX_HOME"] = os.environ["CODEX_HOME"]
        cmd = [codex_bin(),"exec","--ephemeral","--skip-git-repo-check",
               "--ignore-user-config","--sandbox","read-only","--json"]
        if model:
            cmd += ["--model",model]
        return cmd+["-"],env
    if provider!="opencode":
        raise Unknown("unsupported_cli")
    path = os.environ.get("AV_OPENCODE") or shutil.which("opencode")
    if not path:
        raise Unknown("opencode_unavailable")
    need(model and "/" in model,"opencode_model")
    for k in ("CONFIG","STATE","CACHE","DATA"):
        env["XDG_"+k+"_HOME"] = str(Path(directory)/("xdg-"+k.lower()))
    for k in ("AUTOUPDATE","MODELS_FETCH","DEFAULT_PLUGINS","CLAUDE_CODE","EXTERNAL_SKILLS",
              "SHARE","TELEMETRY","PROJECT_CONFIG"):
        env["OPENCODE_DISABLE_"+k]="1"
    opts = {"permission":{"*":"deny"},"share":"disabled","autoupdate":False,
            "agent":{"avinput":{"mode":"primary","description":"Input-only synthetic reader",
                                "permission":{"*":"deny"}}}}
    # Only an operator-supplied transport configuration may set a provider (used by mock tests).
    if config:
        opts["provider"]=config
    elif model.startswith(("openai/","deepseek/")):
        k = "OPENAI_API_KEY" if model.startswith("openai/") else "DEEPSEEK_API_KEY"
        if k not in os.environ:
            raise Unknown("credential_unavailable")
        env[k] = os.environ[k]
    env["OPENCODE_CONFIG_CONTENT"]=json.dumps(opts)
    return [str(Path(path).resolve()),"run","--pure","--format","json","--agent","avinput",
            "--model",model],env


def cli_output(provider,stream,telemetry=None):
    need(provider in ("opencode","codex"),"unsupported_cli")
    texts = []
    recovered = 0
    complete = False
    try:
        for line in stream.splitlines():
            if not line.strip():
                continue
            event = json.loads(line)
            t = event["type"]
            need(isinstance(t,str),"cli_protocol")
            need(not complete,"event_after_completion")
            if provider=="codex" and t=="error":
                recovered += 1
                continue
            if t in ("error","turn.failed","session.error"):
                raise Unknown("cli_response_failure")
            if provider=="codex" and t=="turn.completed":
                complete = True
                if telemetry is not None:
                    telemetry["transport_errors"] = recovered
                    telemetry["usage"] = {k:v for k,v in event.get("usage",{}).items()
                                          if k.endswith("_tokens") and type(v) is int}
            if provider=="codex" and t.startswith("item."):
                item = event["item"]
                if item["type"] not in {"agent_message","reasoning","error"}:
                    raise Unknown("unauthorized_tool_event")
                if t=="item.completed" and item["type"]=="agent_message":
                    texts.append(item["text"])
            elif provider=="opencode":
                if t in ("tool_use","tool_call"):
                    raise Unknown("unauthorized_tool_event")
                if t=="text":
                    texts.append(event["part"]["text"])
                elif t=="step_finish":
                    need(event["part"]["reason"]=="stop","incomplete_response")
                    complete = True
                    if telemetry is not None:
                        usage = event["part"].get("tokens",{})
                        telemetry["usage"] = {k+"_tokens":usage[k] for k in ("input","output")
                                              if type(usage.get(k)) is int}
                else:
                    need(t in ("step_start","reasoning"),"unrecognized_event")
            elif t not in ("thread.started","turn.started","turn.completed"):
                raise Unknown("unrecognized_event")
    except Invalid:
        raise
    except (ValueError,KeyError,TypeError,AttributeError):
        raise Unknown("cli_protocol") from None
    need(complete,"incomplete_response")
    need(len(texts)==1 and isinstance(texts[0],str) and texts[0].strip(),"not_one_answer")
    return texts[0]


def live(provider,prompt,model="",timeout=120,*,config=None,telemetry=None):
    need(isinstance(prompt,str) and 0<len(prompt)<=50000,"prompt_size")
    need(type(timeout) is int and 1<=timeout<=600,"timeout")
    if provider in ADDRESSES:
        return api(provider,model,prompt,timeout)
    with tempfile.TemporaryDirectory() as d:
        argv,env = cli_request(provider,model,d,config)
        try:
            result = subprocess.run(argv,cwd=d,env=env,input=prompt,encoding="utf-8",
                                    capture_output=True,timeout=timeout)
        except subprocess.TimeoutExpired:
            raise Unknown("model_timeout") from None
        except (OSError,UnicodeError):
            raise Unknown("cli_io") from None
        if result.returncode:
            raise Unknown("cli_failed",reason=str(result.returncode))
        return cli_output(provider,result.stdout,telemetry)
