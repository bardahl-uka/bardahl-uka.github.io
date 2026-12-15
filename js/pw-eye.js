/* Кнопка-«глаз» в полях пароля: показать / скрыть вводимый пароль. */
(function(){
  var IDS=['loginPassword','newPassword','confirmPassword'];
  var OPEN='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var SHUT='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.4 10.4 0 0 1 12 19c-6.4 0-10-7-10-7a18.6 18.6 0 0 1 4.2-5.1M9.9 5.2A9.6 9.6 0 0 1 12 5c6.4 0 10 7 10 7a18.7 18.7 0 0 1-2.2 3.2M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="M2 2l20 20"/></svg>';
  function add(id){
    var inp=typeof id==='string'?document.getElementById(id):id;if(!inp||inp.dataset.eye)return;inp.dataset.eye='1';
    var wrap=document.createElement('span');wrap.className='pw-wrap';inp.parentNode.insertBefore(wrap,inp);wrap.appendChild(inp);
    var b=document.createElement('button');b.type='button';b.className='pw-eye';b.setAttribute('aria-label','Показать пароль');b.innerHTML=OPEN;
    b.addEventListener('mousedown',function(e){e.preventDefault()});
    b.addEventListener('click',function(){var show=inp.type==='password';inp.type=show?'text':'password';b.innerHTML=show?SHUT:OPEN;b.setAttribute('aria-label',show?'Скрыть пароль':'Показать пароль')});
    wrap.appendChild(b);
  }
  window.__pwEye=add;
  function run(){IDS.forEach(add)}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
})();
/* Комментарий к заказу: одна строка, растёт пока печатаешь, после ухода из поля снова одна строка. */
(function(){
  function fit(t){t.style.height='44px';if(t.scrollHeight>t.clientHeight+1)t.style.height=Math.min(t.scrollHeight+2,200)+'px'}
  function run(){var t=document.getElementById('workComment');if(!t||t.dataset.fit)return;t.dataset.fit='1';
    t.addEventListener('input',function(){fit(t)});t.addEventListener('focus',function(){fit(t)});t.addEventListener('blur',function(){t.style.height=''})}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
})();
