"use client";
import {Check,Monitor} from "lucide-react";
import Visual from "./diagram";
import {imageUrl,type ProjectionQuestion} from "../lib/question-prep";
export default function QuestionDisplay({q,revealed=false,logoKey,compact=false}:{q:ProjectionQuestion|null|undefined;revealed?:boolean;logoKey?:string;compact?:boolean}){
 if(!q)return <div className="cc-question-empty"><Monitor size={40}/><h2>Question display</h2><p>Listen to the quizmaster for the question.</p></div>;
 const correct=q.type==="mcq"?Number(q.answer):-1;
 return <div className={"cc-question-display "+(compact?"cc-mini ":"")+(revealed?"cc-revealed":"")}>
 <h2 className="cc-question-prompt">{q.prompt}</h2>
 {(q.visual||q.imageKey)&&<div className="cc-question-media">{q.visual&&<Visual key={q.id} kind={q.visual}/>} {q.imageKey&&<img src={imageUrl(q.imageKey)} alt="Question illustration"/>}</div>}
 {q.options?.length?<div className="cc-options">{q.options.map((o,i)=><div key={i} className={"cc-option "+(revealed&&i===correct?"cc-correct":revealed?"cc-incorrect":"")}><span className="cc-option-letter">{String.fromCharCode(65+i)}</span><span>{o}</span>{revealed&&i===correct&&<span className="cc-check"><Check size={24}/></span>}</div>)}</div>:!revealed?<p className="cc-answer-placeholder">Answer as instructed by the quizmaster.</p>:null}
 {revealed&&q.answer!==undefined&&<div className="cc-reveal-banner" role="status"><img className="cc-reveal-logo" src={logoKey?imageUrl(logoKey):"/cas-logo.webp"} alt="Event logo"/><div><span>Correct answer</span><strong>{q.options?.[correct]??q.answer}</strong>{q.explain&&q.explain!==(q.options?.[correct]??q.answer)&&<p>{q.explain}</p>}</div></div>}
 </div>
}
