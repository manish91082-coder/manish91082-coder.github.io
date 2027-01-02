"""Build a detached candidate hook; never import or execute the historical fixture."""
import sys
from pathlib import Path
from proposal import CHECKS, NATIVE_SHA, pinned

def once(source, old, new):
    if source.count(old) != 1:
        raise ValueError("BINDING_ANCHOR")
    return source.replace(old,new)

def build(actor):
    native = pinned(actor/"increment-0231/native_service.py", NATIVE_SHA)
    hook = pinned(actor/"review-current-native-refund-7d4/current-native-hook.py",
                  "8d5213fe77acbd92d42993e40b9287dc9b156968219ca5660096275b7eec45ab")
    start = "   spec=importlib.util.spec_from_file_location"
    line, = [l for l in hook.splitlines() if l.startswith(start)]
    hook = once(hook,line,"   driver,site_map=attachment.load_driver(os.environ['GS_CURRENT_BROWSER_DRIVER'],os.environ['GS_OBSERVER_COVERAGE'])")
    call, = [l for l in hook.splitlines() if l.startswith("   with redirect_stdout(sys.stderr):got=driver.run_browser(")]
    hook = once(hook,call, "   try:\n "+call+"\n   except Exception as err:\n    try: attachment.record(attachment.classify(err.__traceback__,driver.run_browser.__code__,site_map))\n    except Exception: pass\n    raise")
    # Gates and original six assertions remain in their original success-path positions.
    checks = native.splitlines()[650:656]
    if not all(line.startswith(" assert ") for line in checks):
        raise ValueError("ROLLBACK_ANCHOR")
    anchor = " ctx.__exit__(None,None,None);admin();db.execute('ROLLBACK')"
    checked = "\n".join([anchor]+checks)
    proof = [("db.execute('ROLLBACK')","OUTER_ROLLBACK_RETURNED"), *zip([l.strip() for l in checks],CHECKS)]
    def block(indent):
        return "\n".join(indent+line+"\n"+indent+"record("+repr(tag)+")" for line,tag in proof)
    failure = "  except BaseException as e:\n   print('LOCAL_0231_DIAGNOSTIC'"
    rewrite = [
        (checked, " ctx.__exit__(None,None,None);admin()\n"+block(" ")),
        (failure, "  except BaseException as e:\n   try:\n"+block("    ")+"\n   except Exception:\n    pass\n   print('LOCAL_0231_DIAGNOSTIC'"),
    ]
    preview=native
    for old,new in rewrite:
        preview=once(preview,old,new)
    compile(preview,"<source-only>","exec")
    end="exec(compile(s,'exact-current-0231-native-browser-branch','exec'),ns)"
    hook=once(hook,end,"import attachment\nif not __debug__: raise RuntimeError('OPTIMIZED')\nns['record']=attachment.record\n"
              +"\n".join(f"if s.count({old!r})!=1: raise ValueError('BINDING_ANCHOR')\ns=s.replace({old!r},{new!r})" for old,new in rewrite)+"\n"+end)
    compile(hook,"<hook>","exec")
    return hook

if __name__=="__main__":
    Path(sys.argv[2]).write_text(build(Path(sys.argv[1])))
