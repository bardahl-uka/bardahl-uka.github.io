/* BARDAHL — раздел «Остаток масла» (вместо группы WhatsApp). Лента записей трёх видов:
   - «Накладная» — мастер или руководитель присылает фото накладной; бухгалтер отмечает «✓ Подтвердил»;
   - «Поставили на розлив» — мастер или руководитель пишет, какую бочку и в какой бокс; бухгалтер отмечает «✓ Списал»;
   - «Списали» — бухгалтер пишет сам, что списал; мастер, руководитель или владелец ставит 👍 (на бочке написали «Списано»).
   Пока запись ждёт реакции, висит плашка над вкладками и счётчик на вкладке.
   Видят: ROLES_SEE ниже. База: backend/oil.sql. */
(function(){
'use strict';
var BUCKET='oil-invoices', BR={1:'Металлургов',2:'КШТ'};
// Пока раздел виден только владельцу (и бухгалтеру, когда владелец создаст ему вход). Мастерам и руководителю включить позже: добавить 'master','leader'.
var ROLES_SEE=['admin','accountant','leader','master']; // мастер видит только свой филиал (ограничено в базе)
var arch={month:'',kind:'all',br:1,q:'',rows:[],loaded:false,busy:false};
// Архив: мастер видит только свой филиал (ограничено в базе); бухгалтер, руководитель, владелец переключают филиал.
function archByBr(){return myRole()!=='master'}
function archBr(){return isAcc()?accBr:arch.br}
// Что показывать в списке: бухгалтер видит только выбранный сверху филиал.
function inMyBr(e){return !isAcc()||e.branch_id===accBr}
var entries=[], loaded=false, filter='pending', channel=null, pollTimer=null, reloadTimer=null;
var urlCache={}, lastLocal=0, busy=false, deleteArm=null;

function $(id){return document.getElementById(id)}
function h(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function client(){try{return typeof db!=='undefined'&&db?db:null}catch(e){return null}}
function prof(){try{return typeof profile!=='undefined'?profile:null}catch(e){return null}}
function myRole(){var p=prof();return p&&p.role||''}
// Отдельные сотрудники, которым раздел уже открыт (пробный доступ до открытия всем мастерам).
var USERS_SEE=['c251937e-f168-4492-8e2c-124ce4fd10af']; // Мануйлов Андрей (мастер, Металлургов)
function canSee(){var p=prof();return ROLES_SEE.indexOf(myRole())>=0||!!(p&&USERS_SEE.indexOf(p.user_id)>=0)}
// Кнопки «Прочитано» и «Списал» — только у бухгалтера (владелец их не видит).
function isAcc(){return myRole()==='accountant'}
function isFloor(){var r=myRole();return r==='master'||r==='leader'||r==='admin'}
function say(m){if(typeof toast==='function')toast(m);else alert(m)}
function fmt(t){if(!t)return'';var d=new Date(t);if(d.toDateString()===new Date().toDateString())return d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});return d.toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).replace(',','')}
// Бухгалтер загружает накладную (файл/галерея), мастер — фотографирует.
var ICO_CAM='<svg class="oil-svg" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.6"/></svg>';
var ICO_UPLOAD='<svg class="oil-svg" viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M28 4H12a4 4 0 0 0-4 4v32a4 4 0 0 0 4 4h24a4 4 0 0 0 4-4V16z" fill="currentColor" fill-opacity=".2"/><path d="M28 4v12h12"/><path d="M24 36V22M18 28l6-6 6 6"/></g></svg>';
function fullTime(t){if(!t)return'';var d=new Date(t);function z(n){return (n<10?'0':'')+n}return z(d.getDate())+'.'+z(d.getMonth()+1)+' '+z(d.getHours())+':'+z(d.getMinutes())}
function short(n){n=String(n||'').trim();var p=n.split(/\s+/);return p.length>1?p[0]+' '+p[1].charAt(0)+'.':n}

// Кто должен отреагировать: 'acc' — бухгалтер (накладную прочитать, бочку списать),
// 'ack' — мастер/руководитель/владелец ставит 👍 на списание бухгалтера (на бочке написали «Списано»), '' — готово.
function fromAcc(e){return e.kind==='invoice'&&e.created_by_role==='accountant'}
function waitingOn(e){
  // Накладная от бухгалтера ждёт ✓ мастера/руководителя, как «Списано в розлив».
  if(fromAcc(e))return e.ack_at?'':'ack';
  if(e.kind==='invoice')return e.read_at?'':'acc';
  if(e.kind==='bottled')return e.written_off_at?'':'acc';
  return e.ack_at?'':'ack';
}
function pendingList(){return entries.filter(function(e){return waitingOn(e)})}
// Иконки (одноцветные, цвет берут из кнопки): бочка с каплей (+ стрелка «ушло» у списания), накладная с галочкой.
function svgIco(body){return '<svg class="oil-svg" viewBox="0 0 48 48" aria-hidden="true">'+body+'</svg>'}
var BARREL='<g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6h20M9 42h20"/><path d="M10 6c-2 6-2 30 0 36M28 6c2 6 2 30 0 36"/><path d="M8.6 15h20.8M8.6 33h20.8"/></g><path d="M9 15h20v18H9z" fill="currentColor" fill-opacity=".22"/><path d="M19 19.5c2.8 3.6 4.4 6 4.4 8a4.4 4.4 0 0 1-8.8 0c0-2 1.6-4.4 4.4-8z" fill="currentColor"/>';
var ICO_WRITEOFF=svgIco(BARREL+'<g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M33 24h8M37.5 20l4 4-4 4"/></g>');
var ICO_BOTTLED=svgIco('<g transform="translate(5 0)">'+BARREL+'</g>');
var ICO_INVOICE=svgIco('<defs><mask id="oilChk"><rect width="48" height="48" fill="#fff"/><path d="M29.5 35l2.5 2.5 4.5-5" fill="none" stroke="#000" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></mask></defs><g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M10 5h19l9 9v27a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z" fill="currentColor" fill-opacity=".22"/><path d="M29 5v9h9"/><path d="M13 20h10M13 26h14M13 32h7"/></g><circle cx="33" cy="35" r="8.5" fill="currentColor" mask="url(#oilChk)"/>');
function kindOf(e){var k=KIND[e.kind]||KIND.invoice;return fromAcc(e)?{icon:k.icon,title:'Перемещение'}:k}
var KIND={invoice:{icon:ICO_INVOICE,title:'Накладная'},bottled:{icon:ICO_BOTTLED,title:'Поставили на розлив'},writeoff:{icon:ICO_WRITEOFF,title:'Списано в розлив'}};

/* ---------- разметка ---------- */
function ensureDom(){
  var tabs=document.querySelector('#app .app-tabs');
  if(!tabs||$('tabOil'))return !!tabs;
  var b=document.createElement('button');b.type='button';b.id='tabOil';b.className='secondary hidden';
  b.innerHTML='<span>Масло</span><span class="oil-badge hidden" id="oilBadge">0</span>';
  b.addEventListener('click',function(){showOil()});
  tabs.appendChild(b);
  var alert=document.createElement('button');alert.type='button';alert.id='oilAlert';alert.className='oil-alert hidden';
  alert.addEventListener('click',function(){filter='pending';showOil()});
  tabs.parentNode.insertBefore(alert,tabs);
  var page=document.createElement('div');page.id='oilPage';page.className='hidden';
  var sched=$('schedulePage');
  if(sched&&sched.parentNode)sched.parentNode.insertBefore(page,sched.nextSibling);else tabs.parentNode.appendChild(page);
  var viewer=document.createElement('div');viewer.id='oilViewer';viewer.className='oil-viewer hidden';
  viewer.innerHTML='<div class="oil-zoom"><img alt="Накладная"></div><div class="oil-zoom-tools"><button type="button" class="secondary oil-zoom-btn" data-z="-1" aria-label="Уменьшить">−</button><button type="button" class="secondary oil-zoom-btn" data-z="1" aria-label="Увеличить">+</button></div><button type="button" class="secondary oil-viewer-close" aria-label="Закрыть">✕</button><button type="button" class="primary oil-viewer-save">📥 Сохранить фото</button>';
  // Увеличение фото накладной: нажатие — ×2,5 в точке нажатия (ещё раз — назад), щипок двумя пальцами,
  // колёсико мыши, кнопки − / +. Увеличенное фото двигается пальцем или прокруткой.
  var box=viewer.querySelector('.oil-zoom'),img=viewer.querySelector('.oil-zoom img'),z=1,fit=null;
  function fitSize(){var W=box.clientWidth,H=box.clientHeight,nw=img.naturalWidth||1,nh=img.naturalHeight||1,k=Math.min(W/nw,H/nh);return {w:nw*k,h:nh*k}}
  function setZoom(nz,cx,cy){
    nz=Math.max(1,Math.min(5,nz));if(!fit)fit=fitSize();
    var r=box.getBoundingClientRect();if(cx==null){cx=r.left+r.width/2;cy=r.top+r.height/2}
    var ox=box.scrollLeft+cx-r.left,oy=box.scrollTop+cy-r.top,ratio=nz/z;z=nz;
    viewer.classList.toggle('zoomed',z>1);
    if(z>1){img.style.width=(fit.w*z)+'px';img.style.height=(fit.h*z)+'px'}else{img.style.width='';img.style.height=''}
    box.scrollLeft=ox*ratio-(cx-r.left);box.scrollTop=oy*ratio-(cy-r.top);
  }
  function resetZoom(){z=1;fit=null;viewer.classList.remove('zoomed');img.style.width='';img.style.height='';box.scrollLeft=0;box.scrollTop=0}
  img.addEventListener('load',resetZoom);
  var moved=false,pinch=null;
  box.addEventListener('touchstart',function(ev){moved=false;if(ev.touches.length===2){var a=ev.touches[0],b=ev.touches[1];pinch={d:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),z:z}}},{passive:true});
  box.addEventListener('touchmove',function(ev){moved=true;if(pinch&&ev.touches.length===2){ev.preventDefault();var a=ev.touches[0],b=ev.touches[1],d=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);setZoom(pinch.z*d/pinch.d,(a.clientX+b.clientX)/2,(a.clientY+b.clientY)/2)}},{passive:false});
  box.addEventListener('touchend',function(ev){if(ev.touches.length<2)pinch=null},{passive:true});
  box.addEventListener('wheel',function(ev){ev.preventDefault();setZoom(z*(ev.deltaY<0?1.25:0.8),ev.clientX,ev.clientY)},{passive:false});
  viewer.addEventListener('click',function(ev){
    var t=ev.target;
    if(t.classList.contains('oil-viewer-save')){savePhoto(img.src,viewer.dataset.name||'nakladnaya.jpg',t);return}
    if(t.classList.contains('oil-zoom-btn')){setZoom(t.dataset.z==='1'?z*1.6:z/1.6);return}
    if(t===img){if(moved){moved=false;return}setZoom(z>1?1:2.5,ev.clientX,ev.clientY);return}
    if(z>1&&t===box)return;
    viewer.classList.add('hidden');img.removeAttribute('src');resetZoom();
  });
  document.body.appendChild(viewer);
  return true;
}

