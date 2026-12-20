/* BARDAHL — раздел «Фотоотчёт поста» (вместо группы WhatsApp «Фото отчёт поста»).
   Мастер на смене отправляет любые фото своего поста; руководитель и владелец смотрят.
   Всё (фото и записи) автоматически удаляется через 3 дня — функция post-reports-cleanup, pg_cron.
   Доступ: SEE_ROLES смотрят все филиалы (выбор КШТ / Металлургов); любой мастер отправляет и видит отчёты своего филиала. */
(function(){
'use strict';
var BUCKET='post-reports',BR={1:'Металлургов',2:'КШТ'};
var SEE_ROLES=['admin','leader'];
var phArm=null,phTimer=null;
var rows=[],loaded=false,channel=null,pollTimer=null,reloadTimer=null,urlCache={},busy=false,picked=[],delArm=null,viewer={list:[],i:0};

function $(id){return document.getElementById(id)}
function h(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function client(){try{return typeof db!=='undefined'&&db?db:null}catch(e){return null}}
function prof(){try{return typeof profile!=='undefined'?profile:null}catch(e){return null}}
function role(){var p=prof();return p&&p.role||''}
function canSend(){return role()==='master'&&!!prof()}
function canSee(){return SEE_ROLES.indexOf(role())>=0||canSend()}
function say(m){if(typeof toast==='function')toast(m)}
function short(n){var p=String(n||'').trim().split(/\s+/);return p.length>1?p[0]+' '+p[1].charAt(0)+'.':String(n||'')}
function time(t){return new Date(t).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}
function dayLabel(t){
  var d=new Date(t),a=new Date();a.setHours(0,0,0,0);var b=new Date(d);b.setHours(0,0,0,0);
  var n=Math.round((a-b)/86400000);
  return n===0?'Сегодня':n===1?'Вчера':d.toLocaleDateString('ru-RU',{day:'numeric',month:'long'});
}
/* Филиал для руководителя/владельца: КШТ или Металлургов; «просмотрено» хранится по каждому филиалу. */
var BR_ORDER=[2,1];
function brKey(){var p=prof();return 'bardahl-posts-br-'+(p&&p.user_id||'')}
function curBr(){var v=0;try{v=+localStorage.getItem(brKey())||0}catch(e){}if(!BR[v]){var p=prof();v=p&&BR[p.branch_id]?p.branch_id:BR_ORDER[0]}return v}
function setBr(v){try{localStorage.setItem(brKey(),String(v))}catch(e){}}
function seenKey(b){var p=prof();return 'bardahl-posts-seen-'+(p&&p.user_id||'')+'-'+b}
function lastSeen(b){try{var v=localStorage.getItem(seenKey(b));if(v==null){var p=prof();v=localStorage.getItem('bardahl-posts-seen-'+(p&&p.user_id||''))}return +v||0}catch(e){return 0}}
function markSeen(){if(!canSend()){try{localStorage.setItem(seenKey(curBr()),String(Date.now()))}catch(e){}
  // и на сервере — чтобы цифра в push руководителю была верной
  var c=client(),b=curBr();if(c&&markSeen._b!==b+':'+rows.length){markSeen._b=b+':'+rows.length;try{c.rpc('post_reports_mark_seen',{p_branch:b}).then(function(){},function(){})}catch(e){}}}
  paintBadge()}
// Цифра = сколько МАСТЕРОВ прислали новые фото (а не сколько фото/отправок).
function newIn(b){var t=lastSeen(b),who={};rows.forEach(function(r){if(r.branch_id===b&&new Date(r.created_at).getTime()>t)who[r.created_by||r.master_name]=1});return Object.keys(who).length}

/* ---------- разметка ---------- */
function ensureDom(){
  var tabs=document.querySelector('#app .app-tabs');
  if(!tabs||$('tabPosts'))return !!tabs;
  var b=document.createElement('button');b.type='button';b.id='tabPosts';b.className='secondary hidden';
  b.innerHTML='<span>Фотоотчёт</span><span class="oil-badge hidden" id="postsBadge">0</span>';
  b.addEventListener('click',showPosts);
  tabs.appendChild(b);
  var page=document.createElement('div');page.id='postsPage';page.className='hidden';
  var after=$('oilPage')||$('schedulePage');
  if(after&&after.parentNode)after.parentNode.insertBefore(page,after.nextSibling);else tabs.parentNode.appendChild(page);
  var v=document.createElement('div');v.id='postsViewer';v.className='posts-viewer hidden';
  v.innerHTML='<img alt="Фото поста"><button type="button" class="secondary pv-close" aria-label="Закрыть">✕</button>'+
    '<button type="button" class="secondary pv-prev" aria-label="Назад">‹</button><button type="button" class="secondary pv-next" aria-label="Вперёд">›</button>'+
    '<div class="pv-bar"><span class="pv-count"></span><button type="button" class="primary pv-save">📥 Сохранить</button></div>';
  v.addEventListener('click',function(ev){
    var t=ev.target;
    if(t.classList.contains('pv-prev'))return step(-1);
    if(t.classList.contains('pv-next'))return step(1);
    if(t.classList.contains('pv-save'))return save(viewer.list[viewer.i],t);
    if(t.tagName==='IMG'||t.closest('.pv-bar'))return;
    closeViewer();
  });
  var sx=null;
  v.addEventListener('touchstart',function(e){sx=e.touches[0].clientX},{passive:true});
  v.addEventListener('touchend',function(e){if(sx==null)return;var dx=e.changedTouches[0].clientX-sx;sx=null;if(Math.abs(dx)>50)step(dx<0?1:-1)});
  document.addEventListener('keydown',function(e){if(v.classList.contains('hidden'))return;if(e.key==='ArrowLeft')step(-1);else if(e.key==='ArrowRight')step(1);else if(e.key==='Escape')closeViewer()});
  document.body.appendChild(v);
  return true;
}
function applyAccess(){
  if(!ensureDom())return;
  var ok=canSee()&&!$('app').classList.contains('hidden');
  var tab=$('tabPosts');
  tab.classList.toggle('hidden',!ok);
  tab.style.setProperty('display',ok?'':'none','important');
  if(!ok){$('postsPage').classList.add('hidden');stop();return}
  start();
}

/* ---------- данные ---------- */
// Одна загрузка за раз: обновление по таймеру, realtime и возврат в приложение не должны
// запускаться параллельно — иначе ссылки подписываются дважды и фото качаются заново.
var loading=null,loadAgain=false;
function load(){
  if(loading){loadAgain=true;return loading}
  loading=(async function(){
    try{do{loadAgain=false;await loadOnce()}while(loadAgain)}
    finally{loading=null}
  })();
  return loading;
}
async function loadOnce(){
  var c=client();if(!c||!canSee())return;
  var r=await c.from('post_reports').select('*').order('created_at',{ascending:false}).limit(300);
  if(r.error)return;
  rows=r.data||[];loaded=true;
  await signAll();
  paintBadge();
  if(!$('postsPage').classList.contains('hidden')){paintList();markSeen()}
}
/* Подписанные ссылки живут сутки и хранятся в localStorage (по каждому пользователю).
   Пока ссылка та же, браузер берёт фото из своего кэша и не качает его снова.
   Новую ссылку просим только за час до конца срока. */
var SIGN_TTL=86400,SIGN_MARGIN=3600000;
var noThumb={}; // миниатюры, которые не удалось подписать: в ленте вместо них значок, полное фото — только по нажатию
var urlCacheKey='';
function cacheKey(){var p=prof();return 'bardahl-posts-urls-'+(p&&p.user_id||'')}
function fresh(path){var u=urlCache[path];return !!(u&&u.exp-SIGN_MARGIN>Date.now())}
function loadUrlCache(){
  var k=cacheKey();if(urlCacheKey===k)return;
  urlCacheKey=k;urlCache={};
  try{var o=JSON.parse(localStorage.getItem(k)||'{}');for(var p in o)if(o[p]&&o[p].url&&o[p].exp>Date.now())urlCache[p]=o[p]}catch(e){}
}
function saveUrlCache(){
  // храним только ссылки на фото, которые сейчас есть в отчётах
  var keep={},now=Date.now();
  rows.forEach(function(r){(r.photos||[]).forEach(function(p){[p,thumbOf(p)].forEach(function(x){var u=urlCache[x];if(u&&u.exp>now)keep[x]=u})})});
  urlCache=keep;
  try{localStorage.setItem(urlCacheKey||cacheKey(),JSON.stringify(keep))}catch(e){}
}
async function signPaths(paths){
  var c=client();if(!c||!paths.length)return;
  for(var i=0;i<paths.length;i+=100){
    var t0=Date.now(),res=await c.storage.from(BUCKET).createSignedUrls(paths.slice(i,i+100),SIGN_TTL);
    if(res.error)continue;
    (res.data||[]).forEach(function(x){if(x.signedUrl)urlCache[x.path]={url:x.signedUrl,exp:t0+SIGN_TTL*1000};else if(x.path&&/_t\.jpg$/.test(x.path))noThumb[x.path]=1});
  }
}
async function signAll(){
  if(!client())return;
  loadUrlCache();
  var need=[];
  rows.forEach(function(r){(r.photos||[]).forEach(function(p,i){if(!fresh(p))need.push(p);var t=thumbOf(p);if(i<5&&!fresh(t)&&!noThumb[t])need.push(t)})});
  await signPaths(need);
  saveUrlCache();
}
function start(){
  if(!loaded)load();
  var c=client();
  // After a reconnect Realtime may have missed changes: reload once (not on the first connect).
  if(c&&!channel){try{var joined=false;channel=c.channel('post-reports').on('postgres_changes',{event:'*',schema:'public',table:'post_reports'},function(){clearTimeout(reloadTimer);reloadTimer=setTimeout(load,500)}).on('system',{},function(m){if(!m||m.extension!=='postgres_changes'||m.status!=='ok')return;if(joined){clearTimeout(reloadTimer);reloadTimer=setTimeout(load,500)}joined=true}).subscribe()}catch(e){channel=null}}
  if(!pollTimer)pollTimer=setInterval(function(){if(document.visibilityState==='visible')load()},900000);
}
function stop(){closeCamera&&cam.stream&&closeCamera();var c=client();if(channel&&c){try{c.removeChannel(channel)}catch(e){}}channel=null;clearInterval(pollTimer);pollTimer=null;rows=[];loaded=false;picked=[];urlCache={};urlCacheKey='';noThumb={}}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible'&&channel&&(!window.bardahlWasAway||window.bardahlWasAway(120000)))load()});

/* Счётчик на вкладке: новые отчёты для тех, кто смотрит (руководитель, владелец). */
function paintBadge(){
  var b=$('postsBadge');if(!b)return;
  var n=canSend()?0:BR_ORDER.reduce(function(a,x){return a+newIn(x)},0);
  b.textContent=String(n);b.classList.toggle('hidden',!n);
  // на значке приложения — только у руководителя
  window.__postsBadge=role()==='leader'?n:0;try{window.__bardahlBadgeUpdate&&window.__bardahlBadgeUpdate()}catch(e){}
  paintBrs();
}

/* ---------- страница ---------- */
function showPosts(){
  if(!canSee())return;ensureDom();
  ['queuePage','ordersPage','employeesPage','adminPage','schedulePage','oilPage'].forEach(function(id){var el=$(id);if(el)el.classList.add('hidden')});
  ['tabQueue','tabOrders','tabEmployees','tabAccounts','tabSchedule','tabOil'].forEach(function(id){var el=$(id);if(el){el.classList.remove('primary');el.classList.add('secondary')}});
  var bc=$('branchControls');if(bc)bc.classList.add('hidden');
  var t=$('tabPosts');t.classList.remove('secondary');t.classList.add('primary');
  $('postsPage').classList.remove('hidden');
  render();markSeen();
  if(!loaded)load();
}
// Открыть фотоотчёт после уведомления (js/open-target.js).
window.__bardahlOpenPosts=function(b){if(!canSee()||canSend())return false;b=+b;if(BR[b])setBr(b);showPosts();return true};
function hidePosts(){var p=$('postsPage');if(p)p.classList.add('hidden');var t=$('tabPosts');if(t){t.classList.remove('primary');t.classList.add('secondary')}}

function queuedHtml(){
  var q=window.bdOutbox?window.bdOutbox.list('post'):[];if(!q.length)return '';
  var n=q.reduce(function(a,x){return a+((x.data&&x.data.items)||[]).length},0);
  return '<div class="card posts-queued">⏳ <b>Ждёт отправки: '+q.length+' '+(q.length===1?'фотоотчёт':'фотоотчёта')+', '+n+' фото</b><small>сохранено в телефоне — уйдёт само, когда появится интернет</small></div>';
}
function render(){
  var page=$('postsPage');if(!page)return;
  var html='';
  if(canSend()){
    html+='<div class="card posts-send"><div class="posts-add"><button type="button" class="primary" id="postsCam">📷 Сделать снимок</button>'+
      
      '</div>'+
      '<div class="posts-picked" id="postsPicked"></div>'+
      '<button type="button" class="primary" id="postsSend">Отправить</button></div>';
  }
  else html+='<div class="leader-periods posts-brs" role="group" id="postsBrs"></div>';
  html+='<div id="postsQueued">'+queuedHtml()+'</div><div id="postsList"></div>';
  page.innerHTML=html;
  if(canSend()){
    $('postsSend').addEventListener('click',send);
    $('postsCam').addEventListener('click',openCamera);
    paintPicked();loadDrafts();
  }
  paintBrs();
  paintList();
}
function paintPicked(){
  var box=$('postsPicked'),btn=$('postsSend');if(!box)return;
  box.innerHTML=picked.map(function(p,i){return '<div class="pp"><img src="'+p.url+'" alt=""><button type="button" data-rm="'+i+'" aria-label="Убрать">✕</button></div>'}).join('');
  Array.prototype.forEach.call(box.querySelectorAll('[data-rm]'),function(b){b.addEventListener('click',function(){var i=+b.dataset.rm;URL.revokeObjectURL(picked[i].url);dropDraft(picked[i]);picked.splice(i,1);paintPicked()})});
  if(btn&&!busy)btn.textContent=picked.length?'Отправить ('+picked.length+' фото)':'Отправить';
  if(btn)btn.classList.toggle('hidden',!picked.length&&!busy);
}
function paintBrs(){
  var box=$('postsBrs');if(!box)return;var cur=curBr();
  box.innerHTML=BR_ORDER.map(function(b){var n=b===cur||canSend()?0:newIn(b);
    return '<button type="button" class="leader-period-btn'+(b===cur?' selected':'')+'" data-br="'+b+'">'+h(BR[b])+(n?' <i class="posts-brn">'+n+'</i>':'')+'</button>'}).join('');
  Array.prototype.forEach.call(box.querySelectorAll('[data-br]'),function(el){el.addEventListener('click',function(){
    var b=+el.dataset.br;if(b===curBr())return;setBr(b);markSeen();paintBrs();paintList()})});
}
function paintList(){
  var box=$('postsList');if(!box)return;
  if(!loaded){box.innerHTML=bdSkel(3);return}
  var html='',day='';
  var cur=canSend()?0:curBr();
  rows.forEach(function(r){
    if(cur&&r.branch_id!==cur)return;
    var d=dayLabel(r.created_at);
    if(d!==day){day=d;html+='<div class="posts-day">'+h(d)+'</div>'}
    html+=card(r);
  });
  html=html||('<p class="small posts-empty">Нет отчётов</p>');
  // Ничего не изменилось — не пересоздаём картинки (иначе недогруженные фото начинают качаться заново).
  if(box._html===html)return;
  box._html=html;box.innerHTML=html;
  Array.prototype.forEach.call(box.querySelectorAll('[data-open]'),function(el){el.addEventListener('click',function(){
    var r=rows.find(function(x){return String(x.id)===el.dataset.rid});if(!r)return;openViewer(r.photos,+el.dataset.open)})});
  Array.prototype.forEach.call(box.querySelectorAll('[data-rmph]'),function(el){el.addEventListener('click',function(ev){
    ev.stopPropagation();var path=el.dataset.rmph;
    if(phArm!==path){phArm=path;clearTimeout(phTimer);phTimer=setTimeout(function(){phArm=null;paintList()},4000);paintList();return}
    phArm=null;removePhoto(+el.dataset.rid,path);
  })});
  Array.prototype.forEach.call(box.querySelectorAll('[data-del]'),function(b){b.addEventListener('click',function(){var id=+b.dataset.del;if(delArm!==id){delArm=id;paintList();return}del(id,b)})});
  Array.prototype.forEach.call(box.querySelectorAll('[data-nodel]'),function(b){b.addEventListener('click',function(){delArm=null;paintList()})});
}
function stamp(t){var d=new Date(t);function z(n){return (n<10?'0':'')+n}return z(d.getDate())+'.'+z(d.getMonth()+1)+' '+z(d.getHours())+':'+z(d.getMinutes())}
function card(r){
  var p=prof(),mine=p&&r.created_by===p.user_id&&Date.now()-new Date(r.created_at).getTime()<3600000;
  var ph=r.photos||[],show=ph.slice(0,5),more=ph.length-show.length;
  var out='<div class="card posts-card"><div class="posts-head"><b>'+h(short(r.master_name))+'</b><span>'+stamp(r.created_at)+'</span></div>';
  if(r.note)out+='<div class="posts-note">'+h(r.note)+'</div>';
  out+='<div class="posts-grid n'+Math.min(show.length,5)+'">'+show.map(function(path,i){
    // В ленте только миниатюра (~35 КБ). Полное фото (~0,9 МБ) — только при открытии.
    var u=urlCache[thumbOf(path)];
    var x=false?'<span class="posts-x'+(phArm===path?' armed':'')+'" role="button" data-rmph="'+h(path)+'" data-rid="'+r.id+'" aria-label="Удалить фото">'+(phArm===path?'Удалить?':'✕')+'</span>':'';
    return '<div class="posts-cell"><button type="button" class="posts-ph" data-rid="'+r.id+'" data-open="'+i+'">'+(u?'<img src="'+h(u.url)+'" alt="" loading="lazy">':'<span aria-hidden="true" style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;font-size:22px;opacity:.5">📷</span>')+(i===4&&more>0?'<span class="posts-more">+'+more+'</span>':'')+'</button>'+x+'</div>';
  }).join('')+'</div>';
  if(mine)out+='<div class="oil-actions">'+(delArm===r.id?'<span class="oil-ask">Удалить?</span><button type="button" class="secondary oil-mini oil-yes" data-del="'+r.id+'">Да</button><button type="button" class="secondary oil-mini" data-nodel="1">Нет</button>':'<button type="button" class="secondary oil-mini oil-mini-del" data-del="'+r.id+'">Удалить</button>')+'</div>';
  return out+'</div>';
}

/* ---------- просмотр фото ---------- */
function openViewer(list,i){viewer.list=list||[];viewer.i=i||0;$('postsViewer').classList.remove('hidden');showCur()}
function closeViewer(){var v=$('postsViewer');v.classList.add('hidden');v.querySelector('img').removeAttribute('src')}
function step(d){if(!viewer.list.length)return;viewer.i=(viewer.i+d+viewer.list.length)%viewer.list.length;showCur()}
function showCur(){
  var v=$('postsViewer'),path=viewer.list[viewer.i],u=urlCache[path],img=v.querySelector('img');
  if(u&&u.exp>Date.now())img.src=u.url;
  else{
    // ссылки нет или истекла — подписываем только это фото
    img.removeAttribute('src');
    signPaths([path]).then(function(){saveUrlCache();var n=urlCache[path];if(n&&viewer.list[viewer.i]===path&&!v.classList.contains('hidden'))img.src=n.url});
  }
  v.querySelector('.pv-count').textContent=(viewer.i+1)+' / '+viewer.list.length;
  var many=viewer.list.length>1;v.querySelector('.pv-prev').style.display=many?'':'none';v.querySelector('.pv-next').style.display=many?'':'none';
}
async function save(path,btn){
  var u=urlCache[path];if(!u)return;var old=btn.textContent;btn.disabled=true;btn.textContent='…';
  try{
    var blob=await (await fetch(u.url)).blob(),name='post-'+Date.now()+'.jpg',file=null;
    try{file=new File([blob],name,{type:'image/jpeg'})}catch(e){}
    if(file&&navigator.canShare&&navigator.canShare({files:[file]})&&/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)){try{await navigator.share({files:[file]});return}catch(e){if(e&&e.name==='AbortError')return}}
    var a=document.createElement('a'),o=URL.createObjectURL(blob);a.href=o;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(o)},4000);
  }catch(e){say('Не удалось сохранить')}
  finally{btn.disabled=false;btn.textContent=old}
}

