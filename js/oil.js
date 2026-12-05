/* BARDAHL — раздел «Остаток масла» (вместо группы WhatsApp).
   1. Привезли со склада: мастер или руководитель отправляет фото накладной.
   2. Бухгалтер отмечает «Прочитано», затем «Списал» (можно с комментарием).
   3. Мастер или руководитель ставит отметку «Подписал»: на бочке написано «Списано».
   Пока бочка не списана, мастер может отметить «Поставили на розлив».
   Видят мастера, руководитель, бухгалтер и владелец (admin). Менеджеры раздел не видят.
   Уведомление (плашка над вкладками и счётчик на вкладке) висит у всех,
   пока по записи кто-то не отреагировал. База: backend/oil.sql. */
(function(){
'use strict';
var BUCKET='oil-invoices', BR={1:'Металлургов',2:'КШТ'};
// Пока раздел виден только владельцу (и бухгалтеру, когда владелец создаст ему вход). Мастерам и руководителю включить позже: добавить 'master','leader'.
var ROLES_SEE=['admin','accountant'];
var entries=[], loaded=false, filter='pending', channel=null, pollTimer=null, reloadTimer=null;
var urlCache={}, lastLocal=0, busy=false, deleteArm=null;

function $(id){return document.getElementById(id)}
function h(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function client(){try{return typeof db!=='undefined'&&db?db:null}catch(e){return null}}
function prof(){try{return typeof profile!=='undefined'?profile:null}catch(e){return null}}
function myRole(){var p=prof();return p&&p.role||''}
function canSee(){return ROLES_SEE.indexOf(myRole())>=0}
function isAcc(){var r=myRole();return r==='accountant'||r==='admin'}
function isFloor(){var r=myRole();return r==='master'||r==='leader'||r==='admin'}
function say(m){if(typeof toast==='function')toast(m);else alert(m)}
function fmt(t){if(!t)return'';var d=new Date(t);return d.toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).replace(',','')}
function short(n){n=String(n||'').trim();var p=n.split(/\s+/);return p.length>1?p[0]+' '+p[1].charAt(0)+'.':n}

// Кто должен отреагировать: 'acc' — бухгалтер, 'floor' — мастер/руководитель, '' — готово.
// Накладная: бухгалтер отмечает «Прочитано» — и всё. Бочка на розлив: бухгалтер «Списал», потом мастер «Подписал».
function isBarrel(e){return !!e.bottled_at}
function waitingOn(e){
  if(!isBarrel(e))return e.read_at?'':'acc';
  if(e.signed_at)return'';if(e.written_off_at)return'floor';return'acc';
}
function pendingList(){return entries.filter(function(e){return waitingOn(e)})}

/* ---------- разметка ---------- */
function ensureDom(){
  var tabs=document.querySelector('#app .app-tabs');
  if(!tabs||$('tabOil'))return !!tabs;
  var b=document.createElement('button');b.type='button';b.id='tabOil';b.className='secondary hidden';
  b.innerHTML='<span class="oil-tab-long">Остаток масла</span><span class="oil-tab-short">Масло</span><span class="oil-badge hidden" id="oilBadge">0</span>';
  b.addEventListener('click',function(){showOil()});
  tabs.appendChild(b);
  var alert=document.createElement('button');alert.type='button';alert.id='oilAlert';alert.className='oil-alert hidden';
  alert.addEventListener('click',function(){filter='pending';showOil()});
  tabs.parentNode.insertBefore(alert,tabs);
  var page=document.createElement('div');page.id='oilPage';page.className='hidden';
  var sched=$('schedulePage');
  if(sched&&sched.parentNode)sched.parentNode.insertBefore(page,sched.nextSibling);else tabs.parentNode.appendChild(page);
  var viewer=document.createElement('div');viewer.id='oilViewer';viewer.className='oil-viewer hidden';
  viewer.innerHTML='<img alt="Накладная"><button type="button" class="secondary oil-viewer-close" aria-label="Закрыть">✕</button><button type="button" class="primary oil-viewer-save">📥 Сохранить фото</button>';
  viewer.addEventListener('click',function(ev){
    var t=ev.target;
    if(t.classList.contains('oil-viewer-save')){savePhoto(viewer.querySelector('img').src,viewer.dataset.name||'nakladnaya.jpg',t);return}
    if(t.tagName==='IMG')return;
    viewer.classList.add('hidden');viewer.querySelector('img').removeAttribute('src');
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
}

/* ---------- данные ---------- */
async function load(){
  var c=client();if(!c||!canSee())return;
  var r=await c.from('oil_entries').select('*').is('deleted_at',null).order('created_at',{ascending:false}).limit(200);
  if(r.error){if(!loaded)say('Остаток масла не загрузился: '+r.error.message);return}
  var before={};entries.forEach(function(e){before[e.id]=stamp(e)});
  var changed=loaded&&r.data.some(function(e){return before[e.id]!==stamp(e)});
  entries=r.data||[];
  if(changed&&Date.now()-lastLocal>4000)ping();
  loaded=true;
  await signUrls();
  paintAlert();
  if(!$('oilPage').classList.contains('hidden'))render();
}
function stamp(e){return [e.read_at,e.bottled_at,e.written_off_at,e.signed_at].join('|')}
async function signUrls(){
  var c=client();if(!c)return;var now=Date.now();
  var need=entries.map(function(e){return e.photo_path}).filter(function(p){return p&&!(urlCache[p]&&urlCache[p].exp>now)});
  if(!need.length)return;
  var r=await c.storage.from(BUCKET).createSignedUrls(need,3600);
  if(r.error||!r.data)return;
  r.data.forEach(function(x){if(x.signedUrl)urlCache[x.path]={url:x.signedUrl,exp:now+50*60000}});
}
function scheduleLoad(){clearTimeout(reloadTimer);reloadTimer=setTimeout(load,400)}
function start(){
  if(!loaded)load();
  var c=client();
  if(c&&!channel){
    try{channel=c.channel('oil-entries').on('postgres_changes',{event:'*',schema:'public',table:'oil_entries'},scheduleLoad).subscribe()}catch(e){channel=null}
  }
  if(!pollTimer)pollTimer=setInterval(function(){if(document.visibilityState==='visible')load()},60000);
}
function stop(){
  var c=client();
  if(channel&&c){try{c.removeChannel(channel)}catch(e){}}
  channel=null;clearInterval(pollTimer);pollTimer=null;entries=[];loaded=false;
}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible'&&channel)load()});

// Новое действие от другого человека: короткий сигнал и всплывающая подсказка.
function ping(){
  say('Остаток масла: новое действие');
  try{if(navigator.vibrate)navigator.vibrate([120,60,120])}catch(e){}
  try{var A=window.AudioContext||window.webkitAudioContext;if(A){var a=new A(),o=a.createOscillator(),g=a.createGain();o.frequency.value=880;g.gain.value=.08;o.connect(g);g.connect(a.destination);o.start();o.stop(a.currentTime+.18)}}catch(e){}
  try{if(document.visibilityState!=='visible'&&window.Notification&&Notification.permission==='granted')new Notification('BARDAHL · Остаток масла',{body:'Новое действие — откройте раздел',icon:'icon-192.png'})}catch(e){}
}

/* ---------- уведомление ---------- */
function paintAlert(){
  var list=pendingList(),acc=0,floor=0;
  list.forEach(function(e){if(waitingOn(e)==='acc')acc++;else floor++});
  var badge=$('oilBadge'),al=$('oilAlert');
  badge.textContent=String(list.length);badge.classList.toggle('hidden',!list.length);
  if(!list.length){al.classList.add('hidden');return}
  var mine=(isAcc()&&acc)||(isFloor()&&floor);
  var parts=[];if(acc)parts.push('бухгалтер: '+acc);if(floor)parts.push('подписать: '+floor);
  al.innerHTML='<span class="oil-alert-dot"></span><b>Остаток масла</b><span>'+list.length+' '+word(list.length)+' ждут ответа · '+parts.join(' · ')+'</span><span class="oil-alert-go">Открыть</span>';
  al.classList.toggle('mine',!!mine);
  al.classList.remove('hidden');
}
function word(n){n=n%100;if(n>10&&n<20)return'записей';n=n%10;return n===1?'запись':n>=2&&n<=4?'записи':'записей'}

/* ---------- страница ---------- */
function showOil(){
  if(!canSee())return;
  ensureDom();
  ['queuePage','ordersPage','employeesPage','adminPage','schedulePage'].forEach(function(id){var el=$(id);if(el)el.classList.add('hidden')});
  ['tabQueue','tabOrders','tabEmployees','tabAccounts','tabSchedule'].forEach(function(id){var el=$(id);if(el){el.classList.remove('primary');el.classList.add('secondary')}});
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

function render(){
  var page=$('oilPage');if(!page)return;
  var pend=pendingList(),list=filter==='pending'?pend:entries;
  var html='<div class="card oil-card"><h2>Остаток масла</h2>';
  if(isFloor()){
    html+='<div class="oil-new"><label class="oil-file"><input type="file" id="oilFile" accept="image/*" capture="environment"><span id="oilFileLabel">📷 Фото накладной</span></label>'+
      '<input id="oilNote" maxlength="500" placeholder="Что пришло или какую бочку поставили: например, 5W-30">'+
      '<div class="oil-send-row"><button type="button" class="primary" id="oilSend">Отправить накладную</button><button type="button" class="secondary" id="oilBottle">🛢 Поставил бочку на розлив</button></div>'+
      '<p class="small oil-hint">Накладная — с фото. Бочку на розлив можно отметить и без фото: просто напишите, какую поставили.</p></div>';
  }
  html+='<div class="leader-periods oil-filter" role="group"><button type="button" class="leader-period-btn'+(filter==='pending'?' selected':'')+'" data-f="pending">Ждут ответа ('+pend.length+')</button><button type="button" class="leader-period-btn'+(filter==='all'?' selected':'')+'" data-f="all">Все</button></div></div>';
  if(!loaded)html+='<div class="card"><p class="small" style="margin:0;text-align:center">Загрузка…</p></div>';
  else if(!list.length)html+='<div class="card"><p class="small" style="margin:0;text-align:center">'+(filter==='pending'?'Всё отработано, ничего не ждёт ответа.':'Записей пока нет.')+'</p></div>';
  list.forEach(function(e){html+=card(e)});
  page.innerHTML=html;
  bind(page);
}
function card(e){
  var w=waitingOn(e),u=urlCache[e.photo_path];
  var st=!isBarrel(e)?(e.read_at?'Прочитано':'Ждёт бухгалтера'):w==='acc'?'На розливе, ждёт списания':w==='floor'?'Списано, ждёт подписи':'Готово';
  var cls=w?'wait':'done';
  var h1='<div class="card oil-entry '+cls+'"><div class="oil-entry-top">'+
    (u?'<img class="oil-thumb" src="'+h(u.url)+'" data-full="'+h(u.url)+'" data-name="nakladnaya-'+e.id+'.jpg" alt="Накладная" loading="lazy">':'<div class="oil-thumb oil-thumb-empty">'+(e.photo_path?'фото':'🛢')+'</div>')+
    '<div class="oil-entry-main"><b>'+h(e.note||(e.photo_path?'Накладная':'Бочка на розлив'))+'</b><div class="small">'+h(short(e.created_by_name))+' · '+h(BR[e.branch_id]||'')+' · '+fmt(e.created_at)+'</div>'+
    '<span class="oil-status '+cls+'">'+st+'</span></div></div><ul class="oil-steps">';
  if(e.read_at)h1+='<li>👁 Прочитано — '+h(short(e.read_by_name))+', '+fmt(e.read_at)+'</li>';
  if(e.bottled_at)h1+='<li>🛢 Поставили на розлив — '+h(short(e.bottled_by_name))+', '+fmt(e.bottled_at)+'</li>';
  if(e.written_off_at)h1+='<li>✅ Списал — '+h(short(e.written_off_by_name))+', '+fmt(e.written_off_at)+(e.written_off_note?': «'+h(e.written_off_note)+'»':'')+'</li>';
  if(e.signed_at)h1+='<li>✍️ Подписал, на бочке «Списано» — '+h(short(e.signed_by_name))+', '+fmt(e.signed_at)+'</li>';
  h1+='</ul><div class="oil-actions">';
  if(isAcc()&&!isBarrel(e)&&!e.read_at)h1+='<button type="button" class="primary" data-act="read" data-id="'+e.id+'">👁 Прочитано</button>';
  if(isAcc()&&isBarrel(e)&&!e.written_off_at)h1+='<input class="oil-wo-note" data-for="'+e.id+'" maxlength="500" placeholder="Комментарий к списанию (необязательно)"><button type="button" class="primary" data-act="write_off" data-id="'+e.id+'">Списал</button>';
  if(u)h1+='<button type="button" class="secondary oil-save" data-save="'+h(u.url)+'" data-name="nakladnaya-'+e.id+'.jpg">📥 Сохранить фото</button>';
  if(isFloor()&&isBarrel(e)&&e.written_off_at&&!e.signed_at)h1+='<button type="button" class="primary" data-act="sign" data-id="'+e.id+'">Подписал (на бочке «Списано»)</button>';
  if(myRole()==='admin')h1+='<button type="button" class="danger oil-del" data-act="delete" data-id="'+e.id+'">'+(deleteArm===e.id?'Точно удалить?':'Удалить')+'</button>';
  return h1+'</div></div>';
}
function bind(page){
  Array.prototype.forEach.call(page.querySelectorAll('.oil-filter button'),function(b){b.addEventListener('click',function(){filter=b.dataset.f;render()})});
  Array.prototype.forEach.call(page.querySelectorAll('.oil-thumb[data-full]'),function(img){img.addEventListener('click',function(){var v=$('oilViewer');v.querySelector('img').src=img.dataset.full;v.dataset.name=img.dataset.name||'nakladnaya.jpg';v.classList.remove('hidden')})});
  Array.prototype.forEach.call(page.querySelectorAll('[data-save]'),function(b){b.addEventListener('click',function(){savePhoto(b.dataset.save,b.dataset.name,b)})});
  Array.prototype.forEach.call(page.querySelectorAll('[data-act]'),function(b){b.addEventListener('click',function(){act(b)})});
  var f=$('oilFile');if(f)f.addEventListener('change',function(){$('oilFileLabel').textContent=f.files&&f.files[0]?'📷 Фото выбрано ✓':'📷 Фото накладной'});
  var s=$('oilSend');if(s)s.addEventListener('click',function(){send(false)});
  var sb=$('oilBottle');if(sb)sb.addEventListener('click',function(){send(true)});
}

/* ---------- действия ---------- */
async function act(b){
  if(busy)return;
  var id=Number(b.dataset.id),a=b.dataset.act,note=null;
  if(a==='delete'&&deleteArm!==id){deleteArm=id;render();setTimeout(function(){if(deleteArm===id){deleteArm=null;render()}},4000);return}
  if(a==='write_off'){var inp=document.querySelector('.oil-wo-note[data-for="'+id+'"]');note=inp?inp.value.trim():null}
  busy=true;b.disabled=true;lastLocal=Date.now();
  try{
    var r=await client().rpc('oil_action',{p_id:id,p_action:a,p_note:note});
    if(r.error)throw r.error;
    deleteArm=null;
    say({read:'Отмечено: прочитано',write_off:'Отмечено: списано',bottle:'Отмечено: на розливе',sign:'Подписано',delete:'Запись удалена'}[a]||'Готово');
    await load();
  }catch(e){say('Не получилось: '+(e.message||e))}
  finally{busy=false;b.disabled=false}
}
async function send(bottled){
  if(busy)return;
  var f=$('oilFile'),file=f&&f.files&&f.files[0],note=$('oilNote').value.trim();
  if(!bottled&&!file)return say('Сначала сфотографируйте накладную');
  if(bottled&&!file&&!note)return say('Напишите, какую бочку поставили');
  var p=prof();if(!p||!p.user_id)return say('Войдите снова');
  var btn=$(bottled?'oilBottle':'oilSend'),label=btn.textContent;busy=true;btn.disabled=true;btn.textContent='Отправляем…';lastLocal=Date.now();
  try{
    var path=null;
    if(file){
      var blob=await shrink(file);
      path=p.user_id+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.jpg';
      var up=await client().storage.from(BUCKET).upload(path,blob,{contentType:'image/jpeg',upsert:false});
      if(up.error)throw up.error;
    }
    var r=await client().rpc('oil_create',{p_photo_path:path,p_note:note||null,p_bottled:!!bottled});
    if(r.error)throw r.error;
    say(bottled?'Отмечено: бочка на розливе':'Накладная отправлена');
    filter='pending';
    await load();render();
  }catch(e){say('Не удалось отправить: '+(e.message||e))}
  finally{busy=false;var b2=$(bottled?'oilBottle':'oilSend');if(b2){b2.disabled=false;b2.textContent=label}}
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
// Уменьшаем фото до 1600 px по длинной стороне: быстрее отправка, меньше места.
function shrink(file){
  return new Promise(function(resolve,reject){
    var img=new Image(),url=URL.createObjectURL(file);
    img.onload=function(){
      var k=Math.min(1,1600/Math.max(img.width,img.height)),c=document.createElement('canvas');
      c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);
      c.toBlob(function(b){b?resolve(b):reject(new Error('Фото не обработалось'))},'image/jpeg',.82);
    };
    img.onerror=function(){URL.revokeObjectURL(url);reject(new Error('Это не фото'))};
    img.src=url;
  });
}

/* ---------- вход бухгалтера ---------- */
function bootAccountant(p){
  try{profile=p;me=p.display_name;role='accountant';isManager=false;isLeader=false;isAdmin=false}catch(e){}
  ['is-staff','is-manager','is-leader','is-admin'].forEach(function(c){document.body.classList.remove(c)});
  document.body.classList.add('is-accountant');
  ['notice','loginCard','passwordChangeCard'].forEach(function(id){var el=$(id);if(el)el.classList.add('hidden')});
  $('app').classList.remove('hidden');
  ensureDom();
  document.body.classList.add('oil-acc-tabs');
  ['tabQueue','tabOrders','tabEmployees','tabAccounts','tabSchedule'].forEach(function(id){var el=$(id);if(el)el.style.setProperty('display','none','important')});
  applyAccess();
  showOil();
}

/* ---------- подключение к приложению ---------- */
function init(){
  ensureDom();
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
      var r=await ob.apply(this,arguments);applyAccess();return r;
    };
  }
  // Выход из аккаунта: прячем раздел, возвращаем вкладки.
  var app=$('app');
  if(app&&window.MutationObserver)new MutationObserver(function(){
    if(app.classList.contains('hidden')){
      document.body.classList.remove('is-accountant');
      if(document.body.classList.contains('oil-acc-tabs')){document.body.classList.remove('oil-acc-tabs');['tabQueue','tabOrders','tabEmployees','tabAccounts','tabSchedule'].forEach(function(id){var el=$(id);if(el)el.style.removeProperty('display')})}
      hideOil();applyAccess();
    } else if(canSee()) applyAccess();
  }).observe(app,{attributes:true,attributeFilter:['class']});
  if(window.__pendingAccountant){var pa=window.__pendingAccountant;window.__pendingAccountant=null;bootAccountant(pa)}
  else applyAccess();
}
init();
})();
