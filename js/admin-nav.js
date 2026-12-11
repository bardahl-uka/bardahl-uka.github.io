/* Боковое меню администратора (как в Master Pro).
   Только для роли admin: ряд вкладок прячется, разделы открываются из меню слева.
   Меню ничего не делает само — оно нажимает те же кнопки вкладок, поэтому вся логика разделов остаётся прежней.
   Телефон: кнопка ☰ слева в шапке, меню выезжает. ПК: меню всегда открыто слева. */
(function(){
'use strict';
function $(id){return document.getElementById(id)}
var GROUPS=[['Работа',['tabOrders','tabQueue','tabSchedule','tabOil','tabPosts']],['Управление',['tabAccounts','tabEmployees','tabBackup']]];
var built=false,busy=false;

function on(){var app=$('app');return document.body.classList.contains('is-admin')&&!!app&&!app.classList.contains('hidden')}
function visible(t){return !!t&&!t.classList.contains('hidden')&&t.style.display!=='none'}
function prof(){try{return typeof profile!=='undefined'?profile:null}catch(e){return null}}

function build(){
  if(built)return;built=true;
  var burger=document.createElement('button');burger.type='button';burger.id='admBurger';burger.className='adm-burger';burger.setAttribute('aria-label','Меню');
  burger.innerHTML='<span></span><span></span><span></span>';
  burger.addEventListener('click',function(){document.body.classList.toggle('adm-open')});
  var shade=document.createElement('div');shade.id='admShade';shade.className='adm-shade';
  shade.addEventListener('click',close);
  var nav=document.createElement('nav');nav.id='admNav';nav.className='adm-nav';nav.setAttribute('aria-label','Разделы');
  nav.innerHTML='<div class="adm-brand"><img src="icon.svg?v=4" alt=""><div><b>BARDAHL</b><small>Панель администратора</small></div></div>'+
    '<div class="adm-groups" id="admGroups"></div><div class="adm-foot" id="admFoot"></div>';
  nav.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('button[data-tab]');if(!b)return;
    var t=$(b.dataset.tab);if(t)t.click();close();
  });
  document.body.appendChild(shade);document.body.appendChild(nav);document.body.appendChild(burger);
  document.addEventListener('keydown',function(e){if(e.key==='Escape')close()});
}
function close(){document.body.classList.remove('adm-open')}

function render(){
  if(busy)return;busy=true;
  try{
    var active=on();
    document.body.classList.toggle('adm-on',active);
    if(!active){close();return}
    build();
    var html='';
    GROUPS.forEach(function(g){
      var items=g[1].map($).filter(visible);if(!items.length)return;
      html+='<div class="adm-group"><div class="adm-gtitle">'+g[0]+'</div>';
      items.forEach(function(t){
        var icon='';try{icon=getComputedStyle(t).getPropertyValue('--tab-icon').trim()}catch(e){}
        var label=(t.textContent||'').trim();
        html+='<button type="button" class="adm-item'+(t.classList.contains('primary')?' active':'')+'" data-tab="'+t.id+'"'+
          (icon?' style="--i:'+icon.replace(/"/g,'&quot;')+'"':'')+'><span>'+label.replace(/[<>&]/g,'')+'</span></button>';
      });
      html+='</div>';
    });
    var box=$('admGroups');if(box.innerHTML!==html)box.innerHTML=html;
    var p=prof(),foot=p&&p.display_name?p.display_name+'<small>Администратор</small>':'Администратор';
    var f=$('admFoot');if(f.innerHTML!==foot)f.innerHTML=foot;
  }finally{busy=false}
}

function init(){
  var tabs=document.querySelector('#app .app-tabs');
  var mo=new MutationObserver(function(){render()});
  if(tabs)mo.observe(tabs,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style']});
  mo.observe(document.body,{attributes:true,attributeFilter:['class']});
  var app=$('app');if(app)mo.observe(app,{attributes:true,attributeFilter:['class']});
  render();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
