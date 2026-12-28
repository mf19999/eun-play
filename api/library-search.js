// One-request adapter for the school catalogue. Disabled until the operator approves use.
const REMOTE = 'https://read365.edunet.net/alpasq/api/search';
const SCHOOL = 'B100002289';
function settings() {
  const max = Number(process.env.READ365_APPROVED_MAX_DISPLAY || 10);
  const maxDisplay = [10,20,50,100].includes(max) ? max : 10;
  const approved = process.env.READ365_API_ENABLED === 'true';
  const configured = !!(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY && process.env.LIBRARY_ADMIN_EMAIL);
  return {enabled: approved && configured, maxDisplay, reason: !approved ? '운영기관의 외부 API 이용 승인 확인 전입니다.' : !configured ? '서버의 관리자 인증 설정이 필요합니다.' : ''};
}
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const cfg = settings();
  if (req.method === 'GET') return res.status(200).json(cfg);
  if (req.method !== 'POST') {
    res.setHeader('Allow','GET, POST');
    return res.status(405).json({message:'허용되지 않은 요청입니다.'});
  }
  if (!cfg.enabled) return res.status(503).json({message:cfg.reason});
  const token = req.headers.authorization || '';
  if (!/^Bearer [^\s]+$/.test(token)) return res.status(401).json({message:'관리자 로그인이 필요합니다.'});
  try {
    const auth = await fetch(process.env.SUPABASE_URL.replace(/\/$/,'') + '/auth/v1/user', {
      headers: {apikey:process.env.SUPABASE_ANON_KEY, Authorization:token},
      redirect:'error', signal:AbortSignal.timeout(8000)
    });
    if (!auth.ok) return res.status(401).json({message:'관리자 인증이 만료되었습니다.'});
    const user = await auth.json();
    if (!user.id || user.email !== process.env.LIBRARY_ADMIN_EMAIL) return res.status(403).json({message:'관리자 권한이 필요합니다.'});
  } catch {
    return res.status(503).json({message:'관리자 인증 서버 연결 실패'});
  }
  let input;
  try { input = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch { }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return res.status(400).json({message:'요청 JSON이 올바르지 않습니다.'});
  const {page, display, lCode, mCode, sCode, categoryCode, searchKeyword} = input;
  const code = v => typeof v === 'string' && /^\d{9}$/.test(v);
  if (!Number.isSafeInteger(page) || page < 1 || ![10,20,50,100].includes(display) || display > cfg.maxDisplay)
    return res.status(400).json({message:'페이지 또는 승인된 요청 건수를 확인하세요. 최대 '+cfg.maxDisplay+'건'});
  if ([lCode,mCode,sCode,categoryCode].some(v=>v!==undefined&&!code(v)) ||
      (mCode&&!lCode) || (sCode&&!mCode) || (categoryCode !== (sCode||mCode||lCode)) ||
      (mCode && mCode.slice(0,3)!==lCode.slice(0,3)) || (sCode && sCode.slice(0,6)!==mCode.slice(0,6)))
    return res.status(400).json({message:'분류 코드가 올바르지 않습니다.'});
  if (searchKeyword !== undefined && (typeof searchKeyword !== 'string' || searchKeyword.length > 100))
    return res.status(400).json({message:'검색어는 100자 이하여야 합니다.'});
  if (!categoryCode && !searchKeyword?.trim()) return res.status(400).json({message:'분류 또는 검색어를 선택하세요.'});
  const payload = {page,display,neisCode:[SCHOOL],provCode:'B10',schoolName:'광운초등학교',coverYn:'N',facet:'Y'};
  for (const [k,v] of Object.entries({lCode,mCode,sCode,categoryCode,searchKeyword})) if(v) payload[k]=v;
  try {
    // No cookies, admin credentials or browser headers are sent to the external service.
    // Exactly one request; no automated paging or retries.
    const upstream = await fetch(REMOTE,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(10000)});
    if (!upstream.ok) return res.status(502).json({message:'독서로 응답 오류 (HTTP '+upstream.status+')'});
    const result = await upstream.json();
    if (result?.status!=='OK' || !Array.isArray(result.data?.bookList)) return res.status(502).json({message:'독서로 검색 응답 형식이 다릅니다.'});
    return res.status(200).json(result);
  } catch {
    return res.status(502).json({message:'독서로 연결 또는 JSON 응답 처리 실패'});
  }
};
