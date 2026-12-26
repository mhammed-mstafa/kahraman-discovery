import schema from './schema.js';
export const SCHEMA_VERSION=3;
export function validate(payload) {
 if(!payload||typeof payload!=='object'||payload.project!=='kahraman-redesign'||payload.schemaVersion!==SCHEMA_VERSION||typeof payload.responseId!=='string'||!/^[a-zA-Z0-9-]{10,80}$/.test(payload.responseId)||!Array.isArray(payload.responses)||payload.responses.length!==schema.length)throw Error('invalid form');
 const name=payload.respondent?.name,company=payload.respondent?.company;
 if(typeof name!=='string'||name.trim().length<2||name.length>120||typeof company!=='string'||company.length>160)throw Error('invalid respondent');
 const byId=new Map();for(const r of payload.responses){if(!r||typeof r.questionId!=='string'||byId.has(r.questionId))throw Error('invalid question');byId.set(r.questionId,r)}
 return schema.map(q=>{
  const r=byId.get(q.id);if(!r||typeof r.note!=='string'||r.note.length>2000)throw Error('invalid note');
  let answer=r.answer,label;
  if(q.type==='single'){
   const option=q.options.find(o=>o.id===answer);if(q.required&&!option||answer!==null&&!option)throw Error('invalid selection');label=option?.label??null;
  }else if(q.type==='multi'){
   if(!Array.isArray(answer)||new Set(answer).size!==answer.length||answer.some(v=>!q.options.some(o=>o.id===v))||(q.required&&!answer.length)||(q.exclusive&&answer.includes(q.exclusive)&&answer.length!==1))throw Error('invalid selections');
   label=answer.map(v=>q.options.find(o=>o.id===v).label);
  }else{
   if(answer===null) answer='';if(typeof answer!=='string'||answer.length>3000)throw Error('invalid text');answer=answer.trim();label=answer;
  }
  return {questionId:q.id,question:q.title,answer,answerLabel:label,note:r.note.trim()};
 });
}
