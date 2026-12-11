/* Боковое меню администратора (как в Master Pro).
   Только для роли admin: ряд вкладок прячется, разделы открываются из меню слева.
   Меню ничего не делает само — оно нажимает те же кнопки вкладок, поэтому вся логика разделов остаётся прежней.
   Телефон: кнопка ☰ слева в шапке, меню выезжает. ПК: меню всегда открыто слева.
   Включено у администратора по умолчанию; выключить на устройстве: …/?menu=0, вернуть: ?menu=1.
   Важно: классы меняем только если они реально другие — в Safari любая запись classList
   порождает событие MutationObserver, и без этой проверки страница зависала. */
(function(){
'use strict';
function $(id){return document.getElementById(id)}
var GROUPS=[['Работа',['tabOrders','tabQueue','tabSchedule','tabOil','tabPosts','tabChat']],['Управление',['tabAccounts','tabEmployees','tabBackup']]];
var built=false,queued=false;
var FLAG='bardahl-adm-nav';
try{var m=/[?&]menu=([01])/.exec(location.search);if(m){if(m[1]==='0')localStorage.setItem(FLAG,'0');else localStorage.removeItem(FLAG)}}catch(e){}
var off=false;
function enabled(){if(off)return false;try{return localStorage.getItem(FLAG)!=='0'}catch(e){return true}}
/* предохранитель: если меню вдруг начнёт перерисовываться без остановки — выключаем его, приложение работает с обычными вкладками */
var burst=0,burstAt=0;
function guard(){var t=Date.now();if(t-burstAt>2000){burstAt=t;burst=0}if(++burst>120){off=true;try{document.body.classList.remove('adm-on','adm-open')}catch(e){}return false}return true}
var WAS='bardahl-was-admin';
function remember(v){try{if(v)localStorage.setItem(WAS,'1');else localStorage.removeItem(WAS)}catch(e){}}
function wasAdmin(){try{return localStorage.getItem(WAS)==='1'}catch(e){return false}}
function setCls(name,want){var b=document.body,has=b.classList.contains(name);if(want&&!has)b.classList.add(name);else if(!want&&has)b.classList.remove(name)}

function on(){var app=$('app');return enabled()&&document.body.classList.contains('is-admin')&&!!app&&!app.classList.contains('hidden')}
function visible(t){return !!t&&!t.classList.contains('hidden')&&t.style.display!=='none'}
function prof(){try{return typeof profile!=='undefined'?profile:null}catch(e){return null}}

function build(){
  if(built)return;built=true;
  var burger=document.createElement('button');burger.type='button';burger.id='admBurger';burger.className='adm-burger';burger.setAttribute('aria-label','Меню');
  burger.innerHTML='<span></span><span></span><span></span>';
  burger.addEventListener('click',function(){setCls('adm-open',!document.body.classList.contains('adm-open'))});
  var shade=document.createElement('div');shade.id='admShade';shade.className='adm-shade';
  shade.addEventListener('click',close);
  var nav=document.createElement('nav');nav.id='admNav';nav.className='adm-nav';nav.setAttribute('aria-label','Разделы');
  nav.innerHTML='<div class="adm-brand"><img src="icon.svg?v=4" alt=""><div><b>BARDAHL</b><small>Control Center</small></div></div>'+
    '<div class="adm-groups" id="admGroups"></div><div class="adm-foot" id="admFoot"></div>';
  nav.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('button[data-tab]');if(!b)return;
    var t=$(b.dataset.tab);if(t)t.click();close();
  });
  document.body.appendChild(shade);document.body.appendChild(nav);document.body.appendChild(burger);
  document.addEventListener('keydown',function(e){if(e.key==='Escape')close()});
}
function close(){setCls('adm-open',false)}

function schedule(){if(queued)return;queued=true;(window.requestAnimationFrame||setTimeout)(function(){queued=false;render()})}
function render(){
  if(off||!guard())return;
  {
    var active=on(),app=$('app'),inApp=!!app&&!app.classList.contains('hidden'),b=document.body.classList;
    // запоминаем, что на этом устройстве заходит админ: тогда кнопка тем справа уже во время загрузки
    if(inApp){var adm=b.contains('is-admin');if(adm!==wasAdmin())remember(adm)}
    setCls('adm-boot',!inApp&&wasAdmin());
    setCls('adm-on',active);
    if(!active){close();return}
    build();
    var html='';
    GROUPS.forEach(function(g){
      var items=g[1].map($).filter(visible);if(!items.length)return;
      html+='<div class="adm-group"><div class="adm-gtitle">'+g[0]+'</div>';
      items.forEach(function(t){
        var icon='';try{icon=getComputedStyle(t).getPropertyValue('--tab-icon').trim()}catch(e){}
        var label='',cnt='';
        Array.prototype.forEach.call(t.childNodes,function(n){
          if(n.nodeType===3){label+=n.textContent;return}
          if(n.nodeType!==1)return;
          if(/badge|count/i.test(n.className||'')){if(!n.classList.contains('hidden')){var v=(n.textContent||'').trim();if(v&&v!=='0')cnt=v}}
          else label+=n.textContent;
        });
        label=label.trim();
        html+='<button type="button" class="adm-item'+(t.classList.contains('primary')?' active':'')+'" data-tab="'+t.id+'"'+
          (icon?' style="--i:'+icon.replace(/"/g,'&quot;')+'"':'')+'><span>'+label.replace(/[<>&]/g,'')+'</span>'+(cnt?'<em class="adm-badge">'+cnt.replace(/[<>&]/g,'')+'</em>':'')+'</button>';
      });
      html+='</div>';
    });
    var box=$('admGroups');if(box.innerHTML!==html)box.innerHTML=html;
    var foot='BARDAHL · SERVICE PLATFORM · © '+new Date().getFullYear();
    var f=$('admFoot');if(f.innerHTML!==foot)f.innerHTML=foot;
  }
}

function init(){
  var tabs=document.querySelector('#app .app-tabs');
  var mo=new MutationObserver(schedule);
  if(tabs)mo.observe(tabs,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style']});
  mo.observe(document.body,{attributes:true,attributeFilter:['class']});
  var app=$('app');if(app)mo.observe(app,{attributes:true,attributeFilter:['class']});
  render();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