/* ---------- камера: снимать подряд, каждое фото сразу в отчёт ---------- */
var cam={stream:null,el:null,zoom:1,hwZoom:false,torch:false};
var MAX_SIDE=1600,JPEG_Q=.7; // ~250–400 КБ на фото; было 2048/0.85 (~0,9 МБ). 1280/0.75 было мыльно, 2560/0.88 — долго грузилось
// Фото удаляются через 3 дня: столько же браузеру разрешено держать их в кэше (раньше — 1 час).
var CACHE_SECONDS='259200';
// Миниатюра для ленты (~30 КБ) лежит рядом с фото: «…/имя_t.jpg». Полное фото грузится только при открытии.
var THUMB_SIDE=420,THUMB_Q=.72;
function thumbOf(path){return String(path).replace(/\.jpg$/,'_t.jpg')}
function camDom(){
  if(cam.el)return cam.el;
  var d=document.createElement('div');d.id='postsCamera';d.className='posts-camera hidden';
  d.innerHTML='<video playsinline autoplay muted></video><div class="pc-flash"></div>'+
    '<button type="button" class="secondary pc-close" aria-label="Закрыть">✕</button>'+
    '<button type="button" class="pc-torch hidden" aria-label="Вспышка">⚡</button>'+
    '<div class="pc-zoom"></div>'+
    '<div class="pc-strip"></div>'+
    '<div class="pc-bar"><span class="pc-count">0 фото</span><button type="button" class="pc-shot" aria-label="Снять"></button><button type="button" class="primary pc-done">Готово</button></div>';
  d.querySelector('.pc-close').onclick=closeCamera;
  // «Готово» — закрываем камеру и сразу отправляем снятое (без связи — уйдёт в очередь само).
  d.querySelector('.pc-done').onclick=function(){closeCamera();if(picked.length&&canSend())send()};
  d.querySelector('.pc-shot').onclick=shoot;
  d.querySelector('.pc-torch').onclick=toggleTorch;
  document.body.appendChild(d);cam.el=d;return d;
}
async function openCamera(){
  if(!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia))return fallbackCamera();
  var d=camDom();
  try{
    cam.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:4032},height:{ideal:3024}},audio:false});
  }catch(e){return fallbackCamera()}
  var v=d.querySelector('video');v.srcObject=cam.stream;try{await v.play()}catch(e){}
  d.classList.remove('hidden');document.body.style.overflow='hidden';
  setupControls();paintCam();
}
/* Вспышка и зум: аппаратные, если камера телефона их отдаёт браузеру; иначе зум цифровой (обрезка кадра). */
var ZOOMS=[1,2,3];
function track(){return cam.stream&&cam.stream.getVideoTracks()[0]}
function caps(){var t=track();try{return t&&t.getCapabilities?t.getCapabilities():{}}catch(e){return {}}}
function setupControls(){
  cam.zoom=1;cam.torch=false;cam.ic=null;cam.noPhoto=false;var c=caps();
  // Непрерывная автофокусировка и экспозиция, если камера это поддерживает.
  try{var adv={};if(c.focusMode&&c.focusMode.indexOf('continuous')>=0)adv.focusMode='continuous';if(c.exposureMode&&c.exposureMode.indexOf('continuous')>=0)adv.exposureMode='continuous';if(Object.keys(adv).length)track().applyConstraints({advanced:[adv]}).catch(function(){})}catch(e){}
  cam.hwZoom=!!(c.zoom&&c.zoom.max>1);
  cam.el.querySelector('.pc-torch').classList.toggle('hidden',!c.torch);
  cam.el.querySelector('.pc-torch').classList.remove('on');
  var box=cam.el.querySelector('.pc-zoom');
  box.innerHTML=ZOOMS.map(function(z){return '<button type="button" data-z="'+z+'">'+z+'×</button>'}).join('');
  Array.prototype.forEach.call(box.querySelectorAll('[data-z]'),function(b){b.onclick=function(){setZoom(+b.dataset.z)}});
  setZoom(1);
}
async function setZoom(z){
  cam.zoom=z;var c=caps(),v=cam.el.querySelector('video');
  if(cam.hwZoom){
    var want=Math.max(c.zoom.min||1,Math.min(c.zoom.max,z));
    try{await track().applyConstraints({advanced:[{zoom:want}]});v.style.transform=''}catch(e){cam.hwZoom=false}
  }
  if(!cam.hwZoom)v.style.transform=z>1?'scale('+z+')':'';
  Array.prototype.forEach.call(cam.el.querySelectorAll('.pc-zoom [data-z]'),function(b){b.classList.toggle('on',+b.dataset.z===z)});
}
async function toggleTorch(){
  var t=track();if(!t)return;var on=!cam.torch;
  try{await t.applyConstraints({advanced:[{torch:on}]});cam.torch=on}catch(e){say('Вспышка недоступна — используйте «Камера телефона»')}
  cam.el.querySelector('.pc-torch').classList.toggle('on',cam.torch);
}
// Готовим фото к отправке сразу после снимка/выбора (сжатие + миниатюра), пока мастер снимает дальше.
function prep(item){
  if(item.prep)return item.prep;
  item.prep=(async function(){
    if(!item.ready)item.ready=await shrink(item.file);
    if(!item.thumb)try{item.thumb=await resize(item.ready,THUMB_SIDE,THUMB_Q)}catch(e){}
    return item;
  })();
  item.prep.catch(function(){item.prep=null});
  return item.prep;
}
function addPicked(item){picked.push(item);if(!item.did)item.did=Date.now()+'-'+Math.random().toString(36).slice(2,7);prep(item).then(function(it){if(window.bdBlobs&&!it.restored)window.bdBlobs.put(dKey()+it.did,it.ready).catch(function(){})}).catch(function(){});return item}
// Черновик фотоотчёта: снятые, но не отправленные фото лежат в памяти телефона (связь пропала, приложение закрылось — всё на месте).
function dKey(){var p=prof();return 'post-draft:'+((p&&p.user_id)||'')+':'}
var draftsLoaded='';
function loadDrafts(){
  var k=dKey();if(!window.bdBlobs||draftsLoaded===k)return;draftsLoaded=k;
  window.bdBlobs.keys(k).then(function(keys){return Promise.all(keys.map(function(key){return window.bdBlobs.get(key).then(function(b){return b?{did:key.slice(k.length),ready:b}:null})}))}).then(function(list){
    var have={};picked.forEach(function(x){have[x.did]=1});
    (list||[]).forEach(function(x){if(x&&!have[x.did]&&picked.length<20){picked.push({did:x.did,ready:x.ready,restored:true,url:URL.createObjectURL(x.ready)});prep(picked[picked.length-1])}});
    paintPicked();
  }).catch(function(){});
}
function dropDraft(it){if(window.bdBlobs&&it&&it.did)window.bdBlobs.del(dKey()+it.did)}
// Без связи: фото фотоотчёта — в очередь (в памяти телефона), уйдут сами.
async function queuePost(list){
  var p=prof();if(!p||!window.bdOutbox||!window.bdBlobs)return say('Нет связи — попробуйте, когда появится интернет');
  var stamp=Date.now(),items=[];
  for(var i=0;i<list.length;i++){
    var it=await prep(list[i]),k='post-q:'+stamp+'-'+i;
    await window.bdBlobs.put(k,it.ready);if(it.thumb)await window.bdBlobs.put(k+':t',it.thumb);
    items.push({k:k,t:!!it.thumb,path:p.user_id+'/'+stamp+'-'+i+'-'+Math.random().toString(36).slice(2,7)+'.jpg'});
  }
  window.bdOutbox.add('post',{items:items});
  list.forEach(function(x){dropDraft(x);try{URL.revokeObjectURL(x.url)}catch(e){}});picked=[];
  say('Нет связи — фотоотчёт сохранён в телефоне и уйдёт сам');paintPicked();var qd=$('postsQueued');if(qd)qd.innerHTML=queuedHtml();
}
function addFiles(files){
  Array.prototype.forEach.call(files||[],function(f){if(picked.length<20)addPicked({file:f,url:URL.createObjectURL(f)})});
  paintPicked();
}
function fallbackCamera(){
  // Камера браузера недоступна — открываем обычную камеру телефона (по одному снимку).
  var i=document.createElement('input');i.type='file';i.accept='image/*';i.capture='environment';
  i.onchange=function(){addFiles(i.files)};
  i.click();
}
async function shoot(){
  if(picked.length>=20)return say('Не больше 20 фото');
  var v=cam.el.querySelector('video');if(!v.videoWidth)return;
  // Где браузер умеет (Android Chrome) — настоящий снимок с матрицы, а не кадр из видео.
  if(window.ImageCapture&&(cam.hwZoom||cam.zoom===1)&&!cam.noPhoto){
    try{
      var ic=cam.ic||(cam.ic=new ImageCapture(track()));
      flashFx();
      var raw=await ic.takePhoto(cam.torch?{fillLightMode:'flash'}:{});
      var b=await shrink(raw);addPicked({ready:b,url:URL.createObjectURL(b)});paintCam();paintPicked();return;
    }catch(e){cam.noPhoto=true}
  }
  // Цифровой зум: берём центр кадра. Кадр видео обычно меньше, чем фото, поэтому лишний раз не уменьшаем.
  var dz=cam.hwZoom?1:cam.zoom,sw=v.videoWidth/dz,sh=v.videoHeight/dz,sx=(v.videoWidth-sw)/2,sy=(v.videoHeight-sh)/2;
  var k=Math.min(1,MAX_SIDE/Math.max(sw,sh)),c=document.createElement('canvas');
  c.width=Math.round(sw*k);c.height=Math.round(sh*k);
  var g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(v,sx,sy,sw,sh,0,0,c.width,c.height);
  flashFx();
  c.toBlob(function(b){if(!b)return;addPicked({ready:b,url:URL.createObjectURL(b)});paintCam();paintPicked()},'image/jpeg',JPEG_Q);
}
function flashFx(){
  var f=cam.el.querySelector('.pc-flash');f.classList.remove('on');void f.offsetWidth;f.classList.add('on');
  try{if(navigator.vibrate)navigator.vibrate(30)}catch(e){}
}
function paintCam(){
  if(!cam.el)return;
  cam.el.querySelector('.pc-count').textContent=picked.length+' фото';
  cam.el.querySelector('.pc-done').textContent=picked.length?'Готово ('+picked.length+')':'Готово';
  var st=cam.el.querySelector('.pc-strip');
  st.innerHTML=picked.map(function(p){return '<img src="'+p.url+'" alt="">'}).join('');
  st.scrollLeft=st.scrollWidth;
}
function closeCamera(){
  if(cam.torch){try{track().applyConstraints({advanced:[{torch:false}]})}catch(e){}cam.torch=false}
  if(cam.stream){cam.stream.getTracks().forEach(function(t){t.stop()});cam.stream=null}
  if(cam.el){cam.el.classList.add('hidden');cam.el.querySelector('video').srcObject=null}
  document.body.style.overflow='';paintPicked();
}

