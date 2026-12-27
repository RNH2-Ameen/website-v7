export type RuleMode="all"|"top"|"minimum"|"manual";
export type Basis="round"|"cumulative";
export type Advancement={mode:RuleMode;basis:Basis;cutoff:number|null;advancedIds:number[]};
export type Round={name:string;minutes:number|null;questionMinutes?:number|null;revealed?:boolean;status:"waiting"|"open"|"closed";startedAt:number;endsAt:number;questionCount:number;question:number;eligibleIds:number[]|null;advancement:Advancement|null};
export type ScoreState={activeRound:number|null;rounds:Round[];run:string;finished:boolean};
export type Team={id:number;name:string;active:boolean;joined?:boolean;roundScores:(number|null)[];roundEntries:number[];total:number;rank:number;reached:number;eliminatedAfter:number|null;currentMark?:number|null;currentRevision?:number;questionMarks?:({points:number;revision:number}|null)[]};
export const roundTotal=(t:Team,r:number)=>t.roundScores[r]??0;
export const cumulativeAt=(t:Team,r:number)=>Math.round(t.roundScores.slice(0,r+1).reduce<number>((sum,n)=>sum+(n??0),0)*100)/100;
export const scoreBasis=(t:Team,r:number,basis:Basis)=>basis==="round"?roundTotal(t,r):cumulativeAt(t,r);
export function eligibility(s:ScoreState,id:number){let reached=0;let eliminatedAfter:number|null=null;for(let i=0;i<s.rounds.length;i++){const r=s.rounds[i];if(r.eligibleIds?.includes(id))reached=i+1;if(r.advancement&&r.eligibleIds?.includes(id)&&!r.advancement.advancedIds.includes(id)){eliminatedAfter=i+1;break;}if(r.status!=="waiting"&&r.eligibleIds&&!r.eligibleIds.includes(id)&&eliminatedAfter===null){eliminatedAfter=Math.max(0,i);break;}}return {reached,eliminatedAfter,active:eliminatedAfter===null}}
export function ranked(teams:Team[]):Team[]{const sorted=[...teams].sort((a,b)=>Number(b.active)-Number(a.active)||b.reached-a.reached||b.total-a.total||a.id-b.id);return sorted.map((t,i)=>({...t,rank:sorted.findIndex(x=>x.active===t.active&&x.reached===t.reached&&x.total===t.total)+1}))}
export function advancementIds(teams:Team[],round:Round,index:number,mode:RuleMode,basis:Basis,cutoff:number|null,manualIds:number[]=[]):number[]{
 const eligible=teams.filter(t=>round.eligibleIds?.includes(t.id));
 if(mode==="all")return eligible.map(t=>t.id).sort((a,b)=>a-b);
 if(mode==="manual"){const selected=new Set(manualIds);return eligible.filter(t=>selected.has(t.id)).map(t=>t.id).sort((a,b)=>a-b)}
 const sorted=[...eligible].sort((a,b)=>scoreBasis(b,index,basis)-scoreBasis(a,index,basis)||a.id-b.id);
 if(mode==="top"){if(!Number.isInteger(cutoff)||cutoff===null||cutoff<1||cutoff>sorted.length)return [];const threshold=scoreBasis(sorted[cutoff-1],index,basis);return sorted.filter(t=>scoreBasis(t,index,basis)>=threshold).map(t=>t.id).sort((a,b)=>a-b)}
 if(mode==="minimum"&&cutoff!==null&&Number.isFinite(cutoff))return sorted.filter(t=>scoreBasis(t,index,basis)>=cutoff).map(t=>t.id).sort((a,b)=>a-b);
 return [];
}

/** Default duration is minutes per question. A question-specific override can disable or restart it. */
export const questionDuration=(round:Round)=>round.questionMinutes===undefined?round.minutes:round.questionMinutes;
export const validTimerMinutes=(value:unknown):value is number|null=>value===null||(typeof value==="number"&&Number.isFinite(value)&&value>=0.1&&value<=180);
export const questionDeadline=(minutes:number|null,now:number)=>minutes===null?0:now+Math.round(minutes*60000);
