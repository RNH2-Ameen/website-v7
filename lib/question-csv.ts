import type {Q} from "./bank";
export const template = 'question,type,option_a,option_b,option_c,option_d,answer,topic,level,seconds,points,explanation,tolerance\r\n"What is the output of a NAND gate with both inputs HIGH?",mcq,0,1,Undefined,High impedance,A,Logic gates,Medium,30,1,"A NAND gate outputs LOW for two HIGH inputs.",\r\n"Find the current in mA across a 2 kΩ resistor with 10 V applied.",numeric,,,,,5,Circuit theory,Medium,60,3,"I = V/R = 5 mA",0.01\r\n';
export function parseCsv(input:string):string[][]{
 const rows:string[][]=[];let row:string[]=[],cell="",quote=false,after=false;
 for(let i=0;i<input.length;i++){const ch=input[i];if(i===0&&ch==="\uFEFF")continue;if(quote){if(ch==='"'){if(input[i+1]==='"'){cell+='"';i++}else{quote=false;after=true}}else cell+=ch;continue}
 if(ch==='"'&&!cell&&!after){quote=true;continue}
 if(ch===','){row.push(cell);cell="";after=false;continue}
 if(ch==='\n'||ch==='\r'){if(ch==='\r'&&input[i+1]==='\n')i++;row.push(cell);if(row.some(c=>c.trim()))rows.push(row);row=[];cell="";after=false;continue}
 if(after&&ch.trim())throw Error("Unexpected text after a closing quote in CSV.");if(!after)cell+=ch;
 }
 if(quote)throw Error("Unclosed quoted field in CSV.");row.push(cell);if(row.some(c=>c.trim()))rows.push(row);return rows;
}
export function questionsFromCSV(input:string):{questions:Omit<Q,"id">[];errors:string[]}{
 if(input.length>300000)return {questions:[],errors:["CSV is too large (maximum 300 KB)."]};
 let rows:string[][];try{rows=parseCsv(input)}catch(e:any){return {questions:[],errors:[e.message]}}
 if(rows.length<2)return {questions:[],errors:["CSV needs a header and at least one question."]};
 const header=rows[0].map(c=>c.trim().toLowerCase().replace(/[\s-]+/g,"_"));
 const questions:Omit<Q,"id">[]=[],errors:string[]=[];
 if(rows.length>101)return {questions:[],errors:["Import up to 100 questions per file. Split larger files."]};
 const find=(r:string[],...keys:string[])=>{let i=keys.map(k=>header.indexOf(k)).find(i=>i>=0);return i===undefined?"":String(r[i]??"").trim()};
 if(!header.some(h=>["question","prompt"].includes(h))||!header.some(h=>["answer","correct_answer"].includes(h)))return {questions:[],errors:["Required columns: question and answer. Download the sample template."]};
 for(let i=1;i<rows.length;i++){
  let r=rows[i],prompt=find(r,"question","prompt"),answer=find(r,"answer","correct_answer"),type=(find(r,"type")||"mcq").toLowerCase();
  if(type==="multiple_choice")type="mcq";if(type==="numerical")type="numeric";if(type==="short_answer")type="text";
  let options=["a","b","c","d"].map(a=>find(r,"option_"+a,"option"+a,a));
  const fail=(message:string)=>errors.push("Row "+(i+1)+": "+message);
  if(!prompt||!answer){fail("question and answer are required.");continue}
  if(prompt.length>3000||answer.length>4000){fail("question or answer is too long.");continue}
  if(!["mcq","numeric","text","judge"].includes(type)){fail("type must be mcq, numeric, text or judge.");continue}
  if(type==="mcq"){
   if(options.some(x=>!x)||new Set(options).size!==4){fail("four different non-empty options are required.");continue}
   const opt=options.indexOf(answer);const letter=/^[A-D]$/i.test(answer)?answer.toUpperCase().charCodeAt(0)-65:-1;
   if(letter<0&&opt<0){fail("answer must be A, B, C, D or exactly one choice.");continue}
   answer=String(letter>=0?letter:opt);
  }
  if(type==="numeric"&&!Number.isFinite(Number(answer))){fail("numeric answer must be a number.");continue}
  let sec=Number(find(r,"seconds")||30),points=Number(find(r,"points")||1),tol=Number(find(r,"tolerance")||0.01);
  if(!Number.isInteger(sec)||sec<5||sec>1800||!Number.isFinite(points)||points<0||points>1000||!Number.isFinite(tol)||tol<0){fail("seconds (5–1800), points (0–1000), or tolerance are invalid.");continue}
  const level=find(r,"level","difficulty")||"Medium";
  questions.push({prompt,answer,type:type as Q["type"],options:type==="mcq"?options:undefined,topic:(find(r,"topic")||"Imported").slice(0,100),level:level.slice(0,40),seconds:sec,points,explain:find(r,"explanation","explain").slice(0,4000)||(type==="mcq"?options[Number(answer)]:answer),tolerance:type==="numeric"?tol:undefined});
 }
 return {questions,errors};
}
