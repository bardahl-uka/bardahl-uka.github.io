(function(){
  function init(){
    var input=document.getElementById('reportDate');
    var output=document.getElementById('reportDateDisplay');
    if(!input||!output)return;
    function update(){
      var parts=(input.value||'').split('-').map(Number);
      if(parts.length===3&&parts.every(Number.isFinite)){
        output.textContent=String(parts[2]).padStart(2,'0')+'.'+String(parts[1]).padStart(2,'0')+'.'+parts[0];
      }else output.textContent='Выбрать дату';
    }
    input.addEventListener('change',update);
    input.addEventListener('input',update);
    update();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
  else init();
})();
/* Дата у руководителя/админа (#leaderDate): показываем как 15.12.2026 поверх обычного поля выбора даты. */
(function(){
  function fmt(v){var p=(v||'').split('-');return p.length===3?p[2]+'.'+p[1]+'.'+p[0]:'Выбрать дату'}
  function init(){
    var inp=document.getElementById('leaderDate');if(!inp||inp.dataset.fmt)return;inp.dataset.fmt='1';
    var wrap=document.createElement('div');wrap.className='ld-wrap';inp.parentNode.insertBefore(wrap,inp);wrap.appendChild(inp);
    var out=document.createElement('span');out.className='ld-display';out.setAttribute('aria-hidden','true');wrap.appendChild(out);
    function upd(){var t=fmt(inp.value);if(out.textContent!==t)out.textContent=t}
    inp.addEventListener('change',upd);inp.addEventListener('input',upd);inp.addEventListener('blur',upd);document.addEventListener('visibilitychange',upd);upd();setTimeout(upd,500);setTimeout(upd,2000);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
/* «Топ услуг» и «Мои рекорды» у мастера — в одну строку (как у руководителя); открытый — на всю ширину сверху. */
(function(){
  function init(){
    var box=document.getElementById('masterReportControls');if(!box||box.querySelector('.master-lr-pair'))return;
    var top=box.querySelector('details.master-top-services'),rec=[].slice.call(box.querySelectorAll('details.master-records-area')).filter(function(d){return !d.classList.contains('master-top-services')})[0];
    if(!top||!rec)return;
    var pair=document.createElement('div');pair.className='master-lr-pair';top.parentNode.insertBefore(pair,top);pair.appendChild(top);pair.appendChild(rec);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
/* История заказов (#historyDate): дата как 15.12.2026, месяц как 12.2026 (год — как есть). Поле создаётся и меняется
   приложением, поэтому проверяем его раз в 0,7 с и только когда вкладка открыта; меняем текст, только если он другой. */
(function(){
  function fmt(inp){var v=inp.value||'',p=v.split('-');if(inp.type==='date'&&p.length===3)return p[2]+'.'+p[1]+'.'+p[0];if(inp.type==='month'&&p.length===2)return p[1]+'.'+p[0];return null}
  function tick(){
    if(document.hidden)return;var inp=document.getElementById('historyDate');if(!inp)return;
    var wrap=inp.parentNode;if(!wrap.classList||!wrap.classList.contains('hd-wrap')){wrap=document.createElement('div');wrap.className='hd-wrap';inp.parentNode.insertBefore(wrap,inp);wrap.appendChild(inp);var o=document.createElement('span');o.className='hd-display';o.setAttribute('aria-hidden','true');wrap.appendChild(o)}
    var out=wrap.querySelector('.hd-display'),t=fmt(inp),on=t!==null&&!inp.disabled;
    if(wrap.classList.contains('on')!==on)wrap.classList.toggle('on',on);
    if(on&&out.textContent!==t)out.textContent=t;
  }
  document.addEventListener('change',function(e){if(e.target&&e.target.id==='historyDate')tick()},true);
  document.addEventListener('input',function(e){if(e.target&&e.target.id==='historyDate')tick()},true);
  setInterval(tick,700);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',tick);else tick();
})();
