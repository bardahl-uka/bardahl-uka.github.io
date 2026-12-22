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
var masterInfo={};   // user_id -> {name,branch,active,archived}
var slotIds={};      // филиал -> {номер строки по умолчанию: user_id}
var slotNames={};    // филиал -> {номер строки графика: имя мастера из базы}
var fullNames={};    // полные имена мастеров из базы: филиал -> [display_name]
var saved={};        // сохранённые руководителем месяцы: 'филиал|ГГГГ-ММ' -> {branch_id,month,names,days,updated_at}
var storageError=null;
var current=null;    // индекс месяца: год*12+месяц
var toToday=false;   // при открытии вкладки прокрутить так, чтобы сегодня шло первым после имён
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
    if(profile.role==='leader'||profile.role==='admin') return true;
    if(profile.role!=='master'&&profile.role!=='manager') return false; // менеджер — только просмотр, через 📅 в шапке
    return homeBranch()!==null;
  }catch(e){return false}
}
function applyAccess(){
  var tab=$('tabSchedule'); if(tab) tab.classList.toggle('hidden',!allowed()||isManagerNow());
  mgrButton();
  if(tab){var t=isManagerNow()?'График мастеров':'График'; if(tab.textContent!==t) tab.textContent=t}
}
function say(msg){if(typeof toast==='function')toast(msg);else alert(msg)}

/* ---------- расчёт ---------- */

function parseCell(v){
  var m=/^(8|9|10)(к?)$/.exec(String(v||''));
  return m?{s:m[1],p:!!m[2]}:{s:'',p:false};
}
// Сохранённый руководителем месяц; если его нет — выданный ранее график из SEEDS.
function getSaved(b,key){
  return saved[b+'|'+key]||SEEDS[b+'|'+key]||null;
}
// Сохранённая строка месяца подходит, если число колонок в днях совпадает с числом мастеров.
function aligned(sv){
  if(!sv||!Array.isArray(sv.names)||!sv.names.length||!sv.days) return false;
  var k=Object.keys(sv.days); if(!k.length) return false;
  return Array.isArray(sv.days[k[0]])&&sv.days[k[0]].length===sv.names.length;
}
function defaultIds(b){
  var n=BRANCHES[b].names.length, out=[];
  for(var i=0;i<n;i++) out.push((slotIds[b]&&slotIds[b][i])||null);
  return out;
}
// Мастера месяца: из сохранённого графика этого месяца, иначе список по умолчанию из кода.
function monthRoster(b,index){
  var sv=getSaved(b,monthKey(index));
  if(aligned(sv)){
    var ids=Array.isArray(sv.user_ids)&&sv.user_ids.length===sv.names.length?sv.user_ids.map(function(x){return x||null}):
      (sv.names.length===BRANCHES[b].names.length?defaultIds(b):sv.names.map(function(){return null}));
    return {names:sv.names.map(String),ids:ids};
  }
  return {names:BRANCHES[b].names.slice(),ids:defaultIds(b)};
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
  var ck=b+'|'+index;
  if(!cache[ck]) cache[ck]=build(b,Math.floor(index/12),index%12);
  var sv=getSaved(b,monthKey(index));
  if(!aligned(sv)) return cache[ck];
  var n=sv.names.length;
  return cache[ck].map(function(r){
    var arr=sv.days[String(r.day)], shifts=[],priorities=[],off=[];
    for(var i=0;i<n;i++){
      var v=arr&&arr.length===n?arr[i]:'В';
      if(v==='—'){shifts.push('');priorities.push(false);off.push(true);continue}
      var c=parseCell(v);shifts.push(c.s);priorities.push(c.p);off.push(false);
    }
    return {day:r.day,weekday:r.weekday,weekend:r.weekend,shifts:shifts,priorities:priorities,off:off};
  });
}

/* ---------- хранение (Supabase) ---------- */

