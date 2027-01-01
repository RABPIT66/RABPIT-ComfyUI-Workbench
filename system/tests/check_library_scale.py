"""Library identity, migration, stale requests and hundreds of outputs, without GPU."""
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('bridge_scale',ROOT/'system/bridge/tagger_bridge.py')
bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)

class LibraryScaleTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name)
        shutil.copytree(ROOT/'system/defaults',self.root/'system/defaults')
        self.work=self.root/'user_data/templates';self.work.mkdir(parents=True)
        self.template=self.work/'scene.prompt.txt';self.template.write_text('standing')
        self.output=self.root/'output';self.output.mkdir()
        self.server=bridge.create_server(self.root,0);self.server.current_workdir=self.work
        self.store=bridge._store(self.server);self.store.set_root('output',str(self.output))
        self.lib=bridge._library(self.server);self.sid=self.lib.register_source(self.work,self.template.name)
        self.store.request_epoch=self.lib.state['epoch']
    def tearDown(self):
        self.server.server_close();self.temp.cleanup()
    def add(self,count=1):
        rows=[];start=max(int(time.time()*1000),self.lib.state['createdAt']+1)
        for i in range(count):
            p=self.output/('image_'+str(i)+'.png');p.write_bytes(b'image-content-'+str(i).encode())
            rows.append({'id':'job-'+str(i),'localPath':str(p),'startedAt':start+i,'requestedAt':start+i,'finishedAt':start+count-i,'snapshot':{'prompt':'standing','state':{'detail':'x'*1000}}})
        return self.store.upsert(self.work,self.template.name,rows)
    def test_600_outputs_page_only_48_and_stable_cursor(self):
        rows=self.add(600);before=self.store.hash_reads
        with patch.object(self.lib,'healthLibrary',wraps=self.lib.healthLibrary) as health:
            start=time.perf_counter();first=self.lib.list({'view':'recent','limit':48});elapsed=time.perf_counter()-start
            self.assertEqual(len(first['items']),48);self.assertEqual(health.call_count,48)
        self.assertEqual(first['total'],600);self.assertEqual(self.store.hash_reads,before)
        self.assertEqual(first['items'][0]['id'],'job-599')
        # Remove an already seen row while paging. The cursor must not skip job-551.
        self.lib.mutate(first['items'][0]['libraryKeyRegistry'],'trash',{})
        second=self.lib.list({'view':'recent','limit':48,'offset':48,'cursor':first['next_cursor']})
        self.assertEqual(second['items'][0]['id'],'job-551')
        self.assertFalse({x['assetId'] for x in first['items']}&{x['assetId'] for x in second['items']})
        self.assertEqual(len({x['assetId'] for x in rows}),600)
        print('600 outputs: page=48, file hashes on list=0, page_seconds=%.4f'%elapsed)
    def test_rename_favorite_trash_restore_preserve_id_without_rehash(self):
        row=self.add()[0];key=row['libraryKeyRegistry'];aid=row['assetId'];before=self.store.hash_reads
        for action,request in [('rename',{'name':'renamed.png'}),('favorite',{'enabled':True}),('trash',{}),('restore',{})]:
            result=self.lib.mutate(key,action,request)
            self.assertEqual(result['assetId'],aid)
        self.assertEqual(self.store.hash_reads,before)
    def test_stale_history_cannot_restore_trash_or_purge(self):
        row=self.add()[0];key=row['libraryKeyRegistry']
        self.lib.mutate(key,'trash',{})
        self.assertEqual(self.store.upsert(self.work,self.template.name,[row]),[])
        self.lib.mutate(key,'purge',{})
        # Reuse the filename and submit the old history. Tombstone still wins.
        Path(row['localPath']).write_bytes(b'new file')
        self.assertEqual(self.store.upsert(self.work,self.template.name,[row]),[])
        self.assertNotIn(key,self.lib.state['assets'])
    def test_old_active_url_and_thumbnail_fail_after_trash(self):
        row=self.add()[0];threading.Thread(target=self.server.serve_forever,daemon=True).start()
        try:
            base='http://127.0.0.1:'+str(self.server.server_port)
            with urllib.request.urlopen(base+row['url']) as response:self.assertTrue(response.read())
            self.lib.mutate(row['libraryKeyRegistry'],'trash',{})
            for url in (row['url'],row['url']+'&thumbnail=1'):
                with self.assertRaises(urllib.error.HTTPError) as error:urllib.request.urlopen(base+url)
                self.assertEqual(error.exception.code,404)
        finally:self.server.shutdown()
    def test_external_rename_relinks_and_equal_copies_are_ambiguous(self):
        row=self.add()[0];key=row['libraryKeyRegistry'];before=self.store.hash_reads
        p=Path(row['localPath']);renamed=p.with_name('external.png');p.rename(renamed)
        report=self.lib.reconcileLibrary()['report'];self.assertEqual(report['relinked'],1)
        self.assertEqual(self.lib.row(key)['assetId'],row['assetId']);self.assertEqual(self.store.hash_reads,before)
        renamed.rename(p);shutil.copyfile(p,self.output/'copy.png')
        report=self.lib.reconcileLibrary()['report'];self.assertEqual(report['ambiguous'],1)
        self.assertEqual(self.lib.state['assets'][key]['location'],str(renamed))
    def test_restart_keeps_tombstones_and_ignores_legacy_json(self):
        row=self.add()[0];key=row['libraryKeyRegistry'];self.lib.forgetIndex(key)
        self.server.server_close()
        # Stale JSON from an older installation is not replayed after SQLite init.
        (self.root/'user_data/library/image_hash_index.json').write_text('{broken legacy json')
        self.server=bridge.create_server(self.root,0);self.server.current_workdir=self.work
        self.store=bridge._store(self.server);self.lib=bridge._library(self.server)
        self.assertNotIn(key,self.lib.state['assets']);self.assertTrue(self.lib.retiredIndex(key))
    def test_existing_json_migrates_ids_and_membership_once(self):
        self.server.server_close()
        db=self.root/'user_data/library/library.sqlite3'
        # A separate legacy fixture avoids deleting an initialized database.
        legacyroot=self.root/'legacy';legacyroot.mkdir()
        old={'version':1,'entries':{},'libraryIndex':{'epoch':'old','createdAt':1,'revisionIndex':2,'assets':{'opaque-old-key':{'record':{'id':'old','libraryKeyRegistry':'opaque-old-key'},'sourceRegistry':'source','owner':{},'state':'trash'}},'sources':{'source':{'owner':{},'state':'active'}},'templates':{},'retired':['old-tombstone']}}
        folder=legacyroot/'user_data/library';folder.mkdir(parents=True);original=json.dumps(old);(folder/'image_hash_index.json').write_text(original)
        imported=bridge.ImageStore(legacyroot)
        try:
            self.assertEqual(imported.index['libraryIndex']['assets']['opaque-old-key']['state'],'trash')
            self.assertTrue(imported.index['libraryIndex']['assets']['opaque-old-key']['assetId'])
            self.assertEqual((folder/'image_hash_index.json').read_text(),original)
        finally:imported.database.close()
    def test_missing_initialized_database_never_replays_old_json(self):
        self.add();self.server.server_close()
        folder=self.root/'user_data/library';database=folder/'library.sqlite3'
        database.rename(folder/'saved.sqlite3')
        (folder/'image_hash_index.json').write_text(json.dumps({'version':1,'entries':{}}))
        with self.assertRaises(ValueError):bridge.ImageStore(self.root)
    def test_sqlite_rollback_on_duplicate_asset_id(self):
        rows=self.add(2);keys=[r['libraryKeyRegistry'] for r in rows];saved=self.store.database.connection.execute('SELECT count(*) FROM assets').fetchone()[0]
        self.lib.state['assets'][keys[1]]['assetId']=rows[0]['assetId'];self.store.dirty=True
        with self.assertRaises(Exception):self.store.flush()
        self.assertEqual(self.store.database.connection.execute('SELECT count(*) FROM assets').fetchone()[0],saved)
        self.store.index=self.store.database.load();self.store.dirty=False

if __name__=='__main__':unittest.main()
