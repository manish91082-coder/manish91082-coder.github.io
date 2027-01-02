"""Exact disposable CI cleanup. All subprocess output stays private."""
import json
import os
from pathlib import Path
import re
import select
import shutil
import signal
import subprocess
import sys

def docker(*args):
    return subprocess.run(["docker", *args], capture_output=True, check=True,
                          timeout=45, text=True).stdout.strip()

def snapshot(cid, name, database, run=docker):
    if not re.fullmatch(r"[a-f0-9]{64}", cid):
        raise ValueError("identity")
    if run("container","inspect","-f","{{.Id}} {{.Name}}",cid) != cid+" /"+name:
        raise ValueError("identity")
    def field(key):
        return json.loads(run("container","inspect","-f","{{json ."+key+"}}",cid))
    host = field("HostConfig.Mounts")
    if field("HostConfig.Binds") or field("HostConfig.VolumesFrom"):
        raise ValueError("unexpected sources")
    data = "/var/lib/postgresql/data"
    requested = [m for m in host if m["Type"]!="bind"]
    if requested != ([{"Type":"volume","Target":data}] if database else []):
        raise ValueError("volume must be newly allocated without a source")
    mounted = [m for m in field("Mounts") if m["Type"]!="bind"]
    if len(mounted) != int(database):
        raise ValueError("unexpected attachment")
    if not database:
        return []
    m = mounted[0]
    v = m["Name"]
    if m["Type"]!="volume" or m["Destination"]!=data or not re.fullmatch(r"[a-f0-9]{64}",v):
        raise ValueError("attachment")
    meta = json.loads(run("volume","inspect","-f","{{json .}}",v))
    if meta["Name"]!=v or meta["Driver"]!="local" or "com.docker.volume.anonymous" not in (meta["Labels"] or {}) or not meta["CreatedAt"]:
        raise ValueError("anonymous provenance")
    if run("container","ls","-aq","--no-trunc","--filter","volume="+v)!=cid:
        raise ValueError("shared or unknown")
    return [v, meta["CreatedAt"]]

def scope(root):
    run = os.environ.get("GITHUB_RUN_ID", "")
    attempt_id = os.environ.get("GITHUB_RUN_ATTEMPT", "")
    if (os.environ.get("GITHUB_ACTIONS") != "true" or
            not all(re.fullmatch(r"[1-9][0-9]*", n) for n in (run, attempt_id)) or
            str(root) != os.environ.get("GS_COUNTER_SCRATCH") or
            not re.fullmatch(r"/tmp/gramsetu-db-qa\.[A-Za-z0-9]{6}", str(root)) or
            root.is_symlink() or not root.is_dir()):
        raise ValueError("unbound scope")
    st = root.lstat()
    identity = f"{st.st_dev}:{st.st_ino}"
    if identity != os.environ.get("GS_COUNTER_SCRATCH_ID"):
        raise ValueError("scratch changed")
    prefix = f"gramsetu-db-qa-{run}-{attempt_id}"
    return [run, attempt_id, str(root), identity], prefix

def capture(root, name, kind):
    binding, prefix = scope(root)
    kinds = {prefix:"db", prefix+"-restore":"db", prefix+"-postgrest":"api"}
    if name not in kinds or kind != kinds[name]:
        return False
    database = kind == "db"
    cidfile = root/(name+".cid")
    if cidfile.is_symlink() or not cidfile.is_file():
        return False
    cid = (root/(name+".cid")).read_text().strip()
    if not re.fullmatch(r"[a-f0-9]{64}",cid) or docker("container","inspect","-f","{{.State.Status}}",cid)!="created":
        return False
    observed = snapshot(cid,name,database)
    with (root/(name+".owned")).open("x") as out:
        json.dump([binding,name,kind,cid,observed],out)
    return True

def remove_container(cid, name, database, record, run=docker):
    if record != [cid,snapshot(cid,name,database,run)]:
        return False
    if run("container","rm","--force","--volumes",cid)!=cid:
        return False
    if run("container","ls","-aq","--no-trunc","--filter","id="+cid):
        return False
    return not database or not run("volume","ls","-q","--filter","name=^"+record[1][0]+"$")

def stop_child(pid, start):
    if pid <= 1 or not start.isdecimal():
        return False
    fd = os.pidfd_open(pid)
    try:
        fields = Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()
        if int(fields[1]) != os.getppid() or fields[19] != start:
            return False
        signal.pidfd_send_signal(fd, signal.SIGTERM)
        poll = select.poll()
        poll.register(fd, select.POLLIN)
        return any(flags & select.POLLIN for _, flags in poll.poll(5000))
    finally:
        os.close(fd)

def attempt(fn, *args):
    try:
        return bool(fn(*args))
    except Exception:
        return False

def cleanup(path, identity, prefix, pid, start):
    root = Path(path)
    binding, expected_prefix = scope(root)
    if prefix != expected_prefix or identity != binding[3]:
        return False
    stat = root.lstat()
    owned = []
    for suffix in ("-postgrest","-restore",""):
        name = prefix+suffix
        kind = "api" if suffix=="-postgrest" else "db"
        cidfile, receipt = root/(name+".cid"), root/(name+".owned")
        if any(not p.is_file() or p.is_symlink() for p in (cidfile,receipt)):
            return False
        cid = cidfile.read_text().strip()
        record = json.loads(receipt.read_bytes())
        if not isinstance(record,list) or len(record)!=5 or record[:4]!=[binding,name,kind,cid]:
            return False
        if record[4] != snapshot(cid,name,kind=="db"):
            return False
        owned.append((cid,name,kind=="db",record[3:]))
    results = [attempt(stop_child, int(pid or 0), start)]
    for entry in owned:
        results.append(attempt(remove_container,*entry))
    if not all(results) or root.lstat()[:2] != stat[:2] or root.lstat().st_dev != stat.st_dev:
        return False
    shutil.rmtree(root)
    return not os.path.lexists(root) and all(results)

if __name__ == "__main__":
    if sys.argv[1:2] == ["capture"]:
        _, _, path, name, kind = sys.argv
        ok = attempt(capture, Path(path), name, kind)
        if not ok:
            print("COUNTER_TEARDOWN_NOT_VERIFIED", flush=True)
        sys.exit(0 if ok else 1)
    ok = attempt(cleanup, *sys.argv[1:])
    print("COUNTER_TEARDOWN_VERIFIED" if ok else "COUNTER_TEARDOWN_NOT_VERIFIED", flush=True)
    sys.exit(0 if ok else 1)
