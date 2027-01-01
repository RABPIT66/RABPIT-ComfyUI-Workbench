const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const dictionary=JSON.parse(fs.readFileSync('assets/json/tag_dictionary.json','utf8'));
const context=vm.createContext({window:{},structuredClone,Map,Set,TAG_DICTIONARY_SCHEMA_ID:dictionary.schemaId,
  TAG_RENAMES:{},userSettings:{displayUnderscores:false,translateTags:false,enableAdvancedTags:true},
  allSearchableTagsCache:null,dictionarySearchSource:null,dictionarySearchIndex:null,
  preparedSearchItems:new WeakMap(),lastSearchQuery:null,lastPreparedQuery:null,
  visibleTagLabelGroups:null,visibleTagLabelIndex:new Map(),TAG_KOR_TRANSLATIONS:{},
  tagImageGradeSource:null,tagImageGradeIndex:new Map(),TAG_UI_TO_PROMPT_TAG:new Map()});
for(const file of ['assets/js/tag-dictionary.js','system/src/data/tag-contexts.js',
  ...['dictionary','rendering','prompt-composition','recommendations'].map(x=>'system/src/core/'+x+'.js')]) {
  vm.runInContext(fs.readFileSync(file,'utf8'),context,{filename:file});
}
const plain=x=>JSON.parse(JSON.stringify(x));
assert.deepEqual(plain(context.window.TaggerBundledData['tag_dictionary.json']),dictionary);
context.TAG_DICTIONARY=context.validateTagDictionary(structuredClone(dictionary));
context.TAG_GROUPS=context.TAG_DICTIONARY.groups;
const bootstrap=fs.readFileSync('system/src/core/bootstrap.js','utf8');
const mapsStart=bootstrap.indexOf('    const TAG_GROUP_BY_NORM = new Map();');
const mapsEnd=bootstrap.indexOf("    TAG_GROUP_BY_NORM.set('uncensored','genital_parts');",mapsStart)+"    TAG_GROUP_BY_NORM.set('uncensored','genital_parts');".length;
assert(mapsStart>0&&mapsEnd>mapsStart);
vm.runInContext(bootstrap.slice(mapsStart,mapsEnd),context);
const blockConfig=Object.fromEntries(Object.entries(context.TAG_DICTIONARY.assembly.blocks).map(([key,block])=>[key,
  {label:block.label,groups:block.rows.map(row=>({key:row.key,label:row.label,matchers:[row.matcher]}))}]));
context.ASSEMBLY_BLOCK_RECOMMENDATION_CONFIG=blockConfig;
const items=dictionary.groups.flatMap(group=>group.subgroups.flatMap(sub=>sub.tags));
const byTag=new Map(items.map(item=>[item.tag,item]));
assert.equal(dictionary.groups.length,12);assert.equal(items.length,730);assert.equal(byTag.size,730);
assert.equal(new Set(items.map(item=>item.id)).size,730);
assert(!dictionary.assembly.blocks,'no duplicate taxonomy persisted');
assert(!JSON.stringify(dictionary).includes('legacyLabels'));
assert(!JSON.stringify(dictionary).includes('specialBackground402'));
for(const group of dictionary.groups){
  assert(group.title&&group.subgroups.length);
  assert(!group.sections&&!group.headerTags&&!group.tags);
  for(const sub of group.subgroups){
    assert(sub.key&&sub.name&&Array.isArray(sub.tags));
    for(const tag of sub.relatedTags||[])assert(byTag.has(tag),'resolved cross-list reference '+tag);
  }
}
for(const item of items){
  assert(item.search_tags.length,'aliases: '+item.tag);
  assert(Number.isInteger(item.grade)&&item.grade>=1&&item.grade<=4);
}
const match=(tag,block,sub)=>context.tagMatchesAnyBlockMatcher(tag,[context.TAG_DICTIONARY.assembly.blocks[block].rows.find(row=>row.key===sub).matcher]);
for(const [tag,block,sub]of [['arms up','limbs','arms'],['straddling','basic','detail_sitting'],
  ['lying','basic','detail_lying'],['presenting own body','basic','pose_correction'],
  ['take your pick','basic','pose_correction'],['suspension','basic','detail_carry'],
  ['full nelson','basic','detail_carry'],['1girl','people','female_age'],['5boys','people','male_age'],
  ['closed eyes','expression_view','eyes'],['open mouth','expression_view','mouth'],
  ['catheter','genitals','toys'],['gaping','genitals','female'],['gaping','genitals','anal'],
  ['nipple stimulation','interaction','fingering'],['nipple stimulation','torso','nipple_action'],
  ['milking machine','genitals','toys'],['milking machine','torso','milk'],
  ['arm support','limbs','arms'],['arm support','limbs','support_grip']])assert(match(tag,block,sub),[tag,block,sub].join('/'));
// The old HUD and single-choice matchers must still address the same tags.
for(const [tag,matcher]of [['arms up',{groupId:'arm_pose'}],['kneeling',{groupId:'pose_simple',sectionTitle:'일반 자세'}],
  ['from behind',{groupId:'angle_meta',bundleLabelIncludes:'좌우 앵글'}],
  ['pussy',{groupId:'genital_parts',bundleKey:'female_genital'}],
  ['background-forest',{groupId:'scene_background',sectionKey:'outdoor'}]])assert(context.tagMatchesContext(tag,matcher),'legacy HUD match '+tag);
