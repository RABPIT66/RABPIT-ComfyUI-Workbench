"""Bundle a pinned Mexes Danbooru taxonomy snapshot for offline tag result grouping."""
import csv,hashlib,io,json,urllib.request
from collections import Counter
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
REVISION='60652e06f1b50af7ab3ab0f13c63e7082fdfd9e3'
SOURCE='https://huggingface.co/datasets/Mexes/danbooru-tag-taxonomy'
EXPECTED_BLOB='f9338d0ff247bf620ec211d00cd9599ca430c0e8'
EXCLUDED_BODY_TAGS={'pointy ears','flat chest','collarbone','breasts','long pointy ears'}
def norm(value):return ' '.join(value.replace('_',' ').lower().split())
def main():
 path=ROOT/'build/wd-category-tables-20261207/tags.csv';path.parent.mkdir(parents=True,exist_ok=True)
 if path.is_file():raw=path.read_bytes()
 else:
  with urllib.request.urlopen(SOURCE+'/resolve/'+REVISION+'/tags.csv',timeout=60) as response:raw=response.read()
  path.write_bytes(raw)
 assert hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()==EXPECTED_BLOB,'Source checksum mismatch'
 rows=list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
 slots=sorted({row['slot'] for row in rows if row['status']=='approved' and not row['slot'].endswith(':unclassified')})
 index={slot:i for i,slot in enumerate(slots)};tags={};aliases={}
 for row in rows:
  k=norm(row['tag'])
  tags[k]=-1 if k in EXCLUDED_BODY_TAGS else (index.get(row['slot'],-1) if row['status']=='approved' else -1)
 for row in rows:
  canonical=norm(row['tag'])
  for value in row['aliases'].split(','):
   alias=norm(value)
   if not alias or alias in tags:continue
   if alias in aliases and aliases[alias]!=canonical:aliases[alias]=''
   else:aliases[alias]=canonical
 aliases={alias:tag for alias,tag in aliases.items() if tag}
 data={'version':1,'source':SOURCE,'revision':REVISION,'license':'CC-BY-4.0',
       'licenseUrl':'https://creativecommons.org/licenses/by/4.0/',
       'attribution':['Mexes — Danbooru Tag Taxonomy (classification)','Danbooru — tag names and aliases'],
       'changes':'Normalized keys; reduced to approved slots/review flags and alias lookup. Korean display labels are supplied by Workbench.',
       'rows':len(rows),'statuses':dict(Counter(row['status'] for row in rows)),'slots':slots,'tags':tags,'aliases':aliases}
 output=ROOT/'assets/json/wd_tag_taxonomy.json';output.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
 print(json.dumps({'output':str(output),'rows':len(rows),'statuses':data['statuses'],'slots':slots,'aliases':len(aliases),'bytes':output.stat().st_size},ensure_ascii=False),flush=True)
if __name__=='__main__':main()
