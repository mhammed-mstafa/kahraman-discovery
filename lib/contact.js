import { randomUUID } from 'node:crypto';
export const defaults={enabled:true,fields:[
 {id:'email',label:'البريد الإلكتروني',type:'email',value:'muhammed.mustafa.work@gmail.com'},
 {id:'whatsapp',label:'واتساب',type:'whatsapp',value:'(+20)1005323460'}
]};
export function validateContact(input){
 if(typeof input?.enabled!=='boolean'||!Array.isArray(input?.fields)||input.fields.length>20)throw Error('invalid settings');
 const used=new Set();
 const fields=input.fields.map(f=>{
  if(!f||typeof f.label!=='string'||typeof f.value!=='string'||!['text','email','whatsapp','phone','url'].includes(f.type))throw Error('invalid field');
  const label=f.label.trim(),value=f.value.trim();
  if(!label||label.length>60||!value||value.length>300)throw Error('invalid field');
  if(f.type==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw Error('invalid email');
  if(['whatsapp','phone'].includes(f.type)&&(!/^[+\d()\s-]{7,35}$/.test(value)||value.replace(/\D/g,'').length<7||value.replace(/\D/g,'').length>15||(value.match(/\+/g)||[]).length>1))throw Error('invalid phone');
  if(f.type==='url'){const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password)throw Error('invalid URL')}
  const id=typeof f.id==='string'&&/^[\w-]{1,80}$/.test(f.id)&&!used.has(f.id)?f.id:randomUUID();
  used.add(id);return {id,label,type:f.type,value};
 });
 return {enabled:input.enabled,fields};
}
export async function readContact(db){
 const saved=await db.collection('survey_settings').findOne({_id:'contact'});
 return saved?validateContact(saved):defaults;
}
export async function writeContact(db,input){
 const contact=validateContact(input);
 await db.collection('survey_settings').updateOne({_id:'contact'},{$set:{...contact,updatedAt:new Date()}},{upsert:true});
 return contact;
}
