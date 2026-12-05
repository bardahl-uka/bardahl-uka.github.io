/* BARDAHL — вкладка «График»: график смен мастеров (8 / 9 / 10 часов) по филиалам.

   Как это работает
   - Черновик графика считается здесь, в браузере, по правилам ниже.
   - Руководитель может поправить смены (нажатием на ячейку) и сохранить месяц.
     Сохранённый месяц лежит в таблице public.master_schedule (см. backend/schedule.sql)
     отдельно для каждого филиала и показывается всем одинаково. Остальные роли график только смотрят.
   - Мастер видит график своего филиала, менеджер график не видит. Руководитель переключает филиал над таблицей.
   - Пока месяц не сохранён, все видят предварительный расчёт.
   - Сохранённые месяцы учитываются при расчёте следующих: часы и смены считаются по факту,
     поэтому правки руководителя выравниваются в будущих месяцах.

   Филиалы (BRANCHES)
   - options — смены по кругу при нажатии на ячейку (в КШТ «к» бывает только у девяток);
   - names — мастера по порядку; phases — день цикла каждого мастера на дату anchor
     (0..work-1 — рабочие дни, дальше выходные); cycle — длина цикла; work — рабочих дней в цикле.
   - Металлургов: цикл 3 рабочих + 2 выходных (cycle 5, work 3).
   - КШТ: цикл 4 рабочих + 2 выходных (cycle 6, work 4).
   - SEEDS — графики, которые уже были выданы мастерам до появления вкладки. Они ведут себя как
     сохранённые месяцы, пока руководитель не сохранит этот месяц сам.

   Правила расчёта (одинаковые для филиалов)
   - Будни: смены распределяются по числу работающих. 5 человек: 8, 8, 9, 10, 10; 6: 8, 8, 9, 9, 10, 10;
     4: 8, 9, 9, 10. В каждой группе одинаковых смен один мастер получает приоритет («к», подчёркнуто).
   - Суббота: двое по 8 часов, остальные по 9. Воскресенье: все по 9.
   - Две смены по 10 часов подряд у одного мастера не ставятся.
   - Справедливость: смены 8/9/10 и число рабочих дней выравниваются нарастающим итогом
     с COUNT_START (1 декабря 2026). Ноябрь и раньше не учитываются. */
