const crypto=require('node:crypto');
const {promisify}=require('node:util'); const scrypt=promisify(crypto.scrypt);
const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
async function call(path,method='GET',body,extra={}){const r=await fetch(base+path,{method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',...extra},body:body===undefined?undefined:Buffer.isBuffer(body)?body:JSON.stringify(body)});if(!r.ok)throw Error('Storage or database request failed');return r.status===204?null:await r.json().catch(()=>null)}
const db=(q,m,b)=>call('/rest/v1/recaps'+q,m,b,{Prefer:'return=representation'});
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
const answers=a=>{if(!Array.isArray(a)||a.length!==20||a.some(x=>typeof x?.text!=='string'||x.text.length>500))throw fail('Invalid answers');return a.map(x=>({text:x.text,photos:[]}))};
async function hash(p,salt){return (await scrypt(p,salt,64)).toString('hex')}
async function auth(r,p){if(typeof p!=='string'||p.length>128)throw fail('Invalid password',403);const h=await hash(p,r.salt);if(!crypto.timingSafeEqual(Buffer.from(h,'hex'),Buffer.from(r.password_hash,'hex')))throw fail('Incorrect password',403)}
async function row(id){if(!validId(id))throw fail('Invalid ID');let [r]=await db('?id=eq.'+id+'&select=*');if(!r)throw fail('Recap not found',404);return r}
async function signed(path){const r=await call('/storage/v1/object/sign/recap-photos/'+path,'POST',{expiresIn:3600});return base+'/storage/v1'+r.signedURL}
module.exports=async(req,res)=>{res.setHeader('Cache-Control','no-store');if(req.method!=='POST')return res.status(405).end();try{if(!base||!key)throw fail('Server configuration missing',503);const d=typeof req.body==='string'?JSON.parse(req.body):req.body||{};let out;
if(d.action==='archive'){out=await db('?published=eq.true&listed=eq.true&select=id,name,theme,created_at&order=created_at.desc&limit=100')}
else if(d.action==='create'){let x=d.data||{};if(typeof x.name!=='string'||!x.name.trim()||x.name.length>24||typeof x.password!=='string'||x.password.length<8||x.password.length>128||!['pink','blue'].includes(x.theme))throw fail('Invalid name, password or theme');let id=crypto.randomUUID(),salt=crypto.randomBytes(16).toString('hex');await db('','POST',{id,name:x.name.trim(),theme:x.theme,listed:x.listed===true,answers:answers(x.answers),salt,password_hash:await hash(x.password,salt)});out={id}}
else {let r=await row(d.id);if(d.action==='get'){if(!r.published)throw fail('Recap not found',404);out={id:r.id,name:r.name,theme:r.theme,listed:r.listed,answers:await Promise.all(r.answers.map(async a=>({text:a.text,photos:await Promise.all(a.photos.map(signed))})))}}
else {await auth(r,d.password);let q='?id=eq.'+r.id;if(d.action==='photo'){if(r.published||!Number.isInteger(d.index)||d.index<0||d.index>=20||typeof d.photo!=='string'||d.photo.length>2500000)throw fail('Invalid photo');let a=r.answers[d.index],buf=Buffer.from(d.photo,'base64');if(a.photos.length>=3||buf.length<4||buf[0]!==255||buf[1]!==216||buf[buf.length-2]!==255||buf[buf.length-1]!==217)throw fail('Invalid JPEG');let path=r.id+'/'+crypto.randomUUID()+'.jpg';await call('/storage/v1/object/recap-photos/'+path,'POST',buf,{'Content-Type':'image/jpeg'});a.photos.push(path);await db(q,'PATCH',{answers:r.answers});out={ok:true}}
else if(d.action==='publish'){await db(q,'PATCH',{published:true});out={ok:true}}
else if(d.action==='edit'){let a=answers(d.answers);a.forEach((x,i)=>x.photos=r.answers[i].photos);await db(q,'PATCH',{answers:a,listed:d.listed===true});out={ok:true}}
else if(d.action==='delete'){let paths=r.answers.flatMap(a=>a.photos);if(paths.length)await call('/storage/v1/object/recap-photos','DELETE',{prefixes:paths});await db(q,'DELETE');out={ok:true}}
else throw fail('Unknown action')}}res.status(200).json(out)}
catch(e){
  console.error('RECAP API ERROR:', {
    name: e.name,
    message: e.message,
    cause: e.cause?.code || null
  });
  res.status(e.status || 500).json({
    error: e.status
      ? e.message
      : 'Server request failed. Check configuration and logs.'
  });
}};
