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
  var card=el('positionCard');if(!card)return;
  var box=el('subBlock');
  var me=meId(),list=members().filter(function(m){return m.user_id!==me&&m.position!=null}).sort(function(a,b){return a.position-b.position});
  var mine=members().find(function(m){return m.user_id===me});
  var show=isMaster()&&branch()===1&&!mine&&list.length>0;
  if(!show){if(box)box.remove();return}
  if(!box){box=document.createElement('div');box.id='subBlock';box.className='sub-block';card.appendChild(box)}
  if(!list.some(function(m){return m.user_id===subTarget}))subTarget='';
  var t=list.find(function(m){return m.user_id===subTarget});
  if(t&&!subBox)subBox=String(t.box||'');
  var busy={};members().forEach(function(m){if(m.box!=null&&m.user_id!==subTarget)busy[m.box]=1});
  var boxes='';for(var i=1;i<=cap();i++)boxes+='<button type="button" class="sub-box'+(String(i)===subBox?' on':'')+'" data-sbox="'+i+'"'+(busy[i]?' disabled':'')+'>'+i+'</button>';
  box.innerHTML='<div class="sub-or">или</div><h3 class="sub-title">Я подменяю мастера</h3>'+
    '<div class="sub-list">'+list.map(function(m){return '<button type="button" class="sub-item'+(m.user_id===subTarget?' on':'')+'" data-sub="'+esc(m.user_id)+'"><span class="sub-no">'+m.position+'</span><span class="sub-nm">'+esc(short(m.name))+'<small>бокс '+esc(m.box)+'</small></span></button>'}).join('')+'</div>'+
    (t?'<div class="sub-lbl">Бокс</div><div class="sub-boxes">'+boxes+'</div><button type="button" class="primary sub-go" id="subGo">Занять место '+esc(short(t.name))+'</button>':'<div class="small sub-hint">Выберите, кого вы подменяете — займёте его место в очереди.</div>');
  Array.prototype.forEach.call(box.querySelectorAll('[data-sub]'),function(b){b.onclick=function(){subTarget=b.dataset.sub;subBox='';subBlock()}});
  Array.prototype.forEach.call(box.querySelectorAll('[data-sbox]'),function(b){b.onclick=function(){subBox=b.dataset.sbox;subBlock()}});
  var go=el('subGo');if(go)go.onclick=doSub;
}
async function doSub(){
  var go=el('subGo');if(!subTarget||!subBox)return toast('Выберите мастера и бокс');
  go.disabled=true;go.textContent='Занимаем место…';
  try{
    var r=await db.rpc('queue_substitute',{p_target:subTarget,p_box:Number(subBox)});
    if(r.error)throw r.error;
    toast('Вы заняли место в очереди, бокс №'+subBox);subTarget='';subBox='';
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
function after(){try{subBlock();editBtn()}catch(e){console.error('queue-sub',e)}}
if(typeof window.render==='function'){
  var orig=window.render;
  window.render=function(){var r=orig.apply(this,arguments);after();return r};
}
})();
