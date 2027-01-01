"""Package the small Kagami ComfyUI node and installer, without model weights."""
from pathlib import Path
import zipfile
ROOT=Path(__file__).resolve().parents[2]

def package_node(destination):
 destination=Path(destination);destination.parent.mkdir(parents=True,exist_ok=True)
 source=ROOT/'system/comfyui_nodes/WorkbenchTaggers'
 with zipfile.ZipFile(destination,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as archive:
  for path in sorted(source.rglob('*')):
   if path.is_file() and '__pycache__' not in path.parts and path.suffix not in {'.pyc','.pyo'}:
    archive.write(path,'WorkbenchTaggers/'+path.relative_to(source).as_posix())
 return destination

if __name__=='__main__':print(package_node(ROOT/'system/comfyui_nodes/WorkbenchTaggers.zip'))
