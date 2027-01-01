"""Kagami preprocessing and inference contracts without downloading model weights."""
import importlib.util,os,sys,tempfile,types
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
sys.modules['folder_paths']=types.SimpleNamespace(models_dir='fixture-models')
spec=importlib.util.spec_from_file_location('kagami_test_node',ROOT/'system/comfyui_nodes/WorkbenchTaggers/__init__.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
Node=module.WorkbenchKagami24kTagger
red=np.zeros((2,4,3),dtype=np.float32);red[:,:,0]=1
prepared=Node._prepare(red,8)
assert prepared.shape==(1,3,8,8) and prepared.dtype==np.float32
np.testing.assert_allclose(prepared[0,:,0,0],[1,1,1])
np.testing.assert_allclose(prepared[0,:,4,4],[-1,-1,1])
loads=[];inputs=[];output=np.array([[.9,.2,.7]],dtype=np.float32)
class Session:
 def __init__(self,path,providers):loads.append((path,providers))
 def get_inputs(self):return [types.SimpleNamespace(shape=[None,3,8,8],name='input',type='tensor(float)')]
 def run(self,names,values):inputs.append(values['input']);return [output]
sys.modules['onnxruntime']=types.SimpleNamespace(InferenceSession=Session,get_available_providers=lambda:['CUDAExecutionProvider','CPUExecutionProvider'])
with tempfile.TemporaryDirectory() as directory:
 folder=Path(directory);model=folder/'model_prob.onnx';csv=folder/'selected_tags.csv'
 model.write_bytes(b'mocked ONNX');csv.write_text('name,category\nsolo,0\nblue_hair,0\nsmile,0\n',encoding='utf-8')
 node=Node();batch=np.stack([red,red])
 result=node.tag(batch,str(model),str(csv),.37)
 assert result['ui']['tags']==['solo, smile','solo, smile'] and result['result'][0]==result['ui']['tags']
 assert len(result['ui']['tag_scores'])==6 and abs(result['ui']['tag_scores'][1]['score']-.2)<1e-6
 assert len(loads)==1 and loads[0][1][0]=='CUDAExecutionProvider'
 assert node.tag(batch[:1],str(model),str(csv),.1,False)['ui']['tags']==['solo, smile, blue_hair']
 assert len(loads)==1
 output=np.array([[.9,.8]],dtype=np.float32)
 try:node.tag(batch,str(model),str(csv))
 except ValueError as error:assert '태그 수' in str(error)
 else:raise AssertionError('Vocabulary mismatch accepted')
 output=np.array([[2.,0.,1.]],dtype=np.float32)
 try:node.tag(batch,str(model),str(csv))
 except ValueError as error:assert 'model_prob.onnx' in str(error)
 else:raise AssertionError('Logits accepted')
 try:node.tag(batch,str(folder/'missing.onnx'),str(csv))
 except ValueError as error:assert '파일' in str(error)
 else:raise AssertionError('Missing model accepted')
print('PASS Kagami NCHW/BGR normalization, white padding, thresholds, sorting, batches, cache, vocabulary and probability validation')

# WD score extraction shares the installed WD14 paths and its RGB-to-BGR/0..255 preprocessing.
with tempfile.TemporaryDirectory() as directory:
 folder=Path(directory);(folder/'wd-eva02-large-tagger-v3.onnx').write_bytes(b'mocked ONNX')
 (folder/'wd-eva02-large-tagger-v3.csv').write_text('tag_id,name,category\n0,safe,9\n1,solo,0\n2,blue_hair,0\n3,test_character,4\n',encoding='utf-8')
 class WDSession:
  def __init__(self,*a,**kw):pass
  def get_inputs(self):return [types.SimpleNamespace(shape=[None,8,8,3],name='image',type='tensor(float)')]
  def run(self,names,values):
   data=values['image'];assert data.shape==(1,8,8,3)
   np.testing.assert_allclose(data[0,0,0],[255,255,255]);np.testing.assert_allclose(data[0,4,4],[0,0,255])
   return [np.array([[.99,.95,.2,.7]],dtype=np.float32)]
 sys.modules['onnxruntime'].InferenceSession=WDSession
 env={'models_dir':directory,'defaults':{'ortProviders':['CPUExecutionProvider']}}
 sys.modules['nodes']=types.SimpleNamespace(NODE_CLASS_MAPPINGS={'WD14Tagger|pysssss':types.SimpleNamespace(tag=types.SimpleNamespace(__globals__=env))})
 wd=module.WorkbenchWDScoredTagger();result=wd.tag(np.stack([red]),'wd-eva02-large-tagger-v3')
 assert result['ui']['tags']==['solo']
 assert [r['tag'] for r in result['ui']['tag_scores']]==['solo','test character','blue hair']
 assert result['ui']['tag_scores'][1]['category']==4
 assert wd.tag(np.stack([red]),'wd-eva02-large-tagger-v3',.1,.5)['ui']['tags']==['solo, test character, blue hair']
print('PASS WD actual scores, rating exclusion, category thresholds, cached model and WD14-compatible preprocessing')

sys.modules['nodes']=types.SimpleNamespace(NODE_CLASS_MAPPINGS={})
assert module.WorkbenchWDScoredTagger.INPUT_TYPES()['required']['model'][0]==['wd-eva02-large-tagger-v3']
print('PASS Kagami-only installations can discover the node catalog without WD14')