/* ---------- отправка ---------- */
function shrink(file){return resize(file,MAX_SIDE,JPEG_Q)}
function resize(file,side,q){
  return new Promise(function(resolve,reject){
    var img=new Image(),url=URL.createObjectURL(file);
    img.onload=function(){
      var k=Math.min(1,side/Math.max(img.width,img.height)),c=document.createElement('canvas');
      c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
      var g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);
      c.toBlob(function(b){b?resolve(b):reject(new Error('Фото не обработалось'))},'image/jpeg',q);
    };
    img.onerror=function(){URL.revokeObjectURL(url);reject(new Error('Это не фото'))};
    img.src=url;
  });
}
async function send(){
  if(busy)return;
  if(!picked.length)return say('Добавьте фото поста');
  var p=prof();if(!p)return;
  if(!navigator.onLine&&window.bdOutbox)return queuePost(picked.slice());
  var btn=$('postsSend');busy=true;btn.disabled=true;
  var paths=[];
  try{
    // По 3 фото одновременно; к каждому — миниатюра для ленты (её ошибка не мешает отправке).
    var done=0,next=0,list=picked.slice(),out=new Array(list.length),stamp0=Date.now();
    btn.textContent='Отправляем 0 из '+list.length+'…';
    async function worker(){
      while(next<list.length){
        var i=next++;
        var it=await prep(list[i]),blob=it.ready;
        var path=p.user_id+'/'+stamp0+'-'+i+'-'+Math.random().toString(36).slice(2,7)+'.jpg';
        var up=await client().storage.from(BUCKET).upload(path,blob,{contentType:'image/jpeg',upsert:false,cacheControl:CACHE_SECONDS});
        if(up.error)throw up.error;
        out[i]=path;paths.push(path);
        try{var tb=it.thumb||await resize(blob,THUMB_SIDE,THUMB_Q);await client().storage.from(BUCKET).upload(thumbOf(path),tb,{contentType:'image/jpeg',upsert:false,cacheControl:CACHE_SECONDS});paths.push(thumbOf(path))}catch(e){}
        done++;btn.textContent='Отправляем '+done+' из '+list.length+'…';
      }
    }
    await Promise.all([worker(),worker(),worker()]);
    paths=out.slice();
    var r=await client().rpc('post_report_create',{p_photos:paths,p_note:null});
    if(r.error)throw r.error;
    picked.forEach(function(x){URL.revokeObjectURL(x.url);dropDraft(x)});picked=[];
    say('Фотоотчёт отправлен');
    await load();paintPicked();
  }catch(e){
    if(paths.length)try{await client().storage.from(BUCKET).remove(paths.concat(paths.map(thumbOf)))}catch(e2){}
    if(window.bdOutbox&&window.bdOutbox.isNetErr(e)){busy=false;btn.disabled=false;return queuePost(picked.slice())}
    say('Не удалось отправить: '+(e.message||e));
  }finally{busy=false;btn.disabled=false;paintPicked()}
}
async function removePhoto(id,path){
  if(busy)return;busy=true;
  try{
    var r=await client().rpc('post_report_remove_photo',{p_id:id,p_path:path});
    if(r.error)throw r.error;
    await client().storage.from(BUCKET).remove([path,thumbOf(path)]);
    say('Фото удалено');await load();
  }catch(e){say('Не получилось: '+(e.message||e))}
  finally{busy=false}
}
async function del(id,b){
  if(busy)return;busy=true;b.disabled=true;
  try{
    var r=await client().rpc('post_report_delete',{p_id:id});
    if(r.error)throw r.error;
    if(r.data&&r.data.length)await client().storage.from(BUCKET).remove(r.data.concat(r.data.map(thumbOf)));
    delArm=null;say('Удалено');await load();
  }catch(e){say('Не получилось: '+(e.message||e))}
  finally{busy=false}
}

