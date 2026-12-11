/* После уведомления открыть то, что требует внимания.
   Service worker запоминает раздел (кэш bardahl-meta, ключ __pending-open), когда пришёл push, а приложение
   не на экране, и когда нажали на уведомление. Здесь при открытии/возврате в приложение читаем и открываем:
   чат — нужный филиал и раздел, масло — «Ждут ответа». Если приложение уже на экране — ничего не дёргаем. */
(function(){
'use strict';
if(!('caches' in window))return;
var KEY=new URL('__pending-open',location.href).href,busy=false;
function ready(){var app=document.getElementById('app');try{return !!app&&!app.classList.contains('hidden')&&typeof profile!=='undefined'&&!!profile}catch(e){return false}}
function go(url){
  var tab=(/[?&]tab=(\w+)/.exec(url)||[])[1];
  if(tab==='chat'&&window.__bardahlOpenChat)return window.__bardahlOpenChat((/[?&]b=(\d)/.exec(url)||[])[1],(/[?&]c=(\w+)/.exec(url)||[])[1]);
  if(tab==='oil'&&window.__bardahlOpenOil)return window.__bardahlOpenOil();
  if(tab==='posts'&&window.__bardahlOpenPosts)return window.__bardahlOpenPosts((/[?&]b=(\d)/.exec(url)||[])[1]);
  return false;
}
async function check(){
  if(busy||!ready())return;busy=true;
  try{
    var c=await caches.open('bardahl-meta'),r=await c.match(KEY);if(!r)return;
    var j=null;try{j=await r.json()}catch(e){}
    await c.delete(KEY);
    if(j&&j.url&&Date.now()-j.t<24*3600e3)go(j.url);
  }catch(e){}finally{busy=false}
}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')setTimeout(check,350)});
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',function(ev){if(ev.data&&ev.data.type==='check-open')setTimeout(check,100)});
var app=document.getElementById('app');
if(app&&window.MutationObserver)new MutationObserver(function(){if(!app.classList.contains('hidden'))setTimeout(check,600)}).observe(app,{attributes:true,attributeFilter:['class']});
setTimeout(check,1500);
})();
