import {createHash} from 'node:crypto';
import {getStore} from '@netlify/blobs';
import {json,verifyTurnstile,clientIp} from './_shared.mjs';
import {validate,draft,polish,createDocx} from './_builder.mjs';
const limit=(key,d,max)=>Math.max(1,Math.min(max,Number(process.env[key])||d));
export default async request=>{
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 try{
  const reader=request.body?.getReader();if(!reader)return json({error:'Enter valid business details.'},400);let chunks=[],size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>180000){await reader.cancel();return json({error:'Your input is too large. Shorten your notes.'},413);}chunks.push(value);}let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return json({error:'Enter valid business details.'},400);}
  let input;try{input=validate(body);}catch(e){return json({error:e.message},400);}
  if(!await verifyTurnstile(body.turnstileToken,request))return json({error:'Please complete the security check and try again.'},403);
  const store=getStore('faq-generation-limits'),today=new Date().toISOString().slice(0,10),ipHash=createHash('sha256').update(clientIp(request)).digest('hex'),ipKey=`ip-${today}-${ipHash}`,globalKey=`global-${today}`;
  const [a,b]=await Promise.all([store.get(ipKey,{type:'json'}),store.get(globalKey,{type:'json'})]);if((a?.count||0)>=limit('DAILY_PER_IP_LIMIT',3,30)||(b?.count||0)>=limit('DAILY_GLOBAL_LIMIT',200,10000))return json({error:'Daily generation limit reached. Try again tomorrow.'},429);
  await Promise.all([store.setJSON(ipKey,{count:(a?.count||0)+1}),store.setJSON(globalKey,{count:(b?.count||0)+1})]);
  const file=createDocx(input,await polish(input,draft(input)));const name=input.company.replace(/[^a-z0-9-_ ]/gi,'').trim().replace(/\s+/g,'-').slice(0,45)||'business';
  return new Response(new Uint8Array(file),{headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','Content-Disposition':`attachment; filename="Cash-Out-Investor-FAQ-${name}.docx"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch{console.error('FAQ generation failed');return json({error:'Unable to build the FAQ. Please retry or contact support.'},502);}
};