/* ---------- подключение ---------- */
if(window.bdOutbox)window.bdOutbox.register('post',async function(d){
  var c=client();if(!c||!window.bdBlobs)return false;var paths=[];
  for(var i=0;i<d.items.length;i++){
    var it=d.items[i],b=await window.bdBlobs.get(it.k);if(!b)continue;
    var up=await c.storage.from(BUCKET).upload(it.path,b,{contentType:'image/jpeg',upsert:false,cacheControl:CACHE_SECONDS});
    if(up.error&&!/exist|duplicate/i.test(up.error.message||''))throw up.error;
    if(it.t){try{var tb=await window.bdBlobs.get(it.k+':t');if(tb)await c.storage.from(BUCKET).upload(thumbOf(it.path),tb,{contentType:'image/jpeg',upsert:false,cacheControl:CACHE_SECONDS})}catch(e){}}
    paths.push(it.path);
  }
  if(paths.length){var r=await c.rpc('post_report_create',{p_photos:paths,p_note:null});if(r.error)throw r.error}
  d.items.forEach(function(it){window.bdBlobs.del(it.k);window.bdBlobs.del(it.k+':t')});
  setTimeout(function(){var q=$('postsQueued');if(q)q.innerHTML=queuedHtml();Promise.resolve().then(load).catch(function(){})},0);return true});
function init(){
  ensureDom();
  if(typeof window.switchPage==='function'){var o=window.switchPage;window.switchPage=function(){hidePosts();return o.apply(this,arguments)}}
  ['tabSchedule','tabOil'].forEach(function(id){var el=$(id);if(el)el.addEventListener('click',hidePosts)});
  // «Масло» может появиться позже — ловим нажатие на него через делегирование.
  document.addEventListener('click',function(e){var t=e.target.closest&&e.target.closest('#tabOil,#tabSchedule');if(t)hidePosts()},true);
  if(typeof window.bootApp==='function'){var ob=window.bootApp;window.bootApp=async function(p){var r=await ob.apply(this,arguments);applyAccess();return r}}
  var app=$('app');
  if(app&&window.MutationObserver)new MutationObserver(function(){if(app.classList.contains('hidden')){hidePosts();applyAccess()}else if(canSee())applyAccess()}).observe(app,{attributes:true,attributeFilter:['class']});
  applyAccess();
}
init();
})();
