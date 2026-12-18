// «Нет связи»: плашка сверху и очередь отправки. Записи без фото (заказы, бочки, списания)
// сохраняются на телефоне и уходят сами, когда появится интернет.
(function(){
  var KEY='bardahl-outbox-v1',senders={},flushing=false;
  function uid(){try{return (typeof profile!=='undefined'&&profile&&profile.user_id)||''}catch(e){return ''}}
  function all(){try{return JSON.parse(localStorage.getItem(KEY)||'[]')||[]}catch(e){return []}}
  function save(a){try{localStorage.setItem(KEY,JSON.stringify(a))}catch(e){}}
  function mine(){var u=uid();return all().filter(function(x){return x.uid===u})}
  function isNetErr(e){var m=String((e&&(e.message||e.details))||e||'');return !navigator.onLine||/failed to fetch|load failed|networkerror|network request failed|fetch|сеть/i.test(m)}
  function word(n){var a=n%10,b=n%100;return a===1&&b!==11?'запись':a>=2&&a<=4&&(b<10||b>=20)?'записи':'записей'}
  function bar(){
    var el=document.getElementById('bdOffline');
    if(!el){el=document.createElement('div');el.id='bdOffline';el.setAttribute('role','status');el.hidden=true;var m=document.querySelector('main');if(!m)return;m.insertBefore(el,m.firstChild)}
    var off=!navigator.onLine,n=uid()?mine().length:0;
    if(!off&&!n){el.hidden=true;return}
    el.hidden=false;el.className=off?'bd-off':'bd-off bd-off-send';
    el.innerHTML='<b>'+(off?'📶 Нет связи':'⏳ Отправляем…')+'</b><small>'+(n?(off?'ждут отправки: ':'осталось: ')+n+' '+word(n)+' — отправим сами, когда появится интернет':'записи без фото сохраним и отправим сами, когда появится интернет')+'</small>';
  }
  async function flush(){
    if(flushing||!navigator.onLine||!uid())return;flushing=true;
    try{
      var list=mine(),sent=0;
      for(var i=0;i<list.length;i++){
        var it=list[i],fn=senders[it.type];if(!fn)continue;
        try{var ok=await fn(it.data);if(ok===false)break}catch(e){if(isNetErr(e))break;console.error('outbox',e)}
        save(all().filter(function(x){return x.id!==it.id}));sent++;bar();
      }
      if(sent&&typeof toast==='function')toast('Отправлено из очереди: '+sent+' '+word(sent));
    }finally{flushing=false;bar()}
  }
  window.bdOutbox={
    add:function(type,data){var a=all();a.push({id:Date.now()+'-'+Math.random().toString(36).slice(2,7),uid:uid(),type:type,data:data,at:new Date().toISOString()});save(a);bar()},
    register:function(type,fn){senders[type]=fn;setTimeout(flush,1500)},
    count:function(type){return mine().filter(function(x){return !type||x.type===type}).length},
    list:function(type){return mine().filter(function(x){return !type||x.type===type})},
    isNetErr:isNetErr,flush:flush,bar:bar
  };
  // Заказ (Учёт работ): db, profile, loadWorkOrders — из app.js.
  senders.order=async function(p){
    if(typeof db==='undefined'||!db||typeof profile==='undefined'||!profile)return false;
    var r=await db.from('work_orders').insert(p);if(r.error)throw r.error;
    setTimeout(function(){try{Promise.resolve(loadWorkOrders()).catch(function(){})}catch(e){}},0);return true;
  };
  window.addEventListener('online',function(){bar();flush()});
  window.addEventListener('offline',bar);
  document.addEventListener('visibilitychange',function(){if(!document.hidden){bar();flush()}});
  setInterval(function(){if(mine().length)flush()},30000);
  setTimeout(bar,2000);
})();
