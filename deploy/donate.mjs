// Native form so a donor needs neither the editor nor Companion.
export function donationPage(res,status=200,error=''){
  res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://checkout.stripe.com"})
  // Only server-owned messages are rendered. Never reflect request data.
  res.end(`<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>支持 Humanoit</title><link rel="icon" href="/humanoit-favicon.png">
<style>
*{box-sizing:border-box}
body{margin:0;display:grid;place-items:center;min-height:100svh;padding:18px;background:#1c1a18;color:#faf6ef;font:16px/1.5 system-ui,sans-serif}
main{width:min(100%,420px);padding:clamp(20px,6vw,36px);border:1px solid #49453f;border-radius:18px;background:#282622}
h1{font-size:26px;letter-spacing:-.03em;margin:14px 0 0}
p{color:#cec8bf;margin:8px 0 24px}
label{font-size:14px;font-weight:600}
input,button{width:100%;border-radius:9px;padding:13px;font:inherit}
input{background:#1c1a18;color:inherit;border:1px solid #79736c;margin:7px 0 14px;font-size:22px}
button{background:#b3d28b;color:#1d2412;font-weight:700;border:0;cursor:pointer}
button:hover{background:#c5e29f}
small{display:block;color:#c1bcb4;margin-top:14px}
a{color:#b3d28b}
[role=alert]{color:#ffbdaa}
</style></head><body>
<main><a href="/"><img src="/humanoit.png" width="54" height="54" alt="Humanoit 首页"></a>
<h1>支持 Humanoit</h1>
<p>你的一次性捐赠将帮助这款 3D 编辑器保持免费和开源。</p>
${error?'<p role="alert">'+error+'</p>':''}
${status===503?'':`<form method="post" action="/donate">
<label for="amount">捐赠金额（USD）</label>
<input id="amount" name="amount" type="text" inputmode="decimal" required maxlength="10" placeholder="10.00" autocomplete="off">
<button type="submit">继续前往 Stripe →</button>
<small>最低 $0.50。付款前你可以在 Stripe 页面确认金额。</small>
</form>`}
</main></body></html>`)
}

export function validCents(amount){
  return Number.isInteger(amount)&&amount>=50&&amount<=99999999
}

export function customDonation(body){
  const amounts=new URLSearchParams(body.toString()).getAll('amount')
  if(amounts.length!==1)return
  // Parse decimal digits directly so the amount is exact down to the cent.
  const match=/^(\d{0,6})(?:[.,](\d{1,2}))?$/.exec(amounts[0].trim())
  if(!match)return
  const amount=Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'))
  if(validCents(amount))return {id:'custom',label:'自定义捐赠',amount}
}