assert.equal(context.getGroupIdForTag('arms up'),'arm_pose','statistical bucket stable');
assert.equal(context.getGroupIdForTag('background-forest'),'scene_background');
assert.equal(context.getBlockKeyForCategoryTarget({groupId:'limbs'}),'limbs');
assert.equal(context.getBlockKeyForCategoryTarget({groupId:'arm_pose'}),'limbs');
assert.equal(context.getTagImageGrade('catheter'),4);
assert.equal(context.getTagImageGrade('1girl'),1);
assert.equal(context.getTagImageGrade('closed eyes'),1);
assert.equal(context.getPersonCountDefinitions().length,2);
const searchable=context.getAllSearchableTags();
assert.equal(searchable.length,730);
assert.equal(new Set(searchable.map(item=>context.normalizeTag(item.tag))).size,730);
// Use the real search scorer, including phonetic and related keyword queries.
for(const [tag,query]of [['straddling','스트래들링'],['sitting backwards','거꾸로 앉기'],['full nelson','넬슨 홀드'],
  ['pee pad','피패드'],['metal collar','금속 초커'],['claw mark','할퀸 자국'],['streaming tears','스트리밍 티어즈']]){
  const item=byTag.get(tag);
  const result={tag,searchNames:[tag,item.kor_label],searchAliases:item.search_tags,searchContext:[]};
  assert(context.getSearchMatchRank(result,query)>=0,tag+' / '+query);
}
// Both JSON and bundled browser routes validate the new schema and generate identical UI rows.
const loaded=context.validateTagDictionary(context.prepareTagDictionary(structuredClone(dictionary)));
assert.deepEqual(plain(loaded.assembly.blocks),plain(context.TAG_DICTIONARY.assembly.blocks));
assert(loaded.assembly.blocks.people.fixed&&loaded.assembly.blocks.basic.fixed);
assert.equal(loaded.assembly.blocks.basic.rows.find(row=>row.key==='basic_angle').matcher.tags.join('|'),
  'three quarter view|from behind|from side|straight-on');
for(const mutate of [d=>d.groups[0].subgroups[0].tags.push(d.groups[0].subgroups[0].tags[0]),
 d=>d.groups[0].subgroups[0].tags[0].grade=0,
 d=>d.groups[0].subgroups[0].relatedTags=['missing definition']]){
  const broken=structuredClone(dictionary);mutate(broken);assert.throws(()=>context.validateTagDictionary(broken));
}
// The actual dependency pass must still include dependencies and obey the OFF toggle.
Object.assign(context,{currentAutoPromptItems:[],promptPreview:{dataset:{}}});
context.window.__taggerCoreReady=true;
const runtime=fs.readFileSync('system/src/features/workspace/runtime-patch.js','utf8');
const end=runtime.indexOf('  // Keep dependency bundle sources visible');
vm.runInContext(runtime.slice(0,end)+'window.applyTestDependencies=applyForcedDependenciesToPromptItems;})();',context);
for(const tag of ['arched back','screaming','slime sex','background-forest']){
  context.currentAutoPromptItems=[{raw:tag,formatted:tag,kind:'custom'}];
  context.window.applyTestDependencies();
  assert.deepEqual(plain(context.currentAutoPromptItems[0].bundleTags),[tag,...byTag.get(tag).forcedDependencies]);
}
context.window.__dependencies={enabled:()=>false};
context.currentAutoPromptItems=[{raw:'arched back',formatted:'arched back',kind:'custom'}];
context.window.applyTestDependencies();assert.equal(context.currentAutoPromptItems[0].kind,'custom');
// The clothing picker and background bundle restore both consume the native tree.
context.norm=context.normalizeTag;context.sport=new Set(['buruma','leotard']);context.costume=new Set(['maid']);
const clothing=fs.readFileSync('system/src/features/dictionary/clothing-forms.js','utf8');
const garments=clothing.split('\n').find(line=>line.startsWith('function garments()'));
vm.runInContext(garments,context);
const outfits=context.garments();assert(outfits.length>20);assert(outfits.some(item=>item.tag==='dress'));
assert(!outfits.some(item=>['nun','nude','completely nude'].includes(item.tag)||item.tag.startsWith('naked')));
const delimiter=fs.readFileSync('system/src/features/workspace/bundle-delimiter-runtime.js','utf8');
const restore=delimiter.slice(delimiter.indexOf('  function recoverBackgroundMain('),delimiter.indexOf('  function logicalTagsFromBundles('));
vm.runInContext(restore,context);
const background=byTag.get('background-forest');
assert.equal(context.recoverBackgroundMain([background.promptTag,...background.forcedDependencies]),'background-forest');
console.log('PASS three-level taxonomy, all 730 tags, unique identities, references, native UI rows, old HUD matchers, unchanged statistical buckets, search aliases, image grades, count controls, dependencies and JSON/browser parity');
module.exports={context,dictionary,byTag,match};
