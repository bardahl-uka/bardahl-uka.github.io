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
