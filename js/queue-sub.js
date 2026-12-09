/* BARDAHL — очередь Металлургов и КШТ: нажатие на мастера в очереди —
   «Подменить» (если вас нет в очереди) или «Поменяться местами» (если вы в очереди, без подтверждения: public.queue_swap).
   Сменить бокс или место — как обычно: «Выйти из очереди» и встать заново (только кто сегодня по графику).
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
  var show=isMaster()&&(branch()===1||branch()===2)&&!!t&&!!card;
  if(!show){if(box)box.remove();if(!t)subTarget='';return}
  if(!box){box=document.createElement('div');box.id='subBlock';box.className='sub-block';card.insertBefore(box,card.firstChild)}
  // Мастер уже в очереди — обмен местами (без подтверждения). Боксы остаются свои.
  if(mine&&mine.position!=null){
    box.innerHTML='<div class="sub-head">Поменяться местами с <b>'+esc(short(t.name))+'</b></div>'+
      '<div class="sub-lbl">Вы станете № '+esc(t.position)+', '+esc(short(t.name))+' — № '+esc(mine.position)+'. Боксы остаются свои, смены в графике на сегодня поменяются.</div>'+
      '<div class="sub-row"><button type="button" class="secondary" id="subCancel">Отмена</button><button type="button" class="primary" id="subGo">Поменяться</button></div>';
    el('subGo').onclick=doSwap;
    el('subCancel').onclick=function(){subTarget='';subBlock();pickRows()};
    return;
  }
  var busy={};members().forEach(function(m){if(m.box!=null&&m.user_id!==subTarget)busy[m.box]=1});
  var boxes='';for(var i=1;i<=cap();i++)boxes+='<button type="button" class="sub-box'+(String(i)===subBox?' on':'')+'" data-sbox="'+i+'"'+(busy[i]?' disabled':'')+'>'+i+'</button>';
  box.innerHTML='<div class="sub-head">Подменяю: <b>'+esc(short(t.name))+'</b><span>место № '+esc(t.position)+'</span></div>'+
    '<div class="sub-lbl">Выберите номер бокса</div><div class="sub-boxes">'+boxes+'</div>'+
    '<div class="sub-row"><button type="button" class="secondary" id="subCancel">Отмена</button><button type="button" class="primary" id="subGo">Занять место</button></div>';
  Array.prototype.forEach.call(box.querySelectorAll('[data-sbox]'),function(b){b.onclick=function(){subBox=b.dataset.sbox;subBlock()}});
  el('subGo').onclick=doSub;
  el('subCancel').onclick=function(){subTarget='';subBox='';subBlock();pickRows()};
}
async function doSwap(){
  var go=el('subGo');if(!subTarget)return;
  go.disabled=true;go.textContent='Меняемся…';
  try{
    var r=await db.rpc('queue_swap',{p_target:subTarget});
    if(r.error)throw r.error;
    toast('Вы поменялись местами: теперь вы № '+(r.data&&r.data.position));subTarget='';
    await loadAll();
  }catch(e){toast('Не получилось: '+(e.message||e));go.disabled=false;subBlock()}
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
// Мастер не в очереди (Металлургов): очередь видна сразу, нажатие на мастера — подменить его.
function pickRows(){
  var mine=members().find(function(m){return m.user_id===meId()});
  var on=isMaster()&&(branch()===1||branch()===2); // не в очереди — подменить; в очереди — поменяться местами
  var card=el('queueTableCard');if(!card)return;
  card.classList.toggle('sub-pick',!!on);

  Array.prototype.forEach.call(card.querySelectorAll('tr[data-uid]'),function(tr){
    var uid=tr.getAttribute('data-uid');
    tr.classList.toggle('sub-picked',!!on&&uid===subTarget);
    tr.onclick=on&&uid&&uid!==meId()?function(ev){if(ev.target.closest('button'))return;subTarget=uid;subBox='';subBlock();pickRows();var c=el('subBlock');if(c)c.scrollIntoView({behavior:'smooth',block:'center'})}:null;
  });
}
// Металлургов: в очередь попадают по графику (07:40) или подменив коллегу.
// «Встать в очередь» видит только мастер, у которого сегодня смена по графику (например, вышел из очереди,
// чтобы сменить бокс или место). Если очередь пуста (график не сохранён) — карточка видна всем, как раньше.
var sched={key:'',shift:undefined,at:0,busy:false};
function todayKey(){var d=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Almaty'}));return {month:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'),day:String(d.getDate())}}
function todayShift(){
  var t=todayKey(),key=branch()+'|'+t.month+'|'+t.day+'|'+meId();
  if(sched.key===key&&Date.now()-sched.at<60000)return sched.shift;
  var client=null;try{client=db}catch(e){}
  if(!client)return undefined;
  if(!sched.busy){sched.busy=true;try{
    client.from('master_schedule').select('user_ids,days').eq('branch_id',branch()).eq('month',t.month).maybeSingle().then(function(r){
      var sh=null;var row=r&&r.data;
      if(row&&row.user_ids){var i=row.user_ids.indexOf(meId());if(i>=0&&row.days&&row.days[t.day])sh=row.days[t.day][i]||null}
      sched={key:key,shift:sh,at:Date.now(),busy:false};after();
    },function(){sched.busy=false});}catch(e){sched.busy=false}}
  return sched.key===key?sched.shift:undefined;
}
function joinCard(){
  var card=el('positionCard');if(!card)return;
  var h=card.querySelector('h2');if(h)h.textContent='Встать в очередь';
  var me=meId(),mine=members().find(function(m){return m.user_id===me}),others=members().filter(function(m){return m.user_id!==me&&m.position!=null});
  if(isMaster()&&(branch()===1||branch()===2)&&!mine&&others.length){
    var sh=todayShift(),working=!!sh&&sh!=='В';
    if(!working){card.classList.add('hidden');card.style.setProperty('display','none','important');try{positionEditorOpen=false}catch(e){}return}
  }
  card.style.removeProperty('display');
}
function after(){try{joinCard();subBlock();pickRows()}catch(e){console.error('queue-sub',e)}}
if(typeof window.render==='function'){
  var orig=window.render;
  window.render=function(){var r=orig.apply(this,arguments);after();return r};
}
})();
