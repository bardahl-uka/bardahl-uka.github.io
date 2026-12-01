/* BARDAHL — вкладка «График»: график смен мастеров (8 / 9 / 10 часов).

   Как это работает
   - Черновик графика считается здесь, в браузере, по правилам ниже.
   - Руководитель может поправить смены (нажатием на ячейку) и сохранить месяц.
     Сохранённый месяц лежит в таблице public.master_schedule (см. backend/schedule.sql)
     и показывается всем одинаково. Остальные роли график только смотрят.
   - Пока месяц не сохранён, все видят предварительный расчёт.
   - Сохранённые месяцы учитываются при расчёте следующих: часы и смены считаются по факту,
     поэтому правки руководителя выравниваются в будущих месяцах.

   Правила расчёта
   - Цикл у каждого мастера: 3 рабочих дня, 2 выходных. Фаза на 31.10.2026 задана в PHASES.
   - Будни: при 5 работающих смены 8, 8, 9, 10, 10; при 6 — 8, 8, 9, 9, 10, 10.
     В каждой группе одинаковых смен один мастер получает приоритет («к», подчёркнуто).
   - Суббота: двое по 8 часов, остальные по 9. Воскресенье: все по 9.
   - Две смены по 10 часов подряд у одного мастера не ставятся.
   - Справедливость: смены 8/9/10 и число рабочих дней выравниваются нарастающим итогом
     с COUNT_START (1 декабря 2026). Ноябрь и раньше не учитываются.
   - Чтобы поменять фамилии или порядок мастеров — правьте NAMES и PHASES (одинаковой длины). */
