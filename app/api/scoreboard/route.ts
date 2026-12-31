import {env} from "cloudflare:workers";
import {verifyQuizmasterSession} from "../../../lib/quizmaster-auth";
import {bank,defaults} from "../../../lib/bank";
import {questionsFromCSV} from "../../../lib/question-csv";
import {advancementIds,eligibility,ranked,validTimerMinutes,questionDeadline,type ScoreState,type Team,type RuleMode,type Basis} from "../../../lib/competition";
import {readSetup,projectQuestion,normalizeQuestion,validImageKey,type PreparedQuestion} from "../../../lib/question-prep";
export const dynamic="force-dynamic";
const response=(body:any,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store, max-age=0"}});
const db=()=>{if(!env.DB)throw Error("Database unavailable");return env.DB};
const event=()=>db().prepare("SELECT * FROM event WHERE id=1").first<any>();
const codeFor=()=>Array.from(crypto.getRandomValues(new Uint8Array(10)),x=>"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[x%32]).join("");
const marker="__question_marks__";
const identity=(r:Request)=>verifyQuizmasterSession(r,env.QUIZMASTER_SESSION_SECRET);
const hasOwner=async(r:Request,row:any)=>{const uid=await identity(r);return !!uid&&uid===row.owner};
const slot=(s:ScoreState,r:number,q:number)=>s.run+":r"+r+":q"+String(q).padStart(3,"0");
const bounds=(s:ScoreState)=>[s.run+":",s.run+";"];
const getState=(row:any):ScoreState=>{
 const old=JSON.parse(row.state);
 // Keep all previous round-total practice records untouched. Question marks use a new run and marker.
 return old.scoreboardV3??{activeRound:null,finished:false,run:"question-score-v3",rounds:defaults.map((r,i)=>({name:old.scoreboardV2?.rounds?.[i]?.name||old.rounds?.[i]?.name||r.name,minutes:old.scoreboardV2?.rounds?.[i]?.minutes??null,status:"waiting",startedAt:0,endsAt:0,question:0,questionCount:r.questions.length||10,eligibleIds:null,advancement:null}))};
};
async function byCode(req:Request){const code=(req.headers.get("x-team-code")||"").trim().toUpperCase();if(!/^[A-Z2-9]{10}$/.test(code))return null;return db().prepare("SELECT id,name FROM teams WHERE code=?").bind(code).first<any>()}
async function board(s:ScoreState,admin=false):Promise<Team[]>{
 const current=s.activeRound===null?"":slot(s,s.activeRound,s.rounds[s.activeRound].question);
 const rows=(await db().prepare("SELECT t.id,t.name,t.joined,s.round,SUM(s.points) points,COUNT(s.slot) entries,MAX(CASE WHEN s.slot=? THEN s.points END) currentMark,MAX(CASE WHEN s.slot=? THEN s.received END) currentRevision FROM teams t LEFT JOIN submissions s ON s.team=t.id AND s.question=? AND s.slot>=? AND s.slot<? GROUP BY t.id,s.round ORDER BY t.id").bind(current,current,marker,...bounds(s)).all<any>()).results;
 const map=new Map<number,Team>();for(const r of rows){if(!map.has(r.id))map.set(r.id,{id:r.id,name:r.name,...eligibility(s,r.id),...(admin?{joined:!!r.joined,currentMark:null,currentRevision:0}:{}),roundScores:[null,null,null,null],roundEntries:[0,0,0,0],total:0,rank:0});const t=map.get(r.id)!;if(r.round!==null&&r.round>=0&&r.round<4){t.roundScores[r.round]=Math.round(Number(r.points??0)*100)/100;t.roundEntries[r.round]=r.entries;if(admin&&r.currentMark!==null){t.currentMark=r.currentMark;t.currentRevision=r.currentRevision}}}
 return ranked([...map.values()].map(t=>({...t,total:Math.round(t.roundScores.reduce<number>((sum,v)=>sum+(v??0),0)*100)/100})));
}
async function saveState(row:any,s:ScoreState,setup?:ReturnType<typeof readSetup>){const existing=JSON.parse(row.state);const r=await db().prepare("UPDATE event SET state=?,version=version+1 WHERE id=1 AND version=?").bind(JSON.stringify({...existing,registrationOpen:false,scoreboardV3:s,...(setup?{quizSetup:setup}:{})}),row.version).run();return r.meta.changes===1}
async function myScores(id:number,s:ScoreState){
 const rows=(await db().prepare("SELECT round,slot,points,received FROM submissions WHERE team=? AND question=? AND slot>=? AND slot<?").bind(id,marker,...bounds(s)).all<any>()).results;
 const scores=[null,null,null,null] as (number|null)[],roundEntries=[0,0,0,0],q=s.activeRound===null?0:s.rounds[s.activeRound].question;const questionMarks:NonNullable<Team["questionMarks"]>=Array.from({length:q},()=>null);
 let currentMark:number|null=null,currentRevision=0;
 for(const r of rows){if(r.round<0||r.round>=4)continue;scores[r.round]=Math.round(((scores[r.round]??0)+r.points)*100)/100;roundEntries[r.round]++;if(r.round===s.activeRound){const question=Number(r.slot.split(":q").at(-1));if(question>0&&question<=q)questionMarks[question-1]={points:r.points,revision:r.received};if(question===q){currentMark=r.points;currentRevision=r.received}}}
 return {...eligibility(s,id),roundScores:scores,roundEntries,currentMark,currentRevision,questionMarks,total:Math.round(scores.reduce<number>((a,b)=>a+(b??0),0)*100)/100};
}
async function findQuestion(id:string|undefined):Promise<PreparedQuestion|null>{
 if(!id)return null;const built=bank.find(q=>q.id===id);if(built)return built;
 const found=await db().prepare("SELECT data FROM custom WHERE id=?").bind(id).first<any>();
 return found?JSON.parse(found.data):null;
}
async function currentQuestion(row:any,s:ScoreState,includeAnswer=false){
 if(s.activeRound===null||s.finished)return null;
 const r=s.rounds[s.activeRound],id=readSetup(row).plans[s.activeRound][r.question-1];
 const q=await findQuestion(id);
 return q?projectQuestion(q,includeAnswer||!!r.revealed):null;
}
const validMark=(v:any)=>typeof v==="number"&&Number.isFinite(v)&&Math.abs(v)<=100000&&Math.abs(v*100-Math.round(v*100))<1e-6;
export async function GET(req:Request){try{
 const row=await event();if(!row){const s=getState({state:"{}"});return response({initialized:false,canClaim:!!(await identity(req)),now:Date.now(),...s,teams:[]})}
 const s=getState(row),view=new URL(req.url).searchParams.get("view")||"board",admin=await hasOwner(req,row);
 const base={initialized:true,admin,now:Date.now(),...s};
 if(view==="volunteer"){const team=await byCode(req);return response({...base,team:team?{...team,...await myScores(team.id,s)}:null})}
 const setup=readSetup(row),display={leaderCount:setup.leaderCount,logoKey:setup.logoKey};
 if(view==="admin")return response({...base,...(admin?{setup,currentQuestion:await currentQuestion(row,s,true),...display}:{}),teams:admin?await board(s,true):[]});
 return response({...base,...display,currentQuestion:await currentQuestion(row,s),teams:await board(s)});
}catch(e){console.error(e);return response({error:"Unable to load standings. Please retry."},500)}}
export async function POST(req:Request){try{
 const origin=req.headers.get("Origin");if(origin&&origin!==new URL(req.url).origin)return response({error:"Invalid request origin."},403);
 const b=await req.json() as any;const row=await event(),uid=await identity(req);
 if(b.action==="claim"){if(!uid)return response({error:"Sign in with the quizmaster password first."},403);if(row)return response({error:"Quizmaster already initialized."},409);
 const s=getState({state:"{}"});await db().prepare("INSERT OR IGNORE INTO event(id,owner,state,version) VALUES(1,?,?,0)").bind("quizmaster",JSON.stringify({rounds:defaults,round:0,phase:"lobby",registrationOpen:false,scoreboardV3:s})).run();return response({ok:true})}
 if(!row)return response({error:"The quizmaster has not initialized the competition."},409);
 const s=getState(row),admin=uid==="quizmaster"&&row.owner==="quizmaster";
 if(b.action==="join"){const team=await byCode(req);if(!team)return response({error:"Invalid table code."},403);await db().prepare("UPDATE teams SET joined=1 WHERE id=?").bind(team.id).run();return response({ok:true,team})}
 if(b.action==="score"){
 if(b.run!==s.run)return response({error:"The competition changed. Refresh before saving."},409);
 if(b.teamId!==undefined&&!admin)return response({error:"Only the quizmaster can correct other tables."},403);
 const correction=admin&&b.teamId!==undefined;
 const team=correction?await db().prepare("SELECT id,name FROM teams WHERE id=?").bind(Number(b.teamId)).first<any>():await byCode(req);
 if(!team)return response({error:"Enter your assigned table code."},403);
 const r=Number(b.round),q=Number(b.question),v=b.points,previous=Number(b.revision),round=s.rounds[r];
 if(!Number.isInteger(r)||!round||!Number.isInteger(q)||q<1||q>round.question||!validMark(v)||!Number.isSafeInteger(previous)||previous<0)return response({error:"Enter valid question marks (up to two decimal places)."},400);
 if(!round.eligibleIds?.includes(team.id))return response({error:"This table did not qualify for this round."},403);
 if(!correction&&(s.finished||!eligibility(s,team.id).active||s.activeRound!==r||round.status!=="open"||q!==round.question))return response({error:"This question is closed. Ask the quizmaster to correct the mark."},409);
 const key=slot(s,r,q),prev=await db().prepare("SELECT points,received FROM submissions WHERE team=? AND slot=?").bind(team.id,key).first<any>();
 if(prev?.points===v)return response({ok:true,...await myScores(team.id,s)});
 if((prev?.received??0)!==previous)return response({error:"Marks changed since you opened this entry. Refresh and try again."},409);
 const now=Math.max(Date.now(),previous+1);
 const result=await db().prepare("INSERT INTO submissions(team,slot,round,question,value,points,received,max) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM event WHERE id=1 AND version=?) AND EXISTS(SELECT 1 FROM teams WHERE id=?) AND (?=0 OR EXISTS(SELECT 1 FROM submissions WHERE team=? AND slot=? AND received=?)) ON CONFLICT(team,slot) DO UPDATE SET points=excluded.points,value=excluded.value,received=excluded.received WHERE submissions.received=?").bind(team.id,key,r,marker,String(v),v,now,100000,row.version,team.id,previous,team.id,key,previous,previous).run();
 if(result.meta.changes!==1)return response({error:"The question or score changed. Refresh and retry."},409);
 return response({ok:true,...await myScores(team.id,s)});
 }
 if(!admin)return response({error:"Quizmaster access required."},403);
 if(b.action==="questionScore"){
 const r=Number(b.round),q=Number(b.question),id=Number(b.teamId),round=s.rounds[r];
 if(!round||!Number.isInteger(q)||q<1||q>round.question||!round.eligibleIds?.includes(id))return response({error:"Choose a question and an eligible table from that round."},400);
 const x=await db().prepare("SELECT points,received FROM submissions WHERE team=? AND slot=?").bind(id,slot(s,r,q)).first<any>();return response({points:x?.points??null,revision:x?.received??0});
 }
 if(b.action==="tables")return response({tables:(await db().prepare("SELECT id,name,code,active,member1,member2,college FROM teams ORDER BY id").all()).results});
 if(b.action==="generate"){
 if(s.rounds.some(r=>r.status!=="waiting"))return response({error:"Generate tables before starting the competition. Reset practice scores first if needed."},409);
 const desired=Number(b.count);if(!Number.isInteger(desired)||desired<1||desired>120)return response({error:"Enter a total between 1 and 120 tables."},400);
 const info=await db().prepare("SELECT COUNT(*) n,COALESCE(MAX(id),0) m FROM teams").first<any>(),count=Math.max(0,desired-info.n);
 if(!count)return response({ok:true,added:0});const stmts=[];for(let offset=0;offset<count;offset+=30){const length=Math.min(30,count-offset),values=[];for(let i=1;i<=length;i++){const id=info.m+offset+i;values.push(id,"Team "+String(id).padStart(2,"0"),codeFor())}stmts.push(db().prepare("INSERT INTO teams(id,name,code) VALUES "+Array(length).fill("(?,?,?)").join(",")).bind(...values))}await db().batch(stmts);return response({ok:true,added:count});
 }
 if(b.action==="rename"){const id=Number(b.id),name=typeof b.name==="string"?b.name.trim():"";if(!Number.isInteger(id)||!name||name.length>120)return response({error:"Enter a team name."},400);const result=await db().prepare("UPDATE teams SET name=? WHERE id=?").bind(name,id).run();return response({ok:result.meta.changes===1})}
 if(b.action==="bank")return response({bank:[...bank,...(await db().prepare("SELECT data FROM custom").all<any>()).results.map(r=>JSON.parse(r.data))]});
 if(b.action==="importCSV"){if(typeof b.csv!=="string")return response({error:"Choose a CSV file."},400);const parsed=questionsFromCSV(b.csv);if(parsed.errors.length||!parsed.questions.length)return response({error:parsed.errors.slice(0,8).join(" ")||"No questions found."},400);const qs=parsed.questions.map(q=>({...q,id:"C"+crypto.randomUUID().replaceAll("-","")}));await db().batch(qs.map(q=>db().prepare("INSERT INTO custom(id,data) VALUES(?,?)").bind(q.id,JSON.stringify(q))));return response({ok:true,questions:qs})}
 if(b.action==="questionPrep")return response({setup:readSetup(row),bank:[...bank,...(await db().prepare("SELECT data FROM custom").all<any>()).results.map(r=>JSON.parse(r.data))],suggested:defaults.map(r=>r.questions)});
 if(b.action==="saveQuestionPlan"){
  const r=Number(b.round),ids=b.ids,setup=readSetup(row);
  if(!Number.isInteger(r)||!s.rounds[r]||s.rounds[r].status!=="waiting")return response({error:"Only waiting rounds can be edited. Reset practice scores to edit a played round."},409);
  if(!Array.isArray(ids)||ids.length>100||ids.some((id:any)=>typeof id!=="string")||new Set(ids).size!==ids.length)return response({error:"Select up to 100 different questions."},400);
  if(JSON.stringify(b.expected)!==JSON.stringify(setup.plans[r]))return response({error:"This round was edited elsewhere. Reload question preparation."},409);
  const customIds=ids.filter((id:string)=>!bank.some(q=>q.id===id));
  if(customIds.length){const found=(await db().prepare("SELECT id FROM custom WHERE id IN ("+customIds.map(()=>"?").join(",")+")").bind(...customIds).all<any>()).results;if(found.length!==customIds.length)return response({error:"A selected question is missing."},400);}
  setup.plans[r]=ids;
  if(ids.length)s.rounds[r].questionCount=ids.length;
  if(!await saveState(row,s,setup))return response({error:"Competition changed. Try saving again."},409);
  return response({ok:true,setup});
 }
 if(b.action==="displaySettings"){
  const setup=readSetup(row);
  if(b.leaderCount!==undefined){if(![5,10].includes(b.leaderCount))return response({error:"Choose 5 or 10 teams."},400);setup.leaderCount=b.leaderCount;}
  if(b.logoKey!==undefined){if(b.logoKey!==null&&(!validImageKey(b.logoKey)||!await env.BUCKET?.head(b.logoKey)))return response({error:"Upload a valid logo first."},400);setup.logoKey=b.logoKey??undefined;}
  if(!await saveState(row,s,setup))return response({error:"Competition changed. Try again."},409);
  return response({ok:true,setup});
 }
 if(b.action==="addQuestions"){
  if(!Array.isArray(b.questions)||b.questions.length<1||b.questions.length>100)return response({error:"Provide 1–100 questions."},400);
  let qs:PreparedQuestion[]=[];
  try{for(const [i,q] of b.questions.entries()){try{const item=normalizeQuestion(q,!!b.letterAnswer);if(item.imageKey&&!await env.BUCKET?.head(item.imageKey))throw Error("Image not found.");qs.push({...item,id:"C"+crypto.randomUUID().replaceAll("-","")})}catch(e:any){throw Error("Question "+(i+1)+": "+e.message)}}}catch(e:any){return response({error:e.message},400)}
  // D1 limits a batch's size; 100 inserts is safe, and the batch is atomic.
  await db().batch(qs.map(q=>db().prepare("INSERT INTO custom(id,data) VALUES(?,?)").bind(q.id,JSON.stringify(q))));return response({ok:true,questions:qs});
 }
 if(b.action==="start"){
 const r=Number(b.round),minutes=b.minutes,questionCount=Number(b.questionCount),name=typeof b.name==="string"?b.name.trim():"";
 if(!Number.isInteger(r)||!s.rounds[r]||!name||name.length>100||!Number.isInteger(questionCount)||questionCount<1||questionCount>100||!validTimerMinutes(minutes))return response({error:"Enter a round name, 1–100 questions and an optional per-question timer of 0.1–180 minutes."},400);
 if(s.finished||s.rounds[r].status!=="waiting"||s.rounds.some(x=>x.status==="open")||(r>0&&(!s.rounds[r-1].advancement||s.rounds[r-1].status!=="closed")))return response({error:"Close the previous round and confirm advancement before starting the next."},409);
 const plan=readSetup(row).plans[r];
 if(plan.length&&questionCount!==plan.length)return response({error:"Question count must match the saved round plan ("+plan.length+")."},400);
 const ids=r===0?(await db().prepare("SELECT id FROM teams ORDER BY id").all<any>()).results.map(t=>t.id):s.rounds[r-1].advancement!.advancedIds;
 if(!ids.length)return response({error:"Generate tables or advance at least one team first."},400);
 const now=Date.now();s.activeRound=r;s.rounds[r]={name,minutes,questionMinutes:minutes,status:"open",startedAt:now,endsAt:questionDeadline(minutes,now),questionCount,question:1,eligibleIds:ids,advancement:null,revealed:false};
 }else if(b.action==="reveal"){
 const r=s.activeRound;if(r===null||s.rounds[r].status!=="open"||Number(b.round)!==r||Number(b.question)!==s.rounds[r].question)return response({error:"The active question has changed."},409);
 s.rounds[r].revealed=true;s.rounds[r].endsAt=0;
 }else if(b.action==="next"||b.action==="close"){
 const r=s.activeRound;if(r===null||s.rounds[r].status!=="open"||Number(b.round)!==r||Number(b.question)!==s.rounds[r].question)return response({error:"The active question has changed."},409);
 const round=s.rounds[r];
 if(readSetup(row).plans[r].length&&!round.revealed)return response({error:"Close the question and reveal the answer first."},409);
 const recorded=(await db().prepare("SELECT COUNT(*) n FROM submissions WHERE question=? AND slot=?").bind(marker,slot(s,r,round.question)).first<any>())?.n??0;
 const missing=(round.eligibleIds?.length??0)-recorded;
 if((missing>0||(b.action==="close"&&round.question<round.questionCount))&&!b.confirmMissing)return response({error:"Some marks or questions are incomplete. Confirm before continuing.",missing},409);
 if(b.action==="next"){if(round.question>=round.questionCount)return response({error:"This is the final question. Close the round instead."},400);round.question++;round.revealed=false;round.questionMinutes=round.minutes;round.endsAt=questionDeadline(round.questionMinutes,Date.now())}else{round.status="closed";round.endsAt=0}
 }else if(b.action==="questionTimer"){
 const r=s.activeRound;
 if(r===null||s.rounds[r].status!=="open"||Number(b.round)!==r||Number(b.question)!==s.rounds[r].question)return response({error:"The active question has changed."},409);
 if(!validTimerMinutes(b.minutes))return response({error:"Choose a per-question duration from 0.1–180 minutes or no timer."},400);
 const round=s.rounds[r];if(round.revealed)return response({error:"The question is already closed."},409);round.questionMinutes=b.minutes;round.endsAt=questionDeadline(b.minutes,Date.now());
 }else if(b.action==="advance"){
 const r=Number(b.round),round=s.rounds[r],mode=b.mode as RuleMode,basis=b.basis as Basis,cutoff=b.cutoff===null?null:Number(b.cutoff);
 if(!Number.isInteger(r)||r<0||r>=s.rounds.length-1||!round||round.status!=="closed"||s.finished||s.rounds[r+1].status!=="waiting")return response({error:"Advancement can be decided after closing a round, before the next round starts."},409);
 if(!["all","top","minimum","manual"].includes(mode)||!["round","cumulative"].includes(basis)||(mode==="top"&&(!Number.isInteger(cutoff)||cutoff===null||cutoff<1||cutoff>(round.eligibleIds?.length??0)))||(mode==="minimum"&&!validMark(cutoff)))return response({error:"Enter a valid advancement rule."},400);
 const teams=await board(s,true),ids=advancementIds(teams,round,r,mode,basis,cutoff,Array.isArray(b.manualIds)?b.manualIds.map(Number):[]);
 if(!ids.length)return response({error:"At least one table must advance."},400);
 const expected=Array.isArray(b.expectedIds)?[...new Set<number>(b.expectedIds.map(Number))].sort((x,y)=>x-y):[];
 if(JSON.stringify(expected)!==JSON.stringify(ids))return response({error:"Scores or the rule changed. Review the updated qualification list before confirming."},409);
 round.advancement={mode,basis,cutoff:mode==="top"||mode==="minimum"?cutoff:null,advancedIds:ids};
 }else if(b.action==="finish"){
 if(s.activeRound!==s.rounds.length-1||s.rounds.some(r=>r.status!=="closed"))return response({error:"Complete all four rounds before publishing results."},409);s.finished=true;
 }else if(b.action==="resetScores"){
 if(b.confirm!=="RESET")return response({error:"Confirmation required."},400);s.activeRound=null;s.finished=false;s.run="question-score-"+crypto.randomUUID();s.rounds=s.rounds.map(r=>({...r,status:"waiting",startedAt:0,endsAt:0,questionMinutes:undefined,revealed:false,question:0,eligibleIds:null,advancement:null}));
 }else return response({error:"Unknown action."},400);
 if(!await saveState(row,s))return response({error:"The competition changed. Please retry."},409);return response({ok:true});
}catch(e){console.error(e);return response({error:"Unable to save. Refresh and try again."},500)}}
