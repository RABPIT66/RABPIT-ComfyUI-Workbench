"""Transactional library storage. Legacy JSON is imported once, never replayed.

The in-memory bridge interface is retained for UI/API compatibility. SQLite owns
membership, tombstones and file fingerprints; only changed rows are written.
"""
import copy
import base64
import json
import sqlite3
import uuid
from pathlib import Path


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), sort_keys=True)


class LibraryDatabase:
    def __init__(self, root, legacy):
        self.path = Path(root) / 'user_data/library/library.sqlite3'
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.connection = sqlite3.connect(self.path, check_same_thread=False, timeout=15)
        self.connection.execute('PRAGMA journal_mode=WAL')
        self.connection.execute('PRAGMA synchronous=FULL')
        self.connection.executescript('''
            CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS file_entries (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS sources (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS templates (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS assets (
                key TEXT PRIMARY KEY, asset_id TEXT UNIQUE NOT NULL, source_id TEXT NOT NULL,
                state TEXT NOT NULL, favorite INTEGER NOT NULL, directory TEXT NOT NULL,
                name TEXT NOT NULL, requested INTEGER NOT NULL, request_order INTEGER NOT NULL,
                output_index INTEGER NOT NULL, record_id TEXT NOT NULL, value TEXT NOT NULL);
            CREATE INDEX IF NOT EXISTS assets_source_order ON assets(source_id,state,requested DESC,request_order DESC,output_index,record_id DESC,key DESC);
            CREATE INDEX IF NOT EXISTS assets_recent ON assets(state,requested DESC,request_order DESC,output_index,record_id DESC,key DESC);
            CREATE INDEX IF NOT EXISTS assets_favorites ON assets(favorite,state,requested DESC);
            CREATE INDEX IF NOT EXISTS assets_name ON assets(state,name,key);
        ''')
        self.cache = {}
        marker=self.path.with_name('sqlite-migration.json')
        try:
            if not self.connection.execute("SELECT 1 FROM meta WHERE key='store'").fetchone():
                if marker.exists():
                    raise ValueError('초기화된 라이브러리 DB가 없습니다. 백업에서 복원하세요. 예전 JSON은 자동으로 다시 가져오지 않습니다.')
                legacy_path=Path(root)/'user_data/library/image_hash_index.json'
                if legacy_path.exists():
                    legacy=json.loads(legacy_path.read_text(encoding='utf-8-sig'))
                    if not isinstance(legacy,dict) or legacy.get('version')!=1:raise ValueError('기존 라이브러리 인덱스 형식을 확인하세요.')
                data = copy.deepcopy(legacy)
                data.setdefault('version', 1)
                data.setdefault('entries', {})
                self.save(data)
            if not marker.exists():
                temp=marker.with_name(marker.name+'.'+uuid.uuid4().hex+'.tmp')
                temp.write_text(encode({'version':1,'database':self.path.name,'legacyReplayDisabled':True}),encoding='utf-8')
                temp.replace(marker)
        except Exception:
            self.connection.close()
            raise
        self.data_version = self.version()

    def version(self):
        return self.connection.execute('PRAGMA data_version').fetchone()[0]

    def load(self):
        row = self.connection.execute("SELECT value FROM meta WHERE key='store'").fetchone()
        data = json.loads(row[0])
        data['entries'] = {k: json.loads(v) for k, v in self.connection.execute('SELECT key,value FROM file_entries')}
        registry = data.get('libraryIndex')
        if isinstance(registry, dict):
            for table in ('assets', 'sources', 'templates'):
                registry[table] = {k: json.loads(v) for k, v in self.connection.execute('SELECT key,value FROM '+table)}
        self.cache = {table:dict(self.connection.execute('SELECT key,value FROM '+table)) for table in ('file_entries','assets','sources','templates')}
        self.data_version = self.version()
        return data

    def save(self, data):
        registry = data.get('libraryIndex') or {}
        tables = {'file_entries':data.get('entries',{}), **{k:registry.get(k,{}) for k in ('assets','sources','templates')}}
        pending = {}
        with self.connection:
            for table, values in tables.items():
                old = self.cache.get(table)
                if old is None:
                    old = dict(self.connection.execute('SELECT key,value FROM '+table))
                current = {}
                for key, value in values.items():
                    if table=='assets':
                        value.setdefault('assetId', uuid.uuid4().hex)
                    text = encode(value)
                    current[key] = text
                    if old.get(key)==text:
                        continue
                    if table=='assets':
                        record=value.get('record') or {};snap=record.get('snapshot') or {};owner=value.get('owner') or {}
                        number=lambda v:int(v or 0)
                        requested=number(record.get('requestedAt')) or number(snap.get('createdAt')) or number(record.get('startedAt')) or number(record.get('finishedAt'))
                        self.connection.execute('INSERT INTO assets VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET asset_id=excluded.asset_id,source_id=excluded.source_id,state=excluded.state,favorite=excluded.favorite,directory=excluded.directory,name=excluded.name,requested=excluded.requested,request_order=excluded.request_order,output_index=excluded.output_index,record_id=excluded.record_id,value=excluded.value',
                            (key,value['assetId'],value.get('sourceRegistry',''),value.get('state','active'),int(bool(value.get('favorite'))),owner.get('directory',''),Path(value.get('location') or record.get('label') or '').name.casefold(),requested,number(record.get('requestOrder')),number(record.get('outputIndex')),str(record.get('id','')),text))
                    else:
                        self.connection.execute('INSERT OR REPLACE INTO '+table+' VALUES (?,?)',(key,text))
                self.connection.executemany('DELETE FROM '+table+' WHERE key=?', ((key,) for key in old.keys()-current.keys()))
                pending[table]=current
            metadata=copy.copy(data)
            metadata.pop('entries',None)
            if isinstance(data.get('libraryIndex'),dict):
                metadata['libraryIndex']={k:v for k,v in registry.items() if k not in ('assets','sources','templates')}
            self.connection.execute("INSERT OR REPLACE INTO meta VALUES ('store',?)",(encode(metadata),))
        self.cache=pending
        self.data_version=self.version()

    def page(self, q, directory=None, source=None, record_id=None):
        where=['1=1'];args=[]
        if source is not None:
            where.append('source_id=?');args.append(source)
        elif q.get('source'):
            where.append('source_id=?');args.append(q['source'])
        if directory and source is None and not q.get('source'):
            where.append('directory=?');args.append(str(directory))
        where.append('state=?');args.append('trash' if q.get('filter')=='trash' else 'active')
        if q.get('filter') in ('favorites','ordinary'):
            where.append('favorite=?');args.append(int(q['filter']=='favorites'))
        if record_id is not None:
            where.append('record_id=?');args.append(str(record_id))
        clause=' AND '.join(where)
        total=self.connection.execute('SELECT count(*) FROM assets WHERE '+clause,args).fetchone()[0]
        order='name ASC,key ASC' if q.get('sort')=='name' else ('requested ASC,request_order ASC,output_index DESC,record_id ASC,key ASC' if q.get('sort')=='oldest' else 'requested DESC,request_order DESC,output_index ASC,record_id DESC,key DESC')
        limit=max(0,min(96,int(q.get('limit',48))));offset=max(0,int(q.get('offset',0)))
        scope=encode([str(directory or ''),source,q.get('source'),q.get('filter','all'),q.get('sort','recent')])
        anchor_clause='';anchor_args=[]
        if q.get('cursor'):
            try:
                cursor=json.loads(base64.urlsafe_b64decode(q['cursor'].encode()).decode())
                if cursor['scope']!=scope:raise ValueError()
                values=cursor['values']
                expected_length=2 if q.get('sort')=='name' else 5
                if not isinstance(values,list) or len(values)!=expected_length:raise ValueError()
                if q.get('sort')=='name':
                    anchor_clause=' AND (name,key)>(?,?)';anchor_args=values
                else:
                    direction='>' if q.get('sort')=='oldest' else '<'
                    anchor_clause=' AND (requested,request_order,-output_index,record_id,key)'+direction+'(?,?,?,?,?)';anchor_args=values
            except (ValueError,KeyError,TypeError):
                raise ValueError('페이지 커서가 올바르지 않습니다. 목록을 다시 여세요.')
        rows=self.connection.execute('SELECT key,name,requested,request_order,output_index,record_id FROM assets WHERE '+clause+anchor_clause+' ORDER BY '+order+' LIMIT ? OFFSET ?',(*args,*anchor_args,limit+1 if limit else 0,0 if anchor_clause else offset)).fetchall()
        self.has_more=len(rows)>limit
        rows=rows[:limit]
        self.next_cursor=None
        if rows:
            last=rows[-1]
            values=[last[1],last[0]] if q.get('sort')=='name' else [last[2],last[3],-last[4],last[5],last[0]]
            self.next_cursor=base64.urlsafe_b64encode(encode({'scope':scope,'values':values}).encode()).decode()
        keys=[r[0] for r in rows]
        self.positions={key:offset+i for i,key in enumerate(keys)}
        focus=q.get('focus_id')
        if focus and focus not in keys:
            found=self.connection.execute('SELECT key,position FROM (SELECT key,record_id,row_number() OVER (ORDER BY '+order+')-1 AS position FROM assets WHERE '+clause+') WHERE key=? OR record_id=? LIMIT 1',(*args,focus,focus)).fetchone()
            if found and found[0] not in keys:
                keys.append(found[0]);self.positions[found[0]]=found[1]
        return keys,total,offset

    def close(self):
        self.connection.close()


