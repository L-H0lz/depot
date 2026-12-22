// Prüft firestore.rules im Emulator, mit denselben REST-Aufrufen wie die App
const {test,expect,FIRESTORE,firestore,docPath}=require('./helpers');
const {randomUUID}=require('crypto');

test.beforeAll(()=>{if(!FIRESTORE)throw Error('Firestore-Emulator läuft nicht: bitte mit „npm test“ starten')});

const text=s=>({stringValue:s});
const write=async(who,path,fields)=>(await firestore(who,'PATCH',path,{body:{fields}})).status;
const read=async(who,path)=>(await firestore(who,'GET',path)).status;
const remove=async(who,path)=>(await firestore(who,'DELETE',path)).status;
const OK=200,DENIED=403;
let me,other;
test.beforeEach(()=>{me='u'+randomUUID();other='u'+randomUUID()});

for(const [name,sub,field] of [['Positionen',undefined,'pos'],['Watchlist','watch','json'],['Depotverlauf','hist','json']]){
 test(name+': nur das eigene Konto hat Zugriff',async()=>{
  const path=docPath(me,sub);
  expect(await write(me,path,{[field]:text('[]')})).toBe(OK);
  expect(await write(me,path,{[field]:text('[1]')})).toBe(OK);
  expect(await read(me,path)).toBe(OK);
  for(const who of [other,null]){
   expect(await read(who,path)).toBe(DENIED);
   expect(await write(who,path,{[field]:text('[]')})).toBe(DENIED);
   expect(await remove(who,path)).toBe(DENIED);
  }
  expect(await remove(me,path)).toBe(OK);
 });

 test(name+': nur das erwartete Feld als Text in erlaubter Größe',async()=>{
  const path=docPath(me,sub),max=field==='pos'?200000:900000;
  expect(await write(me,path,{[field]:text('[]'),extra:text('x')})).toBe(DENIED);
  expect(await write(me,path,{falsch:text('[]')})).toBe(DENIED);
  expect(await write(me,path,{[field]:{integerValue:'1'}})).toBe(DENIED);
  expect(await write(me,path,{[field]:text('x'.repeat(max))})).toBe(DENIED);
  expect(await write(me,path,{[field]:text('x'.repeat(max-1))})).toBe(OK);
 });
}

test('Alles andere ist gesperrt',async()=>{
 expect(await write(me,docPath(me,'sonstiges'),{json:text('[]')})).toBe(DENIED);
 expect(await write(me,'fremd/'+me,{pos:text('[]')})).toBe(DENIED);
 expect(await read(me,'users')).toBe(DENIED);
});
