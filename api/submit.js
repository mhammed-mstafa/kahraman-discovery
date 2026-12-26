import { getDb } from '../lib/db.js';
import { readContact } from '../lib/contact.js';
import { createHash,timingSafeEqual } from 'node:crypto';
import { validate,SCHEMA_VERSION } from '../lib/validate.js';
const hash=s=>createHash('sha256').update(s).digest('hex');
const equal=(a,b)=>typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
async function sendAdminNotification(submissionId){
 const apiKey=process.env.RESEND_API_KEY;
 if(!apiKey)return false;
 const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json','Idempotency-Key':'kahraman-'+submissionId},body:JSON.stringify({from:'Kahraman Discovery <notifications@muhamed-mustafa.dev>',to:['info@muhamed-mustafa.dev'],subject:'إرسال جديد في استبيان كهرمان',text:'وصل رد جديد على استبيان إعادة تصميم متجر كهرمان. افتح لوحة الإدارة لمراجعة الإجابات: https://kahraman-discovery.vercel.app/admin'}),signal:AbortSignal.timeout(6000)});
 if(!response.ok)throw Error('resend_'+response.status);
 return true;
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,error:'method_not_allowed'})}
 if(!req.headers['content-type']?.includes('application/json'))return res.status(415).json({ok:false,error:'unsupported_type'});
 // Live end-to-end testing uses a separate collection; public submissions need no authentication.
 const testHeader=req.headers['x-discovery-test'];
 const isTest=typeof testHeader==='string'&&equal(hash(testHeader),process.env.TEST_INVITE_HASH);
 let payload,responses;
 try{
  if(typeof req.body==='string'){if(req.body.length>65000)throw Error('too large');payload=JSON.parse(req.body)}
  else{if(JSON.stringify(req.body).length>65000)throw Error('too large');payload=req.body}
  responses=validate(payload);
 }catch{return res.status(400).json({ok:false,error:'invalid_form'})}
 try{
  const db=await getDb();const col=db.collection(isTest?'test_submissions':'responses');
  const document={_id:payload.responseId,project:'kahraman-redesign',schemaVersion:SCHEMA_VERSION,submittedAt:new Date(),respondent:{name:payload.respondent.name.trim(),company:payload.respondent.company.trim()},responses};
  let inserted=false;
  try{await col.insertOne(document);inserted=true}
  catch(e){if(e.code!==11000)throw e; // Only an exact retry receives success; do not overwrite earlier answers.
   const prior=await col.findOne({_id:payload.responseId},{projection:{responses:1,respondent:1}});
   if(JSON.stringify(prior?.responses)!==JSON.stringify(responses)||JSON.stringify(prior?.respondent)!==JSON.stringify(document.respondent))return res.status(409).json({ok:false,error:'already_submitted'});
  }
  if(inserted&&!isTest){try{await sendAdminNotification(document._id)}catch(e){console.error('Admin notification email failed:',e?.name,e?.message?.slice(0,80)||'')}}
  let contact;try{contact=await readContact(db)}catch{contact={enabled:false,fields:[]}}
  return res.status(200).json({ok:true,contact:contact.enabled?{enabled:true,fields:contact.fields}:{enabled:false,fields:[]}});
 }catch(e){console.error('MongoDB submission failed:',e?.name,e?.code??'');return res.status(503).json({ok:false,error:'storage_unavailable'})}
}
