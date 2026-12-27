import type {Q} from "./bank";
export type PreparedQuestion=Q & {imageKey?:string};
export type ProjectionQuestion=Pick<PreparedQuestion,"id"|"type"|"prompt"|"options"|"visual"|"imageKey"> & {answer?:string;explain?:string};
export type QuizSetup={plans:string[][];leaderCount:5|10;logoKey?:string};
export const emptySetup=():QuizSetup=>({plans:[[],[],[],[]],leaderCount:5});
export function readSetup(row:{state:string}):QuizSetup{
 const s=JSON.parse(row.state).quizSetup;
 if(!s)return emptySetup();
 return {plans:Array.from({length:4},(_,i)=>Array.isArray(s.plans?.[i])?s.plans[i]:[]),leaderCount:s.leaderCount===10?10:5,logoKey:validImageKey(s.logoKey)?s.logoKey:undefined};
}
export const validImageKey=(v:unknown):v is string=>typeof v==="string"&&/^quiz-assets\/[a-f0-9-]{36}\.(png|jpg|webp)$/.test(v);
export function projectQuestion(q:PreparedQuestion,reveal:boolean):ProjectionQuestion{
 const {id,type,prompt,options,visual,imageKey}=q;
 return {id,type,prompt,options,visual,imageKey,...(reveal?{answer:q.answer,explain:q.explain}:{})};
}
export const imageUrl=(key:string)=>"/api/question-image?key="+encodeURIComponent(key);
const visuals=["clip","half","slew","rc","pwm","hazard","dff","nand","filter"];
export function normalizeQuestion(input:any,letterAnswer=false):Omit<PreparedQuestion,"id">{
 if(!input||typeof input!=="object")throw Error("Expected a question object.");
 const clean=(v:any,max:number)=>typeof v==="string"?v.trim().slice(0,max):"";
 const type=input.type??"mcq",prompt=clean(input.prompt??input.question,3000);
 if(!prompt||!["mcq","numeric","text","judge"].includes(type))throw Error("Question text and a valid question type are required.");
 let answer=clean(String(input.answer??""),4000),options:string[]|undefined;
 if(type==="mcq"){
  if(!Array.isArray(input.options)||input.options.length<2||input.options.length>6)throw Error("Provide 2–6 options.");
  const choices:string[]=input.options.map((x:any)=>clean(x,1000));options=choices;
  if(choices.some(o=>!o)||new Set(choices).size!==choices.length)throw Error("Options must be non-empty and different.");
  const letter=/^[A-F]$/i.test(answer)?answer.toUpperCase().charCodeAt(0)-65:-1;
  const idx=letter>=0?letter:(!letterAnswer&&/^\d+$/.test(answer))?Number(answer):choices.indexOf(answer);
  if(idx<0||idx>=choices.length)throw Error("Choose the correct answer ("+(letterAnswer?"A–F or option text":"zero-based index") +").");
  answer=String(idx);
 }
 if(!answer||(type==="numeric"&&!Number.isFinite(Number(answer))))throw Error("A valid answer is required.");
 const imageKey=validImageKey(input.imageKey)?input.imageKey:undefined;
 return {type,prompt,options,answer,topic:clean(input.topic,100)||"General circuits",level:clean(input.level,40)||"Medium",explain:clean(input.explain??input.explanation,4000),seconds:30,points:1,visual:visuals.includes(input.visual)?input.visual:undefined,imageKey};
}
