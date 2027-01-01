const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const source=fs.readFileSync(path.join(root,'system/src/features/workspace/ownership-runtime.js'),'utf8').split(' // Owner identity')[0]+'\n})();';
const general=JSON.parse(fs.readFileSync(path.join(root,'assets/json/search_dictionary.json'),'utf8'));
const bobbles=general.find(row=>row.english_name==='hair_bobbles'),smile=general.find(row=>row.english_name==='smile');
const character=JSON.parse(fs.readFileSync(path.join(root,'assets/json/character_dictionary.json'),'utf8')).find(row=>row.english_name==='hatsune_miku');
function context(preloaded){
 const normal=value=>String(value||'').replace(/_/g,' ').trim().toLowerCase();
 const c={window:{__taggerCoreReady:true,__searchDictionaries:{stores:{general:{rows:preloaded?[bobbles,smile]:null},characters:{rows:preloaded?[character]:null}}}},document:{},userSettings:{},TAG_META_BY_NORM:new Map([['smile',{promptTag:'smile'}]]),TAG_DICTIONARY:{assembly:{blocks:{}}},normalizeTag:normal,canonicalTag:normal,retiredTag:()=>false,persistUserSettings:()=>{},getTagDetailDescription:()=>'',getVisibleLabelForTag:tag=>tag,useTranslatedLabels:()=>true};
 vm.createContext(c);vm.runInContext(source,c);return c.window.__dictionary;
}
for(const preloaded of [true,false]){
 const registry=context(preloaded);if(!preloaded){registry.register(bobbles);registry.register(character);registry.register(smile);}
 for(const name of ['hair_bobbles','hair bobbles']){const row=registry.meta(name);assert(row);assert.equal(row.kor,bobbles.korean_name);assert.equal(row.description,bobbles.description);}
 assert.equal(registry.meta('hatsune miku').description,character.description);
 assert.equal(registry.meta('smile'),undefined);assert.equal(registry.isInternal('smile'),true);
}
console.log('PASS shared external-card registry with dictionaries loaded before or after initialization; real hair bobbles translation/description, character metadata, normalized names and internal-card precedence');
