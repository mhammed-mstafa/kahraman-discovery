import { createHmac,randomBytes,scrypt as scryptCallback,timingSafeEqual,createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { getDb } from '../lib/db.js';
import { readContact,writeContact,validateContact } from '../lib/contact.js';
const scrypt=promisify(scryptCallback);
const COOKIE='__Host-kahraman_admin';
const SESSION_SECONDS=12*60*60;
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const signature=v=>createHmac('sha256',process.env.ADMIN_SESSION_SECRET).update(v).digest('base64url');
function session(){
 const body=Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+SESSION_SECONDS,nonce:randomBytes(16).toString('hex')})).toString('base64url');
 return body+'.'+signature(body);
}
function isAuthenticated(req){
 try{
  const cookie=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='));
  if(!cookie)return false;
  const token=cookie.slice(COOKIE.length+1);
  const [body,sig,...extra]=token.split('.');
  if(!body||!sig||extra.length||!equal(signature(body),sig))return false;
  const obj=JSON.parse(Buffer.from(body,'base64url').toString());
  return Number.isInteger(obj.exp)&&obj.exp>Math.floor(Date.now()/1000);
 }catch{return false}
}
const setCookie=(res,value,maxAge)=>res.setHeader('Set-Cookie',COOKIE+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+maxAge);
const fail=(res,code,error)=>res.status(code).json({ok:false,error});
function sameOrigin(req){
 const origin=req.headers.origin;
 return !origin||origin==='https://'+req.headers.host||origin==='http://'+req.headers.host;
}
async function login(req,res){
 if(!sameOrigin(req))return fail(res,403,'forbidden');
 let body;
 try{body=typeof req.body==='string'?JSON.parse(req.body):req.body;if(typeof body.username!=='string'||typeof body.password!=='string'||body.username.length>100||body.password.length>200)throw Error()}catch{return fail(res,400,'invalid_credentials')}
 const db=await getDb();
 const limits=db.collection('admin_login_attempts');
 // One short fixed window per client address; never store the raw address.
 const source=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();
 const bucket=Math.floor(Date.now()/900000);
 const id=createHmac('sha256',process.env.ADMIN_SESSION_SECRET).update(source+':'+bucket).digest('hex');
 await limits.createIndex({expiresAt:1},{expireAfterSeconds:0});
 let attempt;
 try{attempt=await limits.findOneAndUpdate({_id:id},{$inc:{attempts:1},$setOnInsert:{expiresAt:new Date((bucket+2)*900000)}},{upsert:true,returnDocument:'after'})}
 catch(e){if(e.code!==11000)throw e;attempt=await limits.findOneAndUpdate({_id:id},{$inc:{attempts:1}},{returnDocument:'after'})}
 if(attempt?.attempts>5){res.setHeader('Retry-After',String(900-Math.floor(Date.now()/1000)%900));return fail(res,429,'too_many_attempts')}
 const [salt,expected]=String(process.env.ADMIN_PASSWORD_HASH||'').split(':');
 if(!salt||!expected)throw Error('admin configuration');
 const actual=(await scrypt(body.password,Buffer.from(salt,'hex'),64)).toString('hex');
 if(!equal(body.username,process.env.ADMIN_USERNAME)||!equal(actual,expected))return fail(res,401,'invalid_credentials');
 await limits.deleteOne({_id:id});
 setCookie(res,session(),SESSION_SECONDS);
 return res.status(200).json({ok:true});
}
const regexEscape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function isTest(req){const t=req.headers['x-discovery-test'];return typeof t==='string'&&equal(createHash('sha256').update(t).digest('hex'),process.env.TEST_INVITE_HASH)}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store, private');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(!process.env.ADMIN_SESSION_SECRET||!process.env.ADMIN_PASSWORD_HASH||!process.env.ADMIN_USERNAME)return fail(res,503,'unavailable');
 const action=String(req.query?.action||'');
 try{
  if(req.method==='POST'){
   if(!req.headers['content-type']?.includes('application/json'))return fail(res,415,'unsupported_type');
   if(action==='login')return await login(req,res);
   if(action==='logout'){if(!sameOrigin(req))return fail(res,403,'forbidden');setCookie(res,'',0);return res.status(200).json({ok:true})}
   if(action==='settings'){
    if(!sameOrigin(req))return fail(res,403,'forbidden');
    if(!isAuthenticated(req))return fail(res,401,'unauthorized');
    let value;try{const body=typeof req.body==='string'?JSON.parse(req.body):req.body;value=validateContact(body)}catch{return fail(res,400,'invalid_settings')}
    const settings=await writeContact(await getDb(),value);return res.status(200).json({ok:true,settings});
   }
   if(action==='delete'){
    if(!sameOrigin(req))return fail(res,403,'forbidden');
    if(!isAuthenticated(req))return fail(res,401,'unauthorized');
    let id;try{const body=typeof req.body==='string'?JSON.parse(req.body):req.body;id=String(body?.id||'');if(!/^[a-zA-Z0-9-]{10,80}$/.test(id))throw Error()}catch{return fail(res,400,'invalid_id')}
    const col=(await getDb()).collection(isTest(req)?'test_submissions':'responses');
    const result=await col.deleteOne({_id:id});
    if(!result.deletedCount)return fail(res,404,'not_found');
    return res.status(200).json({ok:true,deletedId:id});
   }
   return fail(res,400,'invalid_action');
  }
  if(req.method!=='GET'){res.setHeader('Allow','GET, POST');return fail(res,405,'method_not_allowed')}
  if(!isAuthenticated(req))return fail(res,401,'unauthorized');
  if(action==='session')return res.status(200).json({ok:true});
  if(action==='settings'){const settings=await readContact(await getDb());return res.status(200).json({ok:true,settings})}
  const col=(await getDb()).collection(isTest(req)?'test_submissions':'responses');
  if(action==='notifications'){
   const requested=Number(req.query?.since);
   const since=Number.isFinite(requested)&&requested>0?new Date(Math.min(requested,Date.now())):new Date();
   const filter={submittedAt:{$gt:since}};
   const [count,items]=await Promise.all([col.countDocuments(filter),col.find(filter,{projection:{respondent:1,submittedAt:1}}).sort({submittedAt:-1,_id:-1}).limit(10).toArray()]);
   return res.status(200).json({ok:true,count,items,now:Date.now(),emailConfigured:Boolean(process.env.RESEND_API_KEY&&process.env.EMAIL_FROM)});
  }
  if(action==='detail'){
   const id=String(req.query?.id||'');
   if(!/^[a-zA-Z0-9-]{10,80}$/.test(id))return fail(res,400,'invalid_id');
   const doc=await col.findOne({_id:id});
   if(!doc)return fail(res,404,'not_found');
   return res.status(200).json({ok:true,submission:doc});
  }
  if(action==='list'){
   const page=Math.min(10000,Math.max(1,parseInt(req.query?.page,10)||1));
   const search=String(req.query?.q||'').trim().slice(0,120);
   const filter=search?{$or:[{'respondent.name':{$regex:regexEscape(search),$options:'i'}},{'respondent.company':{$regex:regexEscape(search),$options:'i'}}]}:{};
   const size=25;
   const [total,matched,items]=await Promise.all([col.countDocuments({}),col.countDocuments(filter),col.find(filter,{projection:{respondent:1,submittedAt:1,schemaVersion:1}}).sort({submittedAt:-1,_id:-1}).skip((page-1)*size).limit(size).toArray()]);
   return res.status(200).json({ok:true,items,total,matched,page,size});
  }
  return fail(res,400,'invalid_action');
 }catch(e){console.error('Admin operation failed:',e?.name,e?.code??'');return fail(res,503,'unavailable')}
}
