"""Local application launcher for disk-backed JSON storage."""
from pathlib import Path
import importlib.util,sys
root=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('tagger_bridge',Path(__file__).with_name('tagger_bridge.py'))
bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
if __name__=='__main__':
    sys.argv=[sys.argv[0],'--root',str(root),'--html','index.html',*sys.argv[1:]]
    raise SystemExit(bridge.main())
