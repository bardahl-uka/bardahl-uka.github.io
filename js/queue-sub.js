/* BARDAHL — очередь: «Я подменяю» и «Сменить бокс или место» (пока только Металлургов).
   Очередь собирается сама по графику в 07:40 (база: bardahl_branches_private.auto_queue, cron).
   Подмена — public.queue_substitute: место и круг коллеги переходят к подменившему,
   в графике за сегодня его смена переходит подменившему, у коллеги — «В». */
(function(){
'use strict';
function el(id){return document.getElementById(id)}
function esc(v){return String(v==null?'':v).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function short(n){var p=String(n||'').trim().split(/\s+/);return p[0]+(p[1]?' '+p[1][0]+'.':'')}
var subTarget='',subBox='';
function members(){try{return (snapshot&&snapshot.members)||[]}catch(e){return []}}
function meId(){try{return profile&&profile.user_id}catch(e){return null}}
function branch(){try{return queueBranch}catch(e){return 0}}
function isMaster(){try{return role==='master'}catch(e){return false}}
function cap(){try{return queueCapacity()}catch(e){return 8}}

function subBlock(){
  // Панель подмены — над очередью, открывается нажатием на мастера в очереди.
  var card=el('queueTableCard');var box=el('subBlock');
  var me=meId(),mine=members().find(function(m){return m.user_id===me});
  var t=members().find(function(m){return m.user_id===subTarget&&m.user_id!==me&&m.position!=null});
  var show=isMaster()&&branch()===1&&!mine&&!!t&&!!card;
  if(!show){if(box)box.remove();if(!t)subTarget='';return}
  if(!box){box=document.createElement('div');box.id='subBlock';box.className='sub-block';var hint=el('subPickHint');card.insertBefore(box,hint?hint.nextSibling:card.firstChild)}
  var busy={};members().forEach(function(m){if(m.box!=null&&m.user_id!==subTarget)busy[m.box]=1});
  var boxes='';for(var i=1;i<=cap();i++)boxes+='<button type="button" class="sub-box'+(String(i)===subBox?' on':'')+'" data-sbox="'+i+'"'+(busy[i]?' disabled':'')+'>'+i+'</button>';
  box.innerHTML='<div class="sub-head">Подменяю: <b>'+esc(short(t.name))+'</b><span>место № '+esc(t.position)+'</span></div>'+
    '<div class="sub-lbl">Выберите номер бокса</div><div class="sub-boxes">'+boxes+'</div>'+
    '<div class="sub-row"><button type="button" class="secondary" id="subCancel">Отмена</button><button type="button" class="primary" id="subGo">Занять место</button></div>';
  Array.prototype.forEach.call(box.querySelectorAll('[data-sbox]'),function(b){b.onclick=function(){subBox=b.dataset.sbox;subBlock()}});
  el('subGo').onclick=doSub;
  el('subCancel').onclick=function(){subTarget='';subBox='';subBlock();pickRows()};
}
async function doSub(){
  var go=el('subGo');if(!subTarget)return toast('Нажмите на мастера в очереди');if(!subBox)return toast('Выберите номер бокса');
  go.disabled=true;go.textContent='Занимаем место…';
  try{
    var r=await db.rpc('queue_substitute',{p_target:subTarget,p_box:Number(subBox)});
    if(r.error)throw r.error;
    toast('Вы заняли место в очереди, бокс №'+subBox);subTarget='';subBox='';try{positionEditorOpen=false}catch(e){}
    await loadAll();
  }catch(e){toast('Не получилось: '+(e.message||e));go.disabled=false;subBlock()}
}
// «Сменить бокс или место» для мастера, который уже в очереди.
function editBtn(){
  var pc=el('myPanelCard');if(!pc)return;
  var b=el('changePlaceBtn');
  var mine=members().find(function(m){return m.user_id===meId()});
  // Только у подменившего: у мастеров по графику бокс и место закреплены (то же ограничение в базе).
  var show=isMaster()&&mine&&mine.position!=null&&!!mine.sub_for&&!pc.classList.contains('hidden');
  if(!show){if(b)b.remove();return}
  if(!b){b=document.createElement('button');b.type='button';b.id='changePlaceBtn';b.className='secondary change-place';b.textContent='Сменить бокс или место';
    b.onclick=function(){try{positionEditorOpen=true;render();var c=el('positionCard');if(c)c.scrollIntoView({behavior:'smooth',block:'center'})}catch(e){}};
  }
  if(pc.lastElementChild!==b)pc.appendChild(b); // под услугами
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

  Array.prototype.forEach.call(card.querySelectorAll('tr[data-uid]'),function(tr){
    var uid=tr.getAttribute('data-uid');
    tr.classList.toggle('sub-picked',!!on&&uid===subTarget);
    tr.onclick=on&&uid&&uid!==meId()?function(ev){if(ev.target.closest('button'))return;subTarget=uid;subBox='';subBlock();pickRows();var c=el('subBlock');if(c)c.scrollIntoView({behavior:'smooth',block:'center'})}:null;
  });
}
// Металлургов: в очередь попадают по графику (07:40) или подменив коллегу — карточку «Встать в очередь»
// у мастера вне очереди не показываем. Если очередь пуста (график не сохранён) — оставляем как запасной вариант.
// Для мастера в очереди эта же карточка — «Сменить бокс или место».
function joinCard(){
  var card=el('positionCard');if(!card)return;
  var me=meId(),mine=members().find(function(m){return m.user_id===me}),others=members().filter(function(m){return m.user_id!==me&&m.position!=null});
  var h=card.querySelector('h2'),help=el('positionHelp');
  if(isMaster()&&branch()===1&&!mine&&others.length){card.classList.add('hidden');card.style.setProperty('display','none','important');try{positionEditorOpen=false}catch(e){}return}
  card.style.removeProperty('display');
  if(mine&&mine.position!=null){if(h)h.textContent='Сменить бокс или место';if(help)help.textContent='Выберите свободный бокс и позицию. Если позиция занята — поменяетесь местами.'}
  else if(h)h.textContent='Встать в очередь';
}
function after(){try{joinCard();subBlock();editBtn();pickRows()}catch(e){console.error('queue-sub',e)}}
if(typeof window.render==='function'){
  var orig=window.render;
  window.render=function(){var r=orig.apply(this,arguments);after();return r};
}
})();
