/** The operations page (/admin): one self-contained HTML file, no outside scripts. Text is always set as text, never HTML. */
export function adminPage(): string {
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Wordmoor 營運</title><style>
body{font:15px system-ui,sans-serif;background:#1a1423;color:#EFE6C8;margin:0;padding:16px;max-width:1100px}
h1{font-size:20px;margin:0 0 12px}h2{font-size:16px;margin:20px 0 8px}
input,button,select{font:inherit;padding:6px 10px;border:2px solid #8A6A3A;background:#2F2718;color:#EFE6C8;min-height:36px}
button{cursor:pointer;background:#8A6A3A}button.warn{background:#a25141}
table{border-collapse:collapse;width:100%;margin-top:8px}td,th{border-bottom:1px solid #3a3040;padding:6px;text-align:left;vertical-align:top}
.muted{opacity:.7;font-size:13px}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.err{color:#f29bb8}
pre{white-space:pre-wrap;font-size:12px;margin:4px 0;opacity:.8}[hidden]{display:none!important}
</style></head><body>
<h1>Wordmoor 營運</h1>
<div class="row" id="login"><input id="tok" type="password" placeholder="ADMIN_TOKEN" autocomplete="off" size="34"><button id="go">進入</button></div>
<div id="app" hidden>
  <div class="row"><input id="q" placeholder="玩家名字或 ID（空白＝待處理清單）" size="34"><button id="find">查詢</button><button id="errs">看錯誤回報</button><span id="msg" class="muted"></span></div>
  <div id="out"></div>
</div>
<script>
const $=(id)=>document.getElementById(id);
let tok=sessionStorage.getItem("wm-admin")||"";
const api=async(path,body)=>{const r=await fetch(path,{method:body?"POST":"GET",headers:{"x-admin-token":tok,"content-type":"application/json"},body:body?JSON.stringify(body):undefined});if(!r.ok)throw new Error(String(r.status));return r.json();};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=String(text);if(cls)e.className=cls;return e;};
const when=(ms)=>ms?new Date(ms).toLocaleString():"";
function msg(t,bad){$("msg").textContent=t;$("msg").className=bad?"err":"muted";}
async function open(){try{await api("/api/admin/queue");sessionStorage.setItem("wm-admin",tok);$("login").hidden=true;$("app").hidden=false;load();}catch(e){$("login").append(el("span"," 無法進入（"+e.message+"）","err"));}}
async function load(){
  msg("讀取中…");
  try{const q=$("q").value.trim();const d=await api("/api/admin/queue"+(q?"?q="+encodeURIComponent(q):""));render(d.users);msg(d.users.length+" 位玩家"+(q?"":"（有檢舉、禁言、停權或作弊嫌疑）"));}catch(e){msg("讀取失敗："+e.message,true);}
}
function render(users){
  const out=$("out");out.replaceChildren();
  const t=el("table");const h=el("tr");for(const c of ["玩家","狀態","近 7 天檢舉（被檢舉的話）","處理"])h.append(el("th",c));t.append(h);
  for(const u of users){
    const tr=el("tr");
    const a=el("td");a.append(el("div",u.name),el("div",u.id,"muted"),el("div","Lv "+u.level+" · "+u.gamesPlayed+" 場 · "+(u.signedIn?"已登入":"訪客")+" · 最後上線 "+when(u.lastSeenAt),"muted"));
    const s=el("td");
    if(u.bannedUntil)s.append(el("div","停權到 "+when(u.bannedUntil),"err"));
    if(u.mutedUntil)s.append(el("div","禁言到 "+when(u.mutedUntil)));
    if(u.underReview)s.append(el("div","作弊嫌疑（太快答對 "+u.fastAnswers+" 次）","err"));
    for(const l of u.modLog.slice(-3))s.append(el("div",when(l.at)+" "+l.action+(l.note?"："+l.note:""),"muted"));
    const r=el("td");for(const x of u.reports)r.append(el("div",when(x.at)+"　"+(x.text??"（表情或固定短句）")));
    const act=el("td");const row=el("div",null,"row");
    const days=el("input");days.type="number";days.min="1";days.value="1";days.style.width="64px";
    const note=el("input");note.placeholder="備註";note.size=10;
    const btn=(label,action,warn)=>{const b=el("button",label,warn?"warn":"");b.onclick=async()=>{if((action==="ban")&&!confirm("確定停權 "+u.name+" "+days.value+" 天？"))return;try{await api("/api/admin/action",{userId:u.id,action,days:Number(days.value),note:note.value});msg("已處理："+u.name+" "+label);load();}catch(e){msg("失敗："+e.message,true);}};return b;};
    row.append(days,el("span","天","muted"),note,btn("禁言","mute"),btn("解除禁言","unmute"),btn("停權","ban",true),btn("解除停權","unban"),btn("清除檢舉","clear-reports"),btn("清除作弊嫌疑","clear-review"));
    act.append(row);tr.append(a,s,r,act);t.append(tr);
  }
  out.append(t);
}
async function errs(){
  msg("讀取中…");
  try{const d=await api("/api/admin/errors");const out=$("out");out.replaceChildren(el("h2","最近的錯誤回報（伺服器重開後清空；完整紀錄在主機的 Logs）"));
    for(const e of d.errors){const b=el("div");b.append(el("div",when(e.at)+" · "+e.count+" 次 · "+(e.scene??"")+" · "+(e.version??"")),el("div",e.message,"err"),el("pre",e.stack??""),el("div",e.ua??"","muted"));out.append(b);}
    msg(d.errors.length+" 種錯誤");}catch(e){msg("讀取失敗："+e.message,true);}
}
$("go").onclick=()=>{tok=$("tok").value;open();};$("tok").onkeydown=(e)=>{if(e.key==="Enter"){tok=$("tok").value;open();}};
$("find").onclick=load;$("q").onkeydown=(e)=>{if(e.key==="Enter")load();};$("errs").onclick=errs;
if(tok)open();
</script></body></html>`;
}
