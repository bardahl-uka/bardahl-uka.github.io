/* Нижние вкладки на телефоне (как в приложениях iPhone) и сжимающаяся шапка.
   Панель ничего не делает сама — нажимает те же кнопки вкладок, вся логика разделов прежняя.
   Все вкладки в одной панели, порядок как был сверху. У админа своё боковое меню — панели нет.
   Safari: классы меняем только если они реально другие, перерисовка — раз в кадр и только при изменениях. */
(function(){
'use strict';
var PRI=['tabOrders','tabQueue','tabChat','tabOil','tabSchedule','tabEmployees','tabPosts','tabAccounts','tabBackup'];
var MAX=99,bar=null,sheet=null,queued=false,lastSig='';
var MORE_ICON='url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 24 24%27%3E%3Ccircle cx=%275%27 cy=%2712%27 r=%272.4%27/%3E%3Ccircle cx=%2712%27 cy=%2712%27 r=%272.4%27/%3E%3Ccircle cx=%2719%27 cy=%2712%27 r=%272.4%27/%3E%3C/svg%3E")';
function $(id){return document.getElementById(id)}
function setCls(n,on){var b=document.body,h=b.classList.contains(n);if(on&&!h)b.classList.add(n);else if(!on&&h)b.classList.remove(n)}
function phone(){return !(window.matchMedia&&matchMedia('(min-width:1024px) and (hover:hover) and (pointer:fine)').matches)}
// Все вкладки помещаются в панель, в том же порядке, что был сверху (без «Ещё»).
function tabs(){var all=[].slice.call(document.querySelectorAll('#app .app-tabs > button'));
  return all.filter(function(t){return !t.classList.contains('hidden')&&t.style.display!=='none'})
  .map(function(t){var o=0;try{o=parseInt(getComputedStyle(t).order,10)||0}catch(e){}return {t:t,o:o,i:all.indexOf(t)}})
  .sort(function(a,b){return a.o-b.o||a.i-b.i}).map(function(x){return x.t})}
function info(t){
  var label='',cnt='';
  [].forEach.call(t.childNodes,function(n){if(n.nodeType===3)label+=n.textContent;else if(n.nodeType===1){if(/badge/.test(n.className||'')){if(!n.classList.contains('hidden')){var v=n.textContent.trim();if(v&&v!=='0')cnt=v}}else label+=n.textContent}});
  label=label.trim().replace('Учёт работ','Работы').replace('Фотоотчёт','Фото');
  var ic='';try{ic=getComputedStyle(t).getPropertyValue('--tab-icon').trim()}catch(e){}
  return {id:t.id,label:label,cnt:cnt,on:t.classList.contains('primary'),icon:ic};
}
function btn(i){return '<button type="button" class="tb-item'+(i.on?' on':'')+'" data-tab="'+i.id+'" style="--i:'+String(i.icon).replace(/"/g,'&quot;')+'"><span>'+i.label.replace(/[<>&]/g,'')+'</span>'+(i.cnt?'<em>'+i.cnt.replace(/[<>&]/g,'')+'</em>':'')+'</button>'}
function closeMore(){if(sheet){sheet.remove();sheet=null}}
function render(){
  queued=false;
  var app=$('app'),ts=tabs();
  var bc=document.body.classList;
  // только мастера и руководитель (у админа боковое меню, у менеджеров и бухгалтера свой экран)
  var on=phone()&&!!app&&!app.classList.contains('hidden')&&!bc.contains('adm-on')&&!bc.contains('is-admin')&&!bc.contains('is-manager')&&!bc.contains('is-accountant')&&ts.length>=2;
  setCls('tb-on',on);
  // пилот: меню-«капсула» как в Instagram — пока только Мануйлов
  var ig=false;try{ig=on&&typeof profile!=='undefined'&&profile&&profile.user_id==='c251937e-f168-4492-8e2c-124ce4fd10af'}catch(e){}
  setCls('tb-ig',ig);
  if(!on){if(bar)bar.style.display='none';closeMore();return}
  var list=ts.map(info),main=list.length>MAX?list.slice(0,MAX-1):list,rest=list.length>MAX?list.slice(MAX-1):[];
  var html=main.map(btn).join('');
  if(rest.length){var n=rest.reduce(function(a,i){return a+(+i.cnt||0)},0),act=rest.some(function(i){return i.on});
    html+='<button type="button" class="tb-item'+(act?' on':'')+'" data-more="1" style="--i:'+MORE_ICON.replace(/"/g,'&quot;')+'"><span>Ещё</span>'+(n?'<em>'+n+'</em>':'')+'</button>'}
  if(!bar){bar=document.createElement('nav');bar.className='tb-bar';bar.setAttribute('aria-label','Разделы');document.body.appendChild(bar);
    bar.addEventListener('click',onClick)}
  bar.style.display='';bar.setAttribute('data-n',String(main.length+(rest.length?1:0)));
  if(html!==lastSig){lastSig=html;bar.innerHTML=html}
  if(sheet){var box=sheet.querySelector('.box'),h2=rest.map(btn).join('');if(box.innerHTML!==h2)box.innerHTML=h2}
  bar._rest=rest;
}
function onClick(e){
  var b=e.target.closest&&e.target.closest('button');if(!b)return;
  if(b.dataset.more){if(sheet){closeMore();return}
    sheet=document.createElement('div');sheet.className='tb-more-sheet';sheet.innerHTML='<div class="box">'+(bar._rest||[]).map(btn).join('')+'</div>';
    sheet.addEventListener('click',function(ev){var x=ev.target.closest&&ev.target.closest('button[data-tab]');if(x)go(x.dataset.tab);else if(ev.target===sheet)closeMore()});
    document.body.appendChild(sheet);return}
  if(b.dataset.tab)go(b.dataset.tab);
}
function go(id){closeMore();var t=$(id);if(t)t.click();try{window.scrollTo({top:0,behavior:'instant'})}catch(e){window.scrollTo(0,0)}schedule()}
function schedule(){if(queued)return;queued=true;(window.requestAnimationFrame||setTimeout)(render)}
/* шапка: сжимается при прокрутке */
var compact=false;
// с запасом: сжимаем после 90px, разжимаем только у самого верха — иначе шапка «рябит»
// (сжатие сдвигает страницу и снова пересекает порог)
var lockUntil=0;
/* капсула (пилот tb-ig): листаешь вниз — уменьшается, вверх или у самого верха — обычная, как в Instagram */
var lastY=0,shrink=false;
function igScroll(y){if(!document.body.classList.contains('tb-ig')){if(shrink){shrink=false;setCls('tb-shrink',false)}lastY=y;return}
  var d=y-lastY,s=shrink;if(y<40)s=false;else if(d>8)s=true;else if(d<-8)s=false;
  if(Math.abs(d)>8||y<40)lastY=y;if(s!==shrink){shrink=s;setCls('tb-shrink',s)}}
function onScroll(){igScroll(window.scrollY);if(!document.body.classList.contains('tb-on'))return;var y=window.scrollY,now=Date.now();if(now<lockUntil)return;
  var c=compact?y>4:y>90;if(c!==compact){compact=c;lockUntil=now+350;setCls('hdr-compact',c)}}
/* клавиатура открыта — панель прячем (как в iPhone) */
function onFocus(e){var t=e.target;var kb=!!t&&/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)&&!/^(button|checkbox|radio|file|submit)$/.test(t.type||'');setCls('kb-open',kb&&e.type==='focusin')}
function init(){
  var tabsEl=document.querySelector('#app .app-tabs');
  var mo=new MutationObserver(schedule);
  if(tabsEl)mo.observe(tabsEl,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','style']});
  var app=$('app');if(app)mo.observe(app,{attributes:true,attributeFilter:['class']});
  mo.observe(document.body,{attributes:true,attributeFilter:['class']});
  window.addEventListener('scroll',onScroll,{passive:true});
  window.addEventListener('resize',schedule);
  document.addEventListener('focusin',onFocus);document.addEventListener('focusout',onFocus);
  schedule();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