function applyAccess(){
  if(!ensureDom())return;
  var ok=canSee()&&!$('app').classList.contains('hidden');
  var tab=$('tabOil');
  tab.classList.toggle('hidden',!ok);
  tab.style.setProperty('display',ok?'':'none','important');
  if(!ok){$('oilPage').classList.add('hidden');$('oilAlert').classList.add('hidden');stop();return}
  start();
  subscribePush();
  if(openOilFromUrl){openOilFromUrl=false;try{history.replaceState(null,'',location.pathname)}catch(e){}showOil()}
}

/* ---------- данные ---------- */
async function load(){
  var c=client();if(!c||!canSee())return;
  var r=await c.from('oil_entries').select('*').is('deleted_at',null).order('created_at',{ascending:false}).limit(200);
  if(r.error){if(!loaded)say('Остаток масла не загрузился: '+r.error.message);return}
  var before={};entries.forEach(function(e){before[e.id]=stamp(e)});
  var mineBefore=myPending().map(function(e){return e.id});
  entries=r.data||[];
  // Сигнал — только если появилась новая запись, которая ждёт именно меня.
  var fresh=loaded&&myPending().some(function(e){return mineBefore.indexOf(e.id)<0});
  if(fresh&&Date.now()-lastLocal>4000)ping();
  loaded=true;
  await signUrls();
  paintAlert();
  syncArch();
  if(filter==='archive'&&arch.loaded)await loadArchive(true);
  softRefresh();
}
function stamp(e){return [e.ack_at,e.read_at,e.written_off_at,e.created_at].join('|')}
// Миниатюра накладной для списков лежит рядом: «…/имя_t.jpg» (у старых её нет — показываем полное фото).
function thumbOf(path){return String(path).replace(/\.jpg$/,'_t.jpg')}
var noThumb={};
async function signUrls(list){
  var c=client();if(!c)return;var now=Date.now();
  var need=[];(list||entries).forEach(function(e){var p=e.photo_path;if(!p)return;if(!(urlCache[p]&&urlCache[p].exp>now))need.push(p);var t=thumbOf(p);if(!noThumb[t]&&!(urlCache[t]&&urlCache[t].exp>now))need.push(t)});
  if(!need.length)return;
  for(var i=0;i<need.length;i+=100){
    var r=await c.storage.from(BUCKET).createSignedUrls(need.slice(i,i+100),3600);
    if(r.error||!r.data)continue;
    r.data.forEach(function(x){if(x.signedUrl)urlCache[x.path]={url:x.signedUrl,exp:now+50*60000};else if(x.path&&/_t\.jpg$/.test(x.path))noThumb[x.path]=1});
  }
}
function scheduleLoad(){clearTimeout(reloadTimer);reloadTimer=setTimeout(load,400)}
function start(){
  if(!loaded)load();
  var c=client();
  if(c&&!channel){
    // After a reconnect Realtime may have missed changes: reload once (not on the first connect).
    try{var joined=false;channel=c.channel('oil-entries').on('postgres_changes',{event:'*',schema:'public',table:'oil_entries'},scheduleLoad).on('system',{},function(m){if(!m||m.extension!=='postgres_changes'||m.status!=='ok')return;if(joined)scheduleLoad();joined=true}).subscribe()}catch(e){channel=null}
  }
  if(!pollTimer)pollTimer=setInterval(function(){if(document.visibilityState==='visible')load()},900000);
}
function stop(){
  var c=client();
  if(channel&&c){try{c.removeChannel(channel)}catch(e){}}
  channel=null;clearInterval(pollTimer);pollTimer=null;entries=[];loaded=false;pushDone=false;
}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible'&&channel&&(!window.bardahlWasAway||window.bardahlWasAway(120000)))load()});

// Новая запись, которая ждёт меня: короткий сигнал и вибрация (без всплывающей надписи).
function ping(){
  try{if(navigator.vibrate)navigator.vibrate([120,60,120])}catch(e){}
  try{var A=window.AudioContext||window.webkitAudioContext;if(A){var a=new A(),o=a.createOscillator(),g=a.createGain();o.frequency.value=880;g.gain.value=.08;o.connect(g);g.connect(a.destination);o.start();o.stop(a.currentTime+.18)}}catch(e){}
  try{if(document.visibilityState!=='visible'&&window.Notification&&Notification.permission==='granted')new Notification('BARDAHL · Остаток масла',{body:'Новое действие — откройте раздел',icon:'icon-192.png'})}catch(e){}
}