(function(){
'use strict';
var COUNT_START=new Date(2026,11,1);
var BRANCHES={
  1:{label:'Металлургов',anchor:new Date(2026,9,31),cycle:5,work:3,
     names:['Ударцев А.','Афанасьев К.','Омелянчук И.','Мануйлов А.','Драгункин С.','Шатаев Я.','Овчинников Д.','Новолодский И.','Басаров С.'],
     phases:[0,4,3,2,1,0,4,3,2],
     options:['8','8к','9','9к','10','10к','В']},
  2:{label:'КШТ',anchor:new Date(2026,11,1),cycle:6,work:4,
     names:['Данилов','Белоусов','Титов','Тюрин','Агеев','Романов'],
     phases:[3,5,1,2,4,0],
     options:['8','9','9к','10','В']}
};
// Графики, выданные до появления вкладки: 'филиал|ГГГГ-ММ' -> {days}
var SEEDS={
  '1|2026-12':{days:{
    "1":["8к","8","В","10к","9","В","10","В","В"],
    "2":["9","9к","10к","8","В","В","8к","10","В"],
    "3":["В","10","8","8к","В","В","9","9к","10к"],
    "4":["В","В","9","10","10к","В","В","8к","8"],
    "5":["8","В","В","9","8","9","В","В","9"],
    "6":["9","9","В","В","9","9","9","В","В"],
    "7":["10к","8к","9к","В","В","8","10","9","В"],
    "8":["В","10к","8к","9к","В","В","8","10","9"],
    "9":["В","В","9","8к","10к","В","В","8","10"],
    "10":["9","В","В","10к","8","10","В","В","8к"],
    "11":["10","8","В","В","8к","9","10к","В","В"],
    "12":["8","9","8","В","В","9","9","9","В"],
    "13":["В","9","9","9","В","В","9","9","9"],
    "14":["В","В","10","8","9","В","В","8к","10к"],
    "15":["9","В","В","10к","10","8к","В","В","8"],
    "16":["8к","10","В","В","9","10к","8","В","В"],
    "17":["9","8к","10","В","В","8","9к","10к","В"],
    "18":["В","10","8к","9","В","В","10к","8","9к"],
    "19":["В","В","9","8","8","В","В","9","9"],
    "20":["9","В","В","9","9","9","В","В","9"],
    "21":["10к","9","В","В","8к","10","8","В","В"],
    "22":["8к","8","10к","В","В","9к","9","10","В"],
    "23":["В","9к","8","10","В","В","8к","9","10к"],
    "24":["В","В","9","8","10","В","В","10к","8к"],
    "25":["10к","В","В","10","9","8к","В","В","8"],
    "26":["8","8","В","В","9","9","9","В","В"],
    "27":["9","9","9","В","В","9","9","9","В"],
    "28":["В","10к","8к","9к","В","В","10","8","9"],
    "29":["В","В","10к","9","8к","В","В","8","10"],
    "30":["9","В","В","8к","10к","10","В","В","8"],
    "31":["10","10к","В","В","9","8к","8","В","В"]
  }},
  '2|2026-12':{days:{
    "1":["8","В","9к","9","В","10"],
    "2":["В","8","9","10","В","9к"],
    "3":["В","9","10","В","9к","8"],
    "4":["8","9к","В","В","9","10"],
    "5":["9","8","В","9","8","В"],
    "6":["9","В","9","9","9","В"],
    "7":["8","В","9","9к","В","10"],
    "8":["В","8","9к","10","В","9"],
    "9":["В","9","10","В","8","9к"],
    "10":["10","9к","В","В","9","8"],
    "11":["8","10","В","9","9к","В"],
    "12":["9","В","8","9","8","В"],
    "13":["9","В","9","9","В","9"],
    "14":["В","8","9к","10","В","9"],
    "15":["В","9","10","В","8","9к"],
    "16":["10","9к","В","В","9","8"],
    "17":["8","9","В","9к","10","В"],
    "18":["9к","В","10","8","9","В"],
    "19":["9","В","9","8","В","9"],
    "20":["В","9","9","9","В","9"],
    "21":["В","8","9к","В","9","10"],
    "22":["10","9","В","В","8","9к"],
    "23":["8","10","В","9к","9","В"],
    "24":["9к","В","9","10","8","В"],
    "25":["8","В","10","9к","В","9"],
    "26":["В","8","9","8","В","9"],
    "27":["В","9","9","В","9","9"],
    "28":["10","9","В","В","8","9к"],
    "29":["8","9","В","10","9к","В"],
    "30":["9к","В","8","9","10","В"],
    "31":["8","В","9к","9","В","10"]
  }}
};
var MIN_INDEX=2026*12+11, MAX_INDEX=2027*12+11; // декабрь 2026 … декабрь 2027
var MONTHS=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
var WEEKDAYS=['вс','пн','вт','ср','чт','пт','сб'];
var TABLE='master_schedule';

var cache={};        // рассчитанные месяцы: 'филиал|индекс' -> строки
var slotNames={};    // филиал -> {номер строки графика: имя мастера из базы}
var fullNames={};    // полные имена мастеров из базы: филиал -> [display_name]
var saved={};        // сохранённые руководителем месяцы: 'филиал|ГГГГ-ММ' -> {branch_id,month,names,days,updated_at}
var storageError=null;
var current=null;    // индекс месяца: год*12+месяц
var branch=null;     // филиал, график которого показан
var work=null;       // правки руководителя, ещё не сохранённые (копия строк месяца)
var busy=false;

function $(id){return document.getElementById(id)}
function esc(v){return String(v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function pad(n){return n<10?'0'+n:''+n}
function monthKey(index){return Math.floor(index/12)+'-'+pad(index%12+1)}
function isAdminNow(){try{return typeof isAdmin!=='undefined'&&!!isAdmin}catch(e){return false}}
// Редактировать график могут руководитель и администратор (у админа isLeader включён).
function isManagerNow(){try{return typeof profile!=='undefined'&&!!profile&&profile.role==='manager'}catch(e){return false}}
function isLeaderNow(){try{return typeof isLeader!=='undefined'&&!!isLeader}catch(e){return false}}
function homeBranch(){
  try{var b=Number(profile&&profile.branch_id||1);return BRANCHES[b]?b:null}catch(e){return null}
}
// График видят руководитель и админ (оба филиала), менеджеры и мастера (только своего филиала, без правок).
function allowed(){
  try{
    if(typeof profile==='undefined'||!profile) return false;
    if(profile.role==='leader'||profile.role==='admin'||profile.role==='manager') return true;
    if(profile.role!=='master') return false;
    return homeBranch()!==null;
  }catch(e){return false}
}
function applyAccess(){
  var tab=$('tabSchedule'); if(tab) tab.classList.toggle('hidden',!allowed());
  if(tab){var t=isManagerNow()?'График мастеров':'График'; if(tab.textContent!==t) tab.textContent=t}
}
function say(msg){if(typeof toast==='function')toast(msg);else alert(msg)}

/* ---------- расчёт ---------- */

function parseCell(v){
  var m=/^(8|9|10)(к?)$/.exec(String(v||''));
  return m?{s:m[1],p:!!m[2]}:{s:'',p:false};
}
// Сохранённый руководителем месяц; если его нет — выданный ранее график из SEEDS.
// Подписи мастеров: из последнего сохранённого графика филиала (обновляются при переименовании аккаунта), иначе из кода.
function scheduleNames(b){
  var base=BRANCHES[b].names, best=null;
  Object.keys(saved).forEach(function(k){
    var x=saved[k]; if(Number(x.branch_id)!==Number(b)||!Array.isArray(x.names)||x.names.length!==base.length) return;
    if(!best||String(x.updated_at||'')>String(best.updated_at||'')) best=x;
  });
  return best?best.names.map(String):base;
}
function getSaved(b,key){
  return saved[b+'|'+key]||SEEDS[b+'|'+key]||null;
}

function build(b,year,month){
  var BR=BRANCHES[b], NAMES=BR.names;
  var n=NAMES.length, days=new Date(year,month+1,0).getDate();
  var monthStart=new Date(year,month,1), monthEnd=new Date(year,month,days);
  var startDate=new Date(Math.min(COUNT_START.getTime(),monthStart.getTime()));
  var shiftCounts=NAMES.map(function(){return {'8':0,'9':0,'10':0}});
  var totalCounts=NAMES.map(function(){return 0});
  var priorityCounts=NAMES.map(function(){return {'8':0,'9':0,'10':0,total:0}});
  var prevShift=NAMES.map(function(){return ''});
  var rows=[];

  function phaseAt(i,date){
    var delta=Math.round((date-BR.anchor)/86400000);
    return ((BR.phases[i]+delta)%BR.cycle+BR.cycle)%BR.cycle;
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

    var sv=!inMonth?getSaved(b,date.getFullYear()+'-'+pad(date.getMonth()+1)):null;
    var fixed=sv&&sv.days?sv.days[String(date.getDate())]:null;
    if(fixed&&fixed.length===n){
      // Прошедший месяц уже сохранён или выдан: берём смены как есть, они идут в общий счёт.
      fixed.forEach(function(v,i){
        var c=parseCell(v);
        if(!c.s) return;
        shifts[i]=c.s; priorities[i]=c.p;
        shiftCounts[i][c.s]++; totalCounts[i]++;
        if(c.p){priorityCounts[i][c.s]++; priorityCounts[i].total++}
      });
    } else {
      var active=[];
      for(var i=0;i<n;i++) if(phaseAt(i,date)<BR.work) active.push({i:i});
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
            group.sort(function(a,b2){
              return priorityCounts[a.i][t]-priorityCounts[b2.i][t]||priorityCounts[a.i].total-priorityCounts[b2.i].total||a.i-b2.i;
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

// Строки месяца: расчёт, поверх него — сохранённые (или выданные ранее) смены.
function getRows(b,index){
  var ck=b+'|'+index, names=BRANCHES[b].names;
  if(!cache[ck]) cache[ck]=build(b,Math.floor(index/12),index%12);
  var sv=getSaved(b,monthKey(index));
  return cache[ck].map(function(r){
    var arr=sv&&sv.days?sv.days[String(r.day)]:null;
    if(!arr||arr.length!==names.length) return r;
    var shifts=[],priorities=[];
    arr.forEach(function(v){var c=parseCell(v);shifts.push(c.s);priorities.push(c.p)});
    return {day:r.day,weekday:r.weekday,weekend:r.weekend,shifts:shifts,priorities:priorities};
  });
}

/* ---------- хранение (Supabase) ---------- */

function client(){
  try{return typeof db!=='undefined'&&db?db:null}catch(e){return null}
}
function normName(v){return String(v||'').toLowerCase().replace(/ё/g,'е').trim()}
// Короткая подпись графика («Ударцев А.») -> полное имя мастера из базы («Ударцев Александр»).
function displayName(b,short,idx){
  if(slotNames[b]&&typeof idx==='number'&&slotNames[b][idx]) return slotNames[b][idx];
  var list=fullNames[b]||[], p=normName(short).split(/\s+/), sur=p[0]||'', ini=(p[1]||'').charAt(0);
  function parts(n){var q=normName(n).split(/\s+/);return {s:q[0]||'',i:(q[1]||'').charAt(0)}}
  var same=list.filter(function(n){return parts(n).s===sur});
  if(same.length===1) return same[0];
  if(same.length>1){var w=same.filter(function(n){return parts(n).i===ini});return w.length===1?w[0]:short}
  var near=list.filter(function(n){var q=parts(n);return sur.length>=4&&q.s.slice(0,4)===sur.slice(0,4)&&q.i===ini});
  return near.length===1?near[0]:short;
}
// ПК: «Фамилия Имя» полностью, телефон: «Фамилия И.»
function nameHtml(b,short,idx){
  var full=displayName(b,short,idx), q=String(full).trim().split(/\s+/);
  var compact=q.length>1?q[0]+' '+q[1].charAt(0).toUpperCase()+'.':full;
  return '<span class="nm-full">'+esc(full)+'</span><span class="nm-short">'+esc(compact)+'</span>';
}
async function loadMasterNames(){
  var c=client(); fullNames={};
  if(!c) return;
  try{
    slotNames={}; var r=await c.rpc('schedule_master_names');
    if(r.error||!Array.isArray(r.data)) return;
    r.data.forEach(function(x){var b=Number(x.branch_id); (fullNames[b]=fullNames[b]||[]).push(x.display_name); if(x.schedule_slot!==null&&x.schedule_slot!==undefined){(slotNames[b]=slotNames[b]||{})[Number(x.schedule_slot)]=x.display_name}});
  }catch(e){}
}
async function loadSaved(){
  cache={};
  var c=client();
  if(!c){saved={};storageError=new Error('нет подключения к базе');return}
  try{
    var r=await c.from(TABLE).select('branch_id,month,names,days,updated_at').gte('month',monthKey(MIN_INDEX));
    if(r.error) throw r.error;
    saved={};
    (r.data||[]).forEach(function(x){saved[Number(x.branch_id)+'|'+x.month]=x});
    storageError=null;
  }catch(e){saved={};storageError=e}
}
function daysObject(b,rows){
  var out={};
  rows.forEach(function(r){
    out[String(r.day)]=BRANCHES[b].names.map(function(_,i){return r.shifts[i]?r.shifts[i]+(r.priorities[i]?'к':''):'В'});
  });
  return out;
}
async function saveMonth(){
  var c=client(); if(!c||busy||!isLeaderNow()) return;
  busy=true; render();
  var b=branch, rows=work||getRows(b,current), key=monthKey(current);
  try{
    var row={branch_id:b,month:key,names:scheduleNames(b),days:daysObject(b,rows),updated_at:new Date().toISOString()};
    try{ if(typeof profile!=='undefined'&&profile&&profile.user_id) row.updated_by=profile.user_id }catch(e){}
    var r=await c.from(TABLE).upsert(row,{onConflict:'branch_id,month'}).select('branch_id,month,names,days,updated_at').single();
    if(r.error) throw r.error;
    saved[b+'|'+key]=r.data||row; cache={}; work=null;
    say('График сохранён');
  }catch(e){say('Не удалось сохранить график: '+(e&&e.message?e.message:e))}
  busy=false; render();
}
async function resetMonth(){
  var c=client(), b=branch, key=monthKey(current); if(!c||busy||!isLeaderNow()) return;
  if(!confirm('Удалить сохранённый график за этот месяц и вернуть расчёт?')) return;
  busy=true; render();
  try{
    var r=await c.from(TABLE).delete().eq('branch_id',b).eq('month',key);
    if(r.error) throw r.error;
    delete saved[b+'|'+key]; cache={}; work=null;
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
function myRowIndex(names){
  try{
    if(typeof me!=='string'||!me) return -1;
    var name=me.toLowerCase();
    for(var j=0;j<names.length;j++){ if(slotNames[branch]&&slotNames[branch][j]&&slotNames[branch][j].toLowerCase()===name) return j }
    for(var i=0;i<names.length;i++){
      if(name.indexOf(names[i].split(' ')[0].toLowerCase())>=0) return i;
    }
  }catch(e){}
  return -1;
}

function statusHtml(leader,sv){
  if(work) return '<span class="sched-badge warn">Есть несохранённые изменения</span>';
  if(sv) return '';
  var s='<span class="sched-badge">Предварительный расчёт</span>';
  if(leader&&storageError) s+='<div class="small sched-note">Сохранение пока не подключено: выполните backend/schedule.sql в Supabase. ('+esc(storageError.message||storageError)+')</div>';
  return s;
}

function render(){
  var page=$('schedulePage'); if(!page) return;
  var wrap=page.querySelector('.table-wrap'), keepScroll=wrap?wrap.scrollLeft:0;
  var leader=isLeaderNow(), admin=isAdminNow(), b=branch, NAMES=scheduleNames(b);
  var year=Math.floor(current/12), month=current%12, key=monthKey(current);
  var dbSaved=saved[b+'|'+key], sv=getSaved(b,key);
  var rows=work||getRows(b,current), status=statusHtml(leader,sv);
  var today=todayParts(), todayDay=(today.y===year&&today.m===month)?today.d:0, mine=myRowIndex(NAMES);

  var head='<tr><th class="name">Мастер</th>'+rows.map(function(r){
    return '<th class="'+(r.weekend?'we ':'')+(r.day===todayDay?'today':'')+'"><span>'+WEEKDAYS[r.weekday]+'</span><b>'+r.day+'</b></th>';
  }).join('')+'</tr>';

  var body=NAMES.map(function(name,i){
    return '<tr'+(i===mine?' class="mine"':'')+'><th class="name">'+nameHtml(b,name,i)+'</th>'+rows.map(function(r){
      var s=r.shifts[i], t=(r.day===todayDay?' today':'');
      var attr=leader?' data-day="'+r.day+'" data-master="'+i+'"':'';
      if(!s) return '<td class="off'+t+'"'+attr+'>В</td>';
      return '<td class="w'+(r.weekend?' we':'')+(r.priorities[i]?' pr':'')+t+'"'+attr+'>'+s+(r.priorities[i]?'к':'')+'</td>';
    }).join('')+'</tr>';
  }).join('');

  var picker='';
  if(leader||admin){
    picker='<div class="sched-branches">'+Object.keys(BRANCHES).map(function(id){
      return '<button type="button" class="'+(Number(id)===b?'primary':'secondary')+'" data-branch="'+id+'">'+esc(BRANCHES[id].label)+'</button>';
    }).join('')+'</div>';
  }
  var actions='';
  if(leader){
    actions='<div class="sched-actions">'+
      '<button type="button" class="primary" id="schedSave"'+(busy||!client()?' disabled':'')+'>'+(dbSaved?'Сохранить изменения':'Сохранить график')+'</button>'+
      (dbSaved?'<button type="button" class="secondary" id="schedReset"'+(busy?' disabled':'')+'>Вернуть расчёт</button>':'')+
    '</div>';
  }

  page.innerHTML=
    '<div class="card" id="scheduleCard">'+
      picker+
      '<div class="sched-head"><button type="button" class="secondary" id="schedPrev" aria-label="Предыдущий месяц"'+(current<=MIN_INDEX?' disabled':'')+'>‹</button>'+
      '<h2 id="schedTitle">'+MONTHS[month]+' '+year+'</h2>'+
      '<button type="button" class="secondary" id="schedNext" aria-label="Следующий месяц"'+(current>=MAX_INDEX?' disabled':'')+'>›</button></div>'+
      (status?'<div class="sched-status">'+status+'</div>':'')+
      '<div class="table-wrap"><table class="sched-table'+(leader?' sched-edit':'')+'"><thead>'+head+'</thead><tbody>'+body+'</tbody></table></div>'+
      actions+
    '</div>';

  var nw=page.querySelector('.table-wrap'); if(nw) nw.scrollLeft=keepScroll;
  $('schedPrev').addEventListener('click',function(){go(-1)});
  $('schedNext').addEventListener('click',function(){go(1)});
  if(leader){
    var sb=$('schedSave'); if(sb) sb.addEventListener('click',saveMonth);
    var rb=$('schedReset'); if(rb) rb.addEventListener('click',resetMonth);
    page.querySelectorAll('td[data-day]').forEach(function(td){td.addEventListener('click',function(){editCell(td)})});
  }
  if(leader||admin) page.querySelectorAll('[data-branch]').forEach(function(btn){btn.addEventListener('click',function(){switchBranch(Number(btn.dataset.branch))})});
}

function editCell(td){
  if(busy||!isLeaderNow()) return;
  var day=Number(td.dataset.day), i=Number(td.dataset.master);
  if(!work) work=getRows(branch,current).map(function(r){
    return {day:r.day,weekday:r.weekday,weekend:r.weekend,shifts:r.shifts.slice(),priorities:r.priorities.slice()};
  });
  var row=work.filter(function(r){return r.day===day})[0]; if(!row) return;
  var cur=row.shifts[i]?row.shifts[i]+(row.priorities[i]?'к':''):'В';
  var options=BRANCHES[branch].options;
  var next=options[(options.indexOf(cur)+1)%options.length];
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
function switchBranch(id){
  if(id===branch||!BRANCHES[id]) return;
  if(work&&!confirm('Есть несохранённые изменения. Перейти на другой филиал без сохранения?')) return;
  work=null; branch=id;
  render();
}

/* ---------- вкладка ---------- */

var OTHER_PAGES=['queuePage','ordersPage','employeesPage','adminPage'];
var OTHER_TABS=['tabQueue','tabOrders','tabEmployees','tabAccounts'];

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
  if(isLeaderNow()||isAdminNow()){
    if(branch===null||!BRANCHES[branch]){
      var qb=0; try{qb=Number(queueBranch)}catch(e){}
      branch=BRANCHES[qb]?qb:1;
    }
  } else branch=homeBranch()||1;
  work=null;
  var page=$('schedulePage');
  page.classList.remove('hidden');
  page.innerHTML='<div class="card"><p class="small" style="margin:0;text-align:center">Загрузка графика…</p></div>';
  await Promise.all([loadSaved(),loadMasterNames()]);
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
    window.switchPage=function(){hideSchedule();var r=original.apply(this,arguments);applyAccess();return r};
  }
  applyAccess();
}
init();
})();
