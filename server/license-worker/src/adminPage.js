// Admin page served at GET /admin by the license worker. Self-contained (no CDN).
// Buyer-typed names/emails are untrusted → always rendered with textContent, never innerHTML.
export const ADMIN_HTML = `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Quản lý mã — Aviation Ops Sim JP Pro</title>
<style>
:root{--bg:#0f172a;--card:#111c33;--line:#22304d;--tx:#e2e8f0;--mut:#94a3b8;--ac:#38bdf8;--ok:#22c55e;--warn:#f59e0b;--bad:#ef4444}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,"Hiragino Sans",sans-serif;background:var(--bg);color:var(--tx)}
main{max-width:980px;margin:0 auto;padding:16px}h1{font-size:20px;margin:6px 0 14px}h2{font-size:16px;margin:0 0 10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin-bottom:14px}
input,select,button{font:inherit;border-radius:8px;border:1px solid var(--line);background:#0b1426;color:var(--tx);padding:8px 10px}
button{background:var(--ac);color:#04121f;border:0;font-weight:600;cursor:pointer}button.sec{background:#1e293b;color:var(--tx);border:1px solid var(--line)}
button.bad{background:var(--bad);color:#fff}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.code{font-family:ui-monospace,Menlo,monospace;font-weight:700;letter-spacing:.5px}.mut{color:var(--mut);font-size:13px}
.pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:700}
.on{background:#14532d;color:#bbf7d0}.off{background:#7f1d1d;color:#fecaca}.free{background:#1e3a5f;color:#bae6fd}
.item{border-top:1px solid var(--line);padding:10px 0}.item:first-child{border-top:0}
.alert{color:var(--warn);font-weight:700}details summary{cursor:pointer;color:var(--mut);font-size:13px}
ul.ev{margin:6px 0 0;padding-left:18px;font-size:13px;color:var(--mut)}#out{white-space:pre-wrap}
</style></head><body><main>
<h1>Quản lý mã đăng nhập</h1>
<section class="card" id="loginCard"><h2>Mật khẩu quản trị</h2>
<div class="row"><input id="key" type="password" placeholder="ADMIN_KEY" autocomplete="current-password" style="flex:1;min-width:220px"><button id="enter">Vào</button></div>
<p class="mut">Chỉ lưu trong tab này, đóng tab là mất.</p></section>
<div id="app" hidden>
<section class="card"><h2>Tạo mã mới</h2>
<div class="row"><label>Số mã <input id="count" type="number" min="1" max="50" value="1" style="width:80px"></label>
<label>Số máy mỗi mã <select id="maxDev"><option>1</option><option selected>2</option><option>3</option></select></label>
<input id="label" placeholder="Ghi chú (vd: khách lớp tháng 12)" style="flex:1;min-width:180px"><button id="issue">Tạo</button></div>
<p id="out" class="code"></p></section>
<section class="card"><div class="row" style="justify-content:space-between"><h2>Danh sách mã</h2>
<div class="row"><input id="q" placeholder="Tìm mã, tên, email"><button class="sec" id="reload">Tải lại</button></div></div>
<p class="mut" id="sum"></p><div id="list"></div></section></div>
</main><script>
const $=id=>document.getElementById(id);let KEY=sessionStorage.getItem('aos_admin')||'';let ALL=[];
const EV={issued:'Tạo mã',bound:'Gắn với người dùng',new_device:'Thêm máy',other_person:'⚠ Người khác dùng mã',too_many_devices:'⚠ Quá số máy',copied_session:'⚠ Sao chép phiên sang máy khác',auto_locked:'⛔ Tự khoá',refused_locked:'Từ chối (mã đang khoá)',admin_locked:'Bạn đã khoá',admin_unlocked:'Bạn đã mở khoá',admin_reset:'Bạn đã đặt lại',admin_set:'Bạn đã sửa',admin_removed_device:'Bạn đã gỡ máy'};
const fmt=t=>t?new Date(t).toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'short'}):'';
async function api(a,b){const r=await fetch('/api/admin/'+a,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+KEY},body:JSON.stringify(b||{})});const j=await r.json().catch(()=>({error:'server_error'}));if(r.status===401){sessionStorage.removeItem('aos_admin');$('app').hidden=true;$('loginCard').hidden=false;alert('Sai mật khẩu');}return j;}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function btn(text,cls,fn){const b=el('button',cls,text);b.onclick=fn;return b;}
function render(){const q=$('q').value.trim().toLowerCase();const L=$('list');L.textContent='';
const rows=ALL.filter(c=>!q||[c.code,c.label,c.owner&&c.owner.name,c.owner&&c.owner.email].join(' ').toLowerCase().includes(q));
const used=ALL.filter(c=>c.owner).length,locked=ALL.filter(c=>c.status!=='active').length,warn=ALL.filter(c=>c.alerts>0).length;
$('sum').textContent='Tổng '+ALL.length+' mã · đã dùng '+used+' · đang khoá '+locked+' · có cảnh báo '+warn;
for(const c of rows){const it=el('div','item');const top=el('div','row');top.append(el('span','code',c.code));
top.append(el('span','pill '+(c.status!=='active'?'off':(c.owner?'on':'free')),c.status!=='active'?'Đang khoá':(c.owner?'Đang dùng':'Chưa dùng')));
if(c.alerts)top.append(el('span','alert','⚠ '+c.alerts+' cảnh báo'));if(c.label)top.append(el('span','mut',c.label));it.append(top);
it.append(el('div','mut',c.owner?('Người dùng: '+c.owner.name+' · '+c.owner.email+' · từ '+fmt(c.owner.boundAt)):'Chưa gắn người dùng'));
it.append(el('div','mut','Máy: '+c.devices.length+'/'+c.maxDevices+(c.devices.length?' — '+c.devices.map(d=>(d.country||'?')+' '+fmt(d.lastSeen)).join(' · '):'')));
const act=el('div','row');act.style.marginTop='6px';
if(c.status==='active')act.append(btn('Khoá mã','bad',async()=>{const r=prompt('Lý do khoá (không bắt buộc):','chia sẻ mã');if(r===null)return;await api('lock',{code:c.code,reason:r});load();}));
else act.append(btn('Mở khoá','',async()=>{await api('unlock',{code:c.code});load();}));
act.append(btn('Đặt lại (xoá người dùng + máy)','sec',async()=>{if(!confirm('Đặt lại mã '+c.code+'? Người đang dùng sẽ bị đăng xuất.'))return;await api('reset',{code:c.code});load();}));
act.append(btn('Đổi số máy','sec',async()=>{const n=prompt('Số máy tối đa (1–10):',c.maxDevices);if(!n)return;await api('set',{code:c.code,maxDevices:Number(n)});load();}));
for(const d of c.devices)act.append(btn('Gỡ máy '+(d.country||'')+' '+fmt(d.firstSeen),'sec',async()=>{if(!confirm('Gỡ máy này? Máy đó sẽ bị đăng xuất.'))return;await api('remove_device',{code:c.code,device:d.id});load();}));
it.append(act);const det=el('details');det.append(el('summary',null,'Nhật ký'));const ul=el('ul','ev');
for(const e of c.events){let s=fmt(e.t)+' — '+(EV[e.type]||e.type);if(e.triedName)s+=' ('+e.triedName+(e.triedEmail?', '+e.triedEmail:'')+')';if(e.country)s+=' · '+e.country;if(e.reason)s+=' · '+e.reason;ul.append(el('li',null,s));}
det.append(ul);it.append(det);L.append(it);}}
async function load(){const j=await api('list');if(j.codes){ALL=j.codes;render();}else if(j.error&&j.error!=='unauthorized')$('sum').textContent='Lỗi: '+j.error;}
$('enter').onclick=async()=>{KEY=$('key').value.trim();const j=await api('list');if(j.codes){sessionStorage.setItem('aos_admin',KEY);$('loginCard').hidden=true;$('app').hidden=false;ALL=j.codes;render();}};
$('issue').onclick=async()=>{const j=await api('issue',{count:Number($('count').value),maxDevices:Number($('maxDev').value),label:$('label').value});$('out').textContent=j.codes?j.codes.join('\\n'):('Lỗi: '+j.error);load();};
$('reload').onclick=load;$('q').oninput=render;
if(KEY){api('list').then(j=>{if(j.codes){$('loginCard').hidden=true;$('app').hidden=false;ALL=j.codes;render();}});}
</script></body></html>`;
