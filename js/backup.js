/* Резервная копия — раздел администратора.
   «Скачать сейчас» — снимок всех данных (rpc backup_snapshot) в файл .json или Excel (.xlsx).
   Автокопии раз в неделю (воскресенье 03:30, edge-функция weekly-backup) лежат в закрытом хранилище «backups»,
   хранятся последние 8. Фото в копию не входят; накладные — данными, без фото. */
(function(){
'use strict';
function $(id){return document.getElementById(id)}
function h(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function client(){try{return typeof db!=='undefined'&&db?db:null}catch(e){return null}}
function prof(){try{return typeof profile!=='undefined'?profile:null}catch(e){return null}}
function isAdmin(){var p=prof();return !!p&&p.role==='admin'}
var BUCKET='backups';
var SHEETS={branches:'Филиалы',user_profiles:'Сотрудники',master_schedule:'График',work_orders:'Учёт работ',oil_entries:'Масло',
  post_reports:'Фотоотчёты',queue_members:'Очередь',queue_state:'Круг',queue_service_log:'Услуги по кругам',queue_round_log:'История кругов',employee_audit_log:'Журнал сотрудников'};
var ICON='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3 1 0 2-.1 2.9-.2"/><path d="M19 15v6M16.5 18.5 19 21l2.5-2.5"/></svg>';

function ensureDom(){
  var tabs=document.querySelector('#app .app-tabs');
  if(!tabs||$('tabBackup'))return !!tabs;
  var b=document.createElement('button');b.type='button';b.id='tabBackup';b.className='secondary hidden';
  b.innerHTML='<span>Копии</span>';
  b.addEventListener('click',show);
  tabs.appendChild(b);
  var page=document.createElement('div');page.id='backupPage';page.className='hidden';
  page.innerHTML='<section class="card bk-card"><h2>Резервная копия</h2>'+
    '<p class="small bk-lead">Все данные приложения одним файлом: учёт работ, графики, масло (накладные без фото), фотоотчёты (без фото), очередь, сотрудники. Пароли в копию не входят.</p>'+
    '<div class="bk-row"><button type="button" class="primary" id="bkJson">'+ICON+'<span>Скачать копию</span></button>'+
    '<button type="button" class="secondary" id="bkXlsx"><span>Скачать для Excel</span></button></div>'+
    '<div class="small bk-status" id="bkStatus"></div></section>'+
    '<section class="card bk-card"><h2>Автокопии</h2><p class="small bk-lead">Каждое воскресенье в 03:30 приложение само сохраняет копию. Хранятся последние 8 (около двух месяцев).</p>'+
    '<div id="bkList" class="bk-list"><div class="small">Загрузка…</div></div></section>';
  var sched=$('schedulePage');
  if(sched&&sched.parentNode)sched.parentNode.appendChild(page);else tabs.parentNode.appendChild(page);
  $('bkJson').addEventListener('click',function(){makeNow('json',this)});
  $('bkXlsx').addEventListener('click',function(){makeNow('xlsx',this)});
  $('bkList').addEventListener('click',function(e){var t=e.target.closest&&e.target.closest('button[data-file]');if(t)fromStorage(t.dataset.file,t.dataset.fmt,t)});
  return true;
}
function applyAccess(){
  if(!ensureDom())return;
  var ok=isAdmin()&&!$('app').classList.contains('hidden');
  var t=$('tabBackup');t.classList.toggle('hidden',!ok);t.style.setProperty('display',ok?'':'none','important');
  if(!ok)hide();
}
function show(){
  ['queuePage','ordersPage','employeesPage','adminPage','schedulePage','postsPage','oilPage'].forEach(function(id){var el=$(id);if(el)el.classList.add('hidden')});
  Array.prototype.forEach.call(document.querySelectorAll('#app .app-tabs > button'),function(el){el.classList.remove('primary');el.classList.add('secondary')});
  var bc=$('branchControls');if(bc)bc.classList.add('hidden');
  var t=$('tabBackup');t.classList.remove('secondary');t.classList.add('primary');
  $('backupPage').classList.remove('hidden');
  loadList();
}
function hide(){
  var p=$('backupPage');if(p)p.classList.add('hidden');
  var t=$('tabBackup');if(t){t.classList.remove('primary');t.classList.add('secondary')}
}
function status(s){var el=$('bkStatus');if(el)el.textContent=s||''}
function today(){var d=new Date(Date.now()+5*3600e3);return d.toISOString().slice(0,10)}
function kb(n){return n>1048576?(n/1048576).toFixed(1).replace('.',',')+' МБ':Math.max(1,Math.round(n/1024))+' КБ'}

async function makeNow(fmt,btn){
  var c=client();if(!c)return;
  btn.disabled=true;status('Собираю данные…');
  try{
    var r=await c.rpc('backup_snapshot');if(r.error)throw r.error;
    save(r.data,fmt,'bardahl-backup-'+today());
    status('Готово: копия за '+today().split('-').reverse().join('.')+' скачана.');
  }catch(e){status('Не получилось: '+(e.message||e))}
  finally{btn.disabled=false}
}
async function loadList(){
  var c=client(),box=$('bkList');if(!c||!box)return;
  var r=await c.storage.from(BUCKET).list('',{limit:50,sortBy:{column:'name',order:'desc'}});
  if(r.error){box.innerHTML='<div class="small">Список не загрузился: '+h(r.error.message)+'</div>';return}
  var files=(r.data||[]).filter(function(f){return /^backup-\d{4}-\d{2}-\d{2}\.json$/.test(f.name)});
  if(!files.length){box.innerHTML='<div class="small">Автокопий пока нет — первая появится в воскресенье.</div>';return}
  box.innerHTML=files.map(function(f){
    var d=f.name.slice(7,17).split('-').reverse().join('.'),sz=f.metadata&&f.metadata.size?kb(f.metadata.size):'';
    return '<div class="bk-item"><div class="bk-name"><b>'+h(d)+'</b><span class="small">'+h(sz)+'</span></div>'+
      '<button type="button" class="secondary bk-mini" data-file="'+h(f.name)+'" data-fmt="json">Скачать</button>'+
      '<button type="button" class="secondary bk-mini" data-file="'+h(f.name)+'" data-fmt="xlsx">Excel</button></div>';
  }).join('');
}
async function fromStorage(name,fmt,btn){
  var c=client();if(!c)return;btn.disabled=true;
  try{
    var r=await c.storage.from(BUCKET).download(name);if(r.error)throw r.error;
    var data=JSON.parse(await r.data.text());
    save(data,fmt,name.replace(/\.json$/,'').replace(/^backup-/,'bardahl-backup-'));
  }catch(e){status('Не получилось: '+(e.message||e))}
  finally{btn.disabled=false}
}
function save(data,fmt,base){
  var blob=fmt==='xlsx'?toXlsx(data):new Blob([JSON.stringify(data,null,1)],{type:'application/json'});
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=base+(fmt==='xlsx'?'.xlsx':'.json');
  document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},4000);
}

/* ---------- Excel (.xlsx) без сторонних библиотек: лист на каждый раздел ---------- */
function xmlEsc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]}).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'')}
function colName(i){var s='';i++;while(i>0){var m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s}
function cell(v){if(v==null)return '';if(typeof v==='object')v=JSON.stringify(v);return String(v)}
function sheetXml(rows){
  var keys=[];rows.forEach(function(r){Object.keys(r).forEach(function(k){if(keys.indexOf(k)<0)keys.push(k)})});
  var out=['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'];
  var all=[keys].concat(rows.map(function(r){return keys.map(function(k){return r[k]})}));
  all.forEach(function(vals,ri){
    out.push('<row r="'+(ri+1)+'">');
    vals.forEach(function(v,ci){
      var ref=colName(ci)+(ri+1);
      if(ri>0&&typeof v==='number'&&isFinite(v))out.push('<c r="'+ref+'"><v>'+v+'</v></c>');
      else{var s=cell(v);if(s!=='')out.push('<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xmlEsc(s.slice(0,32000))+'</t></is></c>')}
    });
    out.push('</row>');
  });
  out.push('</sheetData></worksheet>');return out.join('');
}
function toXlsx(data){
  var t=(data&&data.tables)||{},names=Object.keys(t),files=[];
  var sheets=names.map(function(n,i){return {id:i+1,name:(SHEETS[n]||n).slice(0,31),xml:sheetXml(t[n]||[])}});
  files.push(['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheets.map(function(s){return '<Override PartName="/xl/worksheets/sheet'+s.id+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'}).join('')+'</Types>']);
  files.push(['_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>']);
  files.push(['xl/workbook.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+sheets.map(function(s){return '<sheet name="'+xmlEsc(s.name)+'" sheetId="'+s.id+'" r:id="rId'+s.id+'"/>'}).join('')+'</sheets></workbook>']);
  files.push(['xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map(function(s){return '<Relationship Id="rId'+s.id+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+s.id+'.xml"/>'}).join('')+'</Relationships>']);
  sheets.forEach(function(s){files.push(['xl/worksheets/sheet'+s.id+'.xml',s.xml])});
  return new Blob([zip(files)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
/* ZIP без сжатия (store) */
var CRC=(function(){var t=[];for(var n=0;n<256;n++){var c=n;for(var k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(b){var c=0xFFFFFFFF;for(var i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0}
function zip(files){
  var enc=new TextEncoder(),parts=[],central=[],off=0;
  function u16(v){return [v&255,(v>>>8)&255]}function u32(v){return [v&255,(v>>>8)&255,(v>>>16)&255,(v>>>24)&255]}
  files.forEach(function(f){
    var name=enc.encode(f[0]),data=enc.encode(f[1]),crc=crc32(data);
    var lh=new Uint8Array([].concat(u32(0x04034b50),u16(20),u16(0x0800),u16(0),u16(0),u16(0x21),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0)));
    parts.push(lh,name,data);
    central.push(new Uint8Array([].concat(u32(0x02014b50),u16(20),u16(20),u16(0x0800),u16(0),u16(0),u16(0x21),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(off))),name);
    off+=lh.length+name.length+data.length;
  });
  var csize=central.reduce(function(s,p){return s+p.length},0);
  var end=new Uint8Array([].concat(u32(0x06054b50),u16(0),u16(0),u16(files.length),u16(files.length),u32(csize),u32(off),u16(0)));
  var all=parts.concat(central,[end]),len=all.reduce(function(s,p){return s+p.length},0),out=new Uint8Array(len),p=0;
  all.forEach(function(a){out.set(a,p);p+=a.length});return out;
}

/* ---------- подключение ---------- */
function init(){
  ensureDom();
  // Любая другая вкладка прячет раздел копий.
  document.addEventListener('click',function(e){var t=e.target.closest&&e.target.closest('#app .app-tabs > button');if(t&&t.id!=='tabBackup')hide()},true);
  if(typeof window.switchPage==='function'){var o=window.switchPage;window.switchPage=function(){hide();return o.apply(this,arguments)}}
  if(typeof window.bootApp==='function'){var ob=window.bootApp;window.bootApp=async function(p){var r=await ob.apply(this,arguments);applyAccess();return r}}
  var app=$('app');
  if(app&&window.MutationObserver)new MutationObserver(function(){applyAccess()}).observe(app,{attributes:true,attributeFilter:['class']});
  applyAccess();
}
window.__bardahlBackup={toXlsx:toXlsx};
init();
})();
