// Server-rendered, aggregate numbers only. No external resources or scripts.
export function usageLogin(message=''){
  return `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Humanoit · 登录</title>
<style>
*{box-sizing:border-box}
body{display:grid;place-items:center;min-height:100svh;margin:0;padding:24px;background:#191816;color:#f8f5ee;font:15px/1.5 system-ui,sans-serif}
form{width:min(360px,100%)}
h1{font-size:22px;margin:0 0 24px}
input,button{display:block;width:100%;font:inherit;padding:10px 12px;border-radius:6px}
input{margin-top:6px;color:inherit;background:#242321;border:1px solid #655e56}
input:focus-visible{outline:2px solid #ffb47c}
p{color:#c3bdb5;font-size:14px}
[role=alert]{color:#ffae96}
button{cursor:pointer;background:#ffb47c;color:#211913;font-weight:650;border:0;margin-top:20px}
</style>
<form action="/usage/login" method="post">
<h1>Humanoit / 使用统计</h1>
<label>仪表板密码<input type="password" name="password" autocomplete="current-password" required autofocus></label>
${message?'<p role="alert">'+message+'</p>':''}
<p>在此浏览器保持登录 30 天。</p>
<button>登录</button></form></html>`
}

export function usagePage({daily,week,month,all}){
  const number=n=>n.toLocaleString('en-US')
  const today=daily[0]
  const recent=daily.slice(0,30)
  const peak=Math.max(...recent.map(d=>d.active))
  const cells=values=>values.map(n=>'<td>'+number(n)+'</td>').join('')
  return `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Humanoit · 使用统计</title>
<style>
*{box-sizing:border-box}
body{margin:0 auto;padding:36px 22px;max-width:1060px;background:#191816;color:#f8f5ee;font:15px/1.55 system-ui,sans-serif;font-variant-numeric:tabular-nums}
header,.legend{display:flex;gap:18px;align-items:center;flex-wrap:wrap}
header{justify-content:space-between;border-bottom:1px solid #46423d;padding-bottom:16px}
h1,h2,p{margin:0}h1{font-size:19px}h2{font-size:17px;margin:30px 0 8px}
a,button{color:#ffc494;text-underline-offset:4px}
button{background:none;border:1px solid #655e56;border-radius:5px;font:inherit;padding:5px 10px;cursor:pointer}
p,.legend,small,th{color:#c3bdb5;font-size:13px}
strong{font-size:38px;letter-spacing:-1px}
.chart{display:flex;height:132px;align-items:end;gap:4px;border-bottom:1px solid #71685f;margin:20px 0 8px}
.bar{width:100%;display:flex;flex-direction:column;max-width:64px}
.new{background:#ffb47c}.back{background:#81c7bc}
i{display:inline-block;width:10px;height:10px;margin-right:6px}
.scroll{overflow:auto}
table{border-collapse:collapse;width:100%;text-align:right;white-space:nowrap}
th,td{padding:9px 10px;border-bottom:1px solid #3a3733}
th{font-weight:500}th:first-child{text-align:left;padding-left:0}
tbody tr:hover{background:#292624}tbody tr:first-child>*{color:#ffc494}
.daily tr>*:nth-child(6){font-weight:700}
footer{margin-top:22px}footer p{margin:6px 0}
</style>
<header><h1>Humanoit / 使用统计</h1><div class="legend"><a href="/usage/daily.csv">下载每日 CSV</a>
<form method="post" action="/usage/logout"><button>退出登录</button></form></div></header>
<h2>今日活跃 · ${today.day} UTC</h2>
<strong>${number(today.active)}</strong>
<div class="legend"><span><i class="new"></i>${number(today.newActive)} 新增</span><span><i class="back"></i>${number(today.returningActive)} 回访</span></div>
<div class="chart" role="img" aria-label="每日活跃浏览器，从最早到最新。数值见每日表格。">
${recent.reverse().map(d=>`<div class="bar" title="${d.day} · 新增 ${d.newActive}，回访 ${d.returningActive}" style="height:${100*d.active/(peak||1)}%"><div class="new" style="flex:${d.newActive}"></div><div class="back" style="flex:${d.returningActive}"></div></div>`).join('')}
</div>
<p>${recent[0].day} – ${today.day} · 每日活跃浏览器峰值 ${number(peak)}</p>
<h2>唯一浏览器</h2>
<div class="scroll"><table><thead><tr><th>周期</th><th>访问</th><th>编辑器就绪</th><th>活跃</th></tr></thead>
<tbody>${[['今日',today],['最近 7 天',week],['最近 30 天',month],['全部时间',all]].map(([label,d])=>`<tr><th>${label}</th>${cells([d.visitors,d.ready,d.active])}</tr>`).join('')}</tbody></table></div>
<h2>每日活动</h2>
<p>每个周期都包含截至今日的数据。统计始于 ${daily.at(-1).day} UTC。</p>
<div class="scroll"><table class="daily"><thead><tr><th>日期 (UTC)</th><th>访问者</th><th>新访问者</th><th>回访者</th><th>编辑器就绪</th><th>活跃</th><th>新增活跃</th><th>回访活跃</th></tr></thead>
<tbody>${daily.slice(0,30).map(d=>`<tr><th>${d.day}</th>${cells([d.visitors,d.newVisitors,d.returningVisitors,d.ready,d.active,d.newActive,d.returningActive])}</tr>`).join('')}</tbody></table></div>
<footer><p>活跃指编辑器就绪后发生了点击、按键或滚动。仅访问包括停留在设置阶段的人。</p>
<p>新访问者指当天首次访问的人。新增活跃浏览器指当天首次交互的人，即使之前访问过。</p>
<p>计数为近似人数。不同设备或清除存储可能被计为两次。隐私偏好设置可能导致访问未被统计。</p></footer>
</html>`
}