/* ---------- уведомление ---------- */
// Уведомление — только тому, от кого ждут ответа:
// накладные и бочки на розлив → бухгалтеру; списания бухгалтера → мастерам, руководителю, владельцу.
function myPending(){
  var want=isAcc()?'acc':isFloor()?'ack':'';
  return entries.filter(function(e){return want&&waitingOn(e)===want});
}
function paintAlert(){
  var list=myPending();
  var badge=$('oilBadge'),al=$('oilAlert');
  badge.textContent=String(list.length);badge.classList.toggle('hidden',!list.length);
  tabNotify(list.length);
  // Плашку над вкладками не показываем: уведомление — только красный счётчик на вкладке.
  al.classList.add('hidden');return;
  var n=list.length,acc=0,ack=0;list.forEach(function(e){if(waitingOn(e)==='acc')acc++;else ack++});
  var parts=[];if(acc)parts.push('бухгалтер: '+acc);if(ack)parts.push('отметить 👍: '+ack);
  al.innerHTML='<span class="oil-alert-dot"></span><b>Остаток масла</b><span>'+n+' '+word(n)+' ждут · '+parts.join(' · ')+'</span><span class="oil-alert-go">Открыть</span>';
  al.classList.toggle('mine',!!((isAcc()&&acc)||(isFloor()&&ack)));
  al.classList.remove('hidden');
}
// Уведомление на вкладке браузера (ПК): «(2) BARDAHL…» и красный кружок с цифрой на значке сайта.
var baseTitle=document.title,baseIcon=null,iconCache={};
// Общая цифра на значке приложения = масло + фотоотчёт (руководитель). Вызывается и из posts.js.
window.__bardahlBadgeUpdate=function(){try{var tot=(window.__oilBadge||0)+(window.__postsBadge||0);if(navigator.setAppBadge){tot?navigator.setAppBadge(tot).catch(function(){}):navigator.clearAppBadge&&navigator.clearAppBadge().catch(function(){})}}catch(e){}};
function tabNotify(n){
  try{
    document.title=(n?'('+n+') ':'')+baseTitle.replace(/^\(\d+\)\s*/,'');
    // Администратору цифра на значке приложения не нужна — только внутри приложения.
    var noBadge=myRole()==='admin';
    window.__oilBadge=noBadge?0:n;var tot=window.__oilBadge+(window.__postsBadge||0); // значок = масло + фотоотчёт (руководитель)
    if(navigator.setAppBadge){tot?navigator.setAppBadge(tot).catch(function(){}):navigator.clearAppBadge&&navigator.clearAppBadge().catch(function(){})}
    var link=document.querySelector('link[rel="icon"]');if(!link)return;
    if(!baseIcon)baseIcon=link.href;
    if(!n){link.href=baseIcon;return}
    var key=n>9?'9+':String(n);
    if(iconCache[key]){link.href=iconCache[key];return}
    var draw=function(img){
      var c=document.createElement('canvas');c.width=c.height=64;var g=c.getContext('2d');
      if(img)g.drawImage(img,0,0,64,64);
      else{g.fillStyle='#111';g.fillRect(0,0,64,64);g.fillStyle='#ffd21a';g.font='900 40px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('B',26,36)}
      g.fillStyle='#ff2d3a';g.beginPath();g.arc(44,20,20,0,Math.PI*2);g.fill();
      g.fillStyle='#fff';g.font='bold '+(key.length>1?22:28)+'px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(key,44,22);
      return c.toDataURL('image/png');
    };
    var img=new Image();
    img.onload=function(){var u;try{u=draw(img)}catch(e){try{u=draw(null)}catch(e2){}}if(u){iconCache[key]=u;link.href=u}};
    img.onerror=function(){try{iconCache[key]=draw(null);link.href=iconCache[key]}catch(e){}};
    img.src='icon-192.png?v=4';
  }catch(e){}
}
function word(n){n=n%100;if(n>10&&n<20)return'записей';n=n%10;return n===1?'запись':n>=2&&n<=4?'записи':'записей'}

/* ---------- страница ---------- */
function showOil(){
  if(!canSee())return;
  ensureDom();
  ['queuePage','ordersPage','employeesPage','adminPage','schedulePage','postsPage'].forEach(function(id){var el=$(id);if(el)el.classList.add('hidden')});
  ['tabQueue','tabOrders','tabEmployees','tabAccounts','tabSchedule','tabPosts'].forEach(function(id){var el=$(id);if(el){el.classList.remove('primary');el.classList.add('secondary')}});
  var bc=$('branchControls');if(bc)bc.classList.add('hidden');
  var t=$('tabOil');t.classList.remove('secondary');t.classList.add('primary');
  $('oilPage').classList.remove('hidden');
  try{if(window.Notification&&Notification.permission==='default')Notification.requestPermission()}catch(e){}
  render();
  if(!loaded)load();
}
function hideOil(){
  var p=$('oilPage');if(p)p.classList.add('hidden');
  var t=$('tabOil');if(t){t.classList.remove('primary');t.classList.add('secondary')}
}

var compose=null; // 'invoice' | 'bottled' | 'writeoff'
var accBr=1; // бухгалтер: выбранный сверху филиал (1 — Металлургов, 2 — КШТ) — для отправки, активных и архива
// Бухгалтер пишет только «Списали» (как в WhatsApp) и отмечает «Принял»/«Списал» на записях мастеров.
// Из мастеров с накладными работают только эти — отправляют, видят и отмечают ✓ (то же в базе: oil_invoice_masters()):
// Мануйлов, Шатаев (Металлургов), Данилов, Белоусов (КШТ).
var INVOICE_MASTERS=['c251937e-f168-4492-8e2c-124ce4fd10af','64e147f3-97e5-4260-ae3b-9bc9218f52b4','01d96995-4d91-4769-b8ac-b623ed9aa5ff','6575c1a9-75ea-4bfd-b6c2-064426fec168'];
function canInvoice(){var p=prof();return myRole()!=='master'||!!(p&&INVOICE_MASTERS.indexOf(p.user_id)>=0)}
function kindsForMe(){return isFloor()?(canInvoice()?['bottled','invoice']:['bottled']):isAcc()?['writeoff','invoice']:[]}
/* ---------- рабочее окно бухгалтера ---------- */
function brTabText(b){var n=pendingList().filter(function(e){return e.branch_id===b}).length;return BR[b]+(n?'<span class="oil-cnt">'+n+'</span>':'')}
var MONTHS=['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
// Счётчик по месяцам у бухгалтера: ‹ месяц › · 4 плитки в строку с разницей к прошлому месяцу.
var mst={month:null,rows:null,busy:false,at:0,from:null};
function mKey(d){d=new Date(d);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')}
function mShift(m,k){var y=+m.slice(0,4),mo=+m.slice(5,7)-1+k;var d=new Date(y,mo,1);return mKey(d)}
async function loadMonthStats(){
  var c=client();if(!c||mst.busy)return;mst.busy=true;
  var m=mst.month||curMonth(),from=mShift(m,-1),to=mShift(m,1);
  try{
    var r=await c.from('oil_entries').select('id,kind,note,box,comment,photo_path,branch_id,created_at,created_by_role,created_by_name,written_off_at,written_off_by_name,read_at,read_by_name,ack_at,ack_by_name').is('deleted_at',null)
      .gte('created_at',new Date(+from.slice(0,4),+from.slice(5,7)-1,1).toISOString()).lt('created_at',new Date(+to.slice(0,4),+to.slice(5,7)-1,1).toISOString()).limit(5000);
    if(!r.error){mst.rows=r.data||[];mst.from=m;mst.at=Date.now()}
  }catch(e){}
  mst.busy=false;var st=$('oilStats');if(st)st.outerHTML=accStatsHtml();
  if(mst.sel&&filter==='pending'){var bx=$('oilMainList');if(bx){bx.innerHTML=mainListHtml();bind(bx)}}
}
function accStatsHtml(){
  var m=mst.month||(mst.month=curMonth());
  if(!mst.rows||mst.from!==m||Date.now()-mst.at>60000){if(!mst.busy)setTimeout(loadMonthStats,0);if(!mst.rows||mst.from!==m)return '<div class="oil-mstats" id="oilStats">'+bdSkel(2,false)+'</div>'}
  var rows=mst.rows.filter(function(e){return e.branch_id===accBr});
  function cnt(mm){
    var x=rows.filter(function(e){return mKey(e.created_at)===mm});
    return {b:x.filter(function(e){return e.kind==='bottled'}).length,
      w:x.filter(function(e){return e.kind==='writeoff'}).reduce(function(n,e){return n+Math.max(1,splitOils(e.note).length)},0),
      wait:x.filter(function(e){return e.kind==='bottled'&&!e.written_off_at}).length,
      inv:x.filter(function(e){return e.kind==='invoice'&&e.created_by_role!=='accountant'}).length,x:x}}
  var c=cnt(m),p=cnt(mShift(m,-1));
  var pHas=p.x.length>0;function d(a,b){var k=a-b;if(!pHas)return '';return k?'<i class="'+(k>0?'up':'dn')+'">'+(k>0?'▲':'▼')+Math.abs(k)+'</i>':''}
    var name=MONTHS[+m.slice(5,7)-1];name=name.charAt(0).toUpperCase()+name.slice(1)+' '+m.slice(0,4);
  var last=m>=curMonth();
  return '<div class="oil-mstats" id="oilStats"><div class="oil-mon"><button type="button" class="oil-mar" data-ms="-1" aria-label="Предыдущий месяц">‹</button><b>'+name+' · '+BR[accBr]+'</b><button type="button" class="oil-mar" data-ms="1" aria-label="Следующий месяц"'+(last?' disabled':'')+'>›</button></div>'+
    '<div class="oil-tiles">'+[['b',c.b+d(c.b,p.b),'на розлив'],['w',c.w+d(c.w,p.w),'списано'],['inv',c.inv+d(c.inv,p.inv),'накладных']].map(function(t){return '<button type="button" data-mt="'+t[0]+'" class="'+(mst.sel===t[0]?'on':'')+'" aria-pressed="'+(mst.sel===t[0])+'"><b>'+t[1]+'</b><span>'+t[2]+'</span></button>'}).join('')+'</div>'+
    '</div>';
}
document.addEventListener('click',function(ev){var r=ev.target.closest&&ev.target.closest('#oilPage .oil-sel-open');if(!r)return;var v=$('oilViewer');if(!v)return;v.querySelector('img').src=r.dataset.full;v.dataset.name=r.dataset.name||'nakladnaya.jpg';v.classList.remove('hidden')});
document.addEventListener('click',function(ev){var t=ev.target.closest&&ev.target.closest('#oilStats [data-mt],#oilPage [data-mt-close]');if(!t)return;
  mst.sel=(t.hasAttribute('data-mt-close')||mst.sel===t.dataset.mt)?null:t.dataset.mt;
  if(mst.sel&&filter!=='pending'){filter='pending';render();}else{var st=$('oilStats');if(st)st.outerHTML=accStatsHtml();var box=$('oilMainList');if(box){box.innerHTML=mainListHtml();bind(box)}}
  if(mst.sel&&window.innerWidth<=700){var bx=$('oilMainList');if(bx)bx.scrollIntoView({behavior:'smooth',block:'start'})}
});
document.addEventListener('click',function(ev){var b=ev.target.closest&&ev.target.closest('#oilStats [data-ms]');if(!b||b.disabled)return;var k=+b.dataset.ms;var n=mShift(mst.month||curMonth(),k);if(n>curMonth())return;mst.month=n;mst.rows=null;var st=$('oilStats');if(st)st.outerHTML=accStatsHtml()});
// Быстрые масла: чаще всего списываемые/поставленные на розлив (из истории), нажатие — вписать в поле.
function chipsHtml(){
  var cnt={},label={};
  entries.forEach(function(e){if(e.kind!=='writeoff'&&e.kind!=='bottled')return;splitOils(e.note).forEach(function(o){var k=skel(o);if(!k)return;cnt[k]=(cnt[k]||0)+1;if(!label[k])label[k]=o})});
  var top=Object.keys(cnt).sort(function(a,b){return cnt[b]-cnt[a]}).slice(0,6);
  if(!top.length)return '';
  return '<div class="oil-chips">'+top.map(function(k){return '<button type="button" class="oil-chip" data-chip="'+h(label[k])+'">+ '+h(label[k])+'</button>'}).join('')+'</div>';
}
function doneTime(e){return [e.ack_at,e.read_at,e.written_off_at].filter(Boolean).map(function(t){return new Date(t)}).sort(function(a,b){return b-a})[0]}
function doneBy(e){return e.ack_by_name||e.written_off_by_name||e.read_by_name||''}
// Подпись в «Сегодня отмечено»: у бочки на розлив и накладной мастера — кто поставил/прислал, потом кто отметил.
function todaySub(e,t){
  var by=h(short(doneBy(e))||'—')+', '+fullTime(t);
  if(e.kind==='bottled')return 'Поставил '+h(short(e.created_by_name)||'—')+(e.box?', бокс '+h(e.box):'')+' · списал '+by;
  if(e.kind==='invoice'&&!fromAcc(e))return 'Прислал '+h(short(e.created_by_name)||'—')+' · принял '+by;
  return by.replace(', ',' · ');
}
// Нажали плитку счётчика — справа (на телефоне ниже) список: что и где за выбранный месяц.
var MT={b:'Поставили на розлив',w:'Списано',wait:'Ждут списания',inv:'Накладные от мастеров'};
function selRows(){
  if(!mst.sel||!mst.rows)return [];var m=mst.month||curMonth();
  return mst.rows.filter(function(e){if(e.branch_id!==accBr||mKey(e.created_at)!==m)return false;
    return mst.sel==='b'?e.kind==='bottled':mst.sel==='w'?e.kind==='writeoff':mst.sel==='wait'?(e.kind==='bottled'&&!e.written_off_at):(e.kind==='invoice'&&e.created_by_role!=='accountant')})
    .sort(function(a,b){return new Date(b.created_at)-new Date(a.created_at)});
}
function selHtml(){
  var list=selRows(),m=mst.month||curMonth(),name=MONTHS[+m.slice(5,7)-1];
  var now=Date.now(),miss=list.some(function(e){return e.photo_path&&!(urlCache[e.photo_path]&&urlCache[e.photo_path].exp>now)});
  if(miss&&!mst.signing){mst.signing=true;signUrls(list).catch(function(){}).then(function(){mst.signing=false;var bx=$('oilMainList');if(mst.sel&&bx){bx.innerHTML=mainListHtml();bind(bx)}})}
  return '<div class="card oil-today oil-sel"><div class="oil-sel-h"><p class="oil-sec">'+MT[mst.sel]+' · '+name+' · '+BR[accBr]+' <span class="oil-cnt">'+list.length+'</span></p><button type="button" class="oil-sel-x" data-mt-close aria-label="Закрыть">✕</button></div>'+
    (list.length?list.map(function(e){var k=kindOf(e);
      var sub=e.kind==='bottled'?'Поставил '+h(short(e.created_by_name)||'—')+(e.box?', бокс '+h(e.box):'')+' · '+fullTime(e.created_at)+(e.written_off_at?' · списал '+h(short(e.written_off_by_name)||'—')+', '+fullTime(e.written_off_at):''):
        e.kind==='invoice'?'Прислал '+h(short(e.created_by_name)||'—')+' · '+fullTime(e.created_at)+(e.read_at?' · принял '+h(short(e.read_by_name)||'—'):''):
        h(short(e.created_by_name)||'—')+' · '+fullTime(e.created_at)+(e.ack_at?' · подтвердил '+h(short(e.ack_by_name)||'—'):'');
      var ok=e.kind==='bottled'?(e.written_off_at?'<span class="oil-today-ok">✓ списано</span>':'<span class="oil-today-ok oil-wait">ждёт</span>'):(e.ack_at||e.read_at?'<span class="oil-today-ok">✓ подтверждено</span>':'<span class="oil-today-ok oil-wait">ждёт</span>');
      var u=e.photo_path&&urlCache[e.photo_path],ut=e.photo_path&&urlCache[thumbOf(e.photo_path)];
      var ph=e.photo_path?(u?'<img class="oil-sel-thumb" src="'+h((ut||u).url)+'" alt="Накладная" loading="lazy">':'<span class="oil-sel-thumb oil-thumb-empty">фото</span>'):'<span class="oil-today-ico">'+k.icon+'</span>';
      return '<div class="oil-today-row'+(u?' oil-sel-open" data-full="'+h(u.url)+'" data-name="nakladnaya-'+e.id+'.jpg" role="button" tabindex="0" title="Открыть фото"':'"')+'>'+ph+'<div class="oil-today-main"><b>'+h(e.note||k.title)+'</b><small>'+sub+'</small>'+(e.comment?'<small class="oil-sel-cm">'+h(e.comment)+'</small>':'')+'</div>'+ok+'</div>'}).join(''):'<p class="small" style="margin:6px 0 2px">За этот месяц записей нет.</p>')+'</div>';
}
function todayDoneHtml(){
  var d0=new Date();d0.setHours(0,0,0,0);
  var list=entries.filter(function(e){if(waitingOn(e)||!inMyBr(e))return false;var t=doneTime(e);return t&&t>=d0}).sort(function(a,b){return doneTime(b)-doneTime(a)});
  if(!list.length)return '';
  return '<div class="card oil-today"><p class="oil-sec">Сегодня отмечено</p>'+list.map(function(e){var k=kindOf(e),t=doneTime(e);
    return '<div class="oil-today-row"><span class="oil-today-ico">'+k.icon+'</span><div class="oil-today-main"><b>'+h(e.note||k.title)+'</b><small>'+todaySub(e,t)+'</small></div><span class="oil-today-ok">'+(e.kind==='bottled'?'✓ списано':'✓ подтверждено')+'</span></div>'}).join('')+'</div>';
}
function render(){
  var page=$('oilPage');if(!page)return;
  var kinds=kindsForMe();if(kinds.indexOf(compose)<0)compose=kinds[0]||null;
  var pend=pendingList().filter(inMyBr);
  var html='<div class="card oil-card">';
  if(kinds.length){
    if(isAcc())html+='<div class="oil-brtabs" role="tablist">'+[1,2].map(function(b){return '<button type="button" role="tab" class="oil-brtab'+(accBr===b?' on':'')+'" data-br="'+b+'">'+brTabText(b)+'</button>'}).join('')+'</div>';
    html+='<div class="leader-periods oil-kinds'+(kinds.length>1?'':' oil-kinds-one')+'" role="group">'+kinds.map(function(k){return '<button type="button" class="leader-period-btn'+(compose===k?' selected':'')+'" data-kind="'+k+'">'+KIND[k].icon+' '+(isAcc()&&k==='invoice'?'Перемещение':KIND[k].title)+'</button>'}).join('')+'</div>';
    html+='<div class="oil-new'+(compose==='invoice'?' oil-new-inv':'')+'">';
    if(compose==='invoice')html+='<div class="oil-prev" id="oilPrev" hidden></div>'+
      '<div class="oil-ci"><textarea id="oilNote" rows="1" maxlength="500" placeholder="'+(isAcc()?'Комментарий':'Комментарий к накладной')+'"></textarea>'+
      '<label class="oil-cam" title="'+(isAcc()?'Выбрать файл':'Сфотографировать накладную')+'" aria-label="'+(isAcc()?'Выбрать файл':'Сфотографировать накладную')+'"><input type="file" id="oilFile" accept="image/*"'+(isAcc()?'':' capture="environment"')+'>'+(isAcc()?ICO_UPLOAD:ICO_CAM)+'</label></div>';
    if(compose==='bottled')html+='<div class="oil-two"><textarea id="oilNote" rows="1" maxlength="500" placeholder="например: Bardahl 5w30"></textarea><input id="oilBox" maxlength="20" inputmode="numeric" placeholder="Бокс №"></div><textarea id="oilComment" class="oil-comment" rows="1" maxlength="500" placeholder="Комментарий"></textarea>';
    if(compose==='writeoff')html+='<textarea id="oilNote" rows="1" maxlength="500" placeholder="Что списали, например: Bardahl 5w30"></textarea><textarea id="oilComment" class="oil-comment" rows="1" maxlength="500" placeholder="Комментарий"></textarea>';
    html+='<button type="button" class="primary" id="oilSend">Отправить</button>'+(compose==='writeoff'?chipsHtml():'')+'</div><div id="oilSplit"></div>';
  }
  // У бухгалтера «Активные / Архив» — заголовок правой колонки (на компьютере окно в две колонки).
  if(isAcc())html+=accStatsHtml()+'</div><div class="oil-rhead">';
  html+='<div class="leader-periods oil-filter" role="group"><button type="button" class="leader-period-btn'+(filter==='pending'?' selected':'')+'" data-f="pending" id="oilPendBtn">Активные ('+pend.length+')</button><button type="button" class="leader-period-btn'+(filter==='archive'?' selected':'')+'" data-f="archive"><span class="oil-ico oil-ico-archive" aria-hidden="true"></span>Архив</button></div></div>';
  if(filter==='archive'){page.innerHTML=html+archiveHtml();bind(page);bindArchive(page);if(!arch.loaded&&!arch.busy)loadArchive();return}
  html+='<div id="oilMainList">'+mainListHtml()+'</div>';
  page.innerHTML=html;
  bind(page);
}
// Записи, которые ждут интернета (очередь «Нет связи»).
function outboxHtml(){
  var q=window.bdOutbox?window.bdOutbox.list('oil'):[];
  var qp=window.bdOutbox?window.bdOutbox.list('oilphoto'):[];
  var ph=qp.map(function(x){var d=x.data||{},k=KIND[d.kind]||KIND.invoice;return '<div class="card oil-entry wait oil-queued"><div class="oil-row"><div class="oil-entry-main"><span class="oil-kind">'+k.icon+' '+(isAcc()&&d.kind==='invoice'?'Перемещение':k.title)+' · <em>⏳ ждёт отправки</em></span>'+((d.notes||[]).filter(Boolean).length?'<b>'+h(d.notes.join(', '))+'</b>':'')+'<div class="oil-by">📷 фото сохранено в телефоне · '+fullTime(x.at)+'</div></div></div></div>'}).join('');
  return q.map(function(x){var d=x.data||{},k=KIND[d.p_kind]||KIND.bottled;return '<div class="card oil-entry wait oil-queued"><div class="oil-row"><div class="oil-entry-main"><span class="oil-kind">'+k.icon+' '+k.title+' · <em>⏳ ждёт отправки</em></span>'+(d.p_note?'<b>'+h(d.p_note)+(d.p_box?' · бокс '+h(d.p_box):'')+'</b>':'')+(d.p_comment?'<div class="oil-cm">'+h(d.p_comment)+'</div>':'')+'<div class="oil-by">сохранено в телефоне · '+fullTime(x.at)+'</div></div></div></div>'}).join('')+ph;
}
function mainListHtml(){
  if(!loaded)return bdSkel(3);
  var list=pendingList().filter(inMyBr),q=outboxHtml();
  if(isAcc()&&mst.sel)return selHtml();
  if(isAcc())return q+(list.length?list.map(card).join(''):'')+todayDoneHtml();
  if(!list.length)return q;
  return q+list.map(card).join('');
}
// Фоновое обновление: меняем только список и счётчики, форму ввода не трогаем (текст не стирается).
function softRefresh(){
  var page=$('oilPage');if(!page||page.classList.contains('hidden'))return;
  if(!page.querySelector('.oil-card')){render();return}
  var pb=$('oilPendBtn');if(pb)pb.textContent='Активные ('+pendingList().filter(inMyBr).length+')';
  Array.prototype.forEach.call(document.querySelectorAll('#oilPage .oil-brtab'),function(b){b.innerHTML=brTabText(Number(b.dataset.br))});
  var st=$('oilStats');if(st)st.outerHTML=accStatsHtml();
  if(filter==='archive'){paintArchiveList();return}
  var box=$('oilMainList');if(!box){render();return}
  box.innerHTML=mainListHtml();bind(box);
}
/* ---------- архив ---------- */
// Отмеченная запись сразу попадает в архив: переносим свежие записи в уже загруженный архив месяца.
function syncArch(){
  if(!arch.loaded||!arch.month)return;
  var y=+arch.month.slice(0,4),m=+arch.month.slice(5,7),from=new Date(y,m-1,1),to=new Date(y,m,1);
  var byId={};arch.rows.forEach(function(e,i){byId[e.id]=i});
  entries.forEach(function(e){var t=new Date(e.created_at);if(t<from||t>=to)return;if(byId[e.id]!=null)arch.rows[byId[e.id]]=e;else arch.rows.push(e)});
  var live={};entries.forEach(function(e){live[e.id]=1});
  var oldest=entries.length?new Date(entries[entries.length-1].created_at):null;
  // удалённые записи (их нет в свежем списке, но они моложе самой старой из него) убираем и из архива
  if(oldest)arch.rows=arch.rows.filter(function(e){return live[e.id]||new Date(e.created_at)<oldest});
  arch.rows.sort(function(a,b){return new Date(b.created_at)-new Date(a.created_at)});
}
function curMonth(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')}
async function loadArchive(silent){
  var c=client();if(!c)return;
  if(!arch.month)arch.month=curMonth();
  var y=+arch.month.slice(0,4),m=+arch.month.slice(5,7);
  var from=new Date(y,m-1,1),to=new Date(y,m,1);
  arch.busy=true;
  var r=await c.from('oil_entries').select('*').is('deleted_at',null).gte('created_at',from.toISOString()).lt('created_at',to.toISOString()).order('created_at',{ascending:false}).limit(2000);
  arch.busy=false;
  if(r.error){say('Архив не загрузился: '+r.error.message);return}
  arch.rows=r.data||[];arch.loaded=true;
  await signUrls(arch.rows);
  if(!silent&&filter==='archive'&&!$('oilPage').classList.contains('hidden'))render();
}
/* Поиск в архиве без разницы, русскими или латинскими буквами:
   «бардаль» = «Bardahl», «арека» = «Areca», «5w30» = «5-30» = «5W-30».
   Обе стороны переводим в один упрощённый «скелет» и ищем каждое слово запроса.
   Ещё проверяем запрос, набранный не в той раскладке («ифквфрд» → «bardahl»). */
var TR={'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'e','ж':'zh','з':'z','и':'i','й':'i','к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r','с':'s','т':'t','у':'u','ф':'f','х':'h','ц':'ts','ч':'ch','ш':'sh','щ':'sh','ъ':'','ы':'i','ь':'','э':'e','ю':'yu','я':'ya'};
var RU='ёйцукенгшщзхъфывапролджэячсмитьбю',EN='`qwertyuiop[]asdfghjkl;\'zxcvbnm,.';
function skel(t){
  t=String(t||'').toLowerCase().replace(/(\d)\s*[wв]?\s*[-–\/]?\s*(\d)/g,'$1$2');
  t=t.replace(/[а-яё]/g,function(c){return TR[c]});
  return t.replace(/ph/g,'f').replace(/ck/g,'k').replace(/[cq]/g,'k').replace(/x/g,'ks').replace(/w/g,'v').replace(/[yj]/g,'i').replace(/h/g,'').replace(/[^a-z0-9]+/g,' ').replace(/([a-z])\1+/g,'$1').trim();
}
function swapLayout(q){return q.replace(/./g,function(c){var i=EN.indexOf(c);if(i>=0)return RU[i];i=RU.indexOf(c);return i>=0?EN[i]:c})}
function matches(text,q){
  var t=skel(text);
  return [q,swapLayout(q)].some(function(v){var words=skel(v).split(' ').filter(Boolean);return words.length&&words.every(function(w){return t.indexOf(w)>=0})});
}
function archFiltered(){
  var q=arch.q.trim().toLowerCase();
  return arch.rows.filter(function(e){
    if(waitingOn(e))return false; // в архиве только отработанные записи
    if(archByBr()&&e.branch_id!==archBr())return false;
    if(arch.kind!=='all'&&e.kind!==arch.kind)return false;
    if(!q)return true;
    return matches([e.note,e.comment,e.written_off_note,e.box&&('бокс '+e.box),e.created_by_name,e.read_by_name,e.written_off_by_name,e.ack_by_name,BR[e.branch_id],kindOf(e).title].join(' '),q);
  });
}
function archiveHtml(){
  if(!arch.month)arch.month=curMonth();
  var kinds=[['all','Все'],['invoice',ICO_INVOICE+' Накладные'],['bottled',ICO_BOTTLED+' Розлив']];
  if(!canInvoice())kinds=kinds.filter(function(k){return k[0]!=='invoice'}); // накладные видят только старшие смены
  var brs=archByBr()&&!isAcc()?'<div class="leader-periods oil-arch-brs" role="group">'+[1,2].map(function(b){return '<button type="button" class="leader-period-btn'+(arch.br===b?' selected':'')+'" data-abr="'+b+'">'+BR[b]+'</button>'}).join('')+'</div>':'';
  var h1='<div class="card oil-arch">'+brs+'<div class="oil-arch-row"><input type="month" id="oilArchMonth" value="'+h(arch.month)+'" max="'+curMonth()+'"><input id="oilArchQ" placeholder="Поиск: мастер, масло, бокс — по-русски или по-английски" value="'+h(arch.q)+'"></div>'+
    '<div class="leader-periods oil-arch-kinds" role="group">'+kinds.map(function(k){return '<button type="button" class="leader-period-btn'+(arch.kind===k[0]?' selected':'')+'" data-ak="'+k[0]+'">'+k[1]+'</button>'}).join('')+'</div>'+
    '<div class="small" id="oilArchSum"></div></div><div id="oilArchList"></div>';
  return h1;
}
function paintArchiveList(){
  var box=$('oilArchList'),sum=$('oilArchSum');if(!box)return;
  if(!arch.loaded){box.innerHTML=bdSkel(4);if(sum)sum.textContent='';return}
  var list=archFiltered(),inv=0,bot=0;
  var doneRows=arch.rows.filter(function(e){return !waitingOn(e)&&(!archByBr()||e.branch_id===archBr())});
  doneRows.forEach(function(e){if(e.kind==='invoice')inv++;else if(e.kind==='bottled')bot++});
  if(sum)sum.textContent='За месяц: накладных — '+inv+', бочек на розлив — '+bot+(list.length!==doneRows.length?' · найдено: '+list.length:'');
  box.innerHTML=list.length?list.map(card).join(''):'<div class="card"><p class="small" style="margin:0;text-align:center">За этот месяц записей нет.</p></div>';
  bind(box);
}
function bindArchive(page){
  var m=$('oilArchMonth');if(m)m.addEventListener('change',function(){if(!m.value)return;arch.month=m.value;arch.loaded=false;paintArchiveList();loadArchive(true).then(paintArchiveList)});
  var q=$('oilArchQ');if(q)q.addEventListener('input',function(){arch.q=q.value;paintArchiveList()});
  Array.prototype.forEach.call(page.querySelectorAll('[data-abr]'),function(b){b.addEventListener('click',function(){arch.br=Number(b.dataset.abr);Array.prototype.forEach.call(page.querySelectorAll('[data-abr]'),function(x){x.classList.toggle('selected',x===b)});paintArchiveList()})});
  Array.prototype.forEach.call(page.querySelectorAll('[data-ak]'),function(b){b.addEventListener('click',function(){arch.kind=b.dataset.ak;Array.prototype.forEach.call(page.querySelectorAll('[data-ak]'),function(x){x.classList.toggle('selected',x===b)});paintArchiveList()})});
  paintArchiveList();
}
// «Удалить» — только у того, кто отправил запись, и только 1 час после отправки.
function canDelete(e){var p=prof();return !!(p&&e.created_by&&e.created_by===p.user_id&&Date.now()-new Date(e.created_at).getTime()<3600000)}
function card(e){
  var k=kindOf(e),u=e.photo_path&&urlCache[e.photo_path],w=waitingOn(e),done=!w;
  // У накладной текст — это комментарий: показываем его отдельным блоком под заголовком.
  var text=e.kind==='invoice'?'':(e.note||k.title);
  if(e.kind==='bottled'&&e.box)text+=(text?' · ':'')+'бокс '+e.box;
  // Круглая кнопка ✓ справа — единственное действие, которое ждёт этот человек.
  var mark=null;
  if(fromAcc(e)&&!e.ack_at&&isFloor())mark=['ack','Подтвердить накладную'];
  else if(isAcc()&&e.kind==='invoice'&&!e.read_at)mark=['read','Подтвердить накладную'];
  else if(isAcc()&&e.kind==='bottled'&&!e.written_off_at)mark=['write_off','Списать бочку'];
  else if(e.kind==='writeoff'&&!e.ack_at&&isFloor())mark=['ack','Подтвердить: на бочке написали «Списано»'];
  var status=w==='acc'?(e.kind==='bottled'?'ожидает списания бухгалтером':'ожидает приёмки бухгалтером'):w==='ack'?'ожидает подтверждения мастером':'';
  var out='<div class="card oil-entry '+(done?'done':'wait')+' kind-'+h(e.kind)+'"><div class="oil-row">';
  var ut=e.photo_path&&urlCache[thumbOf(e.photo_path)];
  if(u)out+='<img class="oil-thumb" src="'+h((ut||u).url)+'" data-full="'+h(u.url)+'" data-name="nakladnaya-'+e.id+'.jpg" alt="Накладная" loading="lazy">';
  else if(e.photo_path)out+='<div class="oil-thumb oil-thumb-empty">фото</div>';
  out+='<div class="oil-entry-main"><span class="oil-kind">'+k.icon+' '+k.title+(fromAcc(e)?' <i class="oil-from">от бухгалтера</i>':'')+(myRole()!=='master'&&BR[e.branch_id]?' · '+BR[e.branch_id]:'')+(status?' · <em>'+status+'</em>':'')+'</span>'+(text?'<b>'+h(text)+'</b>':'')+
    (e.kind==='invoice'&&e.note?'<div class="oil-cm">'+h(e.note)+'</div>':'')+(e.kind!=='invoice'&&e.comment?'<div class="oil-cm">'+h(e.comment)+'</div>':'')+
    // Подпись: кто отправил, дата и время.
    '<div class="oil-by">'+h(short(e.created_by_name)||'—')+' · '+fullTime(e.created_at)+'</div>'+'</div>';
  if(mark)out+='<button type="button" class="oil-check" data-act="'+mark[0]+'" data-id="'+e.id+'" title="'+mark[1]+'" aria-label="'+mark[1]+'">✓</button>';
  out+='</div>';
  var lines='';
  if(e.kind==='bottled'&&e.written_off_at)lines+='<div class="oil-ack">✓ Списал — '+h(short(e.written_off_by_name))+', '+fmt(e.written_off_at)+(e.written_off_note?': «'+h(e.written_off_note)+'»':'')+'</div>';
  else if(e.kind!=='writeoff'&&e.read_at&&!fromAcc(e))lines+='<div class="oil-ack">✓ Подтвердил — '+h(short(e.read_by_name))+', '+fmt(e.read_at)+'</div>';
  if(e.ack_at)lines+='<div class="oil-ack">✓ Подтвердил — '+h(short(e.ack_by_name))+', '+fmt(e.ack_at)+'</div>';
  var extra='';
  // Кнопку «Сохранить фото» в записи убрали: сохранить можно в просмотре фото (нажать на миниатюру).
  if(canDelete(e)&&deleteArm!==e.id)extra+='<button type="button" class="secondary oil-mini oil-mini-del" data-act="delete" data-id="'+e.id+'">Удалить</button>';
  if(canDelete(e)&&deleteArm===e.id)extra+='<span class="oil-ask">Удалить?</span><button type="button" class="secondary oil-mini oil-yes" data-act="delete" data-id="'+e.id+'">Да</button><button type="button" class="secondary oil-mini" data-cancel-del="1">Нет</button>';
  // Отметки и мелкие кнопки — одной строкой под записью.
  if(lines||extra)out+='<div class="oil-foot"><div class="oil-foot-lines">'+lines+'</div>'+(extra?'<div class="oil-actions">'+extra+'</div>':'')+'</div>';
  return out+'</div>';
}
function bind(page){
  Array.prototype.forEach.call(page.querySelectorAll('.oil-brtab'),function(b){b.addEventListener('click',function(){var nb=Number(b.dataset.br);if(nb===accBr)return;var ta=$('oilNote'),keep=ta?ta.value:'';accBr=nb;render();var t2=$('oilNote');if(t2&&keep){t2.value=keep;t2.dispatchEvent(new Event('input'))}})});
  Array.prototype.forEach.call(page.querySelectorAll('.oil-kinds button'),function(b){b.addEventListener('click',function(){compose=b.dataset.kind;render()})});
  Array.prototype.forEach.call(page.querySelectorAll('.oil-filter button'),function(b){b.addEventListener('click',function(){filter=b.dataset.f;if(filter==='archive'){syncArch();if(arch.loaded&&!arch.busy)loadArchive(true).then(paintArchiveList)}render()})});
  Array.prototype.forEach.call(page.querySelectorAll('.oil-thumb[data-full]'),function(img){img.addEventListener('click',function(){var v=$('oilViewer');v.querySelector('img').src=img.dataset.full;v.dataset.name=img.dataset.name||'nakladnaya.jpg';v.classList.remove('hidden')})});
  Array.prototype.forEach.call(page.querySelectorAll('[data-save]'),function(b){b.addEventListener('click',function(){savePhoto(b.dataset.save,b.dataset.name,b)})});
  Array.prototype.forEach.call(page.querySelectorAll('[data-cancel-del]'),function(b){b.addEventListener('click',function(){deleteArm=null;rerender()})});
  Array.prototype.forEach.call(page.querySelectorAll('[data-act]'),function(b){b.addEventListener('click',function(){act(b)})});
  var f=$('oilFile');if(f){f.addEventListener('change',function(){if(f.files&&f.files[0]){var fl=f.files[0];prepFile(fl).then(function(pr){draft.photo=pr.blob;saveDraftPhoto(pr.blob)}).catch(function(){})}showPrev(f)});if(!(f.files&&f.files[0])&&draft.photo)showPrev(f)}
  restoreTextDraft(page);
  var s=$('oilSend');if(s)s.addEventListener('click',send);
  Array.prototype.forEach.call(page.querySelectorAll('[data-chip]'),function(c){c.addEventListener('click',function(){var t=$('oilNote');if(!t)return;var v=t.value.trim();t.value=v?v+', '+c.dataset.chip:c.dataset.chip;t.dispatchEvent(new Event('input'));t.focus()})});
  // Бухгалтер (за компьютером): Enter — отправить, Shift+Enter — новая строка.
  var tk=$('oilNote');if(tk&&isAcc())tk.addEventListener('keydown',function(ev){if(ev.key==='Enter'&&!ev.shiftKey&&!ev.isComposing){ev.preventDefault();send()}});
  var tc=$('oilComment');if(tc){var gc=function(){tc.style.height='auto';tc.style.height=Math.min(tc.scrollHeight+2,160)+'px'};tc.addEventListener('input',gc)}
  var ta=$('oilNote');if(ta&&ta.tagName==='TEXTAREA'){var grow=function(){ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight+2,160)+'px'};ta.addEventListener('input',function(){grow();var sp=$('oilSplit');if(sp)sp.innerHTML=''});grow()}
}

/* ---------- действия ---------- */
function rerender(){if(filter==='archive'&&$('oilArchList'))paintArchiveList();else render()}
async function act(b){
  if(busy)return;
  var id=Number(b.dataset.id),a=b.dataset.act,note=null;
  if(a==='delete'&&deleteArm!==id){deleteArm=id;rerender();return}
  if(a==='write_off'){var inp=document.querySelector('.oil-wo-note[data-for="'+id+'"]');note=inp?inp.value.trim():null}
  busy=true;b.disabled=true;lastLocal=Date.now();
  try{
    var r=await client().rpc('oil_action',{p_id:id,p_action:a,p_note:note});
    if(r.error)throw r.error;
    deleteArm=null;
    say({ack:'✓ Подтверждено',read:'✓ Подтверждено',write_off:'✓ Списано',delete:'Запись удалена'}[a]||'Готово');
    await load();
  }catch(e){say('Не получилось: '+(e.message||e))}
  finally{busy=false;b.disabled=false}
}
// Делим строку на отдельные масла: «Арека 5-30 бардаль 5-40 митасу 5-30» → 3 части.
function splitOils(text){
  var out=[],STOP=/^(бочк[аиуе]|канистр[аыу]|штук[аи]?|литр(ов|а)?|масл[оа]|списали|поставили|поставил)$/i;
  var VISC=/^\d{1,2}\s*[wWвВ\-\/]\s*-?\d{2}/;
  String(text||'').split(/,(?!\d)|[;\n+]|\s+и\s+/i).forEach(function(part){
    var toks=part.trim().split(/\s+/).filter(Boolean),cur=[],has=false;
    toks.forEach(function(t){
      var brand=/^[A-Za-zА-Яа-яЁё]{4,}$/.test(t)&&t!==t.toUpperCase()&&!STOP.test(t);
      var lead=/^(бочк[аиуе]|канистр[аыу])$/i.test(t);
      if(has&&(brand||lead)){out.push(cur.join(' '));cur=[];has=false}
      cur.push(t);if(VISC.test(t))has=true;
    });
    if(cur.length)out.push(cur.join(' '));
  });
  return out.map(function(s){return s.trim()}).filter(Boolean);
}
async function send(){
  if(busy||!compose)return;
  var kind=compose,cm=($('oilComment')&&$('oilComment').value.trim())||'',f=$('oilFile'),file=(f&&f.files&&f.files[0])||(compose==='invoice'&&draft.photo)||null,note=($('oilNote')&&$('oilNote').value.trim())||'',box=($('oilBox')&&$('oilBox').value.trim())||'';
  if(kind==='invoice'&&!file)return say('Сначала сфотографируйте накладную');
  if(kind==='bottled'&&!note)return say('Напишите, какую бочку поставили');
  if(kind==='bottled'&&!box)return say('Укажите номер бокса');
  if(kind==='writeoff'&&!note)return say('Напишите, что списали');
  var parts=kind==='invoice'?[note]:splitOils(note);
  // Несколько масел в одной строке или столбиком — показываем, как разделили, и спрашиваем.
  if(parts.length>1){
    var sp=$('oilSplit');
    sp.innerHTML='<div class="oil-split"><b>Это '+parts.length+' '+word(parts.length)+':</b><ul>'+parts.map(function(x){return '<li>'+h(x)+(kind==='bottled'?' · бокс '+h(box):'')+'</li>'}).join('')+'</ul>'+
      '<div class="oil-split-btns"><button type="button" class="primary" id="oilSplitYes">Отправить '+parts.length+' '+word(parts.length)+'</button><button type="button" class="secondary" id="oilSplitNo">Одной записью</button></div></div>';
    $('oilSplitYes').onclick=function(){sp.innerHTML='';doSend(kind,null,parts,box,cm)};
    $('oilSplitNo').onclick=function(){sp.innerHTML='';doSend(kind,null,[note.replace(/\s*\n\s*/g,', ')],box,cm)};
    return;
  }
  doSend(kind,file,[note],box,cm);
}
// Без связи: фото накладной с комментарием — в очередь (фото в памяти телефона), уйдёт само.
async function queuePhoto(kind,file,notes,box,cm){
  var p=prof();if(!p||!window.bdOutbox||!window.bdBlobs)return say('Нет связи — попробуйте, когда появится интернет');
  try{
    var pr=await prepFile(file),id=Date.now()+'-'+Math.random().toString(36).slice(2,8),k='oil-q:'+id;
    await window.bdBlobs.put(k,pr.blob);if(pr.thumb)await window.bdBlobs.put(k+':t',pr.thumb);
    window.bdOutbox.add('oilphoto',{k:k,t:!!pr.thumb,path:p.user_id+'/'+id+'.jpg',kind:kind,notes:notes,box:box||null,branch:isAcc()?accBr:null,cm:cm||null});
    clearDraftPhoto();clearTextDraft(kind);var f=$('oilFile');if(f)f.value='';
    say('Нет связи — накладная сохранена в телефоне и уйдёт сама');render();
  }catch(e){say('Нет связи — фото сохранить не удалось: '+(e.message||e))}
}
async function doSend(kind,file,notes,box,cm){
  if(busy)return;
  var p=prof();if(!p||!p.user_id)return say('Войдите снова');
  var btn=$('oilSend');busy=true;if(btn){btn.disabled=true;btn.textContent='Отправляем…'}lastLocal=Date.now();
  // Нет связи: записи без фото кладём в очередь (уйдут сами), с фото — просим повторить позже.
  if(!navigator.onLine&&window.bdOutbox){
    busy=false;if(btn){btn.disabled=false;btn.textContent='Отправить'}
    if(file){queuePhoto(kind,file,notes,box,cm);return}
    notes.forEach(function(n){window.bdOutbox.add('oil',{p_kind:kind,p_photo_path:null,p_note:n||null,p_box:box||null,p_branch:isAcc()?accBr:null,p_comment:cm||null})});
    clearTextDraft(kind);say('Нет связи — запись сохранена и уйдёт сама');render();return;
  }
  try{
    var path=null;
    if(file){
      var pr=await prepFile(file),blob=pr.blob;
      path=p.user_id+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.jpg';
      var ups=await Promise.all([client().storage.from(BUCKET).upload(path,blob,{contentType:'image/jpeg',upsert:false}),
        pr.thumb?client().storage.from(BUCKET).upload(thumbOf(path),pr.thumb,{contentType:'image/jpeg',upsert:false}).catch(function(){return {}}):Promise.resolve({})]);
      if(ups[0].error)throw ups[0].error;
    }
    for(var i=0;i<notes.length;i++){
      var r=await client().rpc('oil_create',{p_kind:kind,p_photo_path:path,p_note:notes[i]||null,p_box:box||null,p_branch:isAcc()?accBr:null,p_comment:cm||null});
      if(r.error)throw r.error;
    }
    say(notes.length>1?'Отправлено записей: '+notes.length:'Отправлено');
    clearTextDraft(kind);if(file)clearDraftPhoto();
    filter='pending';
    await load();render();
  }catch(e){
    if(file&&window.bdOutbox&&window.bdOutbox.isNetErr(e)&&!(typeof i==='number'&&i>0)){queuePhoto(kind,file,notes,box,cm)}
    else if(!file&&window.bdOutbox&&window.bdOutbox.isNetErr(e)){notes.slice(typeof i==='number'?i:0).forEach(function(n){window.bdOutbox.add('oil',{p_kind:kind,p_photo_path:null,p_note:n||null,p_box:box||null,p_branch:isAcc()?accBr:null,p_comment:cm||null})});clearTextDraft(kind);say('Нет связи — запись сохранена и уйдёт сама');render()}
    else say('Не удалось отправить: '+(e.message||e))}
  finally{busy=false;var b2=$('oilSend');if(b2){b2.disabled=false;b2.textContent='Отправить'}}
}
// Сохранить фото: на телефоне — через «Поделиться» (там есть «Сохранить изображение»), на ПК — скачивание файла.
async function savePhoto(url,name,btn){
  var old=btn&&btn.textContent;if(btn){btn.disabled=true;btn.textContent='Готовим…'}
  try{
    var res=await fetch(url);if(!res.ok)throw new Error('Фото не загрузилось');
    var blob=await res.blob(),file=null;
    try{file=new File([blob],name,{type:blob.type||'image/jpeg'})}catch(e){}
    if(file&&navigator.canShare&&navigator.canShare({files:[file]})&&/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)){
      try{await navigator.share({files:[file],title:name});return}catch(e){if(e&&e.name==='AbortError')return}
    }
    var a=document.createElement('a'),o=URL.createObjectURL(blob);a.href=o;a.download=name;document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(o)},4000);
  }catch(e){say('Не удалось сохранить: '+(e.message||e))}
  finally{if(btn){btn.disabled=false;btn.textContent=old}}
}
// Фото накладной готовим сразу после выбора (пока пишут комментарий): сжатие + миниатюра.
var prepCache={file:null,p:null};
// Вариант «C»: камера в поле комментария; после съёмки над полем — миниатюра «Фото готово» и ✕.
var prevUrl=null;
function showPrev(f){
  var box=$('oilPrev');if(!box)return;
  if(prevUrl){try{URL.revokeObjectURL(prevUrl)}catch(e){}prevUrl=null}
  var file=(f.files&&f.files[0])||draft.photo;
  if(!file){box.hidden=true;box.innerHTML='';return}
  try{prevUrl=URL.createObjectURL(file)}catch(e){}
  box.innerHTML=(prevUrl?'<img src="'+prevUrl+'" alt="Накладная">':'')+'<div class="oil-prev-t"><b>'+(isAcc()?'Файл выбран':'Фото готово')+'</b><small>'+(isAcc()?'нажмите ✕, чтобы выбрать другой':'нажмите ✕, чтобы переснять')+'</small></div><button type="button" class="oil-prev-x" aria-label="Убрать фото">✕</button>';
  box.hidden=false;
  box.querySelector('.oil-prev-x').onclick=function(){f.value='';clearDraftPhoto();showPrev(f)};
}
// Черновик: фото накладной и текст полей живут в памяти телефона, пока не отправлены (связь пропала, приложение закрылось — всё на месте).
var draft={photo:null};
function dKey(){var p=prof();return 'oil-draft:'+((p&&p.user_id)||'')}
function saveDraftPhoto(b){if(window.bdBlobs)window.bdBlobs.put(dKey()+':photo',b).catch(function(){})}
function clearDraftPhoto(){draft.photo=null;if(window.bdBlobs)window.bdBlobs.del(dKey()+':photo')}
function loadDraftPhoto(){if(!window.bdBlobs)return;window.bdBlobs.get(dKey()+':photo').then(function(b){if(b&&!draft.photo){draft.photo=b;var f=$('oilFile');if(f&&compose==='invoice')showPrev(f)}}).catch(function(){})}
function readTextDraft(){try{return JSON.parse(localStorage.getItem(dKey())||'{}')||{}}catch(e){return {}}}
function saveTextDraft(){try{var d=readTextDraft();d[compose||'_']={note:($('oilNote')||{}).value||'',box:($('oilBox')||{}).value||''};d.at=Date.now();localStorage.setItem(dKey(),JSON.stringify(d))}catch(e){}}
function clearTextDraft(k){try{var d=readTextDraft();delete d[k||compose||'_'];localStorage.setItem(dKey(),JSON.stringify(d))}catch(e){}}
function restoreTextDraft(page){
  var d=readTextDraft(),x=d[compose||'_'],n=$('oilNote'),b=$('oilBox');
  if(x&&d.at&&Date.now()-d.at<7*24*3600e3){if(n&&!n.value&&x.note){n.value=x.note;n.dispatchEvent(new Event('input'))}if(b&&!b.value&&x.box)b.value=x.box}
  [n,b].forEach(function(el){if(el&&!el.__dr){el.__dr=1;el.addEventListener('input',saveTextDraft)}});
}
function prepFile(file){
  if(prepCache.file===file&&prepCache.p)return prepCache.p;
  var p=(async function(){var blob=await shrink(file),thumb=null;try{thumb=await shrink(blob,420,.72)}catch(e){}return {blob:blob,thumb:thumb}})();
  p.catch(function(){if(prepCache.p===p)prepCache={file:null,p:null}});
  prepCache={file:file,p:p};return p;
}
// Уменьшаем фото до 1600 px по длинной стороне: быстрее отправка, меньше места.
function shrink(file,side,q){side=side||1600;q=q||.82;
  return new Promise(function(resolve,reject){
    var img=new Image(),url=URL.createObjectURL(file);
    img.onload=function(){
      var k=Math.min(1,side/Math.max(img.width,img.height)),c=document.createElement('canvas');
      c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);
      c.toBlob(function(b){b?resolve(b):reject(new Error('Фото не обработалось'))},'image/jpeg',q);
    };
    img.onerror=function(){URL.revokeObjectURL(url);reject(new Error('Это не фото'))};
    img.src=url;
  });
}

