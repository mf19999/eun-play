document.querySelectorAll('[data-year]').forEach(el=>el.textContent=new Date().getFullYear());
const form=document.querySelector('#applyForm');
if(form){
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const button=form.querySelector('button[type="submit"]');
    const notice=document.querySelector('#formMessage');
    const d=new FormData(form);
    const payload={guardian:String(d.get('guardian')||'').trim(),phone:String(d.get('phone')||'').trim(),grade:String(d.get('grade')||''),courses:d.getAll('course'),schedule:String(d.get('schedule')||'').trim(),message:String(d.get('message')||'').trim()};
    if(!payload.courses.length){notice.textContent='희망 수업을 하나 이상 선택해 주세요.';return;}
    if(!window.supabase||!window.SUPABASE_URL||!window.SUPABASE_ANON_KEY){notice.textContent='문의 시스템 설정을 확인 중입니다. 잠시 후 다시 시도해 주세요.';return;}
    button.disabled=true;button.textContent='전송 중...';
    try{
      const client=window.supabase.createClient(window.SUPABASE_URL,window.SUPABASE_ANON_KEY);
      const {error}=await client.from('inquiries').insert(payload);
      if(error)throw error;
      form.reset();notice.textContent='문의가 정상적으로 접수되었습니다. 확인 후 입력하신 연락처로 안내해 드리겠습니다.';
    }catch(err){console.error(err);const code=String(err?.code||'NETWORK_OR_CONFIG');notice.textContent='전송하지 못했습니다. 오류 코드: '+code+'. 잠시 후 다시 시도해 주세요.';}
    finally{button.disabled=false;button.textContent='문의 내용 전송하기';}
  });
}