(function(){
'use strict';
var NAMES=['Ударцев А.','Афанасьев К.','Омелянчук И.','Мануйлов А.','Драгункин С.','Шатаев Я.','Овчинников Д.','Новолодский И.','Басаров С.'];
var PHASES=[0,4,3,2,1,0,4,3,2];
var ANCHOR=new Date(2026,9,31);
var COUNT_START=new Date(2026,11,1);
var MIN_INDEX=2026*12+11, MAX_INDEX=2027*12+11; // декабрь 2026 … декабрь 2027
var MONTHS=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
var WEEKDAYS=['вс','пн','вт','ср','чт','пт','сб'];
var OPTIONS=['8','8к','9','9к','10','10к','В'];
var TABLE='master_schedule';

var cache={};        // рассчитанные месяцы: индекс -> строки
var saved={};        // сохранённые руководителем месяцы: 'ГГГГ-ММ' -> {month,names,days,updated_at}
var storageError=null;
var current=null;    // индекс месяца: год*12+месяц
var work=null;       // правки руководителя, ещё не сохранённые (копия строк месяца)
var busy=false;

function $(id){return document.getElementById(id)}
function esc(v){return String(v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function pad(n){return n<10?'0'+n:''+n}
function monthKey(index){return Math.floor(index/12)+'-'+pad(index%12+1)}
function isLeaderNow(){try{return typeof isLeader!=='undefined'&&!!isLeader}catch(e){return false}}
function say(msg){if(typeof toast==='function')toast(msg);else alert(msg)}

/* ---------- расчёт ---------- */

function parseCell(v){
  var m=/^(8|9|10)(к?)$/.exec(String(v||''));
  return m?{s:m[1],p:!!m[2]}:{s:'',p:false};
}

function build(year,month){
  var n=NAMES.length, days=new Date(year,month+1,0).getDate();
  var monthStart=new Date(year,month,1), monthEnd=new Date(year,month,days);
  var startDate=new Date(Math.min(COUNT_START.getTime(),monthStart.getTime()));
  var shiftCounts=NAMES.map(function(){return {'8':0,'9':0,'10':0}});
  var totalCounts=NAMES.map(function(){return 0});
  var priorityCounts=NAMES.map(function(){return {'8':0,'9':0,'10':0,total:0}});
  var prevShift=NAMES.map(function(){return ''});
  var rows=[];

  function phaseAt(i,date){
    var delta=Math.round((date-ANCHOR)/86400000);
    return ((PHASES[i]+delta)%5+5)%5;
  }
  // Перебор всех раздач смен среди работающих; побеждает раздача с наименьшим «перекосом».
  function assignFair(active,plan){
    var best=null, bestScore=Infinity;
    function visit(pos,remaining,assigned){
      if(pos===active.length){
        var score=0;
        active.forEach(function(p){
          var t=assigned[p.i]; if(!t) return;
          var next=shiftCounts[p.i][t]+1;
          score+=4*next*next;
          score+=0.25*(totalCounts[p.i]+1)*(totalCounts[p.i]+1);
          if(t==='10'&&prevShift[p.i]==='10') score+=100000; // две десятки подряд почти запрещены
        });
        if(score<bestScore){bestScore=score;best=Object.assign({},assigned)}
        return;
      }
      var p=active[pos];
      for(var j=0;j<remaining.length;j++){
        assigned[p.i]=remaining[j];
        visit(pos+1,remaining.filter(function(_,k){return k!==j}),assigned);
      }
    }
    visit(0,plan.slice(),{});
    return best||{};
  }

  for(var date=new Date(startDate); date<=monthEnd; date.setDate(date.getDate()+1)){
    var wd=date.getDay(), weekend=wd===0||wd===6;
    var inMonth=date.getFullYear()===year&&date.getMonth()===month;
    var shifts=NAMES.map(function(){return ''});
    var priorities=NAMES.map(function(){return false});

    var sv=!inMonth?saved[date.getFullYear()+'-'+pad(date.getMonth()+1)]:null;
    var fixed=sv&&sv.days?sv.days[String(date.getDate())]:null;
    if(fixed&&fixed.length===n){
      // Прошедший месяц уже сохранён руководителем: берём смены как есть, они идут в общий счёт.
      fixed.forEach(function(v,i){
        var c=parseCell(v);
        if(!c.s) return;
        shifts[i]=c.s; priorities[i]=c.p;
        shiftCounts[i][c.s]++; totalCounts[i]++;
        if(c.p){priorityCounts[i][c.s]++; priorityCounts[i].total++}
      });
    } else {
      var active=[];
      for(var i=0;i<n;i++) if(phaseAt(i,date)<3) active.push({i:i});
      var assigned;
      if(wd===6){
        var plan6=active.length>=2?['8','8'].concat(new Array(active.length-2).fill('9')):active.map(function(){return '9'});
        assigned=assignFair(active,plan6);
        active.forEach(function(p){var t=assigned[p.i]||'9';shifts[p.i]=t;shiftCounts[p.i][t]++;totalCounts[p.i]++});
      } else if(wd===0){
        active.forEach(function(p){shifts[p.i]='9';shiftCounts[p.i]['9']++;totalCounts[p.i]++});
      } else {
        var plan;
        if(active.length===5) plan=['8','8','9','10','10'];
        else if(active.length===6) plan=['8','8','9','9','10','10'];
        else {
          plan=[];
          for(var k=0;k<active.length;k++) plan.push(k<Math.round(active.length/3)?'8':k<Math.round(2*active.length/3)?'9':'10');
        }
        assigned=assignFair(active,plan);
        active.forEach(function(p){var t=assigned[p.i]||'9';shifts[p.i]=t;shiftCounts[p.i][t]++;totalCounts[p.i]++});
        ['8','9','10'].forEach(function(t){
          var group=active.filter(function(p){return shifts[p.i]===t});
          if(group.length>1){
            group.sort(function(a,b){
              return priorityCounts[a.i][t]-priorityCounts[b.i][t]||priorityCounts[a.i].total-priorityCounts[b.i].total||a.i-b.i;
            });
            var chosen=group[0];
            priorities[chosen.i]=true;
            priorityCounts[chosen.i][t]++;
            priorityCounts[chosen.i].total++;
          }
        });
      }
    }
    for(var s=0;s<n;s++) prevShift[s]=shifts[s];
    if(inMonth) rows.push({day:date.getDate(),weekday:wd,weekend:weekend,shifts:shifts,priorities:priorities});
  }
  return rows;
}

// Строки месяца: расчёт, поверх него — сохранённые руководителем смены.
function getRows(index){
  if(!cache[index]) cache[index]=build(Math.floor(index/12),index%12);
  var generated=cache[index], sv=saved[monthKey(index)];
  return generated.map(function(r){
    var arr=sv&&sv.days?sv.days[String(r.day)]:null;
    if(!arr||arr.length!==NAMES.length) return r;
    var shifts=[],priorities=[];
    arr.forEach(function(v){var c=parseCell(v);shifts.push(c.s);priorities.push(c.p)});
    return {day:r.day,weekday:r.weekday,weekend:r.weekend,shifts:shifts,priorities:priorities};
  });
}

/* ---------- хранение (Supabase) ---------- */

function client(){
  try{return typeof db!=='undefined'&&db?db:null}catch(e){return null}
}
async function loadSaved(){
  cache={};
  var c=client();
  if(!c){saved={};storageError=new Error('нет подключения к базе');return}
  try{
    var r=await c.from(TABLE).select('month,names,days,updated_at').gte('month',monthKey(MIN_INDEX));
    if(r.error) throw r.error;
    saved={};
    (r.data||[]).forEach(function(x){saved[x.month]=x});
    storageError=null;
  }catch(e){saved={};storageError=e}
}
function daysObject(rows){
  var out={};
  rows.forEach(function(r){
    out[String(r.day)]=NAMES.map(function(_,i){return r.shifts[i]?r.shifts[i]+(r.priorities[i]?'к':''):'В'});
  });
  return out;
}
async function saveMonth(){
  var c=client(); if(!c||busy) return;
  busy=true; render();
  var rows=work||getRows(current), key=monthKey(current);
  try{
    var row={month:key,names:NAMES,days:daysObject(rows),updated_at:new Date().toISOString()};
    try{ if(typeof profile!=='undefined'&&profile&&profile.user_id) row.updated_by=profile.user_id }catch(e){}
    var r=await c.from(TABLE).upsert(row,{onConflict:'month'}).select('month,names,days,updated_at').single();
    if(r.error) throw r.error;
    saved[key]=r.data||row; cache={}; work=null;
    say('График сохранён');
  }catch(e){say('Не удалось сохранить график: '+(e&&e.message?e.message:e))}
  busy=false; render();
}
async function resetMonth(){
  var c=client(), key=monthKey(current); if(!c||busy) return;
  if(!confirm('Удалить сохранённый график за этот месяц и вернуть расчёт?')) return;
  busy=true; render();
  try{
    var r=await c.from(TABLE).delete().eq('month',key);
    if(r.error) throw r.error;
    delete saved[key]; cache={}; work=null;
    say('Возвращён расчёт');
  }catch(e){say('Не удалось сбросить график: '+(e&&e.message?e.message:e))}
  busy=false; render();
}

/* ---------- отображение ---------- */

function todayParts(){
  try{
    var p=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Almaty'}).split('-').map(Number);
    return {y:p[0],m:p[1]-1,d:p[2]};
  }catch(e){var t=new Date();return {y:t.getFullYear(),m:t.getMonth(),d:t.getDate()}}
}
function myRowIndex(){
  try{
    if(typeof me!=='string'||!me) return -1;
    var name=me.toLowerCase();
    for(var i=0;i<NAMES.length;i++){
      if(name.indexOf(NAMES[i].split(' ')[0].toLowerCase())>=0) return i;
    }
  }catch(e){}
  return -1;
}
function stamp(iso){
  try{
    return new Date(iso).toLocaleString('ru-RU',{timeZone:'Asia/Almaty',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).replace(',','');
  }catch(e){return ''}
}

function statusHtml(leader,sv){
  if(work) return '<span class="sched-badge warn">Есть несохранённые изменения</span>';
  if(sv) return '<span class="sched-badge ok">Сохранён руководителем'+(sv.updated_at?' · '+esc(stamp(sv.updated_at)):'')+'</span>';
  var s='<span class="sched-badge">Предварительный расчёт</span>';
  if(leader&&storageError) s+='<div class="small sched-note">Сохранение пока не подключено: выполните backend/schedule.sql в Supabase. ('+esc(storageError.message||storageError)+')</div>';
  return s;
}

function render(){
  var page=$('schedulePage'); if(!page) return;
  var wrap=page.querySelector('.table-wrap'), keepScroll=wrap?wrap.scrollLeft:0;
  var leader=isLeaderNow();
  var year=Math.floor(current/12), month=current%12, key=monthKey(current), sv=saved[key];
  var rows=work||getRows(current);
  var today=todayParts(), todayDay=(today.y===year&&today.m===month)?today.d:0, mine=myRowIndex();

  var head='<tr><th class="name">Мастер</th>'+rows.map(function(r){
    return '<th class="'+(r.weekend?'we ':'')+(r.day===todayDay?'today':'')+'"><span>'+WEEKDAYS[r.weekday]+'</span><b>'+r.day+'</b></th>';
  }).join('')+'</tr>';

  var body=NAMES.map(function(name,i){
    return '<tr'+(i===mine?' class="mine"':'')+'><th class="name">'+esc(name)+'</th>'+rows.map(function(r){
      var s=r.shifts[i], t=(r.day===todayDay?' today':'');
      var attr=leader?' data-day="'+r.day+'" data-master="'+i+'"':'';
      if(!s) return '<td class="off'+t+'"'+attr+'>В</td>';
      return '<td class="w'+(r.weekend?' we':'')+(r.priorities[i]?' pr':'')+t+'"'+attr+'>'+s+(r.priorities[i]?'к':'')+'</td>';
    }).join('')+'</tr>';
  }).join('');

  var actions='';
  if(leader){
    actions='<div class="sched-actions">'+
      '<button type="button" class="primary" id="schedSave"'+(busy||!client()?' disabled':'')+'>'+(sv?'Сохранить изменения':'Сохранить график')+'</button>'+
      (sv?'<button type="button" class="secondary" id="schedReset"'+(busy?' disabled':'')+'>Вернуть расчёт</button>':'')+
    '</div>';
  }

  page.innerHTML=
    '<div class="card" id="scheduleCard">'+
      '<div class="sched-head"><button type="button" class="secondary" id="schedPrev" aria-label="Предыдущий месяц"'+(current<=MIN_INDEX?' disabled':'')+'>‹</button>'+
      '<h2 id="schedTitle">'+MONTHS[month]+' '+year+'</h2>'+
      '<button type="button" class="secondary" id="schedNext" aria-label="Следующий месяц"'+(current>=MAX_INDEX?' disabled':'')+'>›</button></div>'+
      '<div class="sched-status">'+statusHtml(leader,sv)+'</div>'+
      '<div class="table-wrap"><table class="sched-table'+(leader?' sched-edit':'')+'"><thead>'+head+'</thead><tbody>'+body+'</tbody></table></div>'+
      actions+
      '<p class="small sched-legend">Число — часы смены, «В» — выходной. Подчёркнутое «к» — приоритет в смене. Жёлтые столбцы — суббота и воскресенье.'+
      (leader?' <b>Чтобы изменить смену, нажмите на ячейку</b> (8 → 8к → 9 → 9к → 10 → 10к → В), затем «Сохранить».':'')+'</p>'+
    '</div>';

  var nw=page.querySelector('.table-wrap'); if(nw) nw.scrollLeft=keepScroll;
  $('schedPrev').addEventListener('click',function(){go(-1)});
  $('schedNext').addEventListener('click',function(){go(1)});
  if(leader){
    var sb=$('schedSave'); if(sb) sb.addEventListener('click',saveMonth);
    var rb=$('schedReset'); if(rb) rb.addEventListener('click',resetMonth);
    page.querySelectorAll('td[data-day]').forEach(function(td){td.addEventListener('click',function(){editCell(td)})});
  }
}

function editCell(td){
  if(busy) return;
  var day=Number(td.dataset.day), i=Number(td.dataset.master);
  if(!work) work=getRows(current).map(function(r){
    return {day:r.day,weekday:r.weekday,weekend:r.weekend,shifts:r.shifts.slice(),priorities:r.priorities.slice()};
  });
  var row=work.filter(function(r){return r.day===day})[0]; if(!row) return;
  var cur=row.shifts[i]?row.shifts[i]+(row.priorities[i]?'к':''):'В';
  var next=OPTIONS[(OPTIONS.indexOf(cur)+1)%OPTIONS.length];
  if(next==='В'){row.shifts[i]='';row.priorities[i]=false}
  else{row.shifts[i]=next.replace('к','');row.priorities[i]=next.slice(-1)==='к'}
  render();
}

function go(step){
  var next=current+step;
  if(next<MIN_INDEX||next>MAX_INDEX) return;
  if(work&&!confirm('Есть несохранённые изменения. Перейти на другой месяц без сохранения?')) return;
  work=null; current=next;
  render();
}

/* ---------- вкладка ---------- */

var OTHER_PAGES=['queuePage','ordersPage','employeesPage'];
var OTHER_TABS=['tabQueue','tabOrders','tabEmployees'];

function setTab(el,active){
  if(!el) return;
  el.classList.toggle('primary',active);
  el.classList.toggle('secondary',!active);
}
function hideSchedule(){
  var page=$('schedulePage'); if(page) page.classList.add('hidden');
  setTab($('tabSchedule'),false);
  work=null;
}
async function showSchedule(){
  OTHER_PAGES.forEach(function(id){var el=$(id); if(el) el.classList.add('hidden')});
  var bc=$('branchControls'); if(bc) bc.classList.add('hidden');
  OTHER_TABS.forEach(function(id){setTab($(id),false)});
  setTab($('tabSchedule'),true);
  var t=todayParts(), idx=t.y*12+t.m;
  if(current===null) current=Math.min(MAX_INDEX,Math.max(MIN_INDEX,idx));
  work=null;
  var page=$('schedulePage');
  page.classList.remove('hidden');
  page.innerHTML='<div class="card"><p class="small" style="margin:0;text-align:center">Загрузка графика…</p></div>';
  await loadSaved();
  if(page.classList.contains('hidden')) return; // успели уйти с вкладки
  render();
}

function init(){
  var tab=$('tabSchedule'), page=$('schedulePage');
  if(!tab||!page) return;
  tab.addEventListener('click',showSchedule);
  // Любое переключение на другие вкладки прячет график.
  if(typeof window.switchPage==='function'){
    var original=window.switchPage;
    window.switchPage=function(){hideSchedule();return original.apply(this,arguments)};
  }
}
init();
})();
