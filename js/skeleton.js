// Скелетон: серые полоски-заготовки, пока грузятся данные (вместо «Загрузка…»).
function bdSkel(n,card){
  n=n||4;var r='';
  for(var i=0;i<n;i++)r+='<div class="sk-row"><i class="sk sk-ava"></i><div class="sk-lines"><i class="sk" style="width:'+(62+(i*17)%30)+'%"></i><i class="sk" style="width:'+(34+(i*23)%28)+'%"></i></div></div>';
  return (card===false?'<div class="bd-skel"':'<div class="card bd-skel"')+' role="status" aria-label="Загрузка">'+r+'</div>';
}
window.bdSkel=bdSkel;