function client(){
  try{return typeof db!=='undefined'&&db?db:null}catch(e){return null}
}
function normName(v){return String(v||'').toLowerCase().replace(/ё/g,'е').trim()}
// Короткая подпись графика («Ударцев А.») -> полное имя мастера из базы («Ударцев Александр»).
function displayName(b,short,id){
  if(id&&masterInfo[id]) return masterInfo[id].name;
  var list=fullNames[b]||[], p=normName(short).split(/\s+/), sur=p[0]||'', ini=(p[1]||'').charAt(0);
  function parts(n){var q=normName(n).split(/\s+/);return {s:q[0]||'',i:(q[1]||'').charAt(0)}}
  var same=list.filter(function(n){return parts(n).s===sur});
  if(same.length===1) return same[0];
  if(same.length>1){var w=same.filter(function(n){return parts(n).i===ini});return w.length===1?w[0]:short}
  var near=list.filter(function(n){var q=parts(n);return sur.length>=4&&q.s.slice(0,4)===sur.slice(0,4)&&q.i===ini});
  return near.length===1?near[0]:short;
}
// ПК: «Фамилия Имя» полностью, телефон: «Фамилия И.»
function nameHtml(b,short,id){
  var full=displayName(b,short,id), q=String(full).trim().split(/\s+/);
  var compact=q.length>1?q[0]+' '+q[1].charAt(0).toUpperCase()+'.':full;
  return '<span class="nm-full">'+esc(full)+'</span><span class="nm-short">'+esc(compact)+'</span>';
}
async function loadMasterNames(){
  var c=client(); fullNames={}; masterInfo={}; slotIds={}; slotNames={};
  if(!c) return;
  try{
    var r=await c.rpc('schedule_master_names');
    if(r.error||!Array.isArray(r.data)) return;
    r.data.forEach(function(x){
      var b=Number(x.branch_id);
      (fullNames[b]=fullNames[b]||[]).push(x.display_name);
      if(x.user_id) masterInfo[x.user_id]={name:x.display_name,branch:b,active:x.is_active!==false,archived:!!x.archived};
      if(x.user_id&&x.schedule_slot!==null&&x.schedule_slot!==undefined){(slotIds[b]=slotIds[b]||{})[Number(x.schedule_slot)]=x.user_id}
    });
  }catch(e){}
}
async function loadSaved(){
  cache={};
  var c=client();
  if(!c){saved={};storageError=new Error('нет подключения к базе');return}
  try{
    var r=await c.from(TABLE).select('branch_id,month,names,user_ids,days,updated_at').gte('month',monthKey(MIN_INDEX));
    if(r.error) throw r.error;
    saved={};
    (r.data||[]).forEach(function(x){saved[Number(x.branch_id)+'|'+x.month]=x});
    storageError=null;
  }catch(e){saved={};storageError=e}
}
function daysObject(rows){
  var out={};
  rows.forEach(function(r){
    out[String(r.day)]=r.shifts.map(function(_,i){return r.off&&r.off[i]?'—':(r.shifts[i]?r.shifts[i]+(r.priorities[i]?'к':''):'В')});
  });
  return out;
}
async function saveMonth(){
  var c=client(); if(!c||busy||!isLeaderNow()) return;
  busy=true; render();
  var b=branch, rows=work||getRows(b,current), key=monthKey(current), ro=monthRoster(b,current);
  try{
    var row={branch_id:b,month:key,names:ro.names,user_ids:ro.ids,days:daysObject(rows),updated_at:new Date().toISOString()};
    try{ if(typeof profile!=='undefined'&&profile&&profile.user_id) row.updated_by=profile.user_id }catch(e){}
    var r=await c.from(TABLE).upsert(row,{onConflict:'branch_id,month'}).select('branch_id,month,names,user_ids,days,updated_at').single();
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
  var leader=isLeaderNow(), admin=isAdminNow(), b=branch, RO=monthRoster(b,current), NAMES=RO.names;
  var year=Math.floor(current/12), month=current%12, key=monthKey(current);
  var dbSaved=saved[b+'|'+key], sv=getSaved(b,key);
  var rows=work||getRows(b,current), status=statusHtml(leader,sv);
  var today=todayParts(), todayDay=(today.y===year&&today.m===month)?today.d:0, mine=-1;
  try{ if(typeof profile!=='undefined'&&profile&&profile.user_id) mine=RO.ids.indexOf(profile.user_id) }catch(e){}
  if(mine<0&&!RO.ids.some(Boolean)) mine=myRowIndex(NAMES);

  var head='<tr><th class="name">Мастер</th>'+rows.map(function(r){
    return '<th class="'+(r.weekend?'we ':'')+(r.day===todayDay?'today':'')+'"><span>'+WEEKDAYS[r.weekday]+'</span><b>'+r.day+'</b></th>';
  }).join('')+'</tr>';

  var body=NAMES.map(function(name,i){
    return '<tr'+(i===mine?' class="mine"':'')+'><th class="name">'+nameHtml(b,name,RO.ids[i])+'</th>'+rows.map(function(r){
      var s=r.shifts[i], t=(r.day===todayDay?' today':'');
      if(r.off&&r.off[i]) return '<td class="na'+t+'" title="Не работает в эти дни">—</td>';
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
      '<button type="button" class="secondary" id="schedRoster"'+(busy?' disabled':'')+'>Мастера</button>'+
      (dbSaved&&canReset(b,dbSaved)?'<button type="button" class="secondary" id="schedReset"'+(busy?' disabled':'')+'>Вернуть расчёт</button>':'')+
    '</div>';
  }

  page.innerHTML=
    '<div class="card" id="scheduleCard">'+
      picker+
      '<div class="sched-head">'+(isManagerNow()?'<span></span>':'<button type="button" class="secondary" id="schedPrev" aria-label="Предыдущий месяц"'+(current<=MIN_INDEX?' disabled':'')+'>‹</button>')+
      '<h2 id="schedTitle">'+MONTHS[month]+' '+year+'</h2>'+
      (isManagerNow()?'<button type="button" class="secondary" id="schedMgrClose" aria-label="Закрыть">✕</button>':'<button type="button" class="secondary" id="schedNext" aria-label="Следующий месяц"'+(current>=MAX_INDEX?' disabled':'')+'>›</button>')+'</div>'+
      (status?'<div class="sched-status">'+status+'</div>':'')+
      '<div class="table-wrap"><table class="sched-table'+(leader?' sched-edit':'')+'"><thead>'+head+'</thead><tbody>'+body+'</tbody></table></div>'+
      actions+
    '</div>';

  var nw=page.querySelector('.table-wrap');
  if(nw){
    var th=toToday&&nw.querySelector('thead th.today'), nm=nw.querySelector('thead th.name');
    nw.scrollLeft=th?Math.max(0,th.offsetLeft-(nm?nm.offsetWidth:0)):(toToday?0:keepScroll);
    toToday=false;
  }
  if($('schedPrev')) $('schedPrev').addEventListener('click',function(){go(-1)});
  if($('schedNext')) $('schedNext').addEventListener('click',function(){go(1)});
  if(leader){
    var sb=$('schedSave'); if(sb) sb.addEventListener('click',saveMonth);
    var rb=$('schedReset'); if(rb) rb.addEventListener('click',resetMonth);
    var mb=$('schedRoster'); if(mb) mb.addEventListener('click',openRoster);
    page.querySelectorAll('td[data-day]').forEach(function(td){td.addEventListener('click',function(){editCell(td)})});
  }
  if(leader||admin) page.querySelectorAll('[data-branch]').forEach(function(btn){btn.addEventListener('click',function(){switchBranch(Number(btn.dataset.branch))})});
}

function editCell(td){
  if(busy||!isLeaderNow()) return;
  var day=Number(td.dataset.day), i=Number(td.dataset.master);
  if(!work) work=getRows(branch,current).map(function(r){
    return {day:r.day,weekday:r.weekday,weekend:r.weekend,shifts:r.shifts.slice(),priorities:r.priorities.slice(),off:(r.off||[]).slice()};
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
  work=null; current=next; toToday=true;
  render();
}
function switchBranch(id){
  if(id===branch||!BRANCHES[id]) return;
  if(work&&!confirm('Есть несохранённые изменения. Перейти на другой филиал без сохранения?')) return;
  work=null; branch=id;
  render();
}

/* ---------- состав мастеров: приём, увольнение, порядок ---------- */

// «Вернуть расчёт» имеет смысл только пока состав мастеров стандартный.
function canReset(b,row){
  if(!aligned(row)||row.names.length!==BRANCHES[b].names.length) return false;
  return !Object.keys(row.days).some(function(d){return row.days[d].indexOf('—')>=0});
}
function colKey(names,ids,i){return ids&&ids[i]?'id:'+ids[i]:'nm:'+normName(names[i])}
function colIndex(snap,key){
  for(var i=0;i<snap.names.length;i++) if(colKey(snap.names,snap.ids,i)===key) return i;
  return -1;
}
function monthSnapshot(b,index){
  var ro=monthRoster(b,index);
  return {index:index,key:monthKey(index),names:ro.names.slice(),ids:ro.ids.slice(),days:daysObject(getRows(b,index))};
}
function dateParts(v){
  var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v||'')); if(!m) return null;
  var y=+m[1], mo=+m[2]-1, d=+m[3], t=new Date(y,mo,d);
  if(t.getFullYear()!==y||t.getMonth()!==mo||t.getDate()!==d) return null;
  var idx=y*12+mo; if(idx<MIN_INDEX||idx>MAX_INDEX) return null;
  return {y:y,m:mo,d:d,index:idx};
}
function shortLabel(full){
  var q=String(full||'').trim().split(/\s+/);
  return q.length>1?q[0]+' '+q[1].charAt(0).toUpperCase()+'.':q[0]||'';
}
// Применяет изменение состава к месяцам от startIndex до конца графика одним запросом.
async function applyRoster(startIndex,mutate,okMsg){
  var c=client(); if(!c||busy||!isLeaderNow()) return false;
  busy=true; renderRoster(); var ok=false, b=branch;
  try{
    var snaps=[]; for(var ix=startIndex; ix<=MAX_INDEX; ix++) snaps.push(monthSnapshot(b,ix));
    var err=null; snaps.forEach(function(sn,k){ if(!err) err=mutate(sn,k) });
    if(err) throw new Error(err);
    var now=new Date().toISOString(), uid=null;
    try{ if(typeof profile!=='undefined'&&profile&&profile.user_id) uid=profile.user_id }catch(e){}
    var rows=snaps.map(function(sn){var r={branch_id:b,month:sn.key,names:sn.names,user_ids:sn.ids,days:sn.days,updated_at:now}; if(uid) r.updated_by=uid; return r});
    var r=await c.from(TABLE).upsert(rows,{onConflict:'branch_id,month'}).select('branch_id,month,names,user_ids,days,updated_at');
    if(r.error) throw r.error;
    (r.data||rows).forEach(function(x){saved[Number(x.branch_id)+'|'+x.month]=x});
    cache={}; work=null; ok=true; say(okMsg);
  }catch(e){say('Не удалось изменить график: '+(e&&e.message?e.message:e))}
  busy=false; render(); renderRoster();
  return ok;
}
function swapCols(sn,a,b2){
  var t=sn.names[a]; sn.names[a]=sn.names[b2]; sn.names[b2]=t;
  t=sn.ids[a]; sn.ids[a]=sn.ids[b2]; sn.ids[b2]=t;
  Object.keys(sn.days).forEach(function(d){var r=sn.days[d]; t=r[a]; r[a]=r[b2]; r[b2]=t});
}
function moveMaster(i,dir){
  var ro=monthRoster(branch,current), j=i+dir; if(j<0||j>=ro.names.length||busy) return;
  var ka=colKey(ro.names,ro.ids,i), kb=colKey(ro.names,ro.ids,j);
  applyRoster(current,function(sn){
    var a=colIndex(sn,ka), b2=colIndex(sn,kb); if(a>=0&&b2>=0) swapCols(sn,a,b2); return null;
  },'Порядок изменён с '+MONTHS[current%12].toLowerCase()+' '+Math.floor(current/12));
}
function dismissMaster(i,dateStr){
  var dp=dateParts(dateStr); if(!dp){say('Укажите дату последнего рабочего дня (декабрь 2026 – декабрь 2027)');return}
  var ro=monthRoster(branch,current), key=colKey(ro.names,ro.ids,i), label=displayName(branch,ro.names[i],ro.ids[i]);
  if(!confirm('Уволить «'+label+'»?\nПоследний рабочий день: '+dp.d+' '+MONTHS[dp.m].toLowerCase()+' '+dp.y+'. После этой даты в графике будет прочерк, а в следующих месяцах мастера не будет. Прошлые месяцы не меняются. Аккаунт мастера в «Аккаунтах» нужно заблокировать отдельно.')) return;
  applyRoster(dp.index,function(sn,k){
    var a=colIndex(sn,key); if(a<0) return null;
    if(k===0){
      Object.keys(sn.days).forEach(function(d){ if(Number(d)>dp.d) sn.days[d][a]='—' });
    } else {
      sn.names.splice(a,1); sn.ids.splice(a,1);
      Object.keys(sn.days).forEach(function(d){sn.days[d].splice(a,1)});
    }
    return null;
  },'«'+label+'» уволен с '+(dp.d+1>new Date(dp.y,dp.m+1,0).getDate()?'следующего месяца':(dp.d+1)+' '+MONTHS[dp.m].toLowerCase()));
}
function hireMaster(accId,manualName,dateStr,copyKey){
  var dp=dateParts(dateStr); if(!dp){say('Укажите первый рабочий день (декабрь 2026 – декабрь 2027)');return}
  var name, id=null;
  if(accId&&masterInfo[accId]){id=accId; name=shortLabel(masterInfo[accId].name)}
  else{ name=String(manualName||'').trim().replace(/\s+/g,' '); if(name.length<2){say('Выберите мастера из списка или введите фамилию и имя');return} name=shortLabel(name)||name }
  var key=id?'id:'+id:'nm:'+normName(name);
  var label=id?masterInfo[id].name:name;
  if(!confirm('Принять «'+label+'»?\nПервый рабочий день: '+dp.d+' '+MONTHS[dp.m].toLowerCase()+' '+dp.y+'. До этой даты в графике будет прочерк, мастер появится во всех месяцах до конца графика. '+(copyKey?'Смены будут скопированы у выбранного мастера.':'Смены будут пустыми (выходные), их можно проставить нажатием на ячейки.'))) return;
  applyRoster(dp.index,function(sn,k){
    if(k===0&&colIndex(sn,key)>=0) return 'Этот мастер уже есть в графике';
    if(colIndex(sn,key)>=0) return null;
    var t=copyKey?colIndex(sn,copyKey):-1;
    sn.names.push(name); sn.ids.push(id);
    Object.keys(sn.days).forEach(function(d){
      var row=sn.days[d], cell='В';
      if(t>=0&&row[t]&&row[t]!=='—') cell=row[t];
      if(k===0&&Number(d)<dp.d) cell='—';
      row.push(cell);
    });
    return null;
  },'«'+label+'» добавлен в график');
}

var rosterOpen=false, rosterFire=null;
function rosterHost(){
  var el=$('schedRosterModal');
  if(!el){el=document.createElement('div'); el.id='schedRosterModal'; el.className='sched-modal hidden'; document.body.appendChild(el)}
  return el;
}
function defaultDate(){
  var t=todayParts(), y=Math.floor(current/12), m=current%12, d=(t.y===y&&t.m===m)?t.d:1;
  return y+'-'+pad(m+1)+'-'+pad(d);
}
function openRoster(){
  if(!isLeaderNow()||busy) return;
  if(work){say('Сначала сохраните изменения в графике');return}
  rosterOpen=true; rosterFire=null; renderRoster();
}
function closeRoster(){
  rosterOpen=false; rosterFire=null;
  var el=rosterHost(); el.classList.add('hidden'); el.innerHTML='';
  document.body.style.overflow='';
}
function renderRoster(){
  var el=rosterHost();
  if(!rosterOpen){return}
  var b=branch, ro=monthRoster(b,current), minD='2026-12-01', maxD='2027-12-31';
  var inRoster={}; ro.ids.forEach(function(x){if(x) inRoster[x]=true});
  var rowsHtml=ro.names.map(function(nm,i){
    var label=displayName(b,nm,ro.ids[i]);
    var fire=rosterFire===i?
      '<div class="ros-fire"><label>Последний рабочий день<input type="date" id="rsFireDate" min="'+minD+'" max="'+maxD+'" value="'+defaultDate()+'"></label>'+
      '<div class="ros-fire-btns"><button type="button" class="danger" id="rsFireOk"'+(busy?' disabled':'')+'>Уволить</button><button type="button" class="secondary" id="rsFireNo">Отмена</button></div></div>':'';
    return '<div class="ros-row"><div class="ros-main"><span class="ros-num">'+(i+1)+'</span><span class="ros-name">'+esc(label)+'</span>'+
      '<span class="ros-btns"><button type="button" class="secondary" data-up="'+i+'" aria-label="Выше"'+(busy||i===0?' disabled':'')+'>↑</button>'+
      '<button type="button" class="secondary" data-down="'+i+'" aria-label="Ниже"'+(busy||i===ro.names.length-1?' disabled':'')+'>↓</button>'+
      '<button type="button" class="secondary" data-fire="'+i+'"'+(busy?' disabled':'')+'>Уволить</button></span></div>'+fire+'</div>';
  }).join('');
  var cands=Object.keys(masterInfo).filter(function(id){var m=masterInfo[id]; return m.branch===b&&m.active&&!m.archived&&!inRoster[id]})
    .sort(function(x,y){return masterInfo[x].name.localeCompare(masterInfo[y].name,'ru')});
  var accOpts=cands.map(function(id){return '<option value="'+esc(id)+'">'+esc(masterInfo[id].name)+'</option>'}).join('')+(cands.length?'<option value="">Нет в списке — ввести имя</option>':'');
  var copyOpts='<option value="">Не копировать (пустой график)</option>'+ro.names.map(function(nm,i){return '<option value="'+esc(colKey(ro.names,ro.ids,i))+'">'+esc(displayName(b,nm,ro.ids[i]))+'</option>'}).join('');
  el.innerHTML='<div class="sched-modal-box" role="dialog" aria-modal="true" aria-label="Мастера филиала">'+
    '<div class="sched-modal-head"><b>Мастера · '+esc(BRANCHES[b].label)+'</b><button type="button" class="secondary" id="rsClose" aria-label="Закрыть">✕</button></div>'+
    '<p class="small sched-modal-note">Состав на '+MONTHS[current%12].toLowerCase()+' '+Math.floor(current/12)+'. Изменения действуют с выбранной даты до конца графика, прошлые месяцы не меняются.</p>'+
    '<div class="ros-add ros-add-top"><h3>Добавить мастера</h3>'+
    (cands.length?'<select id="rsAcc" aria-label="Мастер">'+accOpts+'</select>':'<input type="hidden" id="rsAcc" value="">')+
    '<input type="text" id="rsName" maxlength="60" placeholder="Фамилия и имя, например: Иванов Пётр" autocomplete="off" aria-label="Фамилия и имя">'+
    '<label>С какого дня<input type="date" id="rsDate" min="'+minD+'" max="'+maxD+'" value="'+defaultDate()+'"></label>'+
    '<details class="ros-more"><summary>Скопировать смены у другого мастера</summary><select id="rsCopy" aria-label="Смены">'+copyOpts+'</select></details>'+
    '<button type="button" class="primary" id="rsAdd"'+(busy?' disabled':'')+'>Добавить</button></div>'+
    '<h3 class="ros-title">Сейчас в графике</h3>'+
    '<div class="ros-list">'+rowsHtml+'</div></div>';
  el.classList.remove('hidden'); document.body.style.overflow='hidden';
  $('rsClose').addEventListener('click',closeRoster);
  el.onclick=function(ev){ if(ev.target===el) closeRoster() };
  el.querySelectorAll('[data-up]').forEach(function(x){x.addEventListener('click',function(){moveMaster(Number(x.dataset.up),-1)})});
  el.querySelectorAll('[data-down]').forEach(function(x){x.addEventListener('click',function(){moveMaster(Number(x.dataset.down),1)})});
  el.querySelectorAll('[data-fire]').forEach(function(x){x.addEventListener('click',function(){rosterFire=Number(x.dataset.fire); renderRoster()})});
  var fo=$('rsFireOk'); if(fo) fo.addEventListener('click',function(){dismissMaster(rosterFire,$('rsFireDate').value)});
  var fn=$('rsFireNo'); if(fn) fn.addEventListener('click',function(){rosterFire=null; renderRoster()});
  var acc=$('rsAcc'), nameEl=$('rsName');
  function syncName(){ nameEl.style.display=acc.value?'none':'' }
  acc.addEventListener('change',syncName); syncName();
  $('rsAdd').addEventListener('click',function(){hireMaster($('rsAcc').value,$('rsName').value,$('rsDate').value,$('rsCopy').value)});
}

/* ---------- вкладка ---------- */

var OTHER_PAGES=['queuePage','ordersPage','employeesPage','adminPage','oilPage','postsPage'];
var OTHER_TABS=['tabQueue','tabOrders','tabEmployees','tabAccounts','tabOil','tabPosts'];

function setTab(el,active){
  if(!el) return;
  el.classList.toggle('primary',active);
  el.classList.toggle('secondary',!active);
}
function hideSchedule(){
  if(mgrOpen) return;
  try{ closeRoster() }catch(e){}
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
  current=Math.min(MAX_INDEX,Math.max(MIN_INDEX,idx)); toToday=true;
  if(isLeaderNow()||isAdminNow()){
    if(branch===null||!BRANCHES[branch]){
      var qb=0; try{qb=Number(queueBranch)}catch(e){}
      branch=BRANCHES[qb]?qb:1;
    }
  } else branch=homeBranch()||1;
  work=null;
  var page=$('schedulePage');
  page.classList.remove('hidden');
  page.innerHTML=bdSkel(6);
  await Promise.all([loadSaved(),loadMasterNames()]);
  if(page.classList.contains('hidden')) return; // успели уйти с вкладки
  render();
}

// Менеджер: 📅 в шапке рядом с выходом — график своего филиала на текущий месяц, поверх экрана, только просмотр.
var mgrOpen=false;
function mgrButton(){
  var on=allowed()&&isManagerNow(), app=$('app'), vis=on&&app&&!app.classList.contains('hidden');
  var btn=$('headerSchedBtn');
  if(!btn&&on){
    var hd=document.querySelector('header'); if(!hd) return;
    btn=document.createElement('button'); btn.id='headerSchedBtn'; btn.type='button';
    btn.setAttribute('aria-label','График мастеров'); btn.title='График мастеров';
    btn.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="M8 14h2M14 14h2M8 17.5h2"/></svg>';
    btn.addEventListener('click',openMgr); hd.appendChild(btn);
  }
  if(btn) btn.hidden=!vis;
  if(!vis&&mgrOpen) closeMgr();
}
async function openMgr(){
  if(!allowed()||!isManagerNow()) return;
  var m=$('schedMgrModal'), page=$('schedulePage');
  if(!m){m=document.createElement('div'); m.id='schedMgrModal'; m.setAttribute('role','dialog'); m.setAttribute('aria-modal','true'); m.setAttribute('aria-label','График мастеров');
    m.innerHTML='<div class="smm-box"></div>'; document.body.appendChild(m);
    m.addEventListener('click',function(e){ if(e.target===m||(e.target.closest&&e.target.closest('#schedMgrClose'))) closeMgr() });
    document.addEventListener('keydown',function(e){ if(e.key==='Escape'&&mgrOpen) closeMgr() });
  }
  m.querySelector('.smm-box').appendChild(page);
  mgrOpen=true; m.classList.add('on'); document.body.classList.add('smm-open');
  var t=todayParts(); current=Math.min(MAX_INDEX,Math.max(MIN_INDEX,t.y*12+t.m)); toToday=true;
  branch=homeBranch()||1; work=null;
  page.classList.remove('hidden'); page.innerHTML=bdSkel(6);
  await Promise.all([loadSaved(),loadMasterNames()]);
  if(!mgrOpen) return;
  render();
}
function closeMgr(){
  var m=$('schedMgrModal'); mgrOpen=false;
  if(m) m.classList.remove('on'); document.body.classList.remove('smm-open');
  var page=$('schedulePage'); if(page) page.classList.add('hidden');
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
  var app=$('app'); if(app&&window.MutationObserver) new MutationObserver(function(){applyAccess()}).observe(app,{attributes:true,attributeFilter:['class']});
  setInterval(mgrButton,2000);
}
init();
})();
