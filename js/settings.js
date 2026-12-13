/* «Настройки» для мастера (пилот: feature_users 'settings'). Кнопка палитры в шапке становится шестерёнкой,
   а «Тема и фон» открывается из настроек. Разделы: аккаунт, уведомления, оформление, очередь, о приложении. */
(function(){
  var on=false,opened=false,sheet=null,uid=null,bootTries=0;
  function $(id){return document.getElementById(id)}
  function P(){try{return profile}catch(e){return null}}
  function D(){try{return db}catch(e){return null}}
  function LS(k,v){try{if(v===undefined)return localStorage.getItem(k);if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)}catch(e){return null}}
  function key(k){return 'bardahl-set-'+k+'-'+(uid||'')}
  function say(m){try{toast(m)}catch(e){alert(m)}}
  var GEAR='<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';

  // Размер шрифта применяется сразу при загрузке (до входа), если его выбирали на этом телефоне.
  if(LS('bardahl-set-font')==='large')document.documentElement.classList.add('fs-large');

  function paletteBtn(){return $('bardahl-palette-button')}
  function gearize(){var b=paletteBtn();if(!b||!on)return;if(b.dataset.gear!=='1'){b.dataset.gear='1';b.dataset.oldHtml=b.innerHTML;b.innerHTML=GEAR;b.setAttribute('aria-label','Настройки');b.title='Настройки'}}
  document.addEventListener('click',function(e){
    if(!on)return;var b=paletteBtn();if(!b||!b.contains(e.target))return;
    if(b.dataset.passPalette==='1'){b.dataset.passPalette='';return}
    e.preventDefault();e.stopImmediatePropagation();openSheet();
  },true);
  function openPalette(){var b=paletteBtn();if(!b)return;closeSheet();b.dataset.passPalette='1';setTimeout(function(){b.click()},60)}

  async function boot(){
    var p=P(),d=D();
    if(!p||!d){if(++bootTries<240)setTimeout(boot,500);return}
    uid=p.user_id;
    try{var r=await d.rpc('my_features');on=!r.error&&Array.isArray(r.data)&&r.data.indexOf('settings')>=0&&p.role==='master'}catch(e){on=false}
    if(!on)return;
    document.body.classList.add('has-settings');gearize();setTimeout(gearize,1500);
    applyDefaultBranch();
    var jb=$('joinBtn');if(jb)jb.addEventListener('click',function(){setTimeout(applyFavBox,80);setTimeout(applyFavBox,400)});
  }

  // ---------- Очередь ----------
  function positioned(){try{var p=P();return !!(snapshot&&snapshot.members.some(function(m){return m.user_id===p.user_id&&m.position!=null}))}catch(e){return false}}
  function applyDefaultBranch(){
    var def=Number(LS(key('branch'))||0);if(!def)return;
    var today=new Date().toISOString().slice(0,10);if(LS(key('branch-day'))===today)return;
    var tries=0;(function wait(){var s;try{s=snapshot}catch(e){s=null}
      if(!s){if(++tries<40)setTimeout(wait,500);return}
      LS(key('branch-day'),today);
      try{if(!positioned()&&def!==queueBranch)selectAppBranch(def)}catch(e){}
    })();
  }
  function applyFavBox(){
    var fav=LS(key('box')),s=$('boxSelect');if(!fav||!s||s.value)return;
    var o=[].slice.call(s.options).find(function(x){return x.value===fav&&!x.disabled});
    if(o){s.value=fav;s.dispatchEvent(new Event('change',{bubbles:true}))}
  }

  // ---------- Лист настроек ----------
  function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e}
  function card(title){var c=el('div','st-card');c.appendChild(el('div','st-h',title));return c}
  function sw(label,checked,onchange){var r=el('label','st-row');r.appendChild(el('span','',label));var i=el('input');i.type='checkbox';i.className='st-sw';i.checked=checked;i.onchange=function(){onchange(i.checked,i)};r.appendChild(i);return {row:r,input:i}}
  function btn(text,cls,fn){var b=el('button','st-btn '+(cls||''),text);b.type='button';b.onclick=fn;return b}
  function closeSheet(){if(sheet){sheet.remove();sheet=null}opened=false;document.body.classList.remove('st-open');gearize()}
  function openSheet(){
    if(opened)return;opened=true;document.body.classList.add('st-open');
    sheet=el('div','st-sheet');sheet.id='bdSettings';
    var top=el('div','st-top');top.appendChild(el('div','st-title','Настройки'));top.appendChild(btn('✕','st-x',closeSheet));sheet.appendChild(top);
    var body=el('div','st-body');sheet.appendChild(body);
    body.appendChild(accountCard());body.appendChild(notifyCard());body.appendChild(lookCard());body.appendChild(queueCard());body.appendChild(aboutCard());
    document.body.appendChild(sheet);
  }

  function accountCard(){
    var c=card('👤 Мой аккаунт'),p=P();
    c.appendChild(el('div','st-sub',(p&&p.display_name||'')));
    var f=el('div','st-form');
    function inp(id,ph){var l=el('label','st-l',ph);l.htmlFor=id;var i=el('input');i.id=id;i.type='password';i.autocomplete=id==='stCur'?'current-password':'new-password';f.appendChild(l);f.appendChild(i);try{window.__pwEye&&window.__pwEye(i)}catch(e){}return i}
    c.appendChild(f);
    var cur=inp('stCur','Текущий пароль'),n1=inp('stNew','Новый пароль (не меньше 10 символов)'),n2=inp('stNew2','Повторите новый пароль');
    var go=btn('Сменить пароль','primary',async function(){
      var d=D();if(!cur.value)return say('Введите текущий пароль');if(n1.value.length<10)return say('Новый пароль — не меньше 10 символов');if(n1.value!==n2.value)return say('Новые пароли не совпадают');if(n1.value===cur.value)return say('Новый пароль совпадает с текущим');
      go.disabled=true;go.textContent='Проверяем…';
      try{var u=await d.auth.getUser();var email=u.data&&u.data.user&&u.data.user.email;
        var chk=await d.auth.signInWithPassword({email:email,password:cur.value});if(chk.error)throw new Error('Текущий пароль неверный');
        var up=await d.auth.updateUser({password:n1.value});if(up.error)throw up.error;
        cur.value=n1.value=n2.value='';say('Пароль изменён')}
      catch(e){say('Не удалось: '+(e.message||e))}finally{go.disabled=false;go.textContent='Сменить пароль'}
    });c.appendChild(go);
    c.appendChild(btn('Выйти на всех устройствах','st-danger',async function(){
      if(!confirm('Выйти из аккаунта на всех телефонах и компьютерах?'))return;
      try{await D().auth.signOut({scope:'global'})}catch(e){}location.reload();
    }));
    return c;
  }

  function notifyCard(){
    var c=card('🔔 Уведомления');
    var perm=(window.Notification&&Notification.permission)||'нет';
    c.appendChild(el('div','st-sub',perm==='granted'?'Уведомления на этом телефоне разрешены':perm==='denied'?'Уведомления запрещены в настройках телефона':'Уведомления ещё не разрешены'));
    var g=sw('Чат «Общий»',true,save),t=sw('Чат «🛠 Инструменты»',true,save);
    c.appendChild(g.row);c.appendChild(t.row);
    c.appendChild(el('div','st-note','Масло и фотоотчёт — рабочие уведомления, они приходят всегда.'));
    g.input.disabled=t.input.disabled=true;
    D().rpc('notify_prefs_get').then(function(r){if(!r.error&&r.data){g.input.checked=r.data.chat_general!==false;t.input.checked=r.data.chat_tools!==false}g.input.disabled=t.input.disabled=false});
    async function save(){g.input.disabled=t.input.disabled=true;var r=await D().rpc('notify_prefs_set',{p_chat_general:g.input.checked,p_chat_tools:t.input.checked});g.input.disabled=t.input.disabled=false;say(r.error?'Не сохранилось: '+r.error.message:'Сохранено')}
    var tb=btn('Проверить уведомление','',async function(){
      tb.disabled=true;try{var r=await D().functions.invoke('test-push',{body:{}});
        if(r.error)throw r.error;var x=r.data||{};
        say(x.sent?'Отправлено — уведомление придёт через несколько секунд':'Этот телефон не подписан на уведомления. Разрешите уведомления для приложения.')}
      catch(e){say('Не получилось: '+(e.message||e))}finally{setTimeout(function(){tb.disabled=false},20000)}
    });c.appendChild(tb);return c;
  }

  function lookCard(){
    var c=card('🎨 Оформление');
    c.appendChild(btn('Тема и фон','',openPalette));
    var r=sw('Крупный шрифт',document.documentElement.classList.contains('fs-large'),function(v){document.documentElement.classList.toggle('fs-large',v);LS('bardahl-set-font',v?'large':null)});
    c.appendChild(r.row);return c;
  }

  function queueCard(){
    var c=card('🚗 Очередь');
    var l1=el('label','st-l','Филиал при запуске');var s1=el('select');s1.innerHTML='<option value="">Как в графике</option><option value="1">Металлургов</option><option value="2">КШТ</option>';s1.value=LS(key('branch'))||'';
    s1.onchange=function(){LS(key('branch'),s1.value||null);LS(key('branch-day'),null);say('Сохранено')};
    var l2=el('label','st-l','Любимый бокс');var s2=el('select');var o='<option value="">Не выбран</option>';for(var i=1;i<=8;i++)o+='<option value="'+i+'">№ '+i+'</option>';s2.innerHTML=o;s2.value=LS(key('box'))||'';
    s2.onchange=function(){LS(key('box'),s2.value||null);say('Сохранено')};
    c.appendChild(l1);c.appendChild(s1);c.appendChild(l2);c.appendChild(s2);
    c.appendChild(el('div','st-note','Филиал выбирается при первом открытии за день, если вы ещё не в очереди. Любимый бокс подставляется, когда нажимаете «Встать в очередь», если он свободен.'));
    return c;
  }

  function aboutCard(){
    var c=card('ℹ️ О приложении');var v=el('div','st-sub','Версия: …');c.appendChild(v);
    if(window.caches)caches.keys().then(function(k){var n=k.find(function(x){return x.indexOf('bardahl-combined-')===0});v.textContent='Версия: '+(n?n.replace('bardahl-combined-',''):'—')});
    c.appendChild(btn('Обновить приложение','',async function(){
      if(!confirm('Загрузить свежую версию приложения? Вы останетесь в аккаунте.'))return;
      try{if('serviceWorker' in navigator){var reg=await navigator.serviceWorker.getRegistration();if(reg)await reg.update()}
        if(window.caches){var ks=await caches.keys();await Promise.all(ks.filter(function(x){return x!=='bardahl-meta'}).map(function(x){return caches.delete(x)}))}}catch(e){}
      location.reload();
    }));
    return c;
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
