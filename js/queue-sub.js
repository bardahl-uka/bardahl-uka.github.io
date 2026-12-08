/* BARDAHL — очередь: «Я подменяю» и «Сменить бокс или место» (пока только Металлургов).
   Очередь собирается сама по графику в 07:40 (база: bardahl_branches_private.auto_queue, cron).
   Подмена — public.queue_substitute: место и круг коллеги переходят к подменившему,
   в графике за сегодня его смена переходит подменившему, у коллеги — «В». */
(function(){
'use strict';
function el(id){return document.getElementById(id)}
function esc(v){return String(v==null?'':v).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function short(n){var p=String(n||'').trim().split(/\s+/);return p[0]+(p[1]?' '+p[1][0]+'.':'')}
var subTarget='',subBox='',subMode=false; // subMode — открыта вкладка «Подменить мастера»
function members(){try{return (snapshot&&snapshot.members)||[]}catch(e){return []}}
function meId(){try{return profile&&profile.user_id}catch(e){return null}}
function branch(){try{return queueBranch}catch(e){return 0}}
function isMaster(){try{return role==='master'}catch(e){return false}}
function cap(){try{return queueCapacity()}catch(e){return 8}}

function subBlock(){
  var card=el('positionCard');if(!card)return;
  var box=el('subBlock');
  var me=meId(),list=members().filter(function(m){return m.user_id!==me&&m.position!=null}).sort(function(a,b){return a.position-b.position});
  var mine=members().find(function(m){return m.user_id===me});
  var show=isMaster()&&branch()===1&&!mine&&list.length>0;
  var tabs=el('subTabs');
  if(!show){if(box)box.remove();if(tabs)tabs.remove();subMode=false;toggleJoin(true);return}
  // Вкладки над карточкой: «Встать в очередь» | «Подменить мастера»
  if(!tabs){tabs=document.createElement('div');tabs.id='subTabs';tabs.className='sub-tabs';card.insertBefore(tabs,card.firstChild)}
  tabs.innerHTML='<button type="button" class="'+(subMode?'':'on')+'" data-mode="join">Встать в очередь</button><button type="button" class="'+(subMode?'on':'')+'" data-mode="sub">Подменить мастера</button>';
  Array.prototype.forEach.call(tabs.querySelectorAll('[data-mode]'),function(b){b.onclick=function(){subMode=b.dataset.mode==='sub';subBlock();pickRows()}});
  toggleJoin(!subMode);
  if(!subMode){if(box)box.remove();return}
  if(!box){box=document.createElement('div');box.id='subBlock';box.className='sub-block';card.appendChild(box)}
  if(!list.some(function(m){return m.user_id===subTarget}))subTarget='';
  var t=list.find(function(m){return m.user_id===subTarget});
  var busy={};members().forEach(function(m){if(m.box!=null&&m.user_id!==subTarget)busy[m.box]=1});
  var boxes='';for(var i=1;i<=cap();i++)boxes+='<button type="button" class="sub-box'+(String(i)===subBox?' on':'')+'" data-sbox="'+i+'"'+(busy[i]?' disabled':'')+'>'+i+'</button>';
  box.innerHTML='<div class="sub-lbl" style="margin-top:0">Кого вы подменяете</div>'+
    '<div class="sub-list">'+list.map(function(m){return '<button type="button" class="sub-item'+(m.user_id===subTarget?' on':'')+'" data-sub="'+esc(m.user_id)+'"><span class="sub-no">'+m.position+'</span><span class="sub-nm">'+esc(short(m.name))+'<small>бокс '+esc(m.box)+'</small></span></button>'}).join('')+'</div>'+
    '<div class="sub-lbl">Номер бокса</div><div class="sub-boxes">'+boxes+'</div>'+
    '<button type="button" class="primary sub-go" id="subGo">'+(t?'Занять место '+esc(short(t.name)):'Подменить мастера')+'</button>'+
    '<div class="small sub-hint">Вы займёте место мастера в очереди и его смену в графике на сегодня.</div>';
  Array.prototype.forEach.call(box.querySelectorAll('[data-sub]'),function(b){b.onclick=function(){subTarget=b.dataset.sub;subBox='';subBlock();pickRows()}});
  Array.prototype.forEach.call(box.querySelectorAll('[data-sbox]'),function(b){b.onclick=function(){subBox=b.dataset.sbox;subBlock()}});
  var go=el('subGo');if(go)go.onclick=doSub;
}
// Обычные поля «Встать в очередь» прячем, пока открыта вкладка подмены.
function toggleJoin(on){['positionHelp','positionChooser','joinBtn'].forEach(function(id){var x=el(id);if(x)x.style.display=on?'':'none'})}
async function doSub(){
  var go=el('subGo');if(!subTarget)return toast('Выберите мастера, которого подменяете');if(!subBox)return toast('Выберите номер бокса');
  go.disabled=true;go.textContent='Занимаем место…';
  try{
    var r=await db.rpc('queue_substitute',{p_target:subTarget,p_box:Number(subBox)});
    if(r.error)throw r.error;
    toast('Вы заняли место в очереди, бокс №'+subBox);subTarget='';subBox='';subMode=false;
    await loadAll();
  }catch(e){toast('Не получилось: '+(e.message||e));go.disabled=false;subBlock()}
}
// «Сменить бокс или место» для мастера, который уже в очереди.
function editBtn(){
  var pc=el('myPanelCard');if(!pc)return;
  var b=el('changePlaceBtn');
  var mine=members().find(function(m){return m.user_id===meId()});
  var show=isMaster()&&mine&&mine.position!=null&&!pc.classList.contains('hidden');
  if(!show){if(b)b.remove();return}
  if(!b){b=document.createElement('button');b.type='button';b.id='changePlaceBtn';b.className='secondary change-place';b.textContent='Сменить бокс или место';
    b.onclick=function(){try{positionEditorOpen=true;render();var c=el('positionCard');if(c)c.scrollIntoView({behavior:'smooth',block:'center'})}catch(e){}};
    pc.insertBefore(b,pc.firstChild)}
  var cancel=el('cancelPlaceBtn'),card=el('positionCard');
  var editing=false;try{editing=positionEditorOpen&&mine&&mine.position!=null}catch(e){}
  if(editing&&card){
    if(!cancel){cancel=document.createElement('button');cancel.type='button';cancel.id='cancelPlaceBtn';cancel.className='secondary';cancel.style.cssText='margin-top:8px;width:100%';cancel.textContent='Отмена';
      cancel.onclick=function(){try{positionEditorOpen=false;render()}catch(e){}};card.appendChild(cancel)}
  }else if(cancel)cancel.remove();
}
// Мастер не в очереди (Металлургов): очередь видна сразу, нажатие на мастера — подменить его.
function pickRows(){
  var mine=members().find(function(m){return m.user_id===meId()});
  var on=isMaster()&&branch()===1&&!mine;
  var card=el('queueTableCard');if(!card)return;
  card.classList.toggle('sub-pick',!!on);
  var hint=el('subPickHint');
  if(on&&!hint){hint=document.createElement('div');hint.id='subPickHint';hint.className='sub-pick-hint';hint.textContent='Нажмите на мастера, чтобы подменить его';card.insertBefore(hint,card.firstChild)}
  if(!on&&hint)hint.remove();
  Array.prototype.forEach.call(card.querySelectorAll('tr[data-uid]'),function(tr){
    var uid=tr.getAttribute('data-uid');
    tr.classList.toggle('sub-picked',!!on&&subMode&&uid===subTarget);
    tr.onclick=on&&uid&&uid!==meId()?function(ev){if(ev.target.closest('button'))return;subMode=true;subTarget=uid;subBox='';subBlock();pickRows();var c=el('positionCard');if(c)c.scrollIntoView({behavior:'smooth',block:'start'})}:null;
  });
}
function after(){try{subBlock();editBtn();pickRows()}catch(e){console.error('queue-sub',e)}}
if(typeof window.render==='function'){
  var orig=window.render;
  window.render=function(){var r=orig.apply(this,arguments);after();return r};
}
})();
