/* «Мой аккаунт» в разделе «Аккаунты» (только администратор).
   Можно менять только имя, почту и пароль. Роль, филиал, блокировку и удаление своего аккаунта — нельзя,
   чтобы не потерять доступ. Сервер: manage-accounts, действия self_get / self_update
   (смена почты или пароля — только с текущим паролем). */
(function(){
'use strict';
function $(id){return document.getElementById(id)}
function h(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function client(){try{return typeof db!=='undefined'&&db?db:null}catch(e){return null}}
function isAdm(){return document.body.classList.contains('is-admin')}
function say(m){try{if(typeof toast==='function'){toast(m);return}}catch(e){}var s=$('asStatus');if(s)s.textContent=m}
var me=null,loading=false,editing=false,busy=false;

async function call(action,payload){
  var c=client();if(!c)throw new Error('Нет соединения');
  var r=await c.functions.invoke('manage-accounts',{body:Object.assign({action:action},payload||{})});
  if(r.error){var m=r.error.message||'Ошибка запроса';try{var j=await r.error.context.json();if(j&&j.error)m=j.error}catch(e){}throw new Error(m)}
  return r.data||{};
}
function ensureCard(){
  var page=$('adminPage');if(!page)return null;
  var card=$('adminSelfCard');
  if(!card){card=document.createElement('div');card.id='adminSelfCard';card.className='card admin-card admin-self';page.insertBefore(card,page.firstChild)}
  return card;
}
function render(){
  var card=ensureCard();if(!card)return;
  if(!me){card.innerHTML='<h2>Мой аккаунт</h2><div class="small">'+(loading?'Загрузка…':'Не удалось загрузить')+'</div>';return}
  if(!editing){
    card.innerHTML='<h2>Мой аккаунт</h2><div class="admin-row"><div class="admin-main"><b>'+h(me.display_name)+'</b><small>'+h(me.email)+'</small><small class="admin-meta">Администратор</small></div>'+
      '<div class="admin-actions"><button type="button" class="secondary" id="asEdit">Изменить</button></div></div>';
    $('asEdit').onclick=function(){editing=true;render()};
    return;
  }
  card.innerHTML='<h2>Мой аккаунт</h2><div class="as-form">'+
    '<label>Фамилия и имя<input id="asName" autocomplete="name" value="'+h(me.display_name)+'"></label>'+
    '<label>Почта для входа<input id="asEmail" type="email" autocomplete="email" value="'+h(me.email)+'"></label>'+
    '<label>Новый пароль <span class="small">(необязательно, от 10 символов)</span><input id="asPass" type="password" autocomplete="new-password" placeholder="Оставьте пустым, чтобы не менять"></label>'+
    '<label id="asCurWrap" class="hidden">Текущий пароль <span class="small">(для смены почты или пароля)</span><input id="asCur" type="password" autocomplete="current-password"></label>'+
    '<div class="as-btns"><button type="button" class="secondary" id="asCancel">Отмена</button><button type="button" class="primary" id="asSave">Сохранить</button></div>'+
    '<div class="small" id="asStatus"></div></div>';
  var need=function(){var on=$('asPass').value.length>0||$('asEmail').value.trim().toLowerCase()!==String(me.email||'').toLowerCase();$('asCurWrap').classList.toggle('hidden',!on)};
  $('asPass').oninput=need;$('asEmail').oninput=need;
  $('asCancel').onclick=function(){editing=false;render()};
  $('asSave').onclick=save;
}
async function save(){
  if(busy)return;
  var name=$('asName').value.trim().replace(/\s+/g,' '),email=$('asEmail').value.trim().toLowerCase(),pass=$('asPass').value,cur=$('asCur').value;
  var changedSecure=pass.length>0||email!==String(me.email||'').toLowerCase();
  if(name.length<2)return say('Введите фамилию и имя');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return say('Проверьте почту');
  if(pass&&(pass.length<10||pass.length>128))return say('Новый пароль: от 10 до 128 символов');
  if(changedSecure&&!cur)return say('Введите текущий пароль');
  var btn=$('asSave');busy=true;btn.disabled=true;btn.textContent='Сохраняем…';
  try{
    await call('self_update',{display_name:name,email:email,password:pass,current_password:changedSecure?cur:''});
    me={display_name:name,email:email};editing=false;
    try{if(typeof profile!=='undefined'&&profile)profile.display_name=name}catch(e){}
    render();say(pass?'Сохранено. Новый пароль действует со следующего входа':'Изменения сохранены');
  }catch(e){say('Не удалось сохранить: '+(e.message||e));if(btn){btn.disabled=false;btn.textContent='Сохранить'}}
  finally{busy=false}
}
async function load(){
  if(loading)return;loading=true;render();
  try{var d=await call('self_get');me=d.me||null}catch(e){me=null}
  loading=false;render();
}
function check(){
  var page=$('adminPage');if(!page)return;
  var card=$('adminSelfCard');
  if(!isAdm()){if(card)card.remove();me=null;editing=false;return}
  if(!page.classList.contains('hidden')&&!me&&!loading)load();
}
function init(){
  var page=$('adminPage');if(!page)return;
  var mo=new MutationObserver(check);
  mo.observe(page,{attributes:true,attributeFilter:['class']});
  mo.observe(document.body,{attributes:true,attributeFilter:['class']});
  check();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