/* Вид с первого кадра: запоминаем классы роли (шапка, фон), index.html ставит их до загрузки скриптов,
   чтобы при обновлении не мелькали чёрная шапка и чужой фон. */
var LOOK=['is-accountant','is-leader','is-manager','is-staff','is-admin'];
function rememberLook(on){try{if(on)localStorage.setItem('bardahl-look',LOOK.filter(function(c){return document.body.classList.contains(c)}).join(' '));else localStorage.removeItem('bardahl-look');localStorage.removeItem('bardahl-hdr-clear')}catch(e){}document.body.classList.remove('hdr-clear')}
/* ---------- вход бухгалтера ---------- */
function bootAccountant(p){
  try{profile=p;me=p.display_name;role='accountant';isManager=false;isLeader=false;isAdmin=false}catch(e){}
  ['is-staff','is-manager','is-leader','is-admin'].forEach(function(c){document.body.classList.remove(c)});
  document.body.classList.add('is-accountant');
  document.body.dataset.bardahlRole='accountant'; // тема «Kittens» доступна бухгалтеру
  document.querySelectorAll('.bardahl-theme-option[data-style="kittens"]').forEach(function(b){b.hidden=false;b.classList.remove('hidden')});
  ['notice','loginCard','passwordChangeCard'].forEach(function(id){var el=$(id);if(el)el.classList.add('hidden')});
  $('app').classList.remove('hidden');
  ensureDom();
  document.body.classList.add('oil-acc-tabs');
  ['tabQueue','tabOrders','tabEmployees','tabAccounts','tabSchedule'].forEach(function(id){var el=$(id);if(el)el.style.setProperty('display','none','important')});
  applyAccess();
  showOil();
  rememberLook(true);
}

