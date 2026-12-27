import {env} from "cloudflare:workers";
import {readSetup,validImageKey} from "../../../lib/question-prep";
export const dynamic="force-dynamic";
const err=(error:string,status=400)=>Response.json({error},{status});
const getEvent=()=>env.DB?.prepare("SELECT owner,state FROM event WHERE id=1").first<any>();
const admin=(r:Request,row:any)=>!!row&&!!r.headers.get("oai-authenticated-user-id")&&r.headers.get("oai-authenticated-user-id")===row.owner;
export async function POST(req:Request){
 try{
 const row=await getEvent();if(!admin(req,row))return err("Quizmaster access required.",403);
 if(!env.BUCKET)return err("Image storage unavailable.",503);
 const length=Number(req.headers.get("content-length")||0);if(length>2300000)return err("Image must be 2 MB or smaller.");
 const file=(await req.formData()).get("image");if(!(file instanceof File)||file.size>2097152||file.size<12)return err("Choose an image no larger than 2 MB.");
 const buffer=await file.arrayBuffer(),a=new Uint8Array(buffer);
 const png=a[0]===137&&a[1]===80&&a[2]===78&&a[3]===71&&a[4]===13&&a[5]===10&&a[6]===26&&a[7]===10;
 const jpg=a[0]===255&&a[1]===216&&a[2]===255;
 const webp=String.fromCharCode(...a.slice(0,4))==="RIFF"&&String.fromCharCode(...a.slice(8,12))==="WEBP";
 const ext=png?"png":jpg?"jpg":webp?"webp":null;if(!ext)return err("Use a PNG, JPEG or WebP image.");
 const key="quiz-assets/"+crypto.randomUUID()+"."+ext;
 await env.BUCKET.put(key,buffer,{httpMetadata:{contentType:ext==="jpg"?"image/jpeg":"image/"+ext}});
 return Response.json({key});
 }catch(e){console.error(e);return err("Unable to upload image.",500)}
}
export async function GET(req:Request){
 try{
 const key=new URL(req.url).searchParams.get("key");if(!validImageKey(key)||!env.BUCKET)return err("Not found.",404);
 const row=await getEvent();if(!row)return err("Not found.",404);
 if(!admin(req,row)){
  const setup=readSetup(row),s=JSON.parse(row.state).scoreboardV3,r=s?.activeRound;
  let allowed=setup.logoKey===key;
  if(!allowed&&r!=null&&!s.finished){const id=setup.plans[r]?.[s.rounds[r].question-1];if(id){const q=await env.DB?.prepare("SELECT data FROM custom WHERE id=?").bind(id).first<any>();allowed=!!q&&JSON.parse(q.data).imageKey===key;}}
  if(!allowed)return err("Not found.",404);
 }
 const obj=await env.BUCKET.get(key);if(!obj)return err("Not found.",404);
 return new Response(obj.body,{headers:{"Content-Type":obj.httpMetadata?.contentType||"application/octet-stream","Cache-Control":"private, no-cache","X-Content-Type-Options":"nosniff"}});
 }catch(e){console.error(e);return err("Unable to load image.",500)}
}
