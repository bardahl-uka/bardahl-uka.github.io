/* Чат филиала: мастера своего филиала + руководитель/админ (оба филиала).
   Текст, фото, голосовые; ответ с цитатой; удалить своё; «кто прочитал»; push и счётчик.
   Сервер: таблица chat_messages (только чтение по RLS), rpc chat_send / chat_delete / chat_mark_read /
   chat_people / chat_unread / chat_my_branches; файлы — хранилище chat-media/<филиал>/<user_id>/…
   Хранение: «Общий» — всё 3 дня, «Инструменты» — всё 7 дней (cron chat-cleanup). Доступ решает сервер (пилот: feature_users 'chat'). */
(function(){
'use strict';
function $(id){return document.getElementById(id)}
function h(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function client(){try{return typeof db!=='undefined'&&db?db:null}catch(e){return null}}
function prof(){try{return typeof profile!=='undefined'?profile:null}catch(e){return null}}
function uid(){var p=prof();return p&&p.user_id||''}
function say(m){try{if(typeof toast==='function')toast(m)}catch(e){}}
var BUCKET='chat-media',BR={1:'Металлургов',2:'КШТ'},MAX_SIDE=1600,JPEG_Q=0.82,PAGE=150,MAX_VOICE=300;
var CH={general:'Общий',tools:'🛠 Инструменты'},chan='general';
var branches=[],cur=0,msgs=[],byId={},people=[],unread={},urls={},channel=null,pollTimer=null,loadTimer=null,
    reply=null,busy=false,started=false,loadedFor=0;

/* ---------- разметка ---------- */
var IC={
  cam:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  send:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 20.5 21 12 3 3.5l.01 6.6L15 12 3.01 13.9z"/></svg>',
  mic:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  play:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  pause:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'
};
function ensureDom(){
  var tabs=document.querySelector('#app .app-tabs');
  if(!tabs||$('tabChat'))return !!tabs;
  var b=document.createElement('button');b.type='button';b.id='tabChat';b.className='secondary hidden';
  b.innerHTML='<span>Чат</span><span class="oil-badge hidden" id="chatBadge">0</span>';
  b.addEventListener('click',show);
  tabs.appendChild(b);
  var page=document.createElement('div');page.id='chatPage';page.className='hidden';
  page.innerHTML='<section class="card chat-card">'+
    '<div class="chat-head"><div class="chat-title"><h2 id="chatTitle">Чат</h2><small id="chatSub"></small></div><div class="chat-branch" id="chatBranches"></div></div>'+
    '<div class="chat-chans" id="chatChans"></div>'+
    '<div class="chat-list" id="chatList"><div class="small chat-empty">Загрузка…</div></div>'+
    '<div class="chat-reply hidden" id="chatReply"></div>'+
    '<div class="chat-pending hidden" id="chatPending"><img alt="Фото"><span>Фото прикреплено — добавьте текст или отправьте</span><button type="button" class="secondary" aria-label="Убрать фото">✕</button></div>'+
    '<div class="chat-rec hidden" id="chatRec"><span class="rec-dot"></span><span id="chatRecTime">0:00</span><span class="rec-hint">Идёт запись…</span>'+
      '<button type="button" class="secondary rec-cancel" id="chatRecCancel" aria-label="Отменить">✕</button>'+
      '<button type="button" class="primary rec-send" id="chatRecSend" aria-label="Отправить">'+IC.send+'</button></div>'+
    '<div class="chat-input" id="chatInput"><button type="button" class="secondary ci-btn" id="chatPhotoBtn" aria-label="Фото">'+IC.cam+'</button>'+
      '<input type="file" id="chatFile" accept="image/*" hidden>'+
      '<textarea id="chatText" rows="1" maxlength="2000" placeholder="Сообщение…"></textarea>'+
      '<button type="button" class="secondary ci-btn" id="chatMicBtn" aria-label="Голосовое">'+IC.mic+'</button>'+
      '<button type="button" class="primary ci-btn hidden" id="chatSendBtn" aria-label="Отправить">'+IC.send+'</button></div>'+
  '</section>';
  var after=$('postsPage')||$('oilPage')||$('schedulePage');
  if(after&&after.parentNode)after.parentNode.insertBefore(page,after.nextSibling);else tabs.parentNode.appendChild(page);
  // всплывающие: меню сообщения, кто прочитал, просмотр фото
  var sheet=document.createElement('div');sheet.id='chatSheet';sheet.className='chat-sheet hidden';
  sheet.innerHTML='<div class="cs-box" id="chatSheetBox"></div>';
  sheet.addEventListener('click',function(e){if(e.target===sheet)closeSheet()});
  document.body.appendChild(sheet);
  var v=document.createElement('div');v.id='chatViewer';v.className='chat-viewer hidden';
  v.innerHTML='<img alt="Фото"><button type="button" class="secondary cv-close" aria-label="Закрыть">✕</button>';
  v.addEventListener('click',function(){v.classList.add('hidden');v.querySelector('img').removeAttribute('src')});
  document.body.appendChild(v);

  var ta=$('chatText');
  ta.addEventListener('input',function(){autosize();paintSendBtn()});
  ta.addEventListener('keydown',function(e){
    if(e.key==='Enter'&&!e.shiftKey&&window.matchMedia&&matchMedia('(hover:hover) and (pointer:fine)').matches){e.preventDefault();sendText()}
  });
  $('chatSendBtn').addEventListener('click',sendText);
  $('chatPhotoBtn').addEventListener('click',function(){$('chatFile').click()});
  $('chatFile').addEventListener('change',function(e){var f=e.target.files&&e.target.files[0];e.target.value='';if(f)attachPhoto(f)});
  $('chatPending').addEventListener('click',function(e){if(e.target.closest('button'))attachPhoto(null)});
  $('chatMicBtn').addEventListener('click',startRec);
  $('chatRecCancel').addEventListener('click',function(){stopRec(false)});
  $('chatRecSend').addEventListener('click',function(){stopRec(true)});
  $('chatBranches').addEventListener('click',function(e){var t=e.target.closest('button[data-b]');if(t)openBranch(+t.dataset.b)});
  $('chatChans').addEventListener('click',function(e){var t=e.target.closest('button[data-c]');if(t)openChan(t.dataset.c)});
  $('chatReply').addEventListener('click',function(e){if(e.target.closest('button'))setReply(null)});
  $('chatList').addEventListener('click',onListClick);
  // долгое нажатие (телефон) или правая кнопка (ПК) на любом сообщении, и на фото, — меню «Ответить / Удалить»
  var lp=null,lpFired=false,lx=0,ly=0;
  function lpCancel(){clearTimeout(lp);lp=null}
  $('chatList').addEventListener('touchstart',function(e){
    var b=e.target.closest('.msg:not(.sys) .bubble');lpFired=false;if(!b)return;
    var t=e.touches[0];lx=t.clientX;ly=t.clientY;lpCancel();
    lp=setTimeout(function(){lpFired=true;lp=null;try{navigator.vibrate&&navigator.vibrate(15)}catch(x){}openMenu(+b.parentNode.dataset.id)},480);
  },{passive:true});
  $('chatList').addEventListener('touchmove',function(e){var t=e.touches[0];if(Math.abs(t.clientX-lx)>10||Math.abs(t.clientY-ly)>10)lpCancel()},{passive:true});
  $('chatList').addEventListener('touchend',function(e){lpCancel();if(lpFired){e.preventDefault()}},{passive:false});
  $('chatList').addEventListener('touchcancel',lpCancel,{passive:true});
  $('chatList').addEventListener('contextmenu',function(e){var b=e.target.closest('.msg:not(.sys) .bubble');if(!b)return;e.preventDefault();openMenu(+b.parentNode.dataset.id)});
  onListClick.guard=function(){if(lpFired){lpFired=false;return true}return false};
  $('chatList').addEventListener('scroll',function(){if(nearBottom())markRead()},{passive:true});
  return true;
}
function autosize(){var t=$('chatText');t.style.height='auto';t.style.height=Math.min(120,t.scrollHeight)+'px'}
function paintSendBtn(){var has=!!$('chatText').value.trim()||!!pending;$('chatSendBtn').classList.toggle('hidden',!has);$('chatMicBtn').classList.toggle('hidden',has)}

/* ---------- доступ ---------- */
async function applyAccess(){
  if(!ensureDom())return;
  var app=$('app'),on=!!app&&!app.classList.contains('hidden')&&!!uid();
  var c=client();
  if(on&&c){
    try{var r=await c.rpc('chat_my_branches');branches=(!r.error&&Array.isArray(r.data))?r.data.map(Number).filter(function(b){return BR[b]}):[]}catch(e){branches=[]}
  }else branches=[];
  if(on)accessDone=true;
  var ok=on&&branches.length>0,t=$('tabChat');
  t.classList.toggle('hidden',!ok);t.style.setProperty('display',ok?'':'none','important');
  if(!ok){hide();stop();if(!on)accessDone=false;pendingOpen=null;return}
  if(!cur||branches.indexOf(cur)<0){var p=prof(),k=0;try{k=+localStorage.getItem(brKey())||0}catch(e){}
    cur=branches.indexOf(k)>=0?k:(p&&branches.indexOf(p.branch_id)>=0?p.branch_id:branches[0])}
  try{var kc=localStorage.getItem(brKey()+'-c');if(CH[kc])chan=kc}catch(e){}
  start();
  if(pendingOpen){var po=pendingOpen;pendingOpen=null;openFromUrl=false;window.__bardahlOpenChat(po.b,po.c);return}
  if(openFromUrl){openFromUrl=false;var m=/[?&]b=(\d)/.exec(location.search);if(m&&branches.indexOf(+m[1])>=0)cur=+m[1];var mc=/[?&]c=(\w+)/.exec(location.search);if(mc&&CH[mc[1]])chan=mc[1];show()}
}
function brKey(){return 'bardahl-chat-br-'+uid()}

/* ---------- данные ---------- */
function start(){
  var c=client();if(!c)return;
  if(!started){started=true;refreshUnread()}
  if(!channel){
    try{channel=c.channel('chat-messages').on('postgres_changes',{event:'*',schema:'public',table:'chat_messages'},function(p){
      var row=p&&(p.new||p.old);
      if(row&&row.branch_id===cur&&(row.channel||'general')===chan&&visible())scheduleLoad();
      refreshUnreadSoon();
    }).subscribe()}catch(e){channel=null}
  }
  if(!pollTimer)pollTimer=setInterval(function(){if(document.visibilityState!=='visible')return;refreshUnread();if(visible())loadPeople()},60000);
}
function stop(){
  var c=client();if(channel&&c){try{c.removeChannel(channel)}catch(e){}}channel=null;
  clearInterval(pollTimer);pollTimer=null;started=false;msgs=[];byId={};people=[];unread={};urls={};loadedFor=0;
  window.__chatUnread=0;updateAppBadge();
}
function visible(){var p=$('chatPage');return !!p&&!p.classList.contains('hidden')}
function scheduleLoad(){clearTimeout(loadTimer);loadTimer=setTimeout(load,250)}
var uTimer=null;function refreshUnreadSoon(){clearTimeout(uTimer);uTimer=setTimeout(refreshUnread,700)}
async function refreshUnread(){
  var c=client();if(!c||!branches.length)return;
  try{var r=await c.rpc('chat_unread');if(r.error)return;unread={};(r.data||[]).forEach(function(x){unread[x.branch_id+':'+(x.channel||'general')]=Number(x.unread)||0})}catch(e){return}
  if(visible()&&document.visibilityState==='visible'&&nearBottom())unread[cur+':'+chan]=0;
  paintBadges();
}
function paintBadges(){
  var n=Object.keys(unread).reduce(function(a,k){return a+(unread[k]||0)},0),bd=$('chatBadge');
  if(bd){bd.textContent=String(n);bd.classList.toggle('hidden',!n)}
  window.__chatUnread=n;updateAppBadge();
  paintBranches();paintChans();
}
function updateAppBadge(){
  try{var t=(window.__oilBadge||0)+(window.__chatUnread||0)+(window.__postsBadge||0);
    if(navigator.setAppBadge){t?navigator.setAppBadge(t).catch(function(){}):navigator.clearAppBadge&&navigator.clearAppBadge().catch(function(){})}}catch(e){}
}
window.__bardahlBadgeUpdate=updateAppBadge;

var loading=null,again=false;
function load(){
  if(loading){again=true;return loading}
  loading=(async function(){try{do{again=false;await loadOnce()}while(again)}finally{loading=null}})();
  return loading;
}
async function loadOnce(){
  var c=client(),b=cur,ch=chan;if(!c||!b)return;
  var r=await c.from('chat_messages').select('*').eq('branch_id',b).eq('channel',ch).order('id',{ascending:false}).limit(PAGE);
  if(r.error||b!==cur||ch!==chan)return;
  var all=(r.data||[]).reverse(),list=all.filter(function(m){return !m.deleted_at}); // удалённые — без следа
  // цитаты на сообщения, которых нет в загруженной странице
  var miss=list.filter(function(m){return m.reply_to&&!list.some(function(x){return x.id===m.reply_to})}).map(function(m){return m.reply_to});
  var extra=[];if(miss.length){var q=await c.from('chat_messages').select('*').in('id',miss);if(!q.error)extra=q.data||[]}
  byId={};all.concat(extra).forEach(function(m){byId[m.id]=m});
  var key=b+':'+ch,stick=nearBottom()||loadedFor!==key;
  msgs=list;
  await signMedia();
  if(b!==cur||ch!==chan)return;
  paint(stick);
  loadedFor=key;
  if(people._b!==key)loadPeople();
  markRead();
}
async function loadPeople(){
  var c=client(),b=cur,ch=chan;if(!c||!b)return;
  try{var r=await c.rpc('chat_people',{p_branch:b,p_channel:ch});if(r.error||b!==cur||ch!==chan)return;people=r.data||[];people._b=b+':'+ch}catch(e){return}
  paintHead();paintReads();
}
async function signMedia(){
  var c=client(),now=Date.now();
  var need=msgs.filter(function(m){return m.media_path&&!m.deleted_at&&!(urls[m.media_path]&&urls[m.media_path].exp>now+60000)}).map(function(m){return m.media_path});
  if(!need.length)return;
  try{var r=await c.storage.from(BUCKET).createSignedUrls(need,3600);
    (r.data||[]).forEach(function(x){if(x.signedUrl)urls[x.path]={url:x.signedUrl,exp:now+3600000}})}catch(e){}
}
var markTimer=null;
function markRead(){
  clearTimeout(markTimer);
  markTimer=setTimeout(async function(){
    if(!visible()||document.visibilityState!=='visible'||!msgs.length||!nearBottom())return;
    var last=msgs[msgs.length-1].id,c=client(),b=cur,ch=chan;
    if(markRead._last===b+':'+ch+':'+last)return;markRead._last=b+':'+ch+':'+last;
    try{await c.rpc('chat_mark_read',{p_branch:b,p_last_id:last,p_channel:ch})}catch(e){}
    unread[b+':'+ch]=0;paintBadges();
  },400);
}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible'&&started){refreshUnread();if(visible()){load();loadPeople()}}});

/* ---------- отрисовка ---------- */
function nearBottom(){var l=$('chatList');return !l||l.scrollHeight-l.scrollTop-l.clientHeight<80}
function tm(t){return new Date(t).toLocaleTimeString('ru-RU',{timeZone:'Asia/Almaty',hour:'2-digit',minute:'2-digit'})}
function dkey(t){return new Date(t).toLocaleDateString('ru-RU',{timeZone:'Asia/Almaty'})}
function dlabel(t){var k=dkey(t),now=Date.now();if(k===dkey(now))return 'Сегодня';if(k===dkey(now-864e5))return 'Вчера';
  return new Date(t).toLocaleDateString('ru-RU',{timeZone:'Asia/Almaty',day:'numeric',month:'long'})}
function dur(s){s=Math.max(0,Math.round(s||0));return Math.floor(s/60)+':'+(s%60<10?'0':'')+s%60}
function isLead(m){return m.author_role==='leader'||m.author_role==='admin'}
function quoteHtml(id){
  var q=byId[id];
  if(q&&q.deleted_at)return '';
  if(!q)return '<span class="quote"><i>Сообщение недоступно</i></span>';
  var what=q.deleted_at?'<i>Сообщение удалено</i>':(q.media_kind==='photo'?'📷 ':q.media_kind==='voice'?'🎤 Голосовое ':'')+h(q.body||'');
  return '<span class="quote" data-jump="'+q.id+'"><b>'+h(q.author_name)+'</b>'+what+'</span>';
}
function mediaHtml(m){
  if(m.media_gone)return '<span class="gone">'+(m.media_kind==='voice'?'🎤 Голосовое удалено':'📷 Фото удалено')+' (хранится '+(m.channel==='tools'?'7 дней':'3 дня')+')</span>';
  if(!m.media_path)return '';
  var u=urls[m.media_path]&&urls[m.media_path].url;
  if(m.media_kind==='photo')return u?'<img class="chat-img" src="'+h(u)+'" alt="Фото" loading="lazy" data-full="'+h(u)+'">':'<span class="gone">📷 Фото загружается…</span>';
  return '<span class="voice" data-voice="'+m.id+'"><button type="button" class="vp" aria-label="Воспроизвести">'+IC.play+'</button>'+
    '<span class="vbar"><span class="vfill"></span></span><span class="vt">'+dur(m.media_duration)+'</span>'+(u?'<audio preload="none" src="'+h(u)+'"></audio>':'')+'</span>';
}
function bubble(m){
  var me=m.user_id===uid();
  if(m.deleted_at)return '';
  return '<div class="msg'+(me?' me':'')+(isLead(m)?' lead':'')+'" data-id="'+m.id+'">'+(me?'':'<span class="who">'+h(m.author_name)+'</span>')+
    '<div class="bubble">'+(m.reply_to?quoteHtml(m.reply_to):'')+mediaHtml(m)+(m.body?'<span class="txt">'+h(m.body)+'</span>':'')+
    '<div class="meta"><span>'+tm(m.created_at)+'</span>'+(me?'<span class="read" data-reads="'+m.id+'"></span>':'')+'</div></div></div>';
}
function paint(stick){
  var l=$('chatList');if(!l)return;
  paintHead();
  if(!msgs.length){l.innerHTML='<div class="small chat-empty">'+(chan==='tools'?'Здесь пишем, что нужно купить: инструмент, расходники, оборудование 🛠':'Сообщений пока нет. Напишите первым 👋')+'</div>';return}
  var out=[],day='';
  msgs.forEach(function(m){var d=dkey(m.created_at);if(d!==day){day=d;out.push('<div class="chat-day">'+dlabel(m.created_at)+'</div>')}out.push(bubble(m))});
  var prevBottom=l.scrollHeight-l.scrollTop;
  l.innerHTML=out.join('');
  paintReads();
  if(stick)l.scrollTop=l.scrollHeight;else l.scrollTop=l.scrollHeight-prevBottom;
  // фото догрузились — держим низ
  Array.prototype.forEach.call(l.querySelectorAll('img.chat-img'),function(im){im.addEventListener('load',function(){if(stick)l.scrollTop=l.scrollHeight},{once:true})});
}
function paintHead(){
  var t=$('chatTitle'),s=$('chatSub');if(!t)return;
  t.textContent=branches.length>1?'Чат':'Чат · '+(BR[cur]||'');
  var n=people._b===cur+':'+chan?people.length:0;
  s.textContent=n?n+' '+plural(n,'участник','участника','участников'):'';
  paintBranches();paintChans();
}
function paintBranches(){
  var box=$('chatBranches');if(!box)return;
  if(branches.length<2){box.innerHTML='';return}
  box.innerHTML=branches.map(function(b){var n=b===cur?0:((unread[b+':general']||0)+(unread[b+':tools']||0));
    return '<button type="button" class="'+(b===cur?'primary':'secondary')+'" data-b="'+b+'">'+BR[b]+(n?' <em class="cnt">'+n+'</em>':'')+'</button>'}).join('');
}
function paintChans(){
  var box=$('chatChans');if(!box)return;
  box.innerHTML=Object.keys(CH).map(function(c){var n=c===chan?0:(unread[cur+':'+c]||0);
    return '<button type="button" class="'+(c===chan?'primary':'secondary')+'" data-c="'+c+'">'+CH[c]+(n?' <em class="cnt">'+n+'</em>':'')+'</button>'}).join('');
  var ta=$('chatText');if(ta)ta.placeholder=chan==='tools'?'Что нужно купить…':'Сообщение…';
}
function readersOf(m){return people.filter(function(p){return p.user_id!==m.user_id&&Number(p.last_read_id)>=m.id})}
function paintReads(){
  Array.prototype.forEach.call(document.querySelectorAll('#chatList [data-reads]'),function(el){
    var m=byId[+el.dataset.reads];if(!m)return;var n=readersOf(m).length;
    el.textContent=n?'✓✓ '+n:'✓';el.classList.toggle('none',!n);
  });
}
function plural(n,a,b,c){var m=n%10,x=n%100;return m===1&&x!==11?a:m>=2&&m<=4&&(x<10||x>=20)?b:c}

/* ---------- действия ---------- */
function onListClick(e){
  if(onListClick.guard&&onListClick.guard())return;
  var t=e.target;
  var rd=t.closest('[data-reads]');if(rd){showReaders(+rd.dataset.reads);return}
  var im=t.closest('img.chat-img');if(im){var v=$('chatViewer');v.querySelector('img').src=im.dataset.full;v.classList.remove('hidden');return}
  var vo=t.closest('.voice');if(vo){toggleVoice(vo);return}
  var j=t.closest('[data-jump]');if(j){var el=document.querySelector('#chatList .msg[data-id="'+j.dataset.jump+'"]');if(el){el.scrollIntoView({block:'center',behavior:'smooth'});el.classList.add('flash');setTimeout(function(){el.classList.remove('flash')},1200)}return}
  var b=t.closest('.msg:not(.sys) .bubble');if(b)openMenu(+b.parentNode.dataset.id);
}
function openMenu(id){
  var m=byId[id];if(!m)return;var me=m.user_id===uid();
  sheet('<div class="cs-title">'+h(m.author_name)+' · '+tm(m.created_at)+'</div>'+
    '<button type="button" class="secondary" data-a="reply">↩︎ Ответить</button>'+
    (m.body?'<button type="button" class="secondary" data-a="copy">Копировать текст</button>':'')+
    (me?'<button type="button" class="secondary danger-action" data-a="del">Удалить</button>':'')+
    '<button type="button" class="secondary" data-a="x">Отмена</button>',function(a){
      if(a==='reply'){setReply(m);$('chatText').focus()}
      else if(a==='copy'){try{navigator.clipboard.writeText(m.body);say('Скопировано')}catch(e){}}
      else if(a==='del')confirmDel(m);
    });
}
function confirmDel(m){
  sheet('<div class="cs-title">Удалить сообщение у всех?</div><button type="button" class="secondary danger-action" data-a="yes">Удалить</button><button type="button" class="secondary" data-a="x">Отмена</button>',
    function(a){if(a==='yes')del(m)});
}
async function del(m){
  var c=client();if(!c)return;
  try{var r=await c.rpc('chat_delete',{p_id:m.id});if(r.error)throw r.error;
    if(m.media_path)try{await c.storage.from(BUCKET).remove([m.media_path])}catch(e){}
    load();
  }catch(e){say('Не удалось удалить: '+(e.message||e))}
}
function showReaders(id){
  var m=byId[id];if(!m)return;
  var r=readersOf(m),rest=people.filter(function(p){return p.user_id!==m.user_id&&r.indexOf(p)<0});
  sheet('<div class="cs-title">Прочитали ('+r.length+')</div><div class="cs-list">'+(r.map(function(p){return '<div>✓✓ '+h(p.name)+'</div>'}).join('')||'<div class="small">Пока никто</div>')+'</div>'+
    (rest.length?'<div class="cs-title">Не прочитали ('+rest.length+')</div><div class="cs-list dim">'+rest.map(function(p){return '<div>'+h(p.name)+'</div>'}).join('')+'</div>':'')+
    '<button type="button" class="secondary" data-a="x">Закрыть</button>');
}
var sheetCb=null;
function sheet(html,cb){
  var s=$('chatSheet'),box=$('chatSheetBox');box.innerHTML=html;sheetCb=cb||null;s.classList.remove('hidden');
  box.onclick=function(e){var b=e.target.closest('button[data-a]');if(!b)return;var a=b.dataset.a,f=sheetCb;closeSheet();if(f&&a!=='x')f(a)};
}
function closeSheet(){var s=$('chatSheet');if(s)s.classList.add('hidden');sheetCb=null}
function setReply(m){
  reply=m||null;var el=$('chatReply');
  if(!m){el.classList.add('hidden');el.innerHTML='';setTimeout(fitList,0);return}
  el.innerHTML=quoteHtml(m.id).replace(' data-jump="'+m.id+'"','')+'<button type="button" class="secondary" aria-label="Убрать ответ">✕</button>';
  el.classList.remove('hidden');setTimeout(fitList,0);
}

/* голосовые: свой плеер (одинаково на iPhone и ПК) */
var playing=null;
function toggleVoice(vo){
  var a=vo.querySelector('audio');if(!a){say('Голосовое загружается…');return}
  if(playing&&playing!==a){playing.pause()}
  if(a.paused){
    a.play().then(function(){playing=a;vo.classList.add('on');vo.querySelector('.vp').innerHTML=IC.pause}).catch(function(){say('Не удалось воспроизвести')});
    a.ontimeupdate=function(){var m=byId[+vo.dataset.voice]||{},d=(a.duration&&isFinite(a.duration)?a.duration:0)||m.media_duration||1;
      vo.querySelector('.vfill').style.width=Math.min(100,a.currentTime/d*100)+'%';vo.querySelector('.vt').textContent=dur(a.currentTime)};
    a.onpause=a.onended=function(){vo.classList.remove('on');vo.querySelector('.vp').innerHTML=IC.play;if(a.ended){vo.querySelector('.vfill').style.width='0';var m=byId[+vo.dataset.voice]||{};vo.querySelector('.vt').textContent=dur(m.media_duration)}if(playing===a)playing=null};
  }else a.pause();
}

/* ---------- отправка ---------- */
async function send(payload){
  var c=client();if(!c)throw new Error('Нет соединения');
  var r=await c.rpc('chat_send',Object.assign({p_branch:cur,p_body:null,p_media_path:null,p_media_kind:null,p_duration:null,p_reply_to:reply?reply.id:null,p_channel:chan},payload));
  if(r.error)throw r.error;
  setReply(null);
  if(r.data){byId[r.data.id]=r.data;if(!msgs.some(function(x){return x.id===r.data.id}))msgs.push(r.data);await signMedia();paint(true)}
  scheduleLoad();
}
async function sendText(){
  if(pending){sendPhoto();return}
  var ta=$('chatText'),t=ta.value.trim();if(!t||busy)return;
  busy=true;ta.value='';autosize();paintSendBtn();
  try{await send({p_body:t})}catch(e){ta.value=t;autosize();paintSendBtn();say('Не отправилось: '+(e.message||e))}
  finally{busy=false}
}
function path(ext){return cur+'/'+uid()+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+ext}
async function upload(blob,ext,type){
  var p=path(ext),r=await client().storage.from(BUCKET).upload(p,blob,{contentType:type,upsert:false,cacheControl:'86400'});
  if(r.error)throw r.error;return p;
}
/* фото: сначала прикрепляем (можно дописать текст), отправка — кнопкой ➤ */
var pending=null;
function attachPhoto(file){
  if(pending&&pending.url)try{URL.revokeObjectURL(pending.url)}catch(e){}
  pending=null;var box=$('chatPending');
  if(file){
    pending={file:file,url:URL.createObjectURL(file)};
    pending.ready=resize(file,MAX_SIDE,JPEG_Q);pending.ready.catch(function(){});
    box.querySelector('img').src=pending.url;box.classList.remove('hidden');
    setTimeout(function(){try{$('chatText').focus()}catch(e){}},50);
  }else{box.classList.add('hidden');box.querySelector('img').removeAttribute('src')}
  paintSendBtn();setTimeout(fitList,0);
}
async function sendPhoto(){
  if(busy||!pending)return;busy=true;var btn=$('chatSendBtn');btn.disabled=true;btn.classList.add('busy');
  var it=pending,cap=$('chatText').value.trim(),p=null;
  try{
    var blob=await it.ready;
    p=await upload(blob,'jpg','image/jpeg');
    await send({p_body:cap||null,p_media_path:p,p_media_kind:'photo'});
    $('chatText').value='';autosize();attachPhoto(null);
  }catch(e){if(p)try{await client().storage.from(BUCKET).remove([p])}catch(x){}say('Фото не отправилось: '+(e.message||e))}
  finally{busy=false;btn.disabled=false;btn.classList.remove('busy');paintSendBtn()}
}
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
var rec={mr:null,stream:null,chunks:[],t0:0,timer:null,type:''};
function pickType(){
  var list=['audio/mp4','audio/aac','audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'];
  if(!window.MediaRecorder)return null;
  for(var i=0;i<list.length;i++){try{if(MediaRecorder.isTypeSupported(list[i]))return list[i]}catch(e){}}
  return '';
}
async function startRec(){
  if(rec.mr||busy)return;
  var type=pickType();
  if(type===null||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){say('Запись голоса на этом устройстве недоступна');return}
  try{rec.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})}
  catch(e){say('Нет доступа к микрофону. Разрешите его в настройках');return}
  try{rec.mr=type?new MediaRecorder(rec.stream,{mimeType:type,audioBitsPerSecond:48000}):new MediaRecorder(rec.stream)}catch(e){rec.mr=new MediaRecorder(rec.stream)}
  rec.type=(rec.mr.mimeType||type||'audio/mp4').split(';')[0];rec.chunks=[];rec.send=false;
  rec.mr.ondataavailable=function(ev){if(ev.data&&ev.data.size)rec.chunks.push(ev.data)};
  rec.mr.onstop=finishRec;
  rec.mr.start(1000);rec.t0=Date.now();
  $('chatInput').classList.add('hidden');$('chatRec').classList.remove('hidden');
  rec.timer=setInterval(function(){var s=(Date.now()-rec.t0)/1000;$('chatRecTime').textContent=dur(s);if(s>=MAX_VOICE)stopRec(true)},250);
}
function stopRec(sendIt){if(!rec.mr)return;rec.send=!!sendIt;try{rec.mr.stop()}catch(e){finishRec()}}
async function finishRec(){
  clearInterval(rec.timer);
  var secs=Math.round((Date.now()-rec.t0)/1000),chunks=rec.chunks,type=rec.type,doSend=rec.send;
  try{rec.stream&&rec.stream.getTracks().forEach(function(t){t.stop()})}catch(e){}
  rec.mr=null;rec.stream=null;rec.chunks=[];
  $('chatRec').classList.add('hidden');$('chatInput').classList.remove('hidden');$('chatRecTime').textContent='0:00';
  if(!doSend)return;
  if(secs<1||!chunks.length){say('Слишком короткое голосовое');return}
  busy=true;var p=null;
  try{
    var blob=new Blob(chunks,{type:type}),ext=/mp4|aac|m4a/.test(type)?'m4a':/ogg/.test(type)?'ogg':'webm';
    p=await upload(blob,ext,type==='audio/aac'?'audio/aac':type);
    await send({p_media_path:p,p_media_kind:'voice',p_duration:secs});
  }catch(e){if(p)try{await client().storage.from(BUCKET).remove([p])}catch(x){}say('Голосовое не отправилось: '+(e.message||e))}
  finally{busy=false}
}

/* ---------- высота списка: по экрану (с нижней панелью и вырезами iPhone) ---------- */
function fitList(){
  var l=$('chatList'),page=$('chatPage');if(!l||!page||page.classList.contains('hidden'))return;
  if(document.body.classList.contains('kb-open'))return; // при клавиатуре не дёргаем
  var vh=(window.visualViewport&&window.visualViewport.height)||window.innerHeight;
  var bar=document.querySelector('.tb-bar'),barH=bar&&getComputedStyle(bar).display!=='none'?bar.getBoundingClientRect().height:0;
  var below=0;['chatReply','chatPending','chatRec','chatInput'].forEach(function(id){var e=$(id);if(e&&!e.classList.contains('hidden'))below+=e.getBoundingClientRect().height});
  var top=l.getBoundingClientRect().top+(window.scrollY||0);
  var h=Math.round(vh-top-below-barH-14);
  l.style.height=Math.max(220,h)+'px';
}
window.addEventListener('resize',function(){setTimeout(fitList,60)});
if(window.visualViewport)window.visualViewport.addEventListener('resize',function(){setTimeout(fitList,60)});

/* ---------- страница ---------- */
function show(){
  if(!branches.length)return;ensureDom();
  ['queuePage','ordersPage','employeesPage','adminPage','schedulePage','oilPage','postsPage','backupPage'].forEach(function(id){var el=$(id);if(el)el.classList.add('hidden')});
  Array.prototype.forEach.call(document.querySelectorAll('#app .app-tabs > button'),function(el){el.classList.remove('primary');el.classList.add('secondary')});
  var bc=$('branchControls');if(bc)bc.classList.add('hidden');
  var t=$('tabChat');t.classList.remove('secondary');t.classList.add('primary');
  $('chatPage').classList.remove('hidden');
  paintHead();
  if(loadedFor!==cur+':'+chan)$('chatList').innerHTML='<div class="small chat-empty">Загрузка…</div>';
  load();loadPeople();
  try{window.scrollTo(0,0)}catch(e){}
  setTimeout(fitList,0);setTimeout(fitList,350);
  setTimeout(function(){var l=$('chatList');if(l&&loadedFor===cur+':'+chan)l.scrollTop=l.scrollHeight},30);
}
function openChan(c){
  if(c===chan||!CH[c])return;
  attachPhoto(null);
  chan=c;try{localStorage.setItem(brKey()+'-c',c)}catch(e){}
  setReply(null);msgs=[];people=[];loadedFor='';
  $('chatList').innerHTML='<div class="small chat-empty">Загрузка…</div>';
  paintHead();load();loadPeople();
}
function hide(){
  var p=$('chatPage');if(p)p.classList.add('hidden');
  var t=$('tabChat');if(t){t.classList.remove('primary');t.classList.add('secondary')}
  if(rec.mr)stopRec(false);closeSheet();
  if(playing)try{playing.pause()}catch(e){}
}
function openBranch(b){
  if(b===cur||branches.indexOf(b)<0)return;
  attachPhoto(null);
  cur=b;try{localStorage.setItem(brKey(),String(b))}catch(e){}
  setReply(null);msgs=[];people=[];loadedFor='';
  $('chatList').innerHTML='<div class="small chat-empty">Загрузка…</div>';
  paintHead();load();loadPeople();
}

/* ---------- подключение ---------- */
var openFromUrl=/[?&]tab=chat\b/.test(location.search);
// Открыть чат после уведомления (js/open-target.js). Если доступ ещё грузится — откроем, когда загрузится.
var pendingOpen=null,accessDone=false;
window.__bardahlOpenChat=function(b,c){
  if(!accessDone){pendingOpen={b:b,c:c};return true}
  if(!branches.length)return false;
  b=+b;if(b&&branches.indexOf(b)>=0&&b!==cur){cur=b;msgs=[];people=[];loadedFor=''}
  if(CH[c]&&c!==chan){chan=c;msgs=[];people=[];loadedFor=''}
  setReply(null);show();return true;
};
function init(){
  ensureDom();
  // Любая другая вкладка прячет чат.
  document.addEventListener('click',function(e){var t=e.target.closest&&e.target.closest('#app .app-tabs > button');if(t&&t.id!=='tabChat')hide()},true);
  if(typeof window.switchPage==='function'){var o=window.switchPage;window.switchPage=function(){hide();return o.apply(this,arguments)}}
  if(typeof window.bootApp==='function'){var ob=window.bootApp;window.bootApp=async function(p){var r=await ob.apply(this,arguments);applyAccess();return r}}
  var app=$('app'),was=null;
  if(app&&window.MutationObserver)new MutationObserver(function(){var hid=app.classList.contains('hidden');if(hid===was)return;was=hid;applyAccess()}).observe(app,{attributes:true,attributeFilter:['class']});
  if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',function(ev){
    if(ev.data&&ev.data.type==='open-chat'&&branches.length){if(ev.data.b&&branches.indexOf(+ev.data.b)>=0)cur=+ev.data.b;if(CH[ev.data.c])chan=ev.data.c;people=[];loadedFor='';show()}});
  applyAccess();
}
init();
})();