/* ---------- подключение к приложению ---------- */
function init(){
  ensureDom();
  setTimeout(loadDraftPhoto,2500);
  window.bootAccountant=bootAccountant;
  if(typeof window.switchPage==='function'){
    var orig=window.switchPage;
    window.switchPage=function(){hideOil();return orig.apply(this,arguments)};
  }
  var st=$('tabSchedule');if(st)st.addEventListener('click',hideOil);
  if(typeof window.bootApp==='function'){
    var ob=window.bootApp;
    window.bootApp=async function(p){
      if(p&&p.role==='accountant')return bootAccountant(p);
      document.body.classList.remove('is-accountant'); // мог остаться от прошлого входа на этом устройстве
      var r=await ob.apply(this,arguments);applyAccess();rememberLook(true);return r;
    };
  }
  // Выход из аккаунта: прячем раздел, возвращаем вкладки.
  var app=$('app');
  if(app&&window.MutationObserver)new MutationObserver(function(){
    if(app.classList.contains('hidden')){
      document.body.classList.remove('is-accountant');
      if(document.body.classList.contains('oil-acc-tabs')){document.body.classList.remove('oil-acc-tabs');['tabQueue','tabOrders','tabEmployees','tabAccounts','tabSchedule'].forEach(function(id){var el=$(id);if(el)el.style.removeProperty('display')})}
      hideOil();applyAccess();rememberLook(false);
    } else if(canSee()) applyAccess();
  }).observe(app,{attributes:true,attributeFilter:['class']});
  if(window.__pendingAccountant){var pa=window.__pendingAccountant;window.__pendingAccountant=null;bootAccountant(pa)}
  else applyAccess();
}
// Цифра на значке приложения (iPhone, Android, ПК) работает только с разрешением на уведомления.
// iPhone спрашивает разрешение только после нажатия пальцем — просим при первом касании экрана.
function askBadgePermission(){
  try{
    if(!canSee()||!window.Notification||Notification.permission!=='default')return;
    var p=Notification.requestPermission();if(p&&p.then)p.then(function(){paintAlert();subscribePush()}).catch(function(){});
  }catch(e){}
}
// Подписка на push: уведомления и цифра на значке приходят, даже когда приложение закрыто.
var VAPID_PUBLIC='BNDXjVGqKXjQLvuJ-VPcIO9FSd_4NrZpk6XyfXACyObh04lgv9IndYb9s-Lub0LtnmQJE0JhYF-xGGEpxZV8-AY',pushDone=false;
function b64u(s){s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';var r=atob(s),a=new Uint8Array(r.length);for(var i=0;i<r.length;i++)a[i]=r.charCodeAt(i);return a}
async function subscribePush(){
  try{
    if(pushDone||!canSee()||!('serviceWorker' in navigator)||!('PushManager' in window)||!window.Notification||Notification.permission!=='granted')return;
    var reg=await navigator.serviceWorker.ready;
    var sub=await reg.pushManager.getSubscription();
    if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(VAPID_PUBLIC)});
    var j=sub.toJSON();
    var r=await client().rpc('push_subscribe',{p_endpoint:j.endpoint,p_p256dh:j.keys.p256dh,p_auth:j.keys.auth,p_ua:navigator.userAgent.slice(0,300)});
    if(!r.error)pushDone=true;
  }catch(e){}
}
// Нажали на уведомление — открыть раздел «Масло».
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',function(ev){if(ev.data&&ev.data.type==='open-oil'&&canSee()){filter='pending';showOil()}});
var openOilFromUrl=/[?&]tab=oil\b/.test(location.search);
// Открыть «Масло» после уведомления (js/open-target.js).
window.__bardahlOpenOil=function(){if(canSee()){filter='pending';showOil();return true}return false};
document.addEventListener('pointerup',function once(){if(canSee()){askBadgePermission();document.removeEventListener('pointerup',once)}},true);
if(window.bdOutbox)window.bdOutbox.register('oilphoto',async function(d){
  var c=client();if(!c||!window.bdBlobs)return false;
  var blob=await window.bdBlobs.get(d.k);
  if(!blob){return true} // фото пропало из памяти — снимаем из очереди
  var up=await c.storage.from(BUCKET).upload(d.path,blob,{contentType:'image/jpeg',upsert:false});if(up.error&&!/exist|duplicate/i.test(up.error.message||''))throw up.error;
  if(d.t){try{var tb=await window.bdBlobs.get(d.k+':t');if(tb)await c.storage.from(BUCKET).upload(thumbOf(d.path),tb,{contentType:'image/jpeg',upsert:false})}catch(e){}}
  var ns=d.notes&&d.notes.length?d.notes:[null];
  for(var i=0;i<ns.length;i++){var r=await c.rpc('oil_create',{p_kind:d.kind,p_photo_path:d.path,p_note:ns[i]||null,p_box:d.box,p_branch:d.branch,p_comment:d.cm});if(r.error)throw r.error}
  window.bdBlobs.del(d.k);window.bdBlobs.del(d.k+':t');
  setTimeout(function(){Promise.resolve().then(load).catch(function(){}).then(function(){try{render()}catch(e){}})},0);return true});
if(window.bdOutbox)window.bdOutbox.register('oil',async function(d){var c=client();if(!c)return false;var r=await c.rpc('oil_create',d);if(r.error)throw r.error;setTimeout(function(){Promise.resolve().then(load).catch(function(){}).then(function(){try{render()}catch(e){}})},0);return true});
init();
})();
