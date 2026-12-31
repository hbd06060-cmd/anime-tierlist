// AI 호출을 한곳에 모은 파일. Vercel AI Gateway의 매달 무료 크레딧으로 돈다.
// 별도 키가 없다. Vercel이 요청마다 넣어 주는 OIDC 토큰으로 인증한다.
const MODELS = (process.env.AI_MODELS || 'google/gemini-2.5-flash,openai/gpt-5-mini').split(',').map(s => s.trim());
// 무료 크레딧은 취향 라이브러리와 같이 쓴다. 이 금액(달러) 아래로 남으면 여기서는 쓰지 않는다
const KEEP = 0;
let seen = { at: 0, left: null };

async function creditLeft(token) {
  if (Date.now() - seen.at < 300000) return seen.left;
  try {
    const r = await fetch('https://ai-gateway.vercel.sh/v1/credits', { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(5000) });
    const left = Number((await r.json()).balance);
    seen = { at: Date.now(), left: r.ok && Number.isFinite(left) ? left : null };
  } catch { seen = { at: Date.now(), left: null }; }
  return seen.left;
}

// 우리 사이트 화면에서 온 요청만 받는다
export function sameSite(req) {
  try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
}

// 프롬프트를 보내고 JSON을 돌려받는다. ok(값)이 참인 답만 쓴다. 다 실패하면 이유를 던진다
export async function askJSON(req, prompt, { max = 3000, wait = 20000, ok = () => true } = {}) {
  if (String(prompt).length > 40000) throw new Error('too_long');
  const token = req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN;
  if (!token) throw new Error('no_oidc_token');
  const left = await creditLeft(token);
  if (left !== null && left < KEEP) throw new Error('credit_low');
  let last;
  for (const model of MODELS) {
    try {
      const r = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
        method: 'POST',
        signal: AbortSignal.timeout(wait),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, max_tokens: max, reasoning_effort: 'low', messages: [{ role: 'user', content: String(prompt) }] })
      });
      const text = await r.text();
      if (!r.ok) throw new Error(model + ' ' + r.status + ' ' + text.slice(0, 200));
      const res = JSON.parse(text);
      const c = res.choices?.[0]?.message?.content || '';
      const from = c.search(/[\[{]/), to = Math.max(c.lastIndexOf('}'), c.lastIndexOf(']'));
      if (from < 0 || to < from) throw new Error(model + ' no json');
      const value = JSON.parse(c.slice(from, to + 1));
      if (!ok(value)) throw new Error(model + ' bad shape');
      console.log('ai', model, JSON.stringify(res.usage));
      return value;
    } catch (e) { last = e; console.error('ai', e.message); }
  }
  throw last;
}
