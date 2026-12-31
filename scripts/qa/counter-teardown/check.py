"""Run the real observer functions against scoped synthetic Docker and process facts."""
import json
import os
from pathlib import Path
import subprocess
from unittest.mock import Mock, patch
import observe

cid, volume = "a"*64, "b"*64
name = "gramsetu-db-qa-1-1"
target = "/var/lib/postgresql/data"
cases = ("ok","wrong-id","wrong-name","named-source","inherited","extra-mount","wrong-target","unlabelled",
         "shared","unavailable","different-volume","different-creation","remaining-container","remaining-volume")
for case in cases:
    removed = []
    def run(*args):
        if args[:2]==("container","rm"):
            assert args==("container","rm","--force","--volumes",cid)
            removed.append(cid)
            return cid
        if args[:2]==("container","inspect"):
            if args[3]=="{{.Id}} {{.Name}}":
                return cid+" /"+(name if case!="wrong-name" else "other")
            requested={"Type":"volume","Target":target}
            if case=="named-source":requested["Source"]=volume
            mount={"Type":"volume","Destination":target if case!="wrong-target" else "/other","Name":volume}
            values={"HostConfig.Mounts":[requested],"HostConfig.VolumesFrom":["foreign"] if case=="inherited" else None,
                    "HostConfig.Binds":None,"Mounts":[mount,mount] if case=="extra-mount" else [mount]}
            return json.dumps(values[args[3][8:-2]])
        if args[:2]==("volume","inspect"):
            return json.dumps({"Name":volume,"Driver":"local","CreatedAt":"created",
                               "Labels":{} if case=="unlabelled" else {"com.docker.volume.anonymous":""}})
        if args[-1]=="volume="+volume:
            if case=="unavailable":raise OSError()
            return cid if case!="shared" else cid+"\n"+"c"*64
        if args[-1]=="id="+cid:return cid if case=="remaining-container" else ""
        assert args==("volume","ls","-q","--filter","name=^"+volume+"$")
        return volume if case=="remaining-volume" else ""
    record=[cid,["c"*64 if case=="different-volume" else volume,"old" if case=="different-creation" else "created"]]
    ok=observe.attempt(observe.remove_container,"" if case=="wrong-id" else cid,name,True,record,run)
    assert ok==(case=="ok"),case
    assert bool(removed)==(case in ("ok","remaining-container","remaining-volume")),case

# Use the same scratch creation and identity convention as the workflow.
root = Path(subprocess.check_output(["mktemp", "-d", "/tmp/gramsetu-db-qa.XXXXXX"], text=True).strip())
st = root.lstat()
identity = f"{st.st_dev}:{st.st_ino}"
env = {"GITHUB_ACTIONS":"true", "GITHUB_RUN_ID":"1", "GITHUB_RUN_ATTEMPT":"1",
       "GS_COUNTER_SCRATCH":str(root), "GS_COUNTER_SCRATCH_ID":identity}
try:
    with patch.dict(os.environ,env), patch.object(observe,"docker",return_value="created") as engine, patch.object(observe,"snapshot",side_effect=lambda c,n,d: [volume,"created"] if d else []) as inspect:
        for change in ({"GITHUB_RUN_ID":"2"},{"GITHUB_RUN_ATTEMPT":"2"},{"GS_COUNTER_SCRATCH":"/tmp/other"},{"GS_COUNTER_SCRATCH_ID":"0:1"},{"GITHUB_ACTIONS":"false"}):
            with patch.dict(os.environ,change):
                assert not observe.attempt(observe.capture,root,name,"db")
                assert not observe.attempt(observe.cleanup,str(root),identity,name,"42","2")
        assert not observe.attempt(observe.capture,root,name+"-other","db")
        assert not observe.attempt(observe.capture,root,name,"api")
        engine.assert_not_called()
        inspect.assert_not_called()
        for index,(container,kind) in enumerate(((name,"db"),(name+"-restore","db"),(name+"-postgrest","api"))):
            container_id = "abc"[index]*64
            (root/(container+".cid")).write_text(container_id)
            with patch.object(observe,"docker",return_value="running"):
                assert not observe.capture(root,container,kind)
            assert observe.capture(root,container,kind)
            assert not observe.attempt(observe.capture,root,container,kind)
            record = json.loads((root/(container+".owned")).read_text())
            assert record == [["1","1",str(root),identity],container,kind,container_id,[volume,"created"] if kind=="db" else []]
        with patch.object(observe,"stop_child",return_value=True) as child, patch.object(observe,"remove_container",return_value=True) as remove:
            assert not observe.cleanup(str(root),identity,name+"-foreign","42","2")
            receipt = root/(name+".owned")
            original = receipt.read_text()
            for idx,value in ((0,["2","1",str(root),identity]),(0,["1","2",str(root),identity]),(0,["1","1",str(root),"0:0"]),(1,name+"-restore"),(2,"api")):
                modified=json.loads(original)
                modified[idx]=value
                receipt.write_text(json.dumps(modified))
                assert not observe.cleanup(str(root),identity,name,"42","2")
            receipt.unlink()
            assert not observe.cleanup(str(root),identity,name,"42","2")
            child.assert_not_called()
            remove.assert_not_called()
            receipt.write_text(original)
            assert observe.cleanup(str(root),identity,name,"42","2")
            assert not root.exists() and child.call_count==1 and remove.call_count==3
finally:
    if root.exists():
        observe.shutil.rmtree(root)

for case in ("exit","foreign-parent","reused-pid","timeout","missing-process"):
    fields=["S",str(os.getppid() + int(case=="foreign-parent"))]+["0"]*17+["3" if case=="reused-pid" else "2"]
    poll=Mock();poll.poll.return_value=[] if case=="timeout" else [(9,observe.select.POLLIN)]
    with patch.object(os,"pidfd_open",return_value=9,side_effect=OSError() if case=="missing-process" else None),patch.object(Path,"read_text",return_value="1 (synthetic) "+" ".join(fields)),patch.object(observe.signal,"pidfd_send_signal") as send,patch.object(observe.select,"poll",return_value=poll),patch.object(os,"close"):
        assert observe.attempt(observe.stop_child,42,"2")==(case=="exit"),case
        assert send.called==(case in ("exit","timeout"))

with patch.object(Path,"is_symlink",return_value=False),patch.object(Path,"stat",return_value=Mock(st_dev=10,st_ino=20)),patch.object(observe.shutil,"rmtree") as delete:
    for path,identity in [("/tmp/other","10:20"),("/tmp/gramsetu-db-qa.aBc123","10:21")]:
        assert not observe.attempt(observe.cleanup,path,identity,name,"42","2")
    delete.assert_not_called()

workflow=(Path(__file__).resolve().parents[3]/".github/workflows/gramsetu-marketplace-database-qa.yml").read_text()
trap=workflow[workflow.index("          cleanup() {"):workflow.index("          trap cleanup EXIT")]
for code,cleanup,expected in [(0,0,0),(0,1,1),(23,0,23),(23,1,23)]:
    shell=f"set -eu\nscratch=x; scratch_identity=x; source_container=x; site_pid=; site_start=\npython(){{ return {cleanup}; }}\n"+trap+f"\ntrap cleanup EXIT\nexit {code}"
    assert subprocess.run(["bash","-c",shell]).returncode==expected
print("PASS scoped ownership, capture, child, scratch and exit controls")
