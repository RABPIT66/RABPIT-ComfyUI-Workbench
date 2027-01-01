from pathlib import Path
import importlib.util,threading,tempfile,shutil,json,os
root=Path(__file__).resolve().parents[2]
if __name__=='__main__':
 destination=Path(tempfile.mkdtemp(prefix='tagger-check-'))/'app';shutil.copytree(root,destination,ignore=shutil.ignore_patterns('__pycache__','backup-*','user_data','logs'))
 work=destination/'user_data'/'templates';work.mkdir(parents=True,exist_ok=True)
 if os.environ.get('TAGGER_LIBRARY_FIXTURE'):
  for i in range(100):(work/('sample_'+str(i)+'.prompt.txt')).write_text('standing')
 source=destination/'system'/'bridge'/'tagger_bridge.py';spec=importlib.util.spec_from_file_location('tagger_server',source);bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
 if os.environ.get('TAGGER_LIBRARY_FIXTURE'):bridge._choose_work_directory=lambda *a,**kw:str(work)
 server=bridge.create_server(destination,0);threading.Thread(target=server.serve_forever,daemon=True).start();print(json.dumps({'url':'http://127.0.0.1:'+str(server.server_port),'root':str(destination)}),flush=True)
 threading.Event().wait()
