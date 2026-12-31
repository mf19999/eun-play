
import { createClient } from "jsr:@supabase/supabase-js@2.49.4";
const PLAN="grade4-2027-sem1";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
const res=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status,headers:{...cors,"Content-Type":"application/json"}});
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,"0")).join("");
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(16))).map(x=>x.toString(16).padStart(2,"0")).join("");
const str=(v:unknown,max:number)=>typeof v==="string"?v.trim().slice(0,max):"";
const normal=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu,"");
function fail(msg:string,status=400):never{throw {msg,status}}
function check(r:any){if(r.error){console.error(r.error.code);fail(r.error.code==="23505"?"같은 문제나 기존 등록 내용이 있습니다. 다시 확인해 주세요.":"저장 또는 조회에 실패했습니다.",400)}return r.data}
async function getPlan(owner:string){return check(await db.from("annual_reading_plans").select("plan_data,student_labels").eq("owner_id",owner).eq("plan_key",PLAN).single())}
const scoped=(table:string,owner:string)=>db.from(table).select("*").eq("owner_id",owner).eq("plan_key",PLAN);
async function student(token:unknown){if(typeof token!=="string"||! /^[a-f0-9]{32}$/.test(token))fail("다시 로그인해 주세요.",401);const t=check(await db.from("reading_student_sessions").select("owner_id,slot,expires_at").eq("token_hash",await hash(token)).eq("plan_key",PLAN).maybeSingle());if(!t||new Date(t.expires_at).getTime()<Date.now())fail("로그인이 만료되었습니다.",401);return t}
const answerNormal=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/\s/gu,"");
function shortAlternates(q:any):string[]{return q.kind==="short"&&Array.isArray(q.options)?q.options.filter((x:unknown)=>typeof x==="string").slice(0,4):[]}
function isCorrect(post:any,answer:string){return post.kind==="choice"?answer===post.answer:[post.answer,...shortAlternates(post)].some((x:string)=>answerNormal(answer)===answerNormal(x))}
function publicQuiz(q:any,slot:number,attempt:any){return {slot:q.slot,question:q.question,kind:q.kind,options:q.kind==='choice'?q.options:[],version:q.version,attempt:attempt?{answer:attempt.answer,correct:attempt.correct,report:attempt.report}:null,...(q.slot===slot||attempt?{answer:q.answer,alternate_answers:shortAlternates(q),explanation:q.explanation,page:q.page,paragraph:q.paragraph,line:q.line}:{}),reflection:q.reflection,rating:q.rating,...(q.slot===slot?{teacher_checked:q.teacher_checked,teacher_feedback:q.teacher_feedback,teacher_reviewed_at:q.teacher_reviewed_at}:{})}}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 if(req.method!=="POST")return res({error:"POST만 허용됩니다."},405);
 try{
  if(Number(req.headers.get("content-length")||0)>24000)fail("요청이 너무 큽니다.",413);
  const raw=await req.text();if(raw.length>24000)fail("요청이 너무 큽니다.",413);
  const b=JSON.parse(raw);const action=b.action;
  if(action==="adminList"||action==="adminIssue"||action==="adminPosts"||action==="adminDelete"||action==="adminStats"||action==="adminReview"){
   const jwt=req.headers.get("Authorization")?.replace(/^Bearer /i,"");if(!jwt)fail("관리자 로그인이 필요합니다.",401);
   const {data:u,error}=await db.auth.getUser(jwt);if(error||u.user?.email!=="mf1999@naver.com")fail("관리자 권한이 필요합니다.",403);
   const owner=u.user.id;const plan=await getPlan(owner);
   if(action==="adminStats"){const posts=[];for(let offset=0;;offset+=500){const chunk=check(await db.from("reading_student_posts").select("book_id,slot,reflection,rating,question,kind,options,answer,explanation,page,paragraph,line,updated_at,teacher_checked,teacher_feedback,teacher_reviewed_at").eq("owner_id",owner).eq("plan_key",PLAN).order("slot").order("book_id").range(offset,offset+499));posts.push(...chunk);if(chunk.length<500)break}return res({posts})}
   if(action==="adminReview"){const book=Number(b.book),slot=Number(b.slot);if(!Number.isInteger(book)||!plan.plan_data.books[book]||!Number.isInteger(slot)||slot<1||slot>13||typeof b.checked!=="boolean"||typeof b.feedback!=="string"||b.feedback.length>2000||typeof b.updated_at!=="string")fail("확인할 기록과 피드백을 확인해 주세요.");const saved=check(await db.from("reading_student_posts").update({teacher_checked:b.checked,teacher_feedback:b.feedback.trim(),teacher_reviewed_at:new Date().toISOString()}).eq("owner_id",owner).eq("plan_key",PLAN).eq("book_id",book).eq("slot",slot).eq("updated_at",b.updated_at).select("book_id,slot,teacher_checked,teacher_feedback,teacher_reviewed_at").maybeSingle());if(!saved)fail("학생이 내용을 수정했거나 기록이 변경되었습니다. 새로고침 후 확인해 주세요.",409);return res({post:saved})}
   if(action==="adminList"){const rows=check(await scoped("reading_student_access",owner));return res({students:plan.plan_data.students.map((s:string,i:number)=>({slot:i+1,name:plan.student_labels?.[i]||s,issued:rows.some((r:any)=>r.slot===i+1&&r.password_ready)}))})}
   if(action==="adminIssue"){const slot=Number(b.slot),pin=str(b.pin,12);if(!Number.isInteger(slot)||slot<1||slot>13||! /^[0-9]{6,12}$/.test(pin))fail("학생 번호와 6~12자리 숫자 비밀번호를 확인해 주세요.");
    const result=check(await db.rpc("reading_student_set_password",{p_owner:owner,p_slot:slot,p_pin:pin}));
    if(result.status==="weak")fail("연속되거나 반복되는 숫자 비밀번호는 사용할 수 없습니다.");
    if(result.status==="duplicate")fail("다른 학생과 동일한 비밀번호는 사용할 수 없습니다.");
    if(result.status!=="ok")fail("비밀번호 설정에 실패했습니다.");return res({ok:true,slot})}
   if(action==="adminDelete"){const book=Number(b.book),slot=Number(b.slot);if(!Number.isInteger(book)||!Number.isInteger(slot))fail("도서와 학생을 확인해 주세요.");check(await db.from("reading_student_posts").delete().eq("owner_id",owner).eq("plan_key",PLAN).eq("book_id",book).eq("slot",slot));return res({ok:true})}
   const book=Number(b.book);const posts=check(await scoped("reading_student_posts",owner).eq("book_id",book));const attempts=check(await scoped("reading_student_attempts",owner).eq("book_id",book));return res({books:plan.plan_data.books.map((q:any,i:number)=>({id:i,title:q.title,field:q.field})).filter((q:any)=>q.field!=="자유독서"),posts,attempts})
  }
  if(action==="login"){
   const pin=str(b.pin,12),slot=Number(b.slot);if(! /^[0-9]{6,12}$/.test(pin)||!Number.isInteger(slot)||slot<1||slot>13)fail("학생 번호와 비밀번호를 확인해 주세요.",401);
   const token=random();const result=check(await db.rpc("reading_student_password_login",{p_slot:slot,p_pin:pin,p_token_hash:await hash(token)}));
   if(result.status==="locked")fail("로그인 시도가 너무 많습니다. 10분 후 다시 시도해 주세요.",429);
   if(result.status!=="ok")fail("학생 번호와 비밀번호를 확인해 주세요.",401);
   return res({token})
  }
  const s=await student(b.token),owner=s.owner_id,slot=s.slot;
  if(action==="logout"){check(await db.from("reading_student_sessions").delete().eq("token_hash",await hash(b.token)));return res({ok:true})}
  const plan=await getPlan(owner),p=plan.plan_data;
  if(action==="dashboard"){
   const posts=check(await scoped("reading_student_posts",owner).eq("slot",slot));
   const allQuestions:any[]=[],attempts:any[]=[];
   for(let offset=0;;offset+=500){const rows=check(await db.from("reading_student_posts").select("book_id,slot,version").eq("owner_id",owner).eq("plan_key",PLAN).order("book_id").order("slot").range(offset,offset+499));allQuestions.push(...rows);if(rows.length<500)break}
   for(let offset=0;;offset+=500){const rows=check(await db.from("reading_student_attempts").select("book_id,author_slot,question_version").eq("owner_id",owner).eq("plan_key",PLAN).eq("solver_slot",slot).order("book_id").order("author_slot").range(offset,offset+499));attempts.push(...rows);if(rows.length<500)break}
   const done=new Set(attempts.map(a=>a.book_id+":"+a.author_slot+":"+a.question_version));
   const stats=new Map<number,{quiz_total:number,quiz_available:number,quiz_solved:number}>();
   for(const q of allQuestions){const c=stats.get(q.book_id)||{quiz_total:0,quiz_available:0,quiz_solved:0};c.quiz_total++;if(q.slot!==slot){c.quiz_available++;if(done.has(q.book_id+":"+q.slot+":"+q.version))c.quiz_solved++}stats.set(q.book_id,c)}
   const counts=(id:number)=>stats.get(id)||{quiz_total:0,quiz_available:0,quiz_solved:0};
   return res({slot,name:plan.student_labels?.[slot-1]||p.students[slot-1],assignments:p.days.map((d:any)=>{const [id,call,part]=d.slots[slot-1];const q=p.books[id];return {date:d.date,day:d.day,id,title:q.title,field:q.field,call:q.calls[call],part,major:q.major,mid:q.mid,pages:q.pages,completed:posts.some((x:any)=>x.book_id===id),teacher_checked:posts.some((x:any)=>x.book_id===id&&x.teacher_checked),...counts(id)}}),books:p.books.map((q:any,id:number)=>({id,title:q.title,field:q.field,...counts(id)})).filter((q:any)=>q.field!=="자유독서")})
  }
  const book=Number(b.book),q=p.books[book];if(!Number.isInteger(book)||!q||q.field==="자유독서")fail("계획에 있는 지정 도서를 선택해 주세요.");
  if(action==="book"){const posts=check(await scoped("reading_student_posts",owner).eq("book_id",book).order("slot"));const attempts=check(await scoped("reading_student_attempts",owner).eq("book_id",book).eq("solver_slot",slot));const reports=check(await scoped("reading_student_attempts",owner).eq("book_id",book).eq("author_slot",slot));return res({book:q,quizzes:posts.map((x:any)=>publicQuiz(x,slot,attempts.find((a:any)=>a.author_slot===x.slot&&a.question_version===x.version))),reports:reports.filter((x:any)=>x.report&&posts.some((p:any)=>p.slot===slot&&p.version===x.question_version)).map((x:any)=>({slot:x.solver_slot,report:x.report}))})}
  if(action==="save"){
   if(!p.days.some((d:any)=>d.slots[slot-1][0]===book))fail("내 배정 도서만 작성할 수 있습니다.");
   const reflection=str(b.reflection,2000),rating=Number(b.rating),question=str(b.question,500),kind=b.kind,answer=str(b.answer,300),explanation=str(b.explanation,1000),page=Number(b.page),paragraph=str(b.paragraph,100),line=str(b.line,100);
   if(reflection.split(/\r?\n/).filter((x:string)=>x.trim().length>=2).length<2)fail("느낀 점을 두 줄 이상 작성해 주세요.");
   if(!Number.isInteger(rating)||rating<1||rating>5||question.length<2||explanation.length<2||!answer||!Number.isInteger(page)||page<1||(!paragraph&&!line))fail("문제, 정답, 해설, 근거 쪽수와 단락 또는 줄, 별점을 모두 입력해 주세요.");
   if(q.pages&&page>Number(q.pages))fail("근거 쪽수가 전체 쪽수를 초과합니다.");
   let options=kind==="choice"&&Array.isArray(b.options)?b.options.map((x:unknown)=>str(x,200)):[];
   if(kind!=="choice"&&kind!=="short")fail("문제 유형을 확인해 주세요.");
   if(kind==="choice"&&(options.length!==4||options.some((x:string)=>!x)||new Set(options.map(normal)).size!==4||! /^[0-3]$/.test(answer)))fail("서로 다른 보기 4개와 정답 번호를 입력해 주세요.");
   const nq=normal(question);if(!nq)fail("문제를 입력해 주세요.");
   const old=check(await scoped("reading_student_posts",owner).eq("book_id",book).eq("slot",slot).maybeSingle());
   if(kind==="short"){
    // The existing options array stores optional accepted answers for short questions only.
    // Old cached clients omit alternate_answers; preserve the list if the primary answer is unchanged.
    if(b.alternate_answers===undefined){options=old?.kind==="short"&&old.answer===answer?shortAlternates(old):[]}
    else {if(!Array.isArray(b.alternate_answers)||b.alternate_answers.length>4||b.alternate_answers.some((x:unknown)=>typeof x!=="string"||x.trim().length>300))fail("추가 정답은 4개까지, 각각 300자 이내로 입력해 주세요.");options=[...new Set<string>(b.alternate_answers.map((x:string)=>x.trim()).filter((x:string)=>x&&x!==answer))]}
   }
   const version=old?old.version+(old.question!==question||old.answer!==answer||old.explanation!==explanation||old.kind!==kind||JSON.stringify(old.options)!==JSON.stringify(options)||old.page!==page||old.paragraph!==paragraph||old.line!==line?1:0):1;
   check(await db.from("reading_student_posts").upsert({owner_id:owner,plan_key:PLAN,book_id:book,slot,reflection,rating,question,question_normalized:nq,kind,options,answer,explanation,page,paragraph,line,version,updated_at:new Date().toISOString()},{onConflict:"owner_id,plan_key,book_id,slot"}));return res({ok:true})
  }
  if(action==="answer"||action==="report"){
   const author=Number(b.author);if(!Number.isInteger(author)||author<1||author>13||author===slot)fail("친구의 문제를 선택해 주세요.");
   const post=check(await scoped("reading_student_posts",owner).eq("book_id",book).eq("slot",author).single());
   const prev=check(await scoped("reading_student_attempts",owner).eq("book_id",book).eq("author_slot",author).eq("solver_slot",slot).maybeSingle());
   if(action==="report"&&(!prev||prev.question_version!==post.version))fail("먼저 문제를 풀어 주세요.");
   if(Number(b.version)!==post.version)fail("문제가 수정되었습니다. 다시 열어 주세요.");
   const answer=action==="answer"?str(b.answer,300):prev.answer;if(!answer)fail("답을 입력해 주세요.");
   if(post.kind==="choice"&&! /^[0-3]$/.test(answer))fail("보기를 선택해 주세요.");
   const correct=isCorrect(post,answer),report=action==="report"?str(b.report,500):prev?.question_version===post.version?prev.report:"";
   if(action==="report"&&!report)fail("오류 내용을 입력해 주세요.");
   check(await db.from("reading_student_attempts").upsert({owner_id:owner,plan_key:PLAN,book_id:book,author_slot:author,solver_slot:slot,question_version:post.version,answer,correct,report,updated_at:new Date().toISOString()},{onConflict:"owner_id,plan_key,book_id,author_slot,solver_slot"}));return res({correct,answer:post.answer,alternate_answers:shortAlternates(post),explanation:post.explanation,page:post.page,paragraph:post.paragraph,line:post.line})
  }
  fail("지원하지 않는 요청입니다.");
 }catch(e:any){if(e?.msg)return res({error:e.msg},e.status);console.error("reading portal error",e?.name);return res({error:"요청을 처리하지 못했습니다."},400)}
});