def install(bridge):
    Store=bridge.ImageStore
    def init(store, root):
        store.root=Path(root).resolve()
        store.index_path=store.root/'user_data/library'/bridge.HASH_INDEX
        legacy={'version':1,'entries':{},'migrated_roots':[],'migration_disabled':True}
        store.database=LibraryDatabase(store.root,legacy)
        store.index=store.database.load();store.hash_reads=0;store.dirty=False
        store.journal_cache={};store.output_catalog=None

    def sync(store):
        if store.database.version()==store.database.data_version:
            return False
        if store.dirty:
            raise ValueError('다른 프로세스가 라이브러리를 변경했습니다. 다시 시도하세요.')
        store.index=store.database.load();store.journal_cache={};store.output_catalog=None
        return True

    def flush(store):
        if store.dirty:
            if store.database.version()!=store.database.data_version:
                raise ValueError('다른 프로세스가 라이브러리를 변경했습니다. 다시 시도하세요.')
            store.database.save(store.index);store.dirty=False

    Store.__init__=init;Store.sync_index=sync;Store.flush=flush
    original_identity=Store.identity
    def identity(store,path):
        path=Path(path).resolve();stat=path.stat();cached=store.index['entries'].get(str(path))
        if not cached:
            # A same-filesystem rename preserves file identity; copied files do not.
            file_id=[stat.st_dev,stat.st_ino]
            candidates=[v for v in store.index['entries'].values() if stat.st_ino and v.get('fileId')==file_id and v.get('size')==stat.st_size and v.get('mtime_ns')==stat.st_mtime_ns]
            if candidates and len({v.get('md5') for v in candidates})==1:
                cached=dict(candidates[0]);cached.update(path=str(path),filename=path.name,ctime_ns=stat.st_ctime_ns)
                store.index['entries'][str(path)]=cached;store.dirty=True
        result=original_identity(store,path)
        if result.get('fileId')!=[stat.st_dev,stat.st_ino]:
            result['fileId']=[stat.st_dev,stat.st_ino];store.index['entries'][str(path)]=dict(result);store.dirty=True
        return result
    Store.identity=identity

    Registry=bridge.LibraryRegistry
    original_project=Registry.project
    def project(lib,row,summary=False,roots=None):
        result=original_project(lib,row,summary,roots)
        result['assetId']=lib.state['assets'][row['libraryKeyRegistry']].get('assetId')
        result['revisionIndex']=lib.state.get('revisionIndex',0)
        return result
    Registry.project=project

    def list_assets(lib,q):
        lib.ensureIndex()
        if q.get('view')=='templates':return lib.template_page(getattr(lib.server,'current_workdir',None) if not q.get('directory') else Path(q['directory']).resolve(),q)
        lib.store.flush()
        recent=q.get('view')=='recent';root=None if recent else (Path(q['directory']).resolve() if q.get('directory') else getattr(lib.server,'current_workdir',None))
        keys,total,offset=lib.store.database.page(q,root)
        positions=lib.store.database.positions;next_cursor=lib.store.database.next_cursor;has_more=lib.store.database.has_more
        roots=list(lib.store.roots().values());selected=[];previews={}
        for position,key in enumerate(keys,offset):
            row=lib.project(lib.state['assets'][key]['record'],True,roots)
            sid=row['sourceRegistry']
            if sid not in previews:previews[sid]=lib.source_info(sid)
            row['sourceImages']=previews[sid];row['orderIndex']=positions.get(key,position);selected.append(row)
        end=offset+len(positions)-int(bool(q.get('focus_id') and len(positions)>min(96,int(q.get('limit',48)))))
        return {'ok':True,'templates':[],'items':selected,'total':total,'next_offset':end if has_more else None,'next_cursor':next_cursor,'trashed_templates':[], 'revisionIndex':lib.state.get('revisionIndex',0),'index_epoch':lib.state['epoch'],'reset_at':lib.store.index.get('reset_at',0)}
    Registry.list=list_assets

    def history_page(store,workdir,relative,limit=48,offset=0,compact=True,detail_id=None):
        lib=bridge._library(store.serverIndex);sid=bridge._source_id(lib,workdir,relative);store.flush()
        keys,total,offset=store.database.page({'limit':limit,'offset':offset},source=sid or '__missing__',record_id=detail_id)
        end=offset+len(keys)
        latest=None
        if not int(limit) and total:
            first,_,_=store.database.page({'limit':1},source=sid or '__missing__',record_id=detail_id)
            latest=lib.row(first[0],not compact) if first else None
        return {'ok':True,'items':[lib.row(k,not compact) for k in keys],'total':total,'offset':offset,'has_more':bool(int(limit) and end<total),'next_offset':end if int(limit) and end<total else None,'latest':latest,'index_epoch':lib.state['epoch'],'revisionIndex':lib.state.get('revisionIndex',0),'reset_at':store.index.get('reset_at',0)}
    Store.history_page=history_page

    def template_page(lib,root,q):
        lib.store.flush()
        if root is None:return {'ok':True,'templates':[],'items':[],'total':0,'next_offset':None,'index_epoch':lib.state['epoch']}
        search=str(q.get('search','')).strip().casefold()
        sources={sid:s for sid,s in lib.state['sources'].items() if s.get('state')=='active' and Path(s['owner']['directory'])==root and search in str(s.get('name') or s['owner']['path']).casefold()}
        counts={sid:(count,last or 0) for sid,count,last in lib.store.database.connection.execute("SELECT source_id,count(*),max(requested) FROM assets WHERE state='active' GROUP BY source_id")}
        ordered=sorted(sources,key=(lambda sid:(str(sources[sid].get('name','')).casefold(),sid)) if q.get('sort')=='name' else (lambda sid:(-max(counts.get(sid,(0,0))[1],sources[sid].get('lastWork',0)),str(sources[sid].get('name','')).casefold(),sid)))
        offset=max(0,int(q.get('offset',0)));limit=max(1,min(48,int(q.get('limit',48))));result=[]
        for sid in ordered[offset:offset+limit]:
            s=sources[sid];owner=s['owner'];p=root/owner['path'];missing=not p.is_file();doc=s.get('document',False);url=''
            if doc or missing:
                # Only a representative is needed, not every child's metadata.
                candidates,_,_=lib.store.database.page({'limit':1,'filter':'favorites'},source=sid)
                if not candidates:candidates,_,_=lib.store.database.page({'limit':1},source=sid)
                if candidates:
                    item=lib.row(candidates[0]);url=item['url'] if item['fileStatus']=='available' else ''
            else:url='/api/library/source?'+bridge.urllib.parse.urlencode({'sourceIndex':sid})
            count,last=counts.get(sid,(0,0));result.append({'sourceRegistry':sid,'owner':copy.deepcopy(owner),'name':s.get('name') or p.name,'path':owner['path'],'count':count,'lastWork':max(last,s.get('lastWork',0)),'document':bool(doc),'missingIndex':missing,'archived':missing,'url':url})
        end=offset+len(result)
        return {'ok':True,'templates':result,'items':[],'total':len(ordered),'next_offset':end if end<len(ordered) else None,'index_epoch':lib.state['epoch'],'revisionIndex':lib.state.get('revisionIndex',0),'reset_at':lib.store.index.get('reset_at',0)}
    Registry.template_page=template_page

    def reconcile(lib):
        report={'available':0,'relinked':0,'missing':0,'unavailable':0,'deleted':0,'ambiguous':0};pending=[];sizes=set();catalog={};occupied=set()
        for key,a in lib.state['assets'].items():
            item=lib.row(key)
            if lib.healthLibrary(item)=='unavailable':report['unavailable']+=1;continue
            if a.get('metadataOnly'):report['missing']+=1;continue
            try:
                lib.file(item);report['available']+=1;occupied.add(a.get('location'));continue
            except FileNotFoundError:pass
            ident=a.get('identity') or {}
            if not ident.get('md5'):report['missing']+=1;continue
            pending.append((key,a));sizes.add(ident.get('size'))
        if pending:
            seen=set()
            for root in lib.store.roots().values():
                for folder,dirs,files in bridge.os.walk(root,followlinks=False):
                    dirs[:]=[d for d in dirs if not (Path(folder)/d).is_symlink()]
                    for name in files:
                        p=Path(folder)/name
                        if p.suffix.lower() not in bridge.IMAGE_EXTENSIONS_ or str(p) in occupied or str(p) in seen:continue
                        seen.add(str(p))
                        try:
                            if p.stat().st_size not in sizes or p.is_symlink():continue
                            ident=lib.store.identity(p);trash=p.is_relative_to(root/'_Delete-Image')
                            catalog.setdefault((ident['md5'],ident['size'],trash),[]).append((p,ident))
                        except OSError:continue
            # Reserve every chosen location; equal-content records must not silently share it.
            claims={}
            for key,a in pending:
                ident=a['identity'];matches=catalog.get((ident['md5'],ident.get('size'),a.get('state')=='trash'),[])
                if len(matches)==1:claims.setdefault(str(matches[0][0]),[]).append((a,matches[0]))
                else:
                    report['missing']+=1
                    if len(matches)>1:report['ambiguous']+=1
            for location,claim in claims.items():
                if len(claim)!=1:report['ambiguous']+=len(claim);report['missing']+=len(claim);continue
                a,(p,ident)=claim[0];a.update(location=str(p),identity=ident);report['relinked']+=1
        lib.save()
        return {'ok':True,'report':report,'errors':[],'index_epoch':lib.state['epoch']}
    Registry.reconcileLibrary=reconcile
