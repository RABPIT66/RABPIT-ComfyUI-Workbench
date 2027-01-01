const assert=require('node:assert/strict'),{dictionary,byTag,match}=require('./check_taxonomy.cjs');
for(const tag of ['averting eyes','upturned eyes','streaming tears']){assert(match(tag,'expression_view','eye_effects'));assert(!match(tag,'expression_view','gaze'));}
for(const tag of ['looking inside','looking outside','covered eyes','covered mouth','overlighting','pushing','pushing away','on floor','cum','faceless','drugged','whip'])assert(!byTag.has(tag),tag);
assert(match('vibrator on nipple','genitals','toys'));assert(!match('vibrator on nipple','torso','nipple_action'));
for(const tag of ['covering own eyes','covering own mouth'])assert(match(tag,'expression_view','covering'));
for(const tag of ['slap mark','claw mark'])assert(match(tag,'bondage','wounds'));
assert.deepEqual(byTag.get('slime sex').forcedDependencies,['slime (substance)']);
assert(match('struggling','limbs','limb_misc'));assert(!dictionary.groups.find(g=>g.id==='limbs').subgroups.some(s=>s.key==='pushing'));
assert(match('metal collar','animal','collars'));assert(byTag.get('cervix').advanced);
console.log('PASS retained requested moves, removals, dependency and LoRA flag');
