const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const base=fs.readFileSync('system/src/core/bootstrap.js','utf8'),view=fs.readFileSync('system/src/core/pose-viewer.js','utf8'),data=JSON.parse(fs.readFileSync('assets/json/pose_catalog.json','utf8')),dictionary=JSON.parse(fs.readFileSync('assets/json/tag_dictionary.json','utf8'));
const html=fs.readFileSync('index.html','utf8'),embedded=JSON.parse(html.match(/<script type="application\/json" id="poseCatalogData">([\s\S]*?)<\/script>/)[1]);assert.deepEqual(embedded,data);
const c=vm.createContext({document:{getElementById:()=>({textContent:JSON.stringify(embedded)})},normalizeTag:s=>s.toLowerCase().replaceAll('_',' ').trim()});
for(const name of ['EXAMPLE_POSE_DATA','EXAMPLE_POSE_CATALOG','EXAMPLE_POSE_ALIASES','EXAMPLE_POSE_GROUPS','EXAMPLE_CODE_META'])vm.runInContext(base.split('\n').find(l=>l.includes('const '+name+' = ')),c);
for(const name of ['selectExampleCatalogCode','getExampleStandalonePoseCode','getExamplePositionCode','isValidExampleBase','exampleAssetBases'])vm.runInContext(view.split('\n').find(l=>l.startsWith('function '+name+'(')),c);
vm.runInContext(view.slice(view.indexOf('function getExampleCodePrefixFromName'),view.indexOf('function clearExampleAssetCaches')),c);
assert.equal(data.poses.length,67);assert.equal(new Set(data.poses.map(p=>p.code)).size,67);assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(EXAMPLE_POSE_CATALOG)',c)),data.poses);
assert.deepEqual(data.groups.map(g=>g[1]),['Base자세','선 자세','앉은 자세','누운 자세','띄운 자세','선 체위','앉은 체위','누운 체위']);
const meta=JSON.parse(vm.runInContext('JSON.stringify(EXAMPLE_CODE_META)',c));
for(const row of data.poses){const tags=new Set(row.tags);const result=row.code[0]==='X'?c.getExamplePositionCode(tags):c.getExampleStandalonePoseCode(tags);assert.equal(result,row.code,row.tags.join(' + '));assert.equal(Object.keys(meta).filter(k=>k.startsWith(row.code+'_A')).length,12);}
for(const [old,next]of Object.entries(data.aliases)){assert.equal(c.getExampleCodePrefixFromName(old+'_A11.png'),next+'_A11');assert.equal(c.getExampleCodePrefixFromName(next+'_A11_detail.txt'),next+'_A11');assert(c.exampleAssetBases(next+'_A11').includes(old+'_A11'));}
const rows=Object.fromEntries(dictionary.groups.find(g=>g.id==='basic').subgroups.map(s=>[s.key,{tags:s.tags.map(t=>t.tag)}]));
assert(rows.detail_sitting.tags.includes('frogtie'));assert(!rows.pose_correction.tags.includes('frogtie'));assert(rows.pose_correction.tags.includes('upside-down'));assert(!rows.detail_lying.tags.includes('upside-down'));assert(!rows.solo_pose.tags.includes('lying'));for(const tag of ['straddling','sitting backwards'])assert(rows.detail_sitting.tags.includes(tag));assert(rows.detail_carry.tags.includes('full nelson'));
assert(data.poses.some(p=>p.code==='S141'&&p.tags.join(' + ')==='squatting + frogtie'));
const requested=['squatting','kneeling','sitting','cowgirl position','reverse cowgirl position'];for(const tag of requested)for(const leaning of ['leaning forward','leaning back'])assert(data.poses.some(p=>p.tags.join(' + ')===tag+' + '+leaning));assert(!data.poses.some(p=>p.tags.join(' + ')==='reverse suspended congress + full nelson'));
const legacy=JSON.parse(fs.readFileSync('assets/js/tag-dictionary.js','utf8').split('window.TaggerBundledData["tag_dictionary.json"]=')[1].replace(/;\s*$/,''));assert.deepEqual(legacy,dictionary);
console.log('PASS 67 poses × 12 angles, unique codes, complete combination resolution, removed-code rejection and preserved legacy aliases, requested dictionary moves and bundled parity');

for(const row of data.poses){assert(!/^S[56]0[0-9]$/.test(row.code),'Unclassified number '+row.code);if(row.tags.length>1&&row.code.startsWith('S')){const parent=data.poses.find(p=>p.tags.length===1&&p.tags[0]===row.tags[0]);if(parent)assert.equal(row.code.slice(0,3),parent.code.slice(0,3),row.tags.join(' + '));}}
assert.equal(data.poses.find(p=>p.tags.join(' + ')==='standing + twisted torso').code,'S115');assert.equal(data.poses.find(p=>p.tags.join(' + ')==='on stomach').code,'S330');

assert(!JSON.stringify(dictionary).includes('sitting on lap'));assert(!data.poses.some(p=>p.group==='special'||p.code.startsWith('T')));assert(!Object.keys(data.aliases).some(k=>k.startsWith('T')));
for(const tag of ['straddling','full nelson','leaning forward','leaning back','standing sex','dildo riding','squatting cowgirl position'])assert(JSON.stringify(dictionary.groups).includes('"tag":"'+tag+'"'),tag+' tag lost');
for(const name of ['standing sex','dildo riding','squatting cowgirl position'])for(const lean of ['leaning forward','leaning back'])assert(!data.poses.some(p=>p.tags.join(' + ')===name+' + '+lean));
assert.equal(data.poses.find(p=>p.code==='S331').tags.join(' + '),'on stomach + the pose');for(const code of ['T120','T122','T211','T212','S128','S1210','S122','X131','X132','X241','X242','X231','X232','X261'])assert.equal(c.getExampleCodePrefixFromName(code+'_A11.png'),'');
const verdictRows=JSON.parse(fs.readFileSync('assets/json/pose_compatibility.json','utf8'));assert.equal(verdictRows.length,804);assert.equal(verdictRows.filter(row=>row.verdict.toLowerCase()==='x').length,61);
for(const row of verdictRows)if(row.verdict.toLowerCase()==='x'){assert.equal(meta[row.code].c,'incompatible');assert.equal(meta[row.code].n,'호환불가');}
