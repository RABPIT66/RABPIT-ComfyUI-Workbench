const assert=require('node:assert/strict'),{dictionary}=require('./check_taxonomy.cjs');
const wanted={people:['여성','남성','관계','기타 생물','치비'],
basic:['Base 자세','세부(서기)','세부(앉기)','세부(눕기)','세부(들기)','자세 보정','성적 체위','기본 앵글','상하 앵글','1인칭 앵글'],
limbs:['팔 형태','한 팔 형태','잡기/기대기','다리 형태','발 형태','기타'],
expression_view:['표정 분위기','눈 모양','눈 효과','입 모양','입 효과','시선','얼굴 방향','홍조','눈썹','효과','가리기','말풍선'],
genitals:['여성기','남성기','애널','음핵/요도','체액(성기)','정액','장난감','내부묘사','피어싱'],
torso:['유두(형태)','유두(행위)','가슴(형태)','가슴(행위)','모유','복부(형태)','복부(행위)','겨드랑이'],
clothing:['일반 복장','반나체 복장','속옷(상의)','속옷(하의)','속옷 상태'],
bondage:['구속 형태','입 구속','손 구속','발 구속','온몸 구속','구속부위','상처','기타 소품'],
tentacles:['촉수(형태)','촉수(행위)','부가 효과'],special:['프레이밍','포커싱','크롭','실내 배경','실외 배경','조명(광원)','조명(시간)']};
for(const [key,labels]of Object.entries(wanted))assert.deepEqual(dictionary.groups.find(g=>g.id===key).subgroups.map(s=>s.name),labels,key);
for(const [block,keys]of Object.entries({basic:['basic_angle'],limbs:['legs','limb_misc'],expression_view:['gaze','blush'],genitals:['genital_effects','toys'],torso:['abdomen','armpits'],clothing:['underwear_upper'],bondage:['mouth','bound_parts_detail'],special:['indoor_background','lighting']}))for(const key of keys)assert(dictionary.groups.find(g=>g.id===block).subgroups.find(s=>s.key===key).separatorBefore);
console.log('PASS canonical category order and retained section separators');
