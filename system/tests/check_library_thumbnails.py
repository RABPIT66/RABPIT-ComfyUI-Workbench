"""Library thumbnails keep originals below 1MP and use a versioned 1MP cache."""
import importlib.util,tempfile
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('thumb_bridge',ROOT/'system/bridge/tagger_bridge.py');bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
with tempfile.TemporaryDirectory() as tmp:
 root=Path(tmp)
 for index,size in enumerate([(4000,2000),(2000,4000),(3000,500),(800,1000)]):
  source=root/(str(index)+'.png');Image.new('RGB',size,'blue').save(source)
  asset={'assetId':'asset'+str(index),'identity':{'md5':'fixture'+str(index)}}
  cached=bridge._library_thumbnail(root,source,asset)
  with Image.open(cached) as image:
   if size[0]*size[1]<=1_000_000:assert cached==source and image.size==size
   else:
    assert cached!=source and '-1mp-v1' in cached.name
    assert 990_000<=image.width*image.height<=1_000_000
    assert abs(image.width/image.height-size[0]/size[1])<.02
  assert bridge._library_thumbnail(root,source,asset)==cached
print('PASS landscape/portrait/wide 1MP thumbnails, original small images, versioned cache reuse')
