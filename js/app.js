const SUPABASE_URL="https://tbkzbypuxrgqwpledwuk.supabase.co";
const SUPABASE_ANON_KEY="sb_publishable_L0SBuwAZcRRah4vFoeEzbg_PryMDaJ0";
const BRANCH_2_MASTERS=["Данилов","Агеев","Шумуляев","Титов","Тюрин","Белоусов","Романов"];
const MASTERS=["Мануйлов","Басаров","Ударцев","Омеленчук","Драгункин","Шатаев","Овчинников","Новолодский","Афанасьев","Гость"];
MASTERS.push(...BRANCH_2_MASTERS);
const MANAGER="Менеджер", LEADER="Руководитель", SERVICES=["АКПП","Антифриз","Халдекс"];
let queueBranch=1,statsBranch='all',queueLoadVersion=0;
let db=null,me="",role="",isManager=false,isLeader=false,isAdmin=false,profile=null,snapshot=null,selectedServices=[],positionEditorOpen=false;
const $=id=>document.getElementById(id);
function toast(msg){$("toast").textContent=msg;$("toast").style.display="block";clearTimeout(toast.t);toast.t=setTimeout(()=>$("toast").style.display="none",3200)}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function connect(){if(!window.supabase){$("notice").textContent="Не загрузилась библиотека Supabase. Проверьте интернет и обновите страницу.";$("notice").classList.remove("hidden");$("loginCard").classList.remove("hidden");return false}if(!db)db=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});return true}
// Refresh an expired access token once before retrying a failed read.
let sessionRefreshPromise=null;
function isExpiredJwtError(error){return /(?:jwt\s+expired|token\s+(?:has\s+)?expired|invalid\s+jwt)/i.test(String(error?.message||error||''))}
async function refreshExpiredSession(){
 if(!db)return false;
 if(!sessionRefreshPromise)sessionRefreshPromise=(async()=>{
  try{const {data,error}=await db.auth.refreshSession();return !error&&!!data?.session?.access_token}
  catch(e){return false}
 })().finally(()=>{sessionRefreshPromise=null});
 return sessionRefreshPromise;
}
async function getProfile(){let {data:{user},error:userError}=await db.auth.getUser();if(userError&&isExpiredJwtError(userError)&&await refreshExpiredSession())({data:{user},error:userError}=await db.auth.getUser());if(userError)throw new Error('Не удалось проверить сессию: '+userError.message);if(!user)throw new Error('Сессия не найдена. Войдите снова.');const r=await db.from('user_profiles').select('user_id,display_name,role,must_change_password,email,branch_id,queue_branch_id,is_active,deleted_at').eq('user_id',user.id).single();if(r.error)throw new Error('Профиль не настроен. Администратор должен добавить вашу учётную запись в user_profiles.');if(r.data.is_active===false||r.data.deleted_at){await db.auth.signOut();throw new Error('Доступ к BARDAHL отключён. Обратитесь к руководителю.')}return r.data}
async function login(){if(!await connect())return;const email=$("loginEmail").value.trim(),password=$("loginPassword").value;if(!email||!password)return toast('Введите логин/email и пароль');const b=$('loginBtn');b.disabled=true;b.textContent='Проверяем…';try{const {error}=await db.auth.signInWithPassword({email,password});if(error)throw error;profile=await getProfile();if(profile.must_change_password){$('loginCard').classList.add('hidden');$('passwordChangeCard').classList.remove('hidden');$('newPassword').focus();return}await bootApp(profile)}catch(e){toast('Не удалось войти: '+(e.message||String(e)))}finally{b.disabled=false;b.textContent='Войти'}}
async function changeFirstPassword(){const p=$('newPassword').value,c=$('confirmPassword').value;if(p.length<10)return toast('Пароль должен содержать не менее 10 символов');if(p!==c)return toast('Пароли не совпадают');const b=$('changePasswordBtn');b.disabled=true;try{const {error}=await db.auth.updateUser({password:p});if(error)throw error;const r=await db.rpc('complete_password_change');if(r.error)throw r.error;profile.must_change_password=false;$('passwordChangeCard').classList.add('hidden');$('newPassword').value='';$('confirmPassword').value='';toast('Пароль изменён');await bootApp(profile)}catch(e){toast('Не удалось сменить пароль: '+e.message)}finally{b.disabled=false}}
async function bootApp(p){if(p&&p.role==='accountant'){if(window.bootAccountant)return window.bootAccountant(p);window.__pendingAccountant=p;return}continuityReady=false;profile=p;const savedContinuity=readContinuity(p.user_id);queueBranch=p.role==='manager'?p.branch_id:(p.queue_branch_id||p.branch_id||1);if(p.role==='leader'||p.role==='admin'){try{const saved=Number(localStorage.getItem('bardahl-leader-branch-'+p.user_id));if(BRANCHES[saved])queueBranch=saved}catch(e){}}statsBranch=String(queueBranch);if(p.role==='leader'||p.role==='admin'){try{const saved=localStorage.getItem('bardahl-leader-stats-'+p.user_id);if(saved==='all'||BRANCHES[Number(saved)])statsBranch=saved}catch(e){}}isAdmin=p.role==='admin';if(isAdmin){const sb=await db.rpc('set_queue_branch',{p_branch_id:queueBranch});if(sb.error)setTimeout(()=>toast('Филиал очереди не синхронизирован: '+sb.error.message),600);else p.queue_branch_id=queueBranch}setupBranchControls(p);me=p.display_name;role=isAdmin?'leader':p.role;isManager=role==='manager';isLeader=role==='leader';document.body.classList.toggle('is-staff',isLeader||isManager);document.body.classList.toggle('is-manager',isManager);document.body.classList.toggle('is-leader',isLeader);document.body.classList.toggle('is-admin',isAdmin);if(isManager&&/^(mobile1)$/.test(document.body.getAttribute('data-bg-style')||'')){const o=document.querySelector('.bardahl-theme-option[data-style="classic"]');if(o)o.click()}if(!['master','manager','leader'].includes(role))throw new Error('Для аккаунта назначена неизвестная роль');setReportDateToToday();$('exportCsv').classList.toggle('hidden',role==='master'||role==='leader');$('exportCsv').style.display=(role==='master'||role==='leader')?'none':'';$('backup').classList.toggle('hidden',role==='leader');$('backup').style.display=role==='leader'?'none':'';if(role==='master'||isManager||isLeader){const r=await db.rpc('ensure_daily_reset');if(r.error)throw r.error}
$('notice').classList.add('hidden');$('loginCard').classList.add('hidden');$('passwordChangeCard').classList.add('hidden');$('app').classList.remove('hidden');$('tabOrders').classList.toggle('hidden',role==='manager');$('tabOrders').style.setProperty('display',role==='manager'?'none':'','important');$('tabQueue').classList.toggle('hidden',false);const showEmp=isLeader&&!isAdmin;$('tabEmployees').classList.toggle('hidden',!showEmp);$('tabEmployees').style.setProperty('display',showEmp?'':'none','important');$('tabAccounts').classList.toggle('hidden',!isAdmin);$('tabAccounts').style.setProperty('display',isAdmin?'':'none','important');$('tabQueue').parentElement.append(...(isAdmin?['tabOrders','tabQueue','tabAccounts']:isLeader?['tabOrders','tabEmployees','tabQueue']:['tabQueue','tabOrders','tabEmployees']).map(id=>$(id)));if(isLeader){$('tabOrders').textContent='Статистика';$('tabOrders').dataset.icon='stat';$('orderEntrySection').classList.add('hidden');$('orderHistorySection').classList.remove('hidden');$('restoreBtn').classList.add('hidden');$('reportsHeading').textContent='Статистика работ мастеров';$('workReport').classList.add('hidden');$('masterDailyServices').classList.add('hidden');$('leaderStats').classList.remove('hidden');switchPage('orders',false)}else{$('tabOrders').textContent='Учёт работ';delete $('tabOrders').dataset.icon;$('orderEntrySection').classList.remove('hidden');$('orderHistorySection').classList.remove('hidden');$('restoreBtn').classList.remove('hidden');$('reportsHeading').textContent='Отчёты';$('workReport').classList.remove('hidden');$('masterDailyServices').classList.toggle('hidden',isManager);switchPage('queue',false)}if(isLeader){const roster=await db.from('user_profiles').select('display_name,branch_id,role').eq('role','master').eq('is_active',true).is('deleted_at',null);if(roster.error)throw roster.error;leaderRoster=roster.data||[]}await loadAll();if(!isManager){try{await loadWorkOrders()}catch(e){toast('Заказы не загрузились: '+e.message);if(isLeader){$('leaderStats').classList.remove('hidden');$('leaderStats').textContent='Не удалось загрузить статистику: '+e.message}}}startLiveSync();refreshWorkDayIfNeeded();restoreContinuityAfterBoot(savedContinuity)}
let restoringSession=false;
async function restoreSession(){
 if(restoringSession||(me&&continuityReady))return;
 restoringSession=true;
 // «Загрузка…» показываем только если вход затянулся; форму входа — только когда точно нет сессии.
 const slowTimer=setTimeout(()=>{if($('app').classList.contains('hidden')&&$('passwordChangeCard').classList.contains('hidden')){$('notice').textContent='Загрузка…';$('notice').classList.remove('hidden')}},1500);
 try{
  if(!await connect())return;
  const {data,error}=await db.auth.getSession();
  if(error)throw error;
  if(!data?.session){$('notice').classList.add('hidden');$('loginCard').classList.remove('hidden');return}
  const restoredProfile=await getProfile();
  if(restoredProfile.must_change_password){profile=restoredProfile;$('loginCard').classList.add('hidden');$('passwordChangeCard').classList.remove('hidden')}
  else await bootApp(restoredProfile);
 }catch(e){
  // A temporary connection or profile error must never log out an otherwise valid user.
  $('notice').classList.remove('hidden');
  $('notice').textContent='Не удалось восстановить данные. Проверьте соединение: '+(e.message||String(e));
  if($('app').classList.contains('hidden'))$('loginCard').classList.remove('hidden');
 }finally{clearTimeout(slowTimer);restoringSession=false}
}
window.addEventListener('online',()=>{if(!continuityReady&&!restoringSession)restoreSession()});
const BRANCHES={1:{name:'Металлургов',box_count:8},2:{name:'КШТ',box_count:4}};
let changingBranch=false,leaderRoster=[];
function branchLabel(id){return BRANCHES[id]?.name||'Филиал '+id}
function queueCapacity(){return BRANCHES[queueBranch]?.box_count||0}
function rankingMasters(){return [...new Set([...leaderRoster.filter(p=>Number(p.branch_id)===Number(statsBranch)).map(p=>p.display_name),...workOrders.map(o=>o.master)])].filter(n=>n&&normalizeWorkMaster(n)!==normalizeWorkMaster('Гость'))}
function setupBranchControls(p){
 let box=$('branchControls');if(!box){box=document.createElement('div');box.id='branchControls';box.className='card';const queueCard=$('queueTableCard');queueCard.parentNode.insertBefore(box,queueCard)}box.replaceChildren();syncJoinBranchControl(p);if(p.role!=='leader'&&p.role!=='admin'){box.classList.add('hidden');return}
 box.classList.remove('hidden');const title=document.createElement('strong');title.textContent=branchLabel(queueBranch);box.append(title);
 if(p.role==='manager')return;
 const label=document.createElement('label');label.textContent='Филиал';label.htmlFor='queueBranchSelect';const select=document.createElement('select');select.id='queueBranchSelect';
 for(const id of [1,2]){const option=document.createElement('option');option.value=String(id);option.textContent=branchLabel(id);select.append(option)}select.value=String(queueBranch);select.disabled=changingBranch;select.onchange=()=>selectAppBranch(Number(select.value));box.append(label,select);
}
async function selectAppBranch(id){
 if(isLeader){
  if(!BRANCHES[id]||id===queueBranch)return;
  queueBranch=id;snapshot=null;queueLoadVersion++;leaderSelectedMaster=null;
  if(isAdmin){const sb=await db.rpc('set_queue_branch',{p_branch_id:id});if(sb.error){queueBranch=Number(profile.queue_branch_id)||queueBranch;setupBranchControls(profile);return toast('Не удалось сменить филиал: '+sb.error.message)}profile.queue_branch_id=id}
  try{localStorage.setItem('bardahl-leader-branch-'+profile.user_id,String(id))}catch(e){}
  setupBranchControls(profile);$('queue').replaceChildren();drawWorkReport();await loadAll();return;
 }

 if(changingBranch||id===queueBranch)return;if(!BRANCHES[id])return;
 if(workCart.length||editingOrderId){toast('Сначала сохраните или отмените редактирование заказа');syncJoinBranchControl(profile);return}
 const positioned=snapshot?.members.some(m=>m.user_id===profile.user_id&&m.position!=null);
 if(role==='master'&&positioned&&!confirm('При смене филиала ваше текущее место освободится. Перейти в '+branchLabel(id)+'?')){syncJoinBranchControl(profile);return}
 changingBranch=true;setupBranchControls(profile);
 try{const r=await db.rpc('set_queue_branch',{p_branch_id:id});if(r.error)throw r.error;
  profile.queue_branch_id=id;queueBranch=id;statsBranch=String(id);queueLoadVersion++;orderLoadVersion++;snapshot=null;leaderSelectedMaster=null;workOrders=[];selectedServices=[];positionEditorOpen=false;
  $('queue').replaceChildren();$('myPanel').replaceChildren();$('boxSelect').value='';$('positionSelect').value='';
  setupBranchControls(profile);await loadAll();if(!isManager)await loadWorkOrders();toast('Выбран филиал '+branchLabel(id));
 }catch(e){toast('Не удалось выбрать филиал: '+e.message)}finally{changingBranch=false;setupBranchControls(profile)}
}
async function queueRpc(name,args={}){
 const specs={enter_queue:['enter',{name:args.p_name}],assign_position:['assign',{name:args.p_name,box:args.p_box,position:args.p_position}],leave_queue:['leave',{name:args.p_name}],record_services:['record',{name:args.p_name,services:args.p_services}],delete_queue_service_for_user:['delete_log',{name:args.p_actor,id:args.p_id}],manager_remove_queue_member:['remove_master',{master:args.p_master}],manager_reset_circles:['reset_circles',{name:args.p_manager}]};
 const spec=specs[name];if(!spec)throw Error('Неизвестная операция очереди');return db.rpc('branch_queue_action',{p_action:spec[0],p_payload:spec[1],p_branch_id:queueBranch});
}
// Live updates: Supabase Realtime reports data changes; a slow timer is the safety net.
const LIVE_TABLES={queue_state:'queue',queue_members:'queue',queue_service_log:'queue',work_orders:'orders'};
// Refresh intervals in ms: [while Realtime works, while it does not].
const QUEUE_REFRESH=[60000,10000],ORDERS_REFRESH=[300000,30000],ACCESS_CHECK=60000;
let liveSync=null;
function startLiveSync(){
 stopLiveSync();
 const now=Date.now(),s=liveSync={ready:false,busy:false,queue:false,orders:false,queueAt:now,ordersAt:now,accessAt:now,debounce:null,timer:null,channel:null};
 const channel=db.channel('bardahl-live-'+now);
 for(const [table,kind] of Object.entries(LIVE_TABLES)){
  if(kind==='orders'&&isManager)continue;
  channel.on('postgres_changes',{event:'*',schema:'public',table},()=>requestLiveSync(kind==='queue',kind==='orders'));
 }
 // The server confirms the database subscription separately, also after every reconnect.
 channel.on('system',{},message=>{
  if(liveSync!==s||message?.extension!=='postgres_changes')return;
  s.ready=message.status==='ok';
  if(s.ready)requestLiveSync(true,true);
 });
 s.channel=channel;
 channel.subscribe(status=>{if(status!=='SUBSCRIBED')s.ready=false});
 s.timer=setInterval(liveTick,5000);
}
function stopLiveSync(){
 const s=liveSync;if(!s)return;liveSync=null;
 clearInterval(s.timer);clearTimeout(s.debounce);
 db.removeChannel(s.channel);
}
function liveTick(){
 const s=liveSync;if(!s||!me||document.hidden)return;
 const now=Date.now(),slot=s.ready?0:1;
 const queue=now-s.queueAt>=QUEUE_REFRESH[slot],orders=now-s.ordersAt>=ORDERS_REFRESH[slot];
 if(queue||orders||s.queue||s.orders)requestLiveSync(queue,orders);
}
// Several changes arriving together (for example a daily reset) cause a single reload.
function requestLiveSync(queue=false,orders=false){
 const s=liveSync;if(!s)return;
 s.queue=s.queue||queue;s.orders=s.orders||(orders&&!isManager);
 if(document.hidden||s.debounce)return;
 s.debounce=setTimeout(()=>{s.debounce=null;runLiveSync(s)},300);
}
async function runLiveSync(s){
 if(liveSync!==s||s.busy||!me||document.hidden||!(s.queue||s.orders))return;
 s.busy=true;
 const queue=s.queue,orders=s.orders;s.queue=false;s.orders=false;
 try{
  if(Date.now()-s.accessAt>=ACCESS_CHECK){
   s.accessAt=Date.now();
   const fresh=await getProfile();
   if(fresh.user_id!==profile.user_id||fresh.is_active===false)throw new Error('Доступ к аккаунту отозван');
  }
  if(liveSync!==s)return;
  if(queue){s.queueAt=Date.now();await loadAll()}
  if(liveSync!==s)return;
  if(orders){s.ordersAt=Date.now();await loadWorkOrders()}
 }catch(e){
  if(liveSync!==s)return;
  if(/доступ к (?:(?:аккаунту|BARDAHL) )?(?:отключён|отозван)/i.test(e.message||'')){await logout();toast('Доступ к BARDAHL отключён руководителем')}
  else if(isExpiredJwtError(e)&&await refreshExpiredSession()){s.queue=s.queue||queue;s.orders=s.orders||orders}
  else toast('Не удалось обновить данные: '+e.message);
 }finally{
  s.busy=false;
  if(liveSync===s&&(s.queue||s.orders))requestLiveSync();
 }
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)requestLiveSync(true,true)});
// Имя, фамилия, почта, роль и филиал, изменённые в «Аккаунтах», подхватываются без повторного входа.
let identityBusy=false;
async function syncProfileIdentity(){if(identityBusy||!db||!profile||!profile.user_id)return;identityBusy=true;try{const r=await db.from('user_profiles').select('display_name,email,role,branch_id,is_active,deleted_at').eq('user_id',profile.user_id).maybeSingle();if(r.error||!r.data)return;const n=r.data;if(n.is_active===false||n.deleted_at||n.role!==profile.role||Number(n.branch_id)!==Number(profile.branch_id)){location.reload();return}if(n.email&&n.email!==profile.email)profile.email=n.email;if(n.display_name&&n.display_name!==profile.display_name){profile.display_name=n.display_name;me=n.display_name;try{toast('Ваше имя обновлено: '+n.display_name)}catch(e){}requestLiveSync(true,true)}}catch(e){}finally{identityBusy=false}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncProfileIdentity()});
setInterval(()=>{if(!document.hidden)syncProfileIdentity()},60000);
window.addEventListener('online',()=>requestLiveSync(true,true));
async function loadAll(retriedAfterRefresh=false){
 if(!db||!me)return;const actor=me,branch=queueBranch,version=++queueLoadVersion;
 try{if(!isLeader){const reset=await db.rpc('ensure_daily_reset');if(reset.error)throw reset.error;if(reset.data?.branch_id&&Number(reset.data.branch_id)!==branch){profile.queue_branch_id=Number(reset.data.branch_id);queueBranch=Number(reset.data.branch_id);statsBranch=String(queueBranch);snapshot=null;setupBranchControls(profile);setTimeout(()=>requestLiveSync(true,true),0);return}}const results=await Promise.all([
  db.from('queue_state').select('*').eq('id',branch).single(),
  db.from('queue_members').select('*').eq('branch_id',branch).order('position',{ascending:true,nullsFirst:false}),
  db.from('queue_service_log').select('*').eq('branch_id',branch).order('created_at',{ascending:false}).limit(500)
 ]);for(const r of results)if(r.error)throw r.error;
 if(me!==actor||queueBranch!==branch||version!==queueLoadVersion)return;
 snapshot={state:results[0].data,members:results[1].data,services:results[2].data};render();
 }catch(e){if(me!==actor||queueBranch!==branch||version!==queueLoadVersion)return;if(!retriedAfterRefresh&&isExpiredJwtError(e)&&await refreshExpiredSession()){if(me===actor&&queueBranch===branch)await loadAll(true);return}toast('Ошибка загрузки: '+e.message)}
}
function panelHtml(m,round){
 const canEdit=role==='master'&&m.user_id===profile.user_id&&!!m.position;
 const selected=selectedServices;
 const serviceButtons=SERVICES.map(s=>{const kind=s==='АКПП'?'akpp':s==='Антифриз'?'antifriz':'haldex';return '<button type="button" class="service-btn service-choice '+kind+' '+(selected.includes(s)?'done-service':'')+'" title="Выбрать услугу" data-action="toggle-service" data-service="'+esc(s)+'" '+(!canEdit?'disabled':'')+'><span class="chip-symbol">'+serviceCardIcon(kind)+'</span><span class="choice-copy" aria-hidden="true">'+esc(s)+'</span></button>'}).join('');
 return '<div class="master-panel"><div class="service-actions">'+serviceButtons+'</div><button type="button" id="saveServicesBtn" class="primary" style="width:100%;margin-top:12px" '+(!canEdit||selected.length===0?'disabled':'')+'>Сохранить услуги</button></div>';
}
function serviceIcon(s){return s==='АКПП'?'service-akpp.png':s==='Антифриз'?'service-antifriz.png':'service-haldex.png'}
// Monochrome service pictograms, matching the approved rectangular cards.
function serviceCardIcon(kind){
 const images={akpp:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2MSA4MiI+PHBhdGggZmlsbD0iI2ZmZiIgZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNMzAuMjUgNjcuOTUgTDI4LjkwIDY3Ljk0IEwyOC41NiA2Ny44NSBMMjguMzAgNjcuNjkgTDI4LjA3IDY3LjMxIEwyNy44NSA2Ni4xOSBMMjcuMjAgNjUuMjUgTDI3LjAxIDY0LjY5IEwyNi45MSA2My4wMCBMMjYuMzUgNjAuMTkgTDI2LjMxIDU3Ljc1IEwyNS45OSA1NS45NCBMMjUuOTMgNTIuODggTDI1LjQ5IDUwLjU2IEwyNS4zMCA0OC41MCBMMjQuOTkgNDMuNTYgTDI0Ljk4IDQwLjAwIEwyNC45MyAzOS41NiBMMjQuNzUgMzkuMTkgTDI0LjE1IDM4LjUwIEwyMy45NSAzNy41NiBMMjMuNzUgMzcuMjAgTDIzLjQ0IDM3LjAwIEwyMi40NCAzNi42OSBMMjEuMTkgMzUuNzUgTDIwLjEyIDM0LjY4IEwxOS45NyAzNC4yNSBMMTkuOTQgMzMuMzggTDE5Ljg1IDMyLjg4IEwxOS42OSAzMi41MyBMMTkuMDcgMzEuNjkgTDE4LjgxIDMwLjQwIEwxOC4xNSAyOS41NiBMMTcuODYgMjguNDQgTDE3LjA1IDI3LjU2IEwxNi42OSAyNi44MSBMMTYuMTkgMjYuMDggTDE1Ljc0IDI0Ljg4IEwxNS4wOSAyMy44OCBMMTQuOTggMjMuMzggTDE0Ljg4IDIxLjg5IEwxNC4zNiAyMC41NiBMMTQuMjQgMjAuMDAgTDEzLjk5IDE2LjAwIEwxMy45OCAxMi4zMSBMMTQuMDYgMTEuMTkgTDE0LjM1IDEwLjAwIEwxNC44NyA4LjY5IEwxNC45OSA3LjQ0IEwxNS4xMSA2Ljg4IEwxNS43NSA1Ljk0IEwxNi4zMSA0Ljc0IEwxNy41MCAzLjQzIEwxOC41MCAyLjc1IEwxOS4xMSAyLjE5IEwxOS41MCAxLjk5IEwyMC4zOCAxLjc1IEwyMS4zMSAxLjA2IEwyMS43NSAwLjk2IEwyMy4yNSAwLjkzIEwyNS44MSAwLjY0IEwyNi44OCAwLjU5IEwzMy43NSAwLjYwIEwzNi4zMSAwLjY5IEwzOC41NiAwLjkzIEw0MC4xOSAwLjk3IEw0MC42OSAxLjE2IEw0MS40NCAxLjg0IEw0Mi40NiAyLjE5IEw0My43NSAzLjIyIEw0NS44MCA1LjMxIEw0NS45NiA1LjYyIEw0Ni4xNiA2LjUwIEw0Ni44MSA3LjQ0IEw0Ni45MyA3Ljk0IEw0Ny4xNyAxMC43NSBMNDcuMTkgMTYuNzUgTDQ2Ljk3IDE4LjU2IEw0Ni45MSAyMS40NCBMNDYuNzAgMjIuMTIgTDQ2LjA3IDIzLjE5IEw0NS44NyAyNC41NiBMNDUuMTUgMjUuNDQgTDQ0LjgyIDI2LjUwIEw0NC4xMiAyNy4yNSBMNDMuNzEgMjguMzggTDQzLjE5IDI5LjA2IEw0Mi43MSAyOS45NCBMNDIuMjIgMzAuNTYgTDQxLjg1IDMxLjY5IEw0MS4xNyAzMi41NiBMNDAuODcgMzMuNTYgTDM5LjUwIDM0LjkxIEwzOC41NiAzNS4yMiBMMzcuNTUgMzUuODEgTDM2Ljk0IDM1Ljk2IEwzNi41NiAzNS45NCBMMzYuMjQgMzUuODEgTDM2LjAyIDM1LjU2IEwzNS45MiAzNS4xOSBMMzYuMDUgMzIuNzUgTDM2LjI1IDMyLjEyIEwzNi44NCAzMS4wMCBMMzcuMTAgMjkuMzggTDM3Ljc4IDI4LjMxIEwzOC4xMiAyNi45NSBMMzguODEgMjUuODggTDM5LjE5IDI0LjY2IEwzOS44NCAyMy43NSBMNDAuMjMgMjIuNTYgTDQwLjg3IDIxLjY5IEw0MS4xNCAyMC4zMSBMNDEuNjcgMTkuMzEgTDQxLjg0IDE4Ljc1IEw0MS45NiAxNi4xOSBMNDEuOTQgMTEuMjUgTDQxLjc1IDEwLjU1IEw0MC42OSA4Ljk5IEw0MC4wNiA4LjM2IEwzOS4yNSA3Ljc4IEwzOC42OSA3LjE2IEwzOC4xOSA2Ljk2IEwzMi4wMCA2Ljg2IEwyMy43NSA2Ljk1IEwyMy40NCA3LjAyIEwyMy4xNiA3LjE5IEwyMS4yNiA5LjAwIEwyMC40MCAxMC42OSBMMjAuMjQgMTEuMjUgTDIwLjI0IDE0LjM4IEwyMC4xNCAxNi40NCBMMjAuMjQgMTguMTkgTDIwLjM5IDE5LjA2IEwyMC45MCAyMC4yNSBMMjEuMDMgMjEuNTYgTDIxLjIwIDIxLjk0IEwyMS43NSAyMi42NiBMMjIuMTIgMjMuODkgTDIyLjcwIDI0Ljc1IEwyMy4wNiAyNS42MyBMMjMuNzkgMjYuNTYgTDI0LjEyIDI3Ljk1IEwyNC44MyAyOS4wNiBMMjQuOTUgMjkuNTYgTDI0Ljk5IDMwLjY5IEwyNS4xMCAzMS4zMSBMMjUuODUgMzIuODggTDI2LjAyIDM0LjQ0IEwyNi4xMiAzNC44NyBMMjYuNTkgMzUuNzUgTDI3LjA4IDM2Ljk0IEwyNy4zNSAzNy4zMSBMMjcuNjggMzcuNjIgTDI4LjAwIDM3LjgxIEwyOC40NCAzNy45NCBMMzQuMDAgMzcuOTcgTDM1LjI1IDM3Ljg1IEwzNS42OSAzOC4wMSBMMzUuOTMgMzguNTAgTDM1Ljg5IDM5LjI1IEwzNS40MCA0MC43NSBMMzUuMDQgNDQuODggTDM0LjkzIDUzLjM4IEwzNC43NSA1NC4zMCBMMzQuMjEgNTUuMzggTDM0LjAzIDU2LjAwIEwzMy45MSA1Ny4xOSBMMzMuODcgNTkuMzggTDMzLjc4IDYwLjE5IEwzMy4wNiA2Mi4xMiBMMzIuOTggNjIuODggTDMyLjk5IDY0LjEyIEwzMi45MCA2NC41MCBMMzIuNzMgNjQuNzUgTDMyLjEyIDY1LjI5IEwzMS4yNSA2Ni40NyBMMzAuNzkgNjcuNjIgTDMwLjU2IDY3LjgzIEwzMC4yNSA2Ny45NVpNNTUuMzggMjMuOTQgTDU0Ljk0IDIzLjg5IEw1NC41OCAyMy42OSBMNTQuMzUgMjMuMzggTDU0LjI0IDIyLjk0IEw1NC4xNSAyMC4wNiBMNTQuMTggMTYuNzUgTDU0LjI3IDE0LjUwIEw1NC40MSAxMy44MSBMNTQuNTcgMTMuNTAgTDU0LjgyIDEzLjI1IEw1NS4xMiAxMy4wOSBMNTUuNTYgMTIuOTcgTDU4LjAwIDEyLjkzIEw1OS4yNSAxMy4wOCBMNTkuNTYgMTMuMjUgTDYwLjYyIDE0LjE5IEw2MC44OCAxNC41NiBMNjAuOTcgMTUuMDAgTDYxLjAwIDE1LjgxIEw2MS4wMSAxNy4wMCBMNjAuOTIgMTcuNTAgTDYwLjcwIDE3Ljg4IEw2MC4xMSAxOC41MCBMNTkuNjIgMTkuMzMgTDU5LjIyIDE5LjY5IEw1OC4zOCAxOS45NSBMNTYuNjkgMjAuMDEgTDU2LjIzIDIwLjI1IEw1Ni4wNyAyMC41MCBMNTUuOTkgMjAuODggTDU1Ljk4IDIzLjM4IEw1NS43NSAyMy43OCBMNTUuMzggMjMuOTRaTTU3Ljk0IDE4LjA2IEw1OC41MCAxNy45MCBMNTguOTIgMTcuNTAgTDU5LjM2IDE2LjUwIEw1OS4zNyAxNS44OCBMNTkuMTIgMTUuMzYgTDU4LjY0IDE0Ljk0IEw1Ny42OSAxNC4zOCBMNTcuMzggMTQuMzEgTDU3LjA2IDE0LjM0IEw1Ni40NCAxNC42OCBMNTYuMTAgMTUuMTkgTDU2LjAwIDE1Ljc1IEw1Ni4wNCAxNy4zMSBMNTYuMjEgMTcuNjkgTDU2LjU2IDE3LjkzIEw1Ny4xOSAxOC4wNyBMNTcuOTQgMTguMDZaTTU5LjU2IDQwLjM5IEw1OS4zOCA0MC40MiBMNTkuMTIgNDAuMzUgTDU4LjI5IDM5LjgxIEw1OC4wMiAzOS40NCBMNTcuODEgMzguNjUgTDU3LjYyIDM4LjMyIEw1Ny4xOSAzNy45NyBMNTYuNjIgMzcuNzYgTDU2LjEyIDM3Ljg1IEw1NS42NCAzOC4yNSBMNTUuNDkgMzguNjIgTDU1LjQ3IDM5LjQ0IEw1NS4xOSAzOS44MiBMNTQuODYgNDAuMDAgTDU0LjUwIDQwLjA0IEw1NC4yMiAzOS45NCBMNTQuMDAgMzkuNzAgTDUzLjg2IDM5LjEyIEw1My44NSAzNC41NiBMNTMuOTQgMzIuNjkgTDU0LjA4IDMyLjMxIEw1NC4zMSAzMi4wOSBMNTQuOTQgMzEuOTQgTDU3LjEyIDMxLjkyIEw1OC4wNiAzMi4wMSBMNTguNTYgMzIuMjQgTDU5LjgzIDMzLjMxIEw1OS45NyAzMy42MiBMNjAuMDEgMzQuMDAgTDU5LjkxIDM1Ljg4IEw1OS43NSAzNi4zNSBMNTkuMTggMzcuMDAgTDU5LjAzIDM3LjQ0IEw1OS4xMyAzNy45NCBMNTkuNzUgMzguNzUgTDU5LjkyIDM5LjI1IEw1OS44OCA0MC4wMCBMNTkuNzUgNDAuMjUgTDU5LjU2IDQwLjM5Wk01Ny4xMCAzNi4wMCBMNTcuNTYgMzUuODggTDU3Ljg1IDM1LjYyIEw1OC4yMyAzNC44OCBMNTguMjkgMzQuNDQgTDU4LjA2IDMzLjk0IEw1Ny41NiAzMy4zOSBMNTcuMTIgMzMuMTkgTDU2LjYyIDMzLjE3IEw1Ni4xOSAzMy4zNSBMNTUuODQgMzMuNzUgTDU1LjUzIDM0LjM4IEw1NS41MSAzNC45NCBMNTUuNjkgMzUuNDEgTDU2LjAwIDM1LjczIEw1Ni41MCAzNS45NCBMNTcuMTAgMzYuMDBaTTMwLjI1IDgxLjMxIEwxMC44MSA4MS4yMyBMNy44OCA4MS4xNSBMNi42MiA4MS4wMCBMNS41NiA4MC45NiBMNC45NCA4MC43NyBMNC4yNSA4MC4yOCBMMy4zMSA3OS44MyBMMS4wNyA3Ny41NiBMMC43OCA3Ni41MCBMMC4xOSA3NS42NiBMMC4wMSA3NS4xMiBMLTAuMDQgNzQuMDYgTDAuMDAgNzAuOTQgTDAuMTkgNjkuOTQgTDAuNzUgNjguNDYgTDAuOTEgNjcuODEgTDAuOTcgNjUuNTAgTDEuMDggNjQuNjIgTDEuMjkgNjQuMDAgTDEuNzggNjMuMTIgTDEuOTMgNjIuNjIgTDEuOTYgNjAuNjkgTDIuMDQgNjAuMDYgTDIuMjEgNTkuNTYgTDIuNzEgNTguNTAgTDIuODcgNTcuOTQgTDIuOTUgNTcuMTIgTDMuMDQgNTQuMzggTDMuMjAgNTMuODEgTDMuNjkgNTMuMDQgTDMuODYgNTIuNjIgTDMuOTUgNTIuMDYgTDMuOTcgNTAuNTAgTDQuMDYgNDkuNzUgTDQuMjEgNDkuMzEgTDQuNzUgNDguNDUgTDUuMDAgNDcuNTAgTDUuMjEgNDcuMTkgTDcuMzggNDUuMTIgTDcuNjkgNDUuMDAgTDguNjkgNDQuOTIgTDkuODggNDQuNjYgTDExLjAwIDQ0LjYyIEwxNi4xMiA0NC44OCBMMjAuOTQgNDQuODggTDIxLjUwIDQ1LjAwIEwyMS44NSA0NS4zMSBMMjEuOTkgNDUuODEgTDIxLjk4IDQ3LjE5IEwyMS44OCA0Ny43MCBMMjEuNjIgNDguMDkgTDIxLjE5IDQ4LjMyIEwxOS41NiA0OC40MiBMMTcuNTAgNDguOTkgTDE3LjEyIDQ5LjI4IEwxNi4xMCA1MC42MiBMMTYuMDAgNTEuMDYgTDE1Ljk2IDUxLjgxIEwxNS45NyA1Ny44MSBMMTYuMDIgNTguNTYgTDE2LjE4IDU5LjEyIEwxNi42NiA2MC4wMCBMMTYuODYgNjAuNTYgTDE3LjA2IDYzLjQyIEwxNy4yNiA2NC4xMiBMMTcuNzAgNjQuODggTDE3Ljg3IDY1LjMxIEwxOC4wOCA2Ny4yNSBMMTguMjUgNjcuNjcgTDE4Ljc1IDY4LjQ4IEwxOS4wNyA2OS41NiBMMjEuMzEgNzEuODQgTDIyLjE4IDcyLjI1IEwyMi44MSA3Mi42OSBMMjMuNTggNzMuMDYgTDI0LjQ0IDczLjg1IEwyNS41MiA3NC4xMiBMMjYuMzEgNzQuNzMgTDI2LjYyIDc0Ljg3IEwyNy43NSA3NC45NyBMMzIuMzggNzQuOTQgTDMyLjg4IDc0LjcyIEwzMy41MCA3NC4xNyBMMzQuMzUgNzMuNjIgTDM0LjY4IDczLjI1IEwzNC44OSA3Mi43NSBMMzUuMjUgNzEuMzEgTDM1LjI1IDY5LjM4IEwzNS43MyA2OC4xOSBMMzUuODkgNjcuNTAgTDM2LjA3IDY0LjUwIEwzNi4yNiA2My44MSBMMzYuNzQgNjIuNjkgTDM2LjkwIDYyLjA2IEwzNi45NyA2MS4yNSBMMzYuOTcgNTkuNjIgTDM3LjA3IDU4Ljg4IEwzNy43NiA1Ny4xOSBMMzcuODYgNTYuNjIgTDM3LjkxIDU1LjY5IEwzOC4wMCA1NS4zNSBMMzguMTkgNTUuMTEgTDM4LjQ0IDU1LjAxIEwzOC42OSA1NS4wNyBMMzguODggNTUuMjUgTDM5LjA0IDU1Ljc1IEwzOS4wMyA1Ny4xMiBMMzkuMTIgNTcuODggTDM5LjI3IDU4LjM4IEwzOS43NSA1OS40MCBMMzkuOTIgNjAuMDYgTDM5Ljk3IDYyLjM4IEw0MC4wNSA2My4xMiBMNDAuNTkgNjQuNjIgTDQwLjkyIDY2LjE5IEw0MS4wMiA2OS43NSBMNDEuNjEgNzIuODEgTDQxLjYxIDc0LjI1IEw0MS4xNSA3NS40NCBMNDAuOTAgNzYuNjIgTDQwLjY5IDc3LjA2IEw0MC4yMCA3Ny42OSBMMzkuNzUgNzguNDQgTDM4LjYyIDc5LjYwIEwzOC4yNSA3OS44MyBMMzcuMzYgODAuMTIgTDM2LjQ0IDgwLjg0IEwzNS44OCA4MC45NSBMMzMuNzUgODEuMDEgTDMyLjE5IDgxLjI1IEwzMC4yNSA4MS4zMVpNMTAuNTAgNTEuOTQgTDExLjEyIDUxLjY5IEwxMS42MiA1MS4yMSBMMTEuOTEgNTAuNjIgTDExLjk5IDQ5Ljk0IEwxMS44MiA0OS4yNSBMMTEuMzQgNDguNjIgTDEwLjgxIDQ4LjEzIEwxMC4zMSA0OC4wMiBMOS43NSA0OC4yMSBMOS4yNCA0OC43NSBMOC45OSA0OS40NCBMOC45NSA1MC4yNSBMOS4wMyA1MS4xMiBMOS4yNyA1MS42MiBMOS43NSA1MS45MSBMMTAuNTAgNTEuOTRaTTU0LjQ0IDU4LjI1IEw1NC4xOSA1OC4xNyBMNTMuOTQgNTcuOTMgTDUzLjc1IDU3LjU2IEw1My42NiA1Ny4xMiBMNTMuNjEgNDkuODggTDUzLjcwIDQ5LjM4IEw1NC4wMCA0OC41OSBMNTQuMzEgNDguMjYgTDU0LjY5IDQ4LjI0IEw1NS4wMCA0OC40MiBMNTUuNjkgNDkuMDYgTDU1LjkzIDQ5LjQ0IEw1Ni4yNCA1MC4zMSBMNTYuODQgNTEuMTkgTDU3LjMzIDUyLjUwIEw1OC4xMiA1My40MiBMNTguNTAgNTMuNTggTDU4LjgwIDUzLjM4IEw1OC45NCA1Mi44OCBMNTguOTEgNTEuMTkgTDU5LjAyIDQ4Ljg4IEw1OS4xMiA0OC41OCBMNTkuMzEgNDguMzkgTDU5LjUwIDQ4LjM0IEw1OS43NSA0OC40MiBMNjAuMzcgNDkuMTIgTDYwLjU3IDQ5LjY5IEw2MC40MCA1MC44MSBMNjAuNTUgNTQuMzggTDYwLjIwIDU3LjEyIEw2MC4wNCA1Ny42MiBMNTkuNzYgNTcuOTQgTDU5LjQ0IDU4LjAzIEw1OS4wNiA1Ny45MSBMNTguNjkgNTcuNTYgTDU4LjI1IDU3LjAyIEw1Ny43NSA1Ni4wMyBMNTcuMjEgNTUuMzEgTDU2LjgxIDU0LjAxIEw1Ni41OCA1My41MCBMNTUuOTQgNTIuODIgTDU1LjUwIDUyLjYyIEw1NS4zMSA1Mi42OCBMNTUuMTkgNTIuODMgTDU1LjAwIDUzLjUwIEw1NS4wMyA1Ny4wMCBMNTQuOTcgNTcuNTYgTDU0Ljc1IDU4LjA5IEw1NC40NCA1OC4yNVpNMTAuNjIgNjIuOTQgTDExLjMxIDYyLjcyIEwxMS43NSA2Mi4yNiBMMTEuOTQgNjEuNTYgTDExLjg1IDYwLjc1IEwxMS41NyA2MC4zMSBMMTEuMTIgNjAuMDcgTDEwLjMxIDU5Ljk3IEw5LjYyIDYwLjA3IEw5LjI1IDYwLjMxIEw5LjAzIDYwLjc1IEw4Ljk3IDYxLjU2IEw5LjA3IDYyLjI1IEw5LjI1IDYyLjU5IEw5LjU2IDYyLjgzIEwxMC4wMCA2Mi45NCBMMTAuNjIgNjIuOTRaTTU3LjQ0IDc0LjE5IEw1NC42OSA3NC4xMyBMNTQuMTkgNzMuOTAgTDUzLjg4IDczLjUwIEw1My44MCA3My4xMiBMNTMuNzUgNzEuMjUgTDUzLjgyIDY3Ljc1IEw1My43MSA2Ni43NSBMNTMuODYgNjYuMzEgTDU0LjIzIDY2LjA2IEw1NC45NCA2NS45NSBMNTcuOTQgNjUuOTMgTDU4LjM4IDY1Ljk5IEw1OC44MSA2Ni4yNyBMNTkuNzEgNjcuMzEgTDU5Ljg4IDY3LjYwIEw2MC4zMSA2OS43NSBMNTkuOTUgNzIuNDQgTDU5LjY4IDcyLjg4IEw1OC43MCA3My44MSBMNTguMTkgNzQuMDUgTDU3LjQ0IDc0LjE5Wk0xMC4zMiA2OS44OCBMMTAuODIgNjkuNjkgTDExLjQyIDY5LjEyIEwxMS42OSA2OC43NSBMMTEuNzcgNjguMzEgTDExLjU2IDY3LjgxIEwxMS4wNiA2Ny4zMSBMMTAuNTYgNjcuMDcgTDEwLjAwIDY3LjA0IEw5LjUwIDY3LjE5IEw5LjE4IDY3LjUwIEw5LjAxIDY4LjAwIEw5LjAwIDY4Ljc4IEw5LjEyIDY5LjI4IEw5LjM4IDY5LjYyIEw5LjgxIDY5Ljg0IEwxMC4zMiA2OS44OFpNNTcuMjUgNzIuOTQgTDU3LjU2IDcyLjgyIEw1Ny44MSA3Mi42MyBMNTguODAgNzEuNTAgTDU4LjkzIDcwLjk0IEw1OC45MiA2OS41MCBMNTguNjkgNjguNzQgTDU4LjI1IDY4LjIwIEw1Ny4yNSA2Ny42MyBMNTYuODggNjcuNTMgTDU2LjUwIDY3LjUzIEw1Ni4wNiA2Ny42NyBMNTUuNjIgNjcuOTIgTDU1LjM4IDY4LjE2IEw1NS4yMiA2OC40NCBMNTUuMTYgNjguODEgTDU1LjIyIDY5LjY5IEw1NS4xMSA3MS4xMiBMNTUuMTUgNzEuODEgTDU1LjMzIDcyLjM4IEw1NS42OSA3Mi43MCBMNTYuNTAgNzIuOTMgTDU3LjI1IDcyLjk0WiIvPjwvc3ZnPg==',haldex:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA5MSA0NiI+PHBhdGggZmlsbD0iI2ZmZiIgZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNNTEuOTQgNDUuOTQgTDM4Ljc1IDQ1Ljk3IEwzOC4zOCA0NS44NSBMMzguMTIgNDUuNjQgTDM3LjMxIDQ0LjUzIEwzNy4xNiA0NC4xOSBMMzcuMTAgNDMuNTAgTDM3LjE1IDM1LjUwIEwzNy4wNyAzNC40NCBMMzcuMDMgMzEuMDYgTDM3LjIyIDI2LjQ0IEwzNy4yMiAyMy41NiBMMzcuMTEgMTkuNDQgTDM3LjIzIDE0LjU2IEwzNy4wOSAyLjg4IEwzNy4yNSAyLjMxIEwzOC4wNyAxLjI1IEwzOC41MCAwLjk1IEwzOS4yNSAwLjY4IEwzOS43NSAwLjYwIEw0MC42OSAwLjY5IEw0Mi4zOCAwLjcxIEw0Ni40NCAwLjcyIEw0OC44MSAwLjYzIEw1MS4wNiAwLjY0IEw1MS42OSAwLjc3IEw1Mi40NCAxLjA0IEw1Mi43NSAxLjI5IEw1Mi45MiAxLjYyIEw1Mi45NyAyLjE5IEw1My4wMyAxNy4xOSBMNTIuOTggMjIuNTYgTDUzLjA0IDI3Ljg4IEw1Mi45NyAzNC45NCBMNTMuMDMgNDQuMTIgTDUyLjk1IDQ1LjAwIEw1Mi43OCA0NS41MCBMNTIuNDQgNDUuODEgTDUxLjk0IDQ1Ljk0Wk00Mi4yMiAxNC4wMCBMNDIuNTAgMTMuOTIgTDQyLjc1IDEzLjc1IEw0Mi45MSAxMy41MCBMNDIuOTkgMTMuMTkgTDQyLjk3IDcuNjIgTDQzLjA2IDcuMzcgTDQzLjI1IDcuMTQgTDQzLjUwIDcuMDAgTDQzLjgxIDYuOTUgTDQ2LjE5IDYuOTQgTDQ2LjU2IDcuMDQgTDQ2LjgxIDcuMjMgTDQ2Ljk2IDcuNTAgTDQ3LjAzIDcuODggTDQ3LjAwIDEyLjEyIEw0Ny4xNSAxMi44OCBMNDcuMzcgMTMuMjUgTDQ3LjY1IDEzLjU2IEw0Ny45NCAxMy43NyBMNDguMjUgMTMuOTAgTDQ4LjY5IDEzLjk0IEw0OS4wNiAxMy44OCBMNDkuMzggMTMuNzMgTDQ5LjYyIDEzLjUwIEw0OS44MyAxMy4wMCBMNDkuOTMgMTIuMTIgTDQ5Ljg3IDYuNjkgTDQ5LjkzIDUuNjkgTDQ5Ljg3IDUuMzEgTDQ5Ljc1IDUuMDEgTDQ5LjI1IDQuNDcgTDQ4LjY5IDQuMTggTDQ4LjEyIDQuMTAgTDQ2Ljk0IDQuMTcgTDQyLjA2IDQuMTggTDQxLjU2IDQuMzAgTDQxLjI1IDQuNTYgTDQxLjA2IDUuMDAgTDQwLjk2IDUuNzUgTDQwLjk1IDEzLjE5IEw0MS4wNiAxMy41OCBMNDEuMzEgMTMuODUgTDQxLjc1IDE0LjAxIEw0Mi4yMiAxNC4wMFpNNTguNjkgMzIuMTMgTDU2LjgxIDMyLjE1IEw1Ni4zOCAzMi4wNyBMNTYuMDAgMzEuODggTDU1LjczIDMxLjYyIEw1NS41NiAzMS4zMSBMNTUuNDkgMzEuMDAgTDU1LjM2IDI2Ljk0IEw1NS41MiAyMy4wNiBMNTUuNDQgMTcuNzUgTDU1LjUwIDE1Ljk0IEw1NS42MyAxNS40NCBMNTYuMDIgMTQuODggTDU2LjQ0IDE0LjUwIEw1Ni44OCAxNC4zNSBMNTguMjUgMTQuNDAgTDU5LjYyIDE1LjEwIEw1OS44NCAxNS4zMSBMNjAuMDAgMTUuNjIgTDYwLjI3IDE2Ljk0IEw2MC4yOCAxNy41MCBMNjAuMTUgMTguNjkgTDYwLjIwIDIwLjM4IEw2MC4xNSAyNi4zMSBMNjAuMTggMjcuNTAgTDYwLjA3IDMwLjg4IEw1OS45NCAzMS40NCBMNTkuNjkgMzEuODAgTDU5LjMxIDMyLjAwIEw1OC42OSAzMi4xM1pNMzQuMTIgMzIuMzIgTDMyLjY5IDMyLjMzIEwzMS4yMyAzMS44OCBMMzAuNzggMzEuNTYgTDMwLjI1IDMxLjAxIEwzMC4wNCAzMC42MiBMMjkuOTYgMzAuMTkgTDI5Ljk5IDE2LjQ0IEwzMC4yNSAxNS43NSBMMzAuODEgMTUuMTggTDMxLjc1IDE0LjcyIEwzMi44OCAxNC40NSBMMzQuMDAgMTQuNDQgTDM0LjQ0IDE0LjU3IEwzNC42NiAxNC43NSBMMzQuODEgMTUuMDAgTDM0Ljk3IDE1LjY5IEwzNC45OCAzMS4xMiBMMzQuOTIgMzEuNTYgTDM0Ljc1IDMxLjk0IEwzNC41MCAzMi4xOCBMMzQuMTIgMzIuMzJaTTcuMDYgMzIuMTkgTDIuODggMzIuMjMgTDEuOTQgMzIuMDkgTDEuNDYgMzEuOTQgTDEuMTIgMzEuNzMgTDAuMjUgMzAuODggTDAuMDUgMzAuNTYgTC0wLjA2IDMwLjAwIEwtMC4wNSAxNi45NCBMMC4wNyAxNi4yNSBMMC40NCAxNS43MCBMMS4wNiAxNS4xNiBMMS42OSAxNC45MyBMMi42MiAxNC43OCBMMTIuNjIgMTQuNzAgTDEzLjM4IDE0Ljc4IEwxNC4zMSAxNS4wMiBMMTQuNjAgMTUuMTkgTDE0LjgxIDE1LjQ0IEwxNC45MiAxNS43NSBMMTQuOTYgMTYuMTkgTDE0Ljk3IDI1LjEyIEwxNS4wNCAyOC40NCBMMTQuOTggMzAuNjkgTDE0Ljg1IDMxLjM4IEwxNC42NCAzMS42OSBMMTQuMzEgMzEuODggTDEyLjk0IDMyLjA4IEw3LjA2IDMyLjE5Wk04Ni4wMCAzMi4xMyBMODIuODggMzIuMTUgTDgxLjUwIDMyLjA5IEw4MC41MCAzMi4xMyBMNzkuNTAgMzIuMDggTDc4LjI1IDMyLjEyIEw3Ni42MiAzMS45MyBMNzYuMjkgMzEuNzUgTDc2LjA0IDMxLjQ0IEw3NS42NSAzMC4yNSBMNzUuNTQgMjguOTQgTDc1LjU5IDI3LjQ0IEw3NS41MyAyNi4xMiBMNzUuNjAgMjMuNzUgTDc1LjU0IDIxLjEyIEw3NS4zNSAxOC42MiBMNzUuMzQgMTYuODggTDc1LjQ0IDE2LjQ0IEw3NS45NyAxNS41MCBMNzYuMTQgMTUuMjUgTDc2LjM4IDE1LjA2IEw3Ni44MSAxNC45MyBMNzguMzggMTQuODYgTDc5LjYyIDE0LjkxIEw4NC4xMiAxNC44OSBMODUuNjIgMTQuODIgTDg3LjA2IDE0Ljg1IEw4OS4xOSAxNS4wNSBMODkuNTYgMTUuMjMgTDg5LjgxIDE1LjUyIEw5MC4zNiAxNy4xMiBMOTAuNDUgMTcuNjIgTDkwLjM5IDE4LjYyIEw5MC40OCAxOS43NSBMOTAuNTIgMjIuMjUgTDkwLjQwIDIzLjY5IEw5MC40OSAyNS41MCBMOTAuNDQgMjkuMDAgTDkwLjMxIDI5Ljk0IEw4OS44OCAzMS4zMSBMODkuNjkgMzEuNjEgTDg5LjQ0IDMxLjgwIEw4OS4wNiAzMS45MSBMODcuNjIgMzIuMDggTDg2LjAwIDMyLjEzWk00Ljg4IDE5Ljk0IEwxMS4zMSAxOS44NCBMMTEuNjkgMTkuNjQgTDExLjkxIDE5LjMxIEwxMi4wNSAxOC44MSBMMTIuMDIgMTguMzEgTDExLjkxIDE4LjAwIEwxMS42OSAxNy43MCBMMTEuNDQgMTcuNTIgTDExLjEyIDE3LjQ0IEw0LjAwIDE3LjM4IEwzLjQ0IDE3LjUyIEwzLjA1IDE3Ljg4IEwyLjgwIDE4LjM4IEwyLjgxIDE4Ljg4IEwzLjA0IDE5LjUwIEwzLjMxIDE5LjgwIEwzLjYyIDE5LjkzIEw0Ljg4IDE5Ljk0Wk04Ni43MiAxOS45NCBMODcuMjcgMTkuODEgTDg3LjY0IDE5LjU2IEw4Ny44OSAxOS4xMiBMODcuOTQgMTguNTYgTDg3LjgxIDE4LjE0IEw4Ny41NiAxNy44NSBMODcuMTIgMTcuNjIgTDg2LjQ0IDE3LjQzIEw4NS44OCAxNy4zOSBMODQuMTIgMTcuNTAgTDc5LjY5IDE3LjUxIEw3OC45NCAxNy43MCBMNzguNDQgMTcuOTEgTDc4LjE0IDE4LjE5IEw3OC4wMiAxOC41MCBMNzguMDYgMTkuMDAgTDc4LjMxIDE5LjQ0IEw3OC43NSAxOS43NiBMNzkuMzEgMTkuOTMgTDc5Ljk0IDE5Ljk4IEw4Ni43MiAxOS45NFpNMjcuMzggMjYuOTUgTDI2Ljk0IDI3LjAwIEwxOC4wMCAyNi45OCBMMTcuNjIgMjYuOTQgTDE3LjMzIDI2LjgxIEwxNy4wNyAyNi41MCBMMTYuOTggMjYuMDAgTDE3LjA3IDIzLjMxIEwxNy4wMyAyMS4wMCBMMTcuMDggMjAuNjIgTDE3LjE5IDIwLjM4IEwxNy4zOCAyMC4xOCBMMTcuNjIgMjAuMDYgTDE4LjM4IDE5Ljk3IEwyNy4wMCAxOS45NCBMMjcuMzggMTkuOTkgTDI3LjYyIDIwLjA5IEwyNy44OCAyMC4zOCBMMjcuOTkgMjAuODEgTDI3Ljk5IDI2LjA2IEwyNy45NCAyNi40MiBMMjcuODEgMjYuNjcgTDI3LjYyIDI2Ljg0IEwyNy4zOCAyNi45NVpNNzIuNDQgMjYuOTUgTDYzLjgxIDI2Ljk4IEw2My4xOSAyNi45MCBMNjIuNzUgMjYuNzEgTDYyLjUwIDI2LjQzIEw2Mi40MCAyNi4wMCBMNjIuNDggMjMuMTkgTDYyLjM4IDIwLjg4IEw2Mi41MCAyMC40NCBMNjIuNjcgMjAuMjUgTDYyLjk0IDIwLjEwIEw2My44MSAxOS45NiBMNzIuMDYgMTkuOTUgTDcyLjYyIDIwLjAyIEw3My4wMSAyMC4xOSBMNzMuMzAgMjAuNTAgTDczLjQwIDIwLjg4IEw3My4zOSAyNS45NCBMNzMuMzEgMjYuMzEgTDczLjExIDI2LjYyIEw3Mi44MSAyNi44MyBMNzIuNDQgMjYuOTVaTTExLjQzIDI0Ljk0IEwxMS43NSAyNC43NyBMMTEuOTcgMjQuNTAgTDEyLjE2IDI0LjAwIEwxMi4yMSAyMy41NiBMMTIuMTAgMjMuMTIgTDExLjg0IDIyLjY5IEwxMS41NiAyMi40MiBMMTEuMjUgMjIuMzAgTDEwLjE5IDIyLjQxIEw3LjgxIDIyLjQ5IEwzLjc1IDIyLjUyIEwzLjQ0IDIyLjYyIEwzLjEwIDIyLjg4IEwyLjg3IDIzLjE5IEwyLjczIDIzLjU2IEwyLjc3IDI0LjA2IEwyLjk4IDI0LjU2IEwzLjI1IDI0LjgzIEwzLjYyIDI0Ljk3IEwxMS4wMCAyNC45OSBMMTEuNDMgMjQuOTRaTTg1LjkzIDI0Ljk0IEw4Ni40NCAyNC44OCBMODYuODkgMjQuNzUgTDg3LjMxIDI0LjU0IEw4Ny42MiAyNC4yNyBMODcuODQgMjMuOTQgTDg3LjkxIDIzLjYyIEw4Ny44NSAyMy4yNSBMODcuNjcgMjMuMDAgTDg3LjE5IDIyLjc0IEw4Ni4zMSAyMi41NiBMODUuNDQgMjIuNTcgTDg0LjUwIDIyLjQ4IEw4My4zOCAyMi41NCBMODIuMjUgMjIuNDMgTDc5LjgxIDIyLjM5IEw3OS4xMiAyMi41MSBMNzguNTAgMjIuNzYgTDc4LjE3IDIzLjA2IEw3OC4wMiAyMy40NCBMNzguMDQgMjMuOTQgTDc4LjMwIDI0LjQ0IEw3OC42OSAyNC43NSBMNzkuMjUgMjQuOTIgTDc5Ljk0IDI0Ljk4IEw4NS45MyAyNC45NFpNNC4wNyAyOS44OCBMOC40NCAyOS43NCBMMTEuMjUgMjkuNzQgTDExLjYyIDI5LjU2IEwxMS44OCAyOS4yMSBMMTIuMDEgMjguNjkgTDExLjk4IDI4LjEyIEwxMS44NSAyNy43NSBMMTEuNjMgMjcuNDQgTDExLjM4IDI3LjI3IEwxMS4wNiAyNy4xOSBMNy41NiAyNy4xMiBMMy42OSAyNy4xNCBMMy4zMSAyNy4zMSBMMy4wNSAyNy42MiBMMi43OCAyOC4xOSBMMi43NCAyOC42MiBMMi45MyAyOS4xOSBMMy4yMiAyOS42MiBMMy41NiAyOS44MyBMNC4wNyAyOS44OFpNODAuNDcgMjkuODEgTDg1LjI1IDI5Ljc0IEw4Ni4xMiAyOS44MCBMODYuNTAgMjkuNzcgTDg3LjA2IDI5LjU1IEw4Ny42MiAyOS4xMyBMODcuODYgMjguNzUgTDg3Ljg5IDI4LjMxIEw4Ny43NCAyNy45NCBMODcuMzEgMjcuNTIgTDg2Ljc1IDI3LjE4IEw4Ni4yNSAyNy4wNyBMODUuMTkgMjcuMTMgTDgzLjA2IDI3LjA3IEw3OS42OSAyNy4xMSBMNzkuMDAgMjcuMzEgTDc4LjI5IDI3LjgxIEw3OC4wOSAyOC4xMiBMNzguMDMgMjguNTAgTDc4LjEzIDI4Ljg4IEw3OC4zOCAyOS4xOCBMNzguODggMjkuNTMgTDc5LjM4IDI5Ljc2IEw3OS44MSAyOS44MyBMODAuNDcgMjkuODFaTTQyLjMwIDQyLjA2IEw0OC44OCA0MS45OSBMNDkuMzggNDEuOTEgTDQ5LjczIDQxLjY5IEw0OS45MCA0MS4zOCBMNDkuOTUgNDEuMDAgTDQ5Ljk4IDM1LjAwIEw0OS45MSAzNC41MCBMNDkuNzEgMzQuMTkgTDQ5LjUwIDM0LjA1IEw0OS4xOSAzMy45NiBMNDguMjUgMzMuOTkgTDQ3LjYyIDM0LjEyIEw0Ny4yNCAzNC40NCBMNDcuMTEgMzQuNzUgTDQ3LjA1IDM1LjE5IEw0Ny4wMiAzOC44MSBMNDYuOTYgMzkuMzEgTDQ2LjgzIDM5LjYyIEw0Ni42MiAzOS44MyBMNDYuMzEgMzkuOTUgTDQ1Ljk0IDM5Ljk5IEw0NC4wNiAzOS45MSBMNDMuNjIgMzkuNzkgTDQzLjMxIDM5LjU1IEw0My4xMSAzOS4xOSBMNDMuMDAgMzguNTYgTDQzLjAwIDM0Ljk0IEw0Mi45MSAzNC40NCBMNDIuNjIgMzQuMDkgTDQyLjE5IDMzLjkzIEw0MS42MiAzMy45NiBMNDEuMTkgMzQuMTkgTDQxLjAwIDM0LjUwIEw0MC45NCAzNC44OCBMNDAuOTYgNDEuMjUgTDQxLjExIDQxLjY5IEw0MS4zNiA0MS45NCBMNDEuNzUgNDIuMDYgTDQyLjMwIDQyLjA2WiIvPjwvc3ZnPg==',antifriz:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA1MiA2NyI+PHBhdGggZmlsbD0iI2ZmZiIgZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNNDcuNTAgNjYuOTUgTDUuMDYgNjYuOTYgTDQuNDQgNjYuODIgTDMuNTYgNjYuMTAgTDIuNDQgNjUuNjkgTDEuMjYgNjQuMzEgTDAuODEgNjMuMDMgTDAuMzMgNjIuMTkgTDAuMTggNjEuNzUgTDAuMDkgNjEuMTIgTDAuMDMgNTkuMDAgTDAuMTUgNTguMzggTDAuNzUgNTcuNjIgTDEuMDIgNTcuMTIgTDEuNDAgNTYuMTIgTDEuNTEgNTUuMzggTDEuNTAgNTMuNzUgTDEuNjggNDcuODEgTDEuNjAgNDIuODEgTDEuNzIgMzUuODEgTDEuNjcgMzAuNjkgTDEuNTggMjkuMDYgTDEuNjEgMjcuODggTDEuNTIgMjcuMzggTDAuODUgMjUuNzUgTDAuMjcgMjQuODEgTDAuMTIgMjQuMzggTDAuMTMgMjEuMzEgTDAuMjAgMjAuMjUgTDAuMzIgMTkuNjIgTDAuODQgMTguNzUgTDEuMjAgMTcuNzUgTDEuNjkgMTcuMDYgTDIuMTIgMTYuMjQgTDIuNzkgMTUuNTAgTDMuMTIgMTQuNDAgTDMuODUgMTMuNjIgTDQuMjMgMTIuODEgTDQuNjkgMTIuMTUgTDUuMDYgMTEuMzggTDUuODMgMTAuNjIgTDYuMzEgOS41NiBMNy4xMiA4LjM4IEw3Ljc3IDcuNzUgTDcuOTcgNy4zOCBMOC4wMCA2LjY5IEw3Ljc3IDYuMTkgTDcuNDQgNS45NiBMNi42OSA1Ljg0IEw2LjM4IDUuNzEgTDYuMTMgNS40NCBMNS45OCA1LjAwIEw1LjkwIDQuMTkgTDUuOTkgMS4zMSBMNi4xMyAwLjYyIEw2LjUwIDAuMjAgTDcuMDAgMC4wMyBMNy44MSAtMC4wNCBMOS4xOSAtMC4wNSBMOS43NSAwLjE0IEw5Ljk4IDAuMzggTDEwLjEyIDAuNzUgTDEwLjE1IDIuMzEgTDEwLjM4IDMuMDYgTDEwLjYyIDMuNDUgTDEwLjk0IDMuNzQgTDExLjMxIDMuOTEgTDExLjY5IDMuOTUgTDEyLjM4IDMuNzkgTDEyLjYyIDMuNTkgTDEyLjgwIDMuMzEgTDEyLjk1IDIuNTYgTDEzLjAyIDAuNjkgTDEzLjE5IDAuMzEgTDEzLjUxIDAuMDYgTDEzLjg4IC0wLjA0IEwxNC4yNSAtMC4wNCBMMTQuNTYgMC4wNSBMMTQuODEgMC4yNSBMMTQuOTggMC42OSBMMTQuOTYgMi4yNSBMMTUuMTcgMy4wNiBMMTUuNDMgMy40NCBMMTUuNzUgMy42OSBMMTYuMTIgMy44NSBMMTYuNTYgMy45MCBMMTcuMDAgMy44MyBMMTcuMzMgMy42OSBMMTcuNjEgMy40NCBMMTcuODAgMy4xMiBMMTcuOTcgMi4zMSBMMTcuOTYgMC42OSBMMTguMTkgMC4xOSBMMTguNTAgMC4wMCBMMTguODggLTAuMDYgTDIwLjEyIC0wLjA1IEwyMC42MiAwLjA4IEwyMS44MCAxLjI1IEwyMS45NCAxLjU2IEwyMS45OSAyLjAwIEwyMS45OCA0LjE5IEwyMS44MiA0LjgxIEwyMS40NCA1LjI0IEwyMC41NiA1LjY2IEwyMC4xOSA1LjkzIEwxOS45MSA2LjI1IEwxOS43NSA2LjYyIEwxOS43NCA3LjEyIEwxOS45MCA3LjU2IEwyMC4xOSA3Ljg1IEwyMC42MiA4LjAwIEwyMy4zMSA3Ljk3IEwyMy44MSA3LjkwIEwyNC4yNCA3Ljc1IEwyNS42MiA2LjgzIEwyNi4zOCA2LjA2IEwyOC41MCA0Ljc5IEwyOS4xMiA0LjIxIEwyOS44MSAzLjc1IEwzMC41MCAzLjE2IEwzMS40NCAyLjc3IEwzMi4xMiAyLjE4IEwzMi45NCAxLjcyIEwzMy42MiAxLjIwIEwzNC42NSAwLjg4IEwzNS41NiAwLjMxIEwzNi4wNiAwLjE3IEwzNy41MCAwLjIwIEwzOC44MSAwLjExIEw0MC4zOCAwLjIwIEw0MS43NSAwLjEyIEw0Mi41NiAwLjE1IEw0My4zMSAwLjI5IEw0NC40NCAwLjgxIEw0NS42MiAxLjA1IEw0Ni4wMCAxLjI1IEw0Ni41NiAxLjczIEw0Ny41OSAyLjQ0IEw0OC42MSAzLjY5IEw0OS4xMiA0LjYxIEw0OS44NCA1LjMxIEw0OS45NyA1LjY5IEw1MC4wNiA2Ljc1IEw1MC41MyA3Ljk0IEw1MC44MyA5LjI1IEw1MC45NiAxMC42OSBMNTAuOTggMTQuMzggTDUxLjExIDE0Ljg4IEw1MS40NiAxNS43NSBMNTEuODggMTcuNzYgTDUxLjk3IDE4LjYyIEw1MS45OSAyNS4xOSBMNTEuNzkgMjUuNjkgTDUxLjA3IDI2LjM4IEw1MC45NCAyNy4wMCBMNTAuOTUgNTYuMDYgTDUxLjExIDU2Ljc1IEw1MS43MSA1Ny41MCBMNTEuOTAgNTguMDAgTDUxLjk4IDU4LjgxIEw1MS45NyA2MS4zMSBMNTEuOTEgNjEuOTQgTDUxLjgwIDYyLjMxIEw1MS4xMiA2My4xOCBMNTAuNzEgNjQuMzEgTDQ5Ljg0IDY1LjYyIEw0OS41NiA2NS44OCBMNDguODEgNjYuMjUgTDQ4LjEyIDY2Ljc0IEw0Ny41MCA2Ni45NVpNNDQuMTkgMTguMDAgTDQ0LjUwIDE3LjkxIEw0NC43MyAxNy43NSBMNDUuNjggMTYuNjIgTDQ1Ljg2IDE2LjI1IEw0NS44OSAxNS44MSBMNDUuNzUgMTQuNzUgTDQ1LjI0IDEzLjMxIEw0NS4wNCAxMi4yNSBMNDQuOTcgMTEuMzEgTDQ0LjkzIDguNjIgTDQ0Ljc0IDguMjUgTDQzLjY5IDcuMTUgTDQyLjUwIDYuMjUgTDQyLjA2IDYuMDkgTDM2Ljc1IDYuMDcgTDM2LjI1IDYuMjEgTDM1LjQ0IDYuNzUgTDM0LjU2IDcuMTQgTDMzLjEyIDguMjggTDMyLjIyIDkuNDQgTDMyLjA0IDEwLjAwIEwzMi4wNyAxMC4zOCBMMzIuMjEgMTAuNzUgTDMyLjk1IDExLjYyIEwzMy45NCAxMi4yNCBMMzQuNTYgMTIuNzMgTDM1LjU2IDEzLjEyIEwzNi4zOCAxMy44NyBMMzcuMzggMTQuMjUgTDM4LjAwIDE0LjczIEwzOC44MSAxNS4xOCBMMzkuNTAgMTUuNzUgTDQwLjYyIDE2LjA5IEw0MS40MSAxNi44MSBMNDIuMzEgMTcuMjIgTDQzLjA2IDE3Ljc5IEw0My42MiAxNy45OSBMNDQuMTkgMTguMDBaTTYuMjQgMTguOTQgTDYuNTMgMTguODEgTDYuNzUgMTguNjIgTDcuMjEgMTcuNzUgTDcuNzIgMTcuMDYgTDcuOTEgMTYuNjIgTDguMTkgMTUuNjIgTDguODAgMTQuODEgTDkuMTkgMTMuNjMgTDkuNzcgMTIuODEgTDkuODEgMTIuNTAgTDkuNzIgMTIuMjUgTDkuNTQgMTIuMDYgTDkuMTkgMTEuODcgTDguNjkgMTEuNzIgTDguMzEgMTEuNzkgTDcuMzggMTIuODAgTDcuMDggMTMuMjUgTDYuNzQgMTQuMTIgTDYuMjIgMTQuODggTDUuODQgMTUuNjkgTDUuMTIgMTYuNjIgTDQuODggMTguMDAgTDQuOTcgMTguNTYgTDUuMTkgMTguODAgTDUuNDQgMTguOTMgTDUuODEgMTguOTkgTDYuMjQgMTguOTRaTTI2Ljk3IDU2Ljg4IEwyNy41MCA1Ni41OCBMMjcuODAgNTYuMTIgTDI3Ljk0IDU1LjU2IEwyOC4wMSA1NC4zOCBMMjguMjUgNTMuODMgTDI4LjQ0IDUzLjcxIEwyOC42OSA1My42OSBMMzAuMDYgNTQuMTggTDMwLjUwIDU0LjE4IEwzMC43NSA1NC4wMiBMMzAuOTMgNTMuNzUgTDMxLjMzIDUyLjY5IEwzMS4yMSA1Mi4xOSBMMzAuNjIgNTEuNDQgTDMwLjI5IDUxLjE5IEwyOS4zOCA1MC43OCBMMjguMjEgNDkuNzUgTDI4LjAxIDQ5LjQ0IEwyNy45NCA0OS4wMCBMMjcuOTQgNDQuODEgTDI4LjA0IDQ0LjM4IEwyOC4yNyA0NC4xMiBMMjguNjkgNDQuMDEgTDI5LjE5IDQ0LjEyIEwzMC4wMSA0NC43NSBMMzEuMTkgNDUuMjQgTDMxLjgxIDQ1LjY4IEwzMi41NiA0Ni4wNiBMMzIuODQgNDYuMzEgTDMzLjQ5IDQ3LjM4IEwzMy42MSA0Ny42OSBMMzMuNTggNDkuNjkgTDMzLjY4IDUwLjQ0IEwzNC4wNiA1MS4yOSBMMzQuNDQgNTEuNjMgTDM0Ljc1IDUxLjY5IEwzNS4wNiA1MS42MSBMMzUuNDQgNTEuMzggTDM1LjY5IDUxLjExIEwzNS45MiA1MC41NiBMMzYuMDMgNDkuMzggTDM2LjE5IDQ5LjA4IEwzNi4zOCA0OC45MiBMMzYuNzUgNDguODIgTDM3LjI1IDQ4LjkxIEwzNy42OSA0OS4xMCBMMzguMjUgNDkuNTEgTDM4LjU2IDQ5LjU3IEwzOC44MSA0OS40NyBMMzkuNTYgNDguOTQgTDM5Ljg5IDQ4LjU2IEw0MC4wMiA0Ny45NCBMMzkuODggNDcuMzYgTDM5LjYyIDQ3LjA3IEwzOC4zMCA0Ni4wMCBMMzguMDcgNDUuNTYgTDM4LjExIDQ1LjMxIEwzOC4yMyA0NS4xMiBMMzkuMTkgNDQuNDUgTDM5LjY0IDQ0LjAwIEwzOS44NiA0My42OSBMMzkuOTggNDMuMjUgTDM5Ljk4IDQyLjgxIEwzOS44NiA0Mi40NCBMMzkuNjYgNDIuMTkgTDM5LjM4IDQyLjAzIEwzOS4wMCA0MS45NyBMMzguMTIgNDEuOTkgTDM3LjY5IDQyLjA2IEwzNy4zOCA0Mi4yMyBMMzYuNjkgNDIuODMgTDM1LjY5IDQzLjIzIEwzNC45NCA0My44MiBMMzQuNTAgNDMuODkgTDM0LjE3IDQzLjc1IEwzMy42OSA0My4yMCBMMzMuNDQgNDMuMDIgTDMyLjYyIDQyLjcwIEwzMS44MSA0Mi4xMiBMMzAuNTYgNDEuNjEgTDMwLjE0IDQxLjEyIEwzMC4wMiA0MC42MiBMMzAuMTAgNDAuMzEgTDMwLjMyIDQwLjA2IEwzMS4zMSAzOS42NiBMMzEuODggMzkuMjUgTDMyLjcwIDM4LjgxIEwzMy40NCAzOC4xNCBMMzMuOTQgMzcuOTggTDM0Ljk0IDM3LjkzIEwzNS40NCAzNy45OSBMMzUuODEgMzguMTcgTDM2LjQ1IDM4Ljc1IEwzNy41NiAzOS4wNiBMMzguMzggMzkuNjggTDM4LjY5IDM5LjcxIEwzOS4wNiAzOS41MiBMMzkuNjIgMzkuMDEgTDM5Ljg4IDM4LjY1IEw0MC4wMSAzOC4xMiBMMzkuOTggMzcuNjIgTDM5Ljg4IDM3LjM2IEwzOS42NyAzNy4xMiBMMzguODEgMzYuNjggTDM4LjQ2IDM2LjM4IEwzOC4yMCAzNS45NCBMMzguMTcgMzUuNTYgTDM4LjI2IDM1LjMxIEwzOC40NSAzNS4xMiBMMzkuMzggMzQuNzggTDM5LjcxIDM0LjUwIEwzOS45NiAzMy45NCBMNDAuMDUgMzMuMTIgTDM5Ljk5IDMyLjYyIEwzOS44MSAzMi4yNiBMMzkuNTAgMzIuMDIgTDM5LjEyIDMxLjkzIEwzOC41NiAzMS45NSBMMzguMDAgMzIuMDkgTDM2Ljg4IDMyLjgzIEwzNi41NiAzMi44NyBMMzYuMjUgMzIuNzYgTDM2LjA3IDMyLjU2IEwzNS45NiAzMi4yNSBMMzUuOTggMzAuNzUgTDM1LjgxIDMwLjE0IEwzNS41NiAyOS44NiBMMzUuMjUgMjkuNzAgTDM0Ljg4IDI5LjY1IEwzNC41MCAyOS43MiBMMzMuODggMzAuMTUgTDMzLjUzIDMwLjc1IEwzMy4zMyAzMi4zOCBMMzMuMzcgMzQuMTIgTDMzLjI0IDM0LjU2IEwzMi45NSAzNS4wMCBMMzIuMzggMzUuNjAgTDMxLjI1IDM2LjExIEwzMC40NCAzNi44MCBMMjkuNDQgMzcuMDggTDI4LjYyIDM3LjY2IEwyOC40NCAzNy42OCBMMjguMjUgMzcuNjEgTDI4LjA1IDM3LjMxIEwyNy45NyAzNi44MSBMMjcuOTUgMzIuOTQgTDI4LjA1IDMyLjMxIEwyOC4yNiAzMS45NCBMMjguNzQgMzEuNDQgTDI5Ljc5IDMwLjc1IEwzMS4xNyAyOS41NiBMMzEuNTMgMjkuMDAgTDMxLjYwIDI4LjUwIEwzMS40OSAyOC4xOSBMMzEuMDAgMjcuMzggTDMwLjc1IDI3LjE0IEwzMC41MCAyNy4wNSBMMzAuMDAgMjcuMTQgTDI5LjM4IDI3LjY5IEwyOS4wNiAyNy44NyBMMjguNjIgMjcuOTMgTDI4LjI1IDI3LjgxIEwyOC4wNiAyNy42MSBMMjcuOTUgMjcuMzEgTDI4LjAwIDI1Ljg4IEwyNy44NCAyNS4zMSBMMjcuNjIgMjUuMDkgTDI3LjMzIDI0Ljk0IEwyNi40NCAyNC43NyBMMjUuNTYgMjQuOTYgTDI1LjI3IDI1LjEyIEwyNS4xMCAyNS4zMSBMMjQuOTUgMjUuODEgTDI0Ljk1IDI3LjE5IEwyNC44NCAyNy41MCBMMjQuNjkgMjcuNjcgTDI0LjQ0IDI3Ljc4IEwyNC4xOSAyNy43NiBMMjMuOTQgMjcuNjUgTDIzLjE5IDI3LjEwIEwyMi44MSAyNy4wMCBMMjIuNDQgMjcuMDQgTDIyLjE5IDI3LjE3IEwyMS45NyAyNy40NCBMMjEuMzggMjguNjkgTDIxLjQzIDI5LjE5IEwyMS43MCAyOS42MiBMMjMuMTEgMzAuNzUgTDI0LjExIDMxLjM4IEwyNC42NiAzMS45NCBMMjQuOTEgMzIuMzggTDI0Ljk5IDMyLjk0IEwyNC45NyAzNi45NCBMMjQuODggMzcuNDEgTDI0LjYyIDM3LjY5IEwyNC40NCAzNy43NSBMMjQuMTkgMzcuNzEgTDIzLjM4IDM3LjE0IEwyMi40NSAzNi44MSBMMjEuNjkgMzYuMTIgTDIwLjU2IDM1LjU3IEwxOS45MiAzNC44OCBMMTkuNTcgMzQuMjUgTDE5LjQ0IDMzLjU2IEwxOS40MCAzMi4wNiBMMTkuNDkgMzAuNjIgTDE5LjIxIDMwLjEyIEwxOC42MiAyOS42NCBMMTguMjUgMjkuNTYgTDE3Ljg4IDI5LjY0IEwxNy40MyAyOS44OCBMMTcuMTEgMzAuMTkgTDE2LjkzIDMwLjU2IEwxNi44MyAzMS4wMCBMMTYuNzggMzIuMzEgTDE2LjY2IDMyLjU2IEwxNi40NCAzMi43MyBMMTYuMTIgMzIuODAgTDE1Ljc1IDMyLjc0IEwxNC44MSAzMi4xMiBMMTQuMTkgMzEuOTQgTDEzLjUwIDMyLjAwIEwxMy4yNSAzMi4xNCBMMTMuMDUgMzIuMzggTDEyLjgxIDMyLjk0IEwxMi43MiAzMy40NCBMMTIuNzcgMzMuODEgTDEyLjk3IDM0LjM4IEwxMy4xMiAzNC42MyBMMTMuMzggMzQuODUgTDE0LjM4IDM1LjIxIEwxNC41MSAzNS4zOCBMMTQuNTUgMzUuNTYgTDE0LjQ3IDM1Ljg4IEwxNC4xMiAzNi4zOSBMMTMuODEgMzYuNzMgTDEzLjE5IDM3LjIwIEwxMi45NSAzNy42MiBMMTIuODkgMzguMDYgTDEyLjk3IDM4LjU2IEwxMy4xNCAzOC45NCBMMTMuNDQgMzkuMjcgTDEzLjk0IDM5LjU3IEwxNC4zOCAzOS42MSBMMTUuMzAgMzkuMDYgTDE2LjEyIDM4LjcxIEwxNi43NSAzOC4yNSBMMTcuMTIgMzguMDcgTDE3Ljg4IDM3Ljk1IEwxOC45NCAzOC4wMSBMMTkuNTAgMzguMjEgTDIwLjA2IDM4LjcxIEwyMC44MiAzOS4xOSBMMjEuNDggMzkuNzUgTDIyLjM4IDM5Ljk3IEwyMi42MiA0MC4xMCBMMjIuODUgNDAuMzggTDIyLjkwIDQwLjY5IEwyMi43NCA0MS4xOSBMMjIuMzEgNDEuNjMgTDIwLjg4IDQyLjIwIEwyMC4xOSA0Mi42OSBMMTkuMjMgNDMuMTIgTDE4LjUwIDQzLjc3IEwxOC4wNiA0My45MyBMMTcuNjkgNDMuOTIgTDE3LjM5IDQzLjgxIEwxNi42MiA0My4wOSBMMTUuNjIgNDIuNzAgTDE0LjY5IDQyLjA1IEwxMy44OCA0MS45MyBMMTMuNTYgNDEuOTggTDEzLjI3IDQyLjEyIEwxMi45NyA0Mi41MCBMMTIuNzIgNDMuMTIgTDEyLjY5IDQzLjUwIEwxMi43OSA0My44MSBMMTMuMDkgNDQuMzEgTDEzLjM4IDQ0LjYyIEwxMy42OSA0NC43OCBMMTQuNTYgNDUuMDAgTDE0Ljc3IDQ1LjE5IEwxNC44NiA0NS41MCBMMTQuNjYgNDUuODggTDEyLjkwIDQ3LjMxIEwxMi42NiA0Ny43NSBMMTIuNjAgNDguMTkgTDEyLjcyIDQ4LjY5IEwxMy4wNiA0OS4zNiBMMTMuMzEgNDkuNjQgTDEzLjYyIDQ5Ljc5IEwxMy45NCA0OS44MSBMMTQuMjUgNDkuNzQgTDE1LjA2IDQ5LjE2IEwxNS41MCA0OC45OCBMMTYuMDYgNDguOTMgTDE2LjQ0IDQ5LjA1IEwxNi42MiA0OS4yNSBMMTYuNzYgNDkuNTYgTDE2Ljk0IDUxLjA2IEwxNy4xMiA1MS41NiBMMTcuMzEgNTEuNzUgTDE3LjU2IDUxLjg2IEwxNy44OCA1MS45MCBMMTguMjUgNTEuODIgTDE4LjUwIDUxLjY5IEwxOC43NSA1MS40NCBMMTkuMTEgNTAuNjIgTDE5LjM1IDQ5LjQ0IEwxOS4yOSA0Ny42OSBMMTkuNDQgNDcuMzEgTDIwLjA4IDQ2LjMxIEwyMS40NSA0NS4yNSBMMjIuNjIgNDQuODcgTDIzLjU2IDQ0LjA5IEwyNC4xMiA0My45NiBMMjQuNjIgNDQuMDkgTDI0Ljg5IDQ0LjM4IEwyNS4wMCA0NC44MSBMMjQuOTkgNDkuMDAgTDI0LjkyIDQ5LjQ0IEwyNC42NSA0OS44MSBMMjMuNDQgNTAuNzEgTDIyLjU2IDUxLjEwIEwyMi4yNSA1MS4zNCBMMjEuNjQgNTIuMjUgTDIxLjU2IDUyLjUwIEwyMS41NyA1Mi44MSBMMjEuOTUgNTMuNjIgTDIyLjE5IDUzLjg1IEwyMi41MCA1NC4wMCBMMjMuMjUgNTQuMDAgTDI0LjI1IDUzLjU0IEwyNC40NCA1My41MSBMMjQuNjIgNTMuNTcgTDI0Ljg4IDU0LjAwIEwyNS4wMCA1NS41NiBMMjUuMzAgNTYuMzEgTDI1LjYyIDU2LjY1IEwyNi4wMCA1Ni44NSBMMjYuNTAgNTYuOTQgTDI2Ljk3IDU2Ljg4WiIvPjwvc3ZnPg=='};
 return '<img alt="" draggable="false" style="display:block;width:100%;height:100%;object-fit:contain" src="'+(images[kind]||images.akpp)+'">';
}
function queueServiceIcon(kind){return serviceCardIcon(kind);}
function render(){
 if($('leaderQueues'))$('leaderQueues').classList.add('hidden');
 if(!snapshot)return;
 const round=snapshot.state.round_number,members=snapshot.members,mine=members.find(m=>m.user_id===profile.user_id);
 const ordered=members.filter(m=>m.position!==null&&m.position!==undefined&&m.box!==null&&m.box!==undefined).slice().sort((a,b)=>Number(a.position)-Number(b.position)||Number(a.box)-Number(b.box));
 $('countPill').textContent=ordered.length;
 const canManage=isManager||isAdmin;$('managerActions').classList.toggle('hidden',!canManage);$('queueActionHead').classList.toggle('hidden',!canManage);document.body.dataset.bardahlRole=isManager?'manager':'master';if(!isManager&&document.body.getAttribute('data-bg-style')==='kittens'){document.body.setAttribute('data-bg-style','classic');try{localStorage.setItem('bardahl-bg-choice','classic')}catch(e){}}document.querySelectorAll('.bardahl-theme-option[data-style="kittens"]').forEach(b=>{b.hidden=!isManager;b.classList.toggle('hidden',!isManager)});
 $('queue').innerHTML=ordered.length?ordered.map(m=>{const logs=snapshot.services.filter(x=>x.user_id?x.user_id===m.user_id:x.master_name===m.name).slice().sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)||Number(a.id)-Number(b.id));const cells=Array.from({length:6},(_,i)=>{const log=logs[i]||null;const service=log?log.service:'';const mayRemove=log&&(canManage||(m.user_id===profile.user_id&&role==='master'));const kind=service==='АКПП'?'akpp':service==='Антифриз'?'antifriz':'haldex';const tm=log&&log.created_at?new Date(log.created_at).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Almaty'}):'';return '<td>'+(log?'<div class="service-chip '+kind+'" title="'+esc(service)+'"><span class="chip-symbol">'+queueServiceIcon(kind)+'</span><span class="chip-copy"><span>'+esc(service)+'</span><small>'+esc(tm)+'</small></span>'+(mayRemove?'<button type="button" class="service-remove" data-action="remove-service" data-log-id="'+esc(log.id)+'" title="Убрать услугу" aria-label="Убрать услугу '+esc(service)+'">×</button>':'')+'</div>':'<div class="empty-service-slot">–</div>')+'</td>'}).join('');return '<tr class="'+(m.user_id===profile.user_id?'mine':'')+'"><td><div class="queue-position-number">№'+Number(m.position)+'</div><div class="queue-name-mini">'+esc(m.name)+'</div></td><td><div class="queue-box-number">№ '+Number(m.box)+'</div></td>'+cells+(canManage?'<td class="queue-action-cell"><button type="button" class="remove-master-btn" data-action="remove-master" data-master="'+esc(m.name)+'" aria-label="Освободить место в очереди" title="Убрать место">✕</button></td>':'')+'</tr>' }).join(''):'<tr><td class="queue-empty" colspan="9">Пока нет занятых мест в очереди.</td></tr>';
 const member=!!mine,positioned=!!(mine&&mine.position!==null&&mine.position!==undefined&&mine.box!==null&&mine.box!==undefined);
 $('positionCard').classList.toggle('hidden',role!=='master'||(member&&positioned&&!positionEditorOpen));
 if(role==='master'&&!positioned)positionEditorOpen=true;
 $('positionChooser').classList.toggle('hidden',role!=='master'||positioned&&!positionEditorOpen);
 $('queueTableCard').classList.toggle('hidden',role==='master'&&!positioned);
 $('positionHelp').textContent='Выберите свободный бокс и позицию, затем подтвердите вход в очередь.';
 $('joinBtn').textContent=positioned?'Сохранить место':'Встать в очередь';
 $('leaveBtn').classList.toggle('hidden',role==='manager'||role==='leader'||!member);$('leaveBtn').style.setProperty('display',(role==='manager'||role==='leader'||!member)?'none':'','important');
 $('myPanelCard').classList.toggle('hidden',role!=='master'||!positioned);
 $('myPanelTitle').textContent='Выберите услугу';
 $('myPanel').innerHTML=positioned?panelHtml(mine,round):'';
 const boxSel=$('boxSelect');
 const oldBox=boxSel.value;
 const occupiedBoxes=new Set(members.filter(m=>m.box!==null&&m.box!==undefined&&m.user_id!==profile.user_id).map(m=>Number(m.box)));
 boxSel.innerHTML='<option value="">— Выберите бокс —</option>'+Array.from({length:queueCapacity()},(_,i)=>i+1).map(n=>'<option value="'+n+'" '+(occupiedBoxes.has(n)?'disabled ':'')+'>Бокс № '+n+(occupiedBoxes.has(n)?' · занят':'')+'</option>').join('');
 const wantedBox=(mine&&mine.box!=null&&positionEditorOpen&&!oldBox)?String(mine.box):oldBox;
 if(wantedBox)boxSel.value=wantedBox;
 if(!boxSel.value&&positionEditorOpen&&mine&&mine.box)boxSel.value=String(mine.box);
 const oldPosition=$('positionSelect').value;
 const selectedBox=Number(boxSel.value||0),ownPos=mine&&mine.position?Number(mine.position):null;
 const occupied=new Set(members.filter(m=>m.position!==null&&m.position!==undefined).map(m=>Number(m.position)));
 $('positionSelect').innerHTML='<option value="">'+'— Выберите позицию —'+'</option>'+Array.from({length:queueCapacity()},(_,i)=>i+1).map(n=>'<option value="'+n+'" '+(!selectedBox?'disabled ':'')+(occupied.has(n)&&n!==ownPos?'disabled ':'')+(n===ownPos?'selected':'')+'>Позиция № '+n+(occupied.has(n)&&n!==ownPos?' · занято':'')+'</option>').join('');
 if(oldPosition && [...$('positionSelect').options].some(o=>o.value===oldPosition&&!o.disabled))$('positionSelect').value=oldPosition;
}
async function joinQueue(){if(role!=='master')return toast('Встать в очередь может только мастер');const mine=snapshot&&snapshot.members.find(m=>m.user_id===profile.user_id);if(!positionEditorOpen&&!(mine&&mine.position!==null&&mine.position!==undefined)){positionEditorOpen=true;render();return}const box=Number($('boxSelect').value),pos=Number($('positionSelect').value);if(!box||box<1||box>queueCapacity())return toast('Выберите бокс от 1 до '+queueCapacity());if(!pos||pos<1||pos>queueCapacity())return toast('Выберите позицию от 1 до '+queueCapacity());if(snapshot&&snapshot.members.some(m=>m.user_id!==profile.user_id&&Number(m.box)===box))return toast('Этот бокс уже занят');if(snapshot&&snapshot.members.some(m=>m.user_id!==profile.user_id&&Number(m.position)===pos))return toast('Эта позиция уже занята');try{if(!snapshot||!snapshot.members.some(m=>m.user_id===profile.user_id)){const enter=await queueRpc('enter_queue',{p_name:me});if(enter.error)throw enter.error;await loadAll()}const r=await queueRpc('assign_position',{p_name:me,p_box:box,p_position:pos});if(r.error)throw r.error;toast('Вы в боксе №'+box+', позиция №'+pos);positionEditorOpen=false;selectedServices=[];await loadAll()}catch(e){toast('Не удалось встать в очередь: '+e.message)}}
async function saveServices(){if(!selectedServices.length)return toast('Выберите хотя бы одну услугу');const btn=$('saveServicesBtn');if(btn){btn.disabled=true;btn.textContent='Сохраняем…'}try{if(!db)throw new Error('Нет соединения с базой. Обновите страницу и войдите снова.');const chosen=[...selectedServices];const r=await queueRpc('record_services',{p_name:me,p_services:chosen});if(r.error)throw r.error;await loadAll();const check=await db.from('queue_service_log').select('id,service,round_number').eq('master_name',me).order('created_at',{ascending:false}).limit(100);if(check.error)throw check.error;const saved=check.data||[];const missing=chosen.filter(s=>!saved.some(x=>x.service===s));if(missing.length)throw new Error('База не подтвердила запись услуг: '+missing.join(', ')+'. Проверьте, что обновлённый setup.sql выполнен в Supabase → SQL Editor.');selectedServices=[];render();toast('Сохранено: '+chosen.join(', ')+'. Таблица обновлена у всех.')}catch(e){toast('Ошибка сохранения: '+(e.message||String(e)));render()}finally{const b=$('saveServicesBtn');if(b&&selectedServices.length===0){b.disabled=true;b.textContent='Сохранить услуги'}}}
function toggleService(service){if(!SERVICES.includes(service))return;selectedServices=selectedServices.includes(service)?selectedServices.filter(s=>s!==service):[...selectedServices,service];render()}
async function removeServiceLog(logId,button){
 if(!me)return toast('Сначала войдите в приложение');
 if(!logId||!/^\d+$/.test(String(logId)))return toast('Не удалось определить услугу');
 if(!confirm('Убрать эту услугу из таблицы?'))return;
 if(button){button.disabled=true;button.textContent='…'}
 try{
  const r=await queueRpc('delete_queue_service_for_user',{p_actor:me,p_id:Number(logId)});
  if(r.error)throw r.error;
  await loadAll();
  toast('Услуга удалена из таблицы');
 }catch(e){
  toast('Не удалось убрать услугу: '+(e.message||String(e)));
  if(button){button.disabled=false;button.textContent='×'}
 }
}
async function removeMasterFromQueue(name,button){
 if(!isManager&&!isAdmin)return toast('Убирать мастеров из очереди может только менеджер или администратор');
 if(!name||!snapshot?.members.some(m=>m.name===name))return toast('Мастер уже отсутствует в очереди');
 if(!confirm('Убрать мастера «'+name+'» из очереди? Его позиция освободится. История услуг и заказы сохранятся.'))return;
 if(button){button.disabled=true;button.textContent='Убираем…'}
 try{const r=await queueRpc('manager_remove_queue_member',{p_master:name});if(r.error)throw r.error;await loadAll();toast('Мастер «'+name+'» убран из очереди')}catch(e){toast('Не удалось убрать мастера: '+(e.message||String(e)))}finally{if(button){button.disabled=false;button.textContent='✕ Убрать'}}
}
async function resetCircles(){if(!isManager&&!isAdmin)return toast('Сброс доступен только менеджеру или администратору');if(!confirm('Сбросить отметки кругов и начать очередь заново? Мастера и их позиции сохранятся.'))return;const b=$('resetCirclesBtn');if(b){b.disabled=true;b.textContent='Сбрасываем…'}try{const r=await queueRpc('manager_reset_circles',{p_manager:me});if(r.error)throw r.error;selectedServices=[];await loadAll();toast('Очередь сброшена. Мастера и позиции сохранены.')}catch(e){toast('Не удалось сбросить очередь: '+(e.message||String(e)))}finally{if(b){b.disabled=false;b.textContent='Сбросить очередь'}}}
async function leaveQueue(){if(!confirm('Выйти из очереди и освободить своё место?'))return;try{const r=await queueRpc('leave_queue',{p_name:me});if(r.error)throw r.error;toast('Вы вышли из очереди');selectedServices=[];positionEditorOpen=false;await loadAll()}catch(e){toast('Не удалось выйти: '+e.message)}}
async function logout(){clearContinuityForCurrentUser();resetNewUiState();orderLoadVersion++;workCart=[];editingOrderId=null;leaderSelectedMaster=null;$('orderCar').value='';$('orderDate').value=workToday();$('saveOrder').textContent='Сохранить заказ';$('cancelEdit').classList.add('hidden');drawWorkCart();stopLiveSync();try{if(db)await db.auth.signOut()}catch(e){}me='';role='';isManager=false;isLeader=false;isAdmin=false;document.body.classList.remove('is-staff');document.body.classList.remove('is-manager');document.body.classList.remove('is-admin');document.body.classList.remove('is-leader');adminAccounts=[];profile=null;snapshot=null;workOrders=[];selectedServices=[];positionEditorOpen=false;$("app").classList.add('hidden');$("passwordChangeCard").classList.add('hidden');$("loginCard").classList.remove('hidden');$("loginEmail").value='';$("loginPassword").value='';}
$("loginBtn").addEventListener('click',login);$("changePasswordBtn").addEventListener('click',changeFirstPassword);$("loginPassword").addEventListener('keydown',e=>{if(e.key==='Enter')login()});$('boxSelect').addEventListener('change',render);$("joinBtn").addEventListener('click',joinQueue);$("leaveBtn").addEventListener('click',leaveQueue);$("headerLogoutBtn").addEventListener('click',()=>{if(confirm('Выйти из аккаунта?'))logout()});$("resetCirclesBtn").addEventListener('click',resetCircles);$("queue").addEventListener('click',e=>{const b=e.target.closest('button[data-action="remove-service"]');if(b){removeServiceLog(b.dataset.logId,b);return}const rm=e.target.closest('button[data-action="remove-master"]');if(rm)removeMasterFromQueue(rm.dataset.master,rm)});
$("myPanel").addEventListener('click',e=>{const b=e.target.closest('button[data-action]');if(b&&b.dataset.action==='toggle-service'){toggleService(b.dataset.service);return}if(e.target.closest('#saveServicesBtn'))saveServices()});// Shared cloud order book — stored in the same Supabase project as the queue.
// WORK_CATALOG (прайс услуг) находится в index.html
let workCart=[],workOrders=[],editingOrderId=null,leaderPeriodValue="day",leaderSelectedMaster=null;

// Restore the visible screen and an unfinished order after iOS closes the web-app process.
const CONTINUITY_PREFIX='bardahl-continuity-v1:';
const DRAFT_MAX_AGE_MS=7*24*60*60*1000;
let continuityReady=false,continuitySaveTimer=null;
function continuityKey(userId){return CONTINUITY_PREFIX+String(userId)}
function readContinuity(userId){
 if(!userId)return null;
 try{const raw=localStorage.getItem(continuityKey(userId));const data=raw?JSON.parse(raw):null;
  return data&&data.version===1&&typeof data.updatedAt==='number'?data:null;
 }catch(e){return null}
}
function currentContinuityDraft(){
 if(role!=='master')return null;
 const car=$('orderCar').value.trim(),comment=$('workComment').value;
 if(!car&&!comment&&!workCart.length&&!editingOrderId)return null;
 return {car,comment,master:$('orderMaster').value,date:$('orderDate').value,
  editingOrderId:editingOrderId||null,
  items:workCart.map(it=>({name:String(it.name||''),price:Number(it.price)||0,
   ...(it.quantity?{quantity:Number(it.quantity)}:{}),...(it.isCustomSto?{isCustomSto:true}:{})})),
  savedAt:Date.now()};
}
function saveContinuity(){
 if(!continuityReady||!profile?.user_id)return;
 try{const data={version:1,updatedAt:Date.now(),page:$('ordersPage').classList.contains('hidden')?'queue':'orders',
   scrollY:Math.max(0,Math.round(window.scrollY||0)),
   draft:currentContinuityDraft()};
  localStorage.setItem(continuityKey(profile.user_id),JSON.stringify(data));
 }catch(e){/* Private browsing or quota restrictions must not break the application. */}
}
function scheduleContinuitySave(){
 if(!continuityReady)return;
 clearTimeout(continuitySaveTimer);
 continuitySaveTimer=setTimeout(saveContinuity,120);
}
function clearContinuityForCurrentUser(){
 clearTimeout(continuitySaveTimer);continuityReady=false;
 if(profile?.user_id){try{localStorage.removeItem(continuityKey(profile.user_id))}catch(e){}}
}
function restoreContinuityAfterBoot(saved){
 // Restore the page and unfinished order, but never restore an old report date.
 // A fresh login/session must always start with the current calendar day in Kazakhstan.
 const draft=saved?.draft;
 if(role==='master'&&draft&&Number.isFinite(draft.savedAt)&&Date.now()-draft.savedAt>=0&&Date.now()-draft.savedAt<DRAFT_MAX_AGE_MS){
  const savedEditId=typeof draft.editingOrderId==='string'?draft.editingOrderId:null;
  const original=savedEditId?workOrders.find(o=>o.id===savedEditId):null;
  // Never accidentally create a duplicate new order from an expired edit draft.
  if(!savedEditId||(original&&canModifyWorkOrder(original))){
   editingOrderId=savedEditId;
   $('orderCar').value=typeof draft.car==='string'?draft.car.slice(0,300):'';
   $('orderMaster').value=typeof draft.master==='string'?draft.master.slice(0,200):'';
   if(typeof draft.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(draft.date))$('orderDate').value=draft.date;
   workCart=Array.isArray(draft.items)?draft.items.slice(0,150).filter(it=>it&&typeof it.name==='string'&&Number.isFinite(Number(it.price))&&Number(it.price)>=0).map(it=>({name:it.name.slice(0,300),price:Number(it.price),...(it.quantity?{quantity:Number(it.quantity)}:{}),...(it.isCustomSto?{isCustomSto:true}:{})})):[];
   if(savedEditId){$('workComment').value='';$('workComment').classList.add('hidden');$('savedComment').textContent=original.comment?'Комментарий (не редактируется): '+original.comment:'Комментарий не был добавлен';$('savedComment').classList.remove('hidden');$('saveOrder').textContent='Сохранить изменения';$('cancelEdit').classList.remove('hidden')}
   else{$('workComment').value=typeof draft.comment==='string'?draft.comment.slice(0,2000):''}
   drawWorkCart();
  }
 }
 // Руководитель всегда начинает со статистики.
 const page=isLeader||(saved?.page==='orders'&&!isManager)?'orders':'queue';
 switchPage(page,false);
 const y=saved&&Number.isFinite(saved.scrollY)?Math.max(0,saved.scrollY):0;
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  window.scrollTo(0,y);
  continuityReady=true;
 }));
}
window.addEventListener('scroll',scheduleContinuitySave,{passive:true});
window.addEventListener('pagehide',saveContinuity);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveContinuity();else refreshWorkDayIfNeeded()});
$('orderEntrySection').addEventListener('input',scheduleContinuitySave);
$('orderEntrySection').addEventListener('change',scheduleContinuitySave);
$('reportDate').addEventListener('change',scheduleContinuitySave);

const moneyWork=n=>`${Number(n||0).toLocaleString('ru-RU')} ₸`;
const makeWorkId=()=> (crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2,8));
// Время сохранения заказа (created_at) по Алматы, например «14:35»; пусто, если времени нет.
function orderTimeLabel(o){const t=Date.parse(o&&o.createdAt||'');if(!Number.isFinite(t))return '';return new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Almaty',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(t))}
function orderDateTime(o){const t=orderTimeLabel(o);return t?o.date+' '+t:o.date}
function workToday(){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Almaty',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day}
// A report date from yesterday must never silently become the date of a new order.
// Keep the manual date selector for intentional backdated orders during the current day.
let lastObservedWorkDay=workToday();
function setReportDateToToday(refreshUi=false){
 const today=workToday();
 lastObservedWorkDay=today;
 $('reportDate').value=today;
 $('leaderDate').value=today;
 if(!editingOrderId)$('orderDate').value=today; // Do not alter the original date of an edited order.
 mainHistoryState.date=today;
 for(const state of branchHistoryStates.values())state.date=today;
 syncMasterMonthLabel();
 if(refreshUi&&profile?.user_id){
  $('reportDate').dispatchEvent(new Event('change',{bubbles:true}));
  $('leaderDate').dispatchEvent(new Event('change',{bubbles:true}));
 }else{
  // Refresh the visible date label without reloading data during login.
  $('reportDate').dispatchEvent(new Event('input',{bubbles:true}));
 }
}
function refreshWorkDayIfNeeded(){
 if(workToday()!==lastObservedWorkDay)setReportDateToToday(true);
}
// On iOS an installed web app may sleep through midnight without being restarted.
window.addEventListener('focus',refreshWorkDayIfNeeded);
window.addEventListener('pageshow',refreshWorkDayIfNeeded);
setInterval(()=>{if(!document.hidden)refreshWorkDayIfNeeded()},30000);
async function employeeRequest(action,payload={}){if(!isLeader)throw new Error('Раздел доступен только руководителю');const {data,error}=await db.functions.invoke('manage-employees',{body:{action,...payload}});if(error)throw new Error(error.message||'Ошибка запроса к серверу');if(data?.error)throw new Error(data.error);return data||{}}
function employeeBranchName(id){return Number(id)===2?'КШТ':'Металлургов'}
async function loadEmployees(){if(!isLeader)return;const root=$('employeesList');root.innerHTML='<div class="small">Загружаем мастеров…</div>';try{const data=await employeeRequest('list');renderEmployees(data.employees||[])}catch(e){root.textContent='Не удалось загрузить список: '+(e.message||String(e))}}
let employeesCache=[],employeesBranchFilter='all',employeeEditing=null,employeeBusy=false;
try{const saved=localStorage.getItem('employeesBranchFilter');if(['all','1','2'].includes(saved))employeesBranchFilter=saved}catch(e){}
function empEl(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
function syncEmployeeBranchButtons(){document.querySelectorAll('#employeeBranchButtons .leader-period-btn').forEach(b=>b.classList.toggle('selected',b.dataset.branch===employeesBranchFilter))}
async function refreshLeaderRoster(){try{const r=await db.from('user_profiles').select('display_name,branch_id,role').eq('role','master').eq('is_active',true).is('deleted_at',null);if(!r.error)leaderRoster=r.data||[]}catch(e){}}
function closeEmployeeMenus(){document.querySelectorAll('.employee-menu').forEach(m=>m.remove())}
function renderEmployees(list){if(Array.isArray(list))employeesCache=list;const items=employeesCache.filter(i=>!i.deleted_at&&(employeesBranchFilter==='all'||Number(i.branch_id)===Number(employeesBranchFilter)));const root=$('employeesList');root.replaceChildren();syncEmployeeBranchButtons();if($('employeesCount'))$('employeesCount').textContent=items.length;if(!items.length){root.append(empEl('div','employee-empty',employeesBranchFilter==='all'?'Пока нет добавленных мастеров.':'В филиале «'+employeeBranchName(employeesBranchFilter)+'» пока нет мастеров.'));return}
for(const item of items){const active=!!item.is_active;const row=empEl('div','employee-row'+(active?'':' is-blocked'));row.append(empEl('div','employee-avatar',(item.display_name||'?').trim().charAt(0).toUpperCase()||'?'));
const main=empEl('div','employee-main');main.append(empEl('div','employee-name',item.display_name||'Без имени'),empEl('div','employee-meta',item.email||''));const tags=empEl('div','employee-tags');tags.append(empEl('span','employee-role-tag','Мастер'),empEl('span','employee-branch',employeeBranchName(item.branch_id)));main.append(tags);
const state=empEl('div','employee-state '+(active?'ok':'off'));state.append(empEl('i','employee-dot'),document.createTextNode(active?'Активен':'Заблокирован'));
const actions=empEl('div','employee-actions');const edit=empEl('button','employee-icon-btn','✎');edit.type='button';edit.title='Редактировать';edit.setAttribute('aria-label','Редактировать');edit.addEventListener('click',()=>openEmployeeModal(item));

actions.append(edit);tags.append(state);row.append(main,actions);root.append(row)}}
function fillEmployeeModalState(item){const active=!!item.is_active;$('employeeActiveToggle').checked=active;$('employeeActiveText').textContent=active?'Активен':'Заблокирован';$('employeeBlockBtn').querySelector('b').textContent=active?'Заблокировать':'Разблокировать';$('employeeBlockBtn').querySelector('small').textContent=active?'Временно запретить вход в приложение':'Вернуть доступ к приложению'}
function openEmployeeModal(item){if(!isLeader)return;employeeEditing=item||null;const edit=!!item;$('employeeModalTitle').textContent=edit?'Редактировать мастера':'Добавить мастера';const parts=edit?String(item.display_name||'').trim().split(/\s+/).filter(Boolean):[];$('employeeLast').value=parts[0]||'';$('employeeFirst').value=parts.slice(1).join(' ');$('employeeEmail').value=edit?(item.email||''):'';$('employeeBranch').value=String(edit?(Number(item.branch_id)===2?2:1):(employeesBranchFilter!=='all'?employeesBranchFilter:1));$('employeeTempPassword').value='';$('employeeTempPassword').type='password';$('employeeTempPassword').placeholder=edit?'Оставьте пустым, чтобы не менять':'Не менее 10 символов';$('employeePasswordLabel').textContent=edit?'Новый временный пароль':'Временный пароль';$('employeeMustChange').checked=true;$('employeeSideCol').classList.toggle('hidden',!edit);if($('employeePasswordBlock'))$('employeePasswordBlock').classList.toggle('hidden',edit);if($('employeeResetResult'))$('employeeResetResult').classList.add('hidden');$('employeeModalBody').classList.toggle('single',!edit);$('employeeSave').textContent=edit?'Сохранить':'Добавить';if(edit)fillEmployeeModalState(item);$('employeeModal').classList.remove('hidden');document.body.style.overflow='hidden';setTimeout(()=>{try{$('employeeLast').focus()}catch(e){}},30)}
function closeEmployeeModal(){$('employeeModal').classList.add('hidden');document.body.style.overflow='';employeeEditing=null;$('employeeTempPassword').value=''}
async function afterEmployeeChange(){await loadEmployees();await refreshLeaderRoster();if(employeeEditing){const fresh=employeesCache.find(x=>x.user_id===employeeEditing.user_id);if(fresh){employeeEditing=fresh;fillEmployeeModalState(fresh)}}}
async function saveEmployee(){if(!isLeader||employeeBusy)return;const first=$('employeeFirst').value.trim(),last=$('employeeLast').value.trim(),email=$('employeeEmail').value.trim().toLowerCase(),branch_id=Number($('employeeBranch').value),password=$('employeeTempPassword').value,must=$('employeeMustChange').checked,edit=!!employeeEditing;const display_name=(last+' '+first).trim();
if(last.length<2)return toast('Введите фамилию мастера');if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return toast('Проверьте электронную почту');if(!edit&&password.length<10)return toast('Временный пароль должен содержать не менее 10 символов');
const btn=$('employeeSave'),label=btn.textContent;employeeBusy=true;btn.disabled=true;btn.textContent='Сохраняем…';try{if(edit){await employeeRequest('update',{user_id:employeeEditing.user_id,display_name,email,branch_id,must_change_password:must});toast('Изменения сохранены')}else{await employeeRequest('create',{display_name,email,password,branch_id,must_change_password:must});toast('Мастер добавлен. Передайте ему почту и временный пароль.')}closeEmployeeModal();await loadEmployees();await refreshLeaderRoster()}catch(e){toast('Не удалось сохранить: '+(e.message||String(e)))}finally{employeeBusy=false;btn.disabled=false;btn.textContent=label}}
async function setEmployeeActive(item,active){if(!isLeader||employeeBusy)return false;const verb=active?'разблокировать':'заблокировать';if(!confirm('Вы действительно хотите '+verb+' «'+item.display_name+'»?\n'+(active?'Доступ мастера будет восстановлен.':'Мастер потеряет доступ и будет убран из очереди.')))return false;employeeBusy=true;try{await employeeRequest(active?'unblock':'block',{user_id:item.user_id});toast(active?'Доступ восстановлен':'Мастер заблокирован');await afterEmployeeChange();return true}catch(e){toast('Не удалось изменить мастера: '+(e.message||String(e)));if(employeeEditing)fillEmployeeModalState(employeeEditing);return false}finally{employeeBusy=false}}
async function deleteEmployee(item){if(!isLeader||employeeBusy)return;if(!confirm('Архивировать «'+item.display_name+'»?\nМастер потеряет доступ, но его заказы и статистика останутся в истории. Физическое удаление данных не выполняется.'))return;employeeBusy=true;try{await employeeRequest('delete',{user_id:item.user_id});toast('Мастер архивирован');if(employeeEditing&&employeeEditing.user_id===item.user_id)closeEmployeeModal();await loadEmployees();await refreshLeaderRoster()}catch(e){toast('Не удалось удалить мастера: '+(e.message||String(e)))}finally{employeeBusy=false}}
async function resetEmployeePassword(){const item=employeeEditing;if(!item||employeeBusy)return;if(!confirm('Создать новый временный пароль для «'+item.display_name+'»?\nСтарый пароль перестанет работать.'))return;employeeBusy=true;try{const data=await employeeRequest('reset_password',{user_id:item.user_id});if($('employeeResetValue')){$('employeeResetValue').textContent=data.password||'';$('employeeResetResult').classList.remove('hidden')}toast('Новый пароль создан. Передайте его мастеру.')}catch(e){toast('Не удалось сбросить пароль: '+(e.message||String(e)))}finally{employeeBusy=false}}
function onEmp(id,ev,fn){const e=$(id);if(e)e.addEventListener(ev,fn)}
document.addEventListener('click',closeEmployeeMenus);document.addEventListener('keydown',e=>{const m=$('employeeModal');if(e.key==='Escape'&&m&&!m.classList.contains('hidden'))closeEmployeeModal()});
onEmp('employeeModal','mousedown',e=>{if(e.target===$('employeeModal'))closeEmployeeModal()});
onEmp('employeeModalClose','click',closeEmployeeModal);onEmp('employeeCancel','click',closeEmployeeModal);onEmp('employeeSave','click',saveEmployee);onEmp('addEmployeeBtn','click',()=>openEmployeeModal(null));
onEmp('employeePassToggle','click',()=>{const i=$('employeeTempPassword');i.type=i.type==='password'?'text':'password'});
onEmp('employeeResetPass','click',resetEmployeePassword);onEmp('employeeResetCopy','click',async()=>{const v=$('employeeResetValue').textContent;try{await navigator.clipboard.writeText(v);toast('Пароль скопирован')}catch(e){toast('Выделите пароль и скопируйте вручную')}});onEmp('employeeBlockBtn','click',()=>{if(employeeEditing)setEmployeeActive(employeeEditing,!employeeEditing.is_active)});onEmp('employeeDeleteBtn','click',()=>{if(employeeEditing)deleteEmployee(employeeEditing)});
onEmp('employeeActiveToggle','change',async()=>{const item=employeeEditing;if(!item)return;const want=$('employeeActiveToggle').checked;const ok=await setEmployeeActive(item,want);if(!ok)fillEmployeeModalState(item)});
document.querySelectorAll('#employeeBranchButtons .leader-period-btn').forEach(b=>b.addEventListener('click',()=>{employeesBranchFilter=b.dataset.branch;try{localStorage.setItem('employeesBranchFilter',employeesBranchFilter)}catch(e){}if(employeesBranchFilter!=='all'&&$('employeeBranch'))$('employeeBranch').value=employeesBranchFilter;renderEmployees()}));
onEmp('refreshEmployeesBtn','click',loadEmployees);$('tabEmployees').addEventListener('click',()=>switchPage('employees'));
function switchPage(page,remember=true){if(isManager)page='queue';if(page==='employees'&&(!isLeader||isAdmin))page='queue';if(page==='accounts'&&!isAdmin)page='queue';const a=page==='accounts',q=page==='queue',e=page==='employees',o=!q&&!e&&!a;if($('branchControls'))$('branchControls').classList.toggle('hidden',role!=='leader'||!q);$('queuePage').classList.toggle('hidden',!q);$('ordersPage').classList.toggle('hidden',!o);$('employeesPage').classList.toggle('hidden',!e);if($('adminPage'))$('adminPage').classList.toggle('hidden',!a);$('tabQueue').className=q?'primary':'secondary';$('tabOrders').className=o?'primary':'secondary';$('tabEmployees').className=e?'primary':'secondary';if($('tabAccounts'))$('tabAccounts').className=a?'primary':'secondary';if(o){if(!isLeader)drawWorkCart();drawWorkReport();drawWorkOrders()}if(e)loadEmployees();if(a)loadAdminAccounts();if(remember)scheduleContinuitySave()}
function initWorkForm(){
 const carList=$('carSuggestions');[...carList.options].sort((a,b)=>a.value.localeCompare(b.value,'ru',{sensitivity:'base'})).forEach(op=>carList.appendChild(op));
 const root=$('workChecklist');root.replaceChildren();
 for(const [name] of WORK_CATALOG){
  const row=document.createElement('div');row.className='work-check-row';
  const label=document.createElement('label');label.className='work-check-label';
  const check=document.createElement('input');check.type='checkbox';check.className='work-check';check.dataset.name=name;
  const title=document.createElement('span');title.textContent=name;label.append(check,title);
  row.append(label);root.append(row);
 }
}
function resetWorkChecklist(){document.querySelectorAll('#workChecklist .work-check').forEach(check=>{check.checked=false})}
function drawWorkCart(){
 const root=$('workCart');root.replaceChildren();
 if(!workCart.length)root.innerHTML='<div class="empty-orders">Услуги ещё не добавлены</div>';
 workCart.forEach((it,i)=>{
  const row=document.createElement('div');row.className='item';row.style.cssText='display:flex;align-items:center;gap:8px;justify-content:space-between;flex-wrap:wrap';
  const name=it.isCustomSto?document.createElement('input'):document.createElement('div');
  if(it.isCustomSto){name.type='text';name.placeholder='Название услуги СТО';name.value=it.name||'';name.setAttribute('aria-label','Название услуги СТО');name.addEventListener('input',()=>{it.name=name.value;scheduleContinuitySave()});}
  else name.textContent=it.name;
  name.style.cssText='flex:1;min-width:110px;font-size:13px';
  const quantityLimits=it.name==='Шприцовка'?24:it.name==='Замена масла в редукторе'?2:0;
  if(quantityLimits){
   const qty=document.createElement('select');qty.setAttribute('aria-label','Количество: '+it.name);
   qty.style.cssText='width:64px!important;min-width:64px!important;padding:10px 5px!important;background:#ffd21a;color:#111;font-weight:700;border-radius:10px';
   for(let n=1;n<=quantityLimits;n++){const opt=document.createElement('option');opt.value=String(n);opt.textContent=String(n);qty.append(opt)}
   const current=Number(it.quantity)||1;qty.value=String(Math.max(1,Math.min(quantityLimits,current)));
   it.quantity=Number(qty.value);
   qty.addEventListener('change',()=>{const prev=Number(it.quantity)||1;const unit=it.name==='Шприцовка'?(WORK_CATALOG.find(x=>x[0]==='Шприцовка')||[0,150])[1]:(Number(it.price)||2000)/prev;it.quantity=Number(qty.value);it.price=Math.round(unit*it.quantity);drawWorkCart()});
   row.append(name,qty);
  }
  const price=document.createElement('input');price.type='number';price.min='0';price.step='1';price.inputMode='decimal';price.value=it.price;price.style.cssText='width:100px!important;min-width:85px!important';price.setAttribute('aria-label','Цена: '+it.name);
  price.addEventListener('input',()=>{const v=Number(price.value);if(Number.isFinite(v)&&v>=0){it.price=v;updateWorkTotal()}});
  price.addEventListener('change',()=>{const v=Number(price.value);if(!Number.isFinite(v)||v<0){price.value=it.price;toast('Укажите корректную сумму');return}it.price=Math.round(v);price.value=it.price;updateWorkTotal()});
  const del=document.createElement('button');del.className='danger';del.type='button';del.textContent='✕';del.setAttribute('aria-label','Удалить '+it.name);del.style.cssText='width:38px;min-width:38px;padding:8px';del.onclick=()=>{workCart.splice(i,1);drawWorkCart()};
  if(!quantityLimits)row.append(name);row.append(price,del);root.append(row);
 });updateWorkTotal();
}
function updateWorkTotal(){$('workCartTotal').textContent='Итого: '+moneyWork(workCart.reduce((a,x)=>a+Number(x.price||0),0));scheduleContinuitySave()}
function addSelectedCatalogWork(){
 const additions=[];
 for(const check of document.querySelectorAll('#workChecklist .work-check:checked')){
  const name=check.dataset.name;
  if(name==='Услуга СТО')additions.push({name:'',price:0,isCustomSto:true});
  else {const item=WORK_CATALOG.find(x=>x[0]===name);if(item)additions.push({name,price:item[1]});}
 }
 if(!additions.length)return toast('Отметьте нужные услуги');
 workCart.push(...additions);resetWorkChecklist();drawWorkCart();$('workCatalogPanel').classList.add('hidden');$('toggleWorkCatalog').textContent='Услуги+';toast('Услуги добавлены в заказ');
}
$('toggleWorkCatalog').addEventListener('click',()=>{const panel=$('workCatalogPanel');panel.classList.toggle('hidden');$('toggleWorkCatalog').textContent=panel.classList.contains('hidden')?'Услуги+':'− Скрыть список услуг'});
$('addCatalogWork').addEventListener('click',addSelectedCatalogWork);
let orderLoadVersion=0;
async function loadWorkOrders(){
 if(!db)return;
 const version=++orderLoadVersion,actor=me,actorRole=role,branch=statsBranch,rows=[],pageSize=500;
 for(let from=0;;from+=pageSize){
   let query=db.from('work_orders').select('*').order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,from+pageSize-1);
   if(actorRole==='master')query=query.eq('user_id',profile.user_id);else if(actorRole!=='leader')query=query.eq('master_name','__no_user__');
   const r=await query;if(r.error)throw r.error;
   if(version!==orderLoadVersion||me!==actor||role!==actorRole||statsBranch!==branch)return;
   const batch=r.data||[];rows.push(...batch);if(batch.length<pageSize)break;
 }
 workOrders=rows.map(o=>({id:o.id,userId:o.user_id,car:o.car||'',master:o.master_name||'',branchId:o.branch_id||1,date:o.order_date||'',items:Array.isArray(o.items)?o.items:[],total:Number(o.total)||0,comment:o.comment||'',createdAt:o.created_at}));
 const renderKey=actorRole+'|'+profile.user_id+'|'+workToday()+'|'+JSON.stringify(workOrders);if(renderKey===lastOrdersRenderKey)return;lastOrdersRenderKey=renderKey;
 drawWorkReport();drawWorkOrders();
}
let savingOrder=false;
async function saveWorkOrder(){refreshWorkDayIfNeeded();if(savingOrder)return;savingOrder=true;$('saveOrder').disabled=true;try{if(isManager||isLeader)return toast('Нет доступа к оформлению заказов');const car=$('orderCar').value.trim();if(!car||!workCart.length)return toast('Укажите автомобиль и добавьте хотя бы одну услугу');if(workCart.some(x=>!String(x.name||'').trim()||!Number.isFinite(Number(x.price))||Number(x.price)<=0))return toast('Укажите название и стоимость каждой услуги');if(!db)return toast('Нет соединения с общей базой');const selectedWorkDate=editingOrderId?$('orderDate').value:($('reportDate').value||workToday());if(!/^\d{4}-\d{2}-\d{2}$/.test(selectedWorkDate)||!Number.isFinite(Date.parse(selectedWorkDate+'T12:00:00'))||new Date(selectedWorkDate+'T12:00:00').toISOString().slice(0,10)!==selectedWorkDate||selectedWorkDate>workToday())return toast('Выберите корректную дату работ, не позднее сегодняшней');const payload={car,master_name:(isLeader?$('orderMaster').value:me)||null,queue_service:null,order_date:selectedWorkDate,items:workCart.map(x=>({name:x.name,price:Number(x.price),...(x.quantity?{quantity:Number(x.quantity)}:{}),...(x.isCustomSto?{isCustomSto:true}:{})})),total:workCart.reduce((a,x)=>a+Number(x.price||0),0),updated_at:new Date().toISOString()};if(!editingOrderId){payload.branch_id=queueBranch;payload.comment=$('workComment').value.trim();}let r;if(editingOrderId){const original=workOrders.find(o=>o.id===editingOrderId);if(!canModifyWorkOrder(original))return toast('12 часов истекли или заказ принадлежит другому мастеру');r=await db.from('work_orders').update(payload).eq('id',editingOrderId).eq('user_id',profile.user_id).gte('created_at',new Date(Date.now()-WORK_EDIT_WINDOW_MS).toISOString());}else r=await db.from('work_orders').insert(payload);if(r.error)return toast('Ошибка сохранения заказа: '+r.error.message);editingOrderId=null;workCart=[];$('workComment').value='';$('workComment').classList.remove('hidden');$('savedComment').classList.add('hidden');$('orderCar').value='';$('orderMaster').value='';$('orderDate').value=workToday();resetWorkChecklist();$('workCatalogPanel').classList.add('hidden');$('toggleWorkCatalog').textContent='Услуги+';$('saveOrder').textContent='Сохранить заказ';$('cancelEdit').classList.add('hidden');drawWorkCart();saveContinuity();toast('Заказ сохранён');try{await loadWorkOrders()}catch(e){toast('Заказ сохранён, но список не обновлён: '+e.message)}}catch(e){toast('Не удалось сохранить или обновить заказ: '+e.message)}finally{savingOrder=false;$('saveOrder').disabled=false}}
function periodBoundsFor(date,period){
 if(period==='month'){const [yy,mm]=date.slice(0,7).split('-').map(Number);return {from:`${yy}-${String(mm).padStart(2,'0')}-01`,to:`${yy}-${String(mm).padStart(2,'0')}-${String(new Date(yy,mm,0).getDate()).padStart(2,'0')}`,label:'За месяц'}}
 if(period==='year')return {from:date.slice(0,4)+'-01-01',to:date.slice(0,4)+'-12-31',label:'За год'};
 return {from:date,to:date,label:'За день'};
}
function normalizeWorkMaster(value){return String(value||'').replace(/\s+/g,' ').trim().toLocaleLowerCase('ru')}
function workItemCount(it){if(it.name!=='Шприцовка'&&it.name!=='Замена масла в редукторе')return 1;const q=Number(it.quantity);const max=it.name==='Шприцовка'?24:2;return Number.isInteger(q)&&q>=1&&q<=max?q:1}
function orderServiceCount(o){return (Array.isArray(o.items)?o.items:[]).reduce((n,it)=>n+workItemCount(it),0)}
function orderSum(o){return Number(o.total)||((Array.isArray(o.items)?o.items:[]).reduce((n,it)=>n+(Number(it.price)||0),0))}
function summarizeServices(orders){const map=new Map();orders.forEach(o=>(Array.isArray(o.items)?o.items:[]).forEach(it=>{const name=String(it.name||'Услуга без названия');map.set(name,(map.get(name)||0)+workItemCount(it))}));return [...map.entries()].sort((a,b)=>a[0].localeCompare(b[0],'ru'))}
function appendPeriodSummary(root,orders,label){
 const count=orders.reduce((n,o)=>n+orderServiceCount(o),0),sum=orders.reduce((n,o)=>n+orderSum(o),0);
 const box=document.createElement('div');box.className='leader-period-summary';
 const h=document.createElement('h3');h.textContent=label;box.append(h);
 const stats=document.createElement('div');stats.className='stats';stats.innerHTML=`<div class="stat"><span>Услуг</span><strong>${count}</strong></div><div class="stat"><span>Авто</span><strong>${orders.length}</strong></div><div class="stat"><span>Сумма</span><strong style="font-size:15px">${esc(moneyWork(sum))}</strong></div>`;box.append(stats);root.append(box);
}
function computeMasterRecords(orders){
 const daily=new Map(),monthly=new Map();
 for(const o of orders){if(!/^\d{4}-\d{2}-\d{2}$/.test(o.date||''))continue;const sum=orderSum(o);daily.set(o.date,(daily.get(o.date)||0)+sum);const m=o.date.slice(0,7);monthly.set(m,(monthly.get(m)||0)+sum)}
 const best=map=>[...map.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]||null;
 return {day:best(daily),month:best(monthly)};
}
function recordPeriodLabel(key,month){if(!key)return '—';if(!month)return key.split('-').reverse().join('.');const [y,m]=key.split('-').map(Number);return new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(new Date(y,m-1,1))}
function renderRecordPair(target,records,showNames=false){if(!target)return;target.replaceChildren();for(const [label,entry,month] of [['Лучший день',records.day,false],['Лучший месяц',records.month,true]]){const tile=document.createElement('div');tile.className='record-tile';const title=document.createElement('span');title.className='record-label';title.textContent=label;const amount=document.createElement('strong');amount.textContent=entry?moneyWork(entry.amount):'—';const date=document.createElement('small');date.textContent=entry?recordPeriodLabel(entry.key,month):'Нет заказов';tile.append(title,amount,date);if(showNames&&entry){const name=document.createElement('div');name.className='record-master';name.textContent=entry.master;tile.append(name)}target.append(tile)}}
// Ordinary totals include every saved order. Only personal records exclude these October orders.
// Дни, когда мастера вносили накопленную работу за прошлые периоды одним днём, не считаются в дневной статистике
// и в рекордах «лучший день». Месяц и год эти заказы считают.
// Привязка идёт к учётной записи (user_id = вход по email), а не к имени: имя в профиле можно менять.
//   dragunkin2027@example.com — весь октябрь 2026; ovchinnikov2027@example.com — весь октябрь 2026;
//   ageev2027@example.com — 12.11.2026.
const BULK_ENTRY_ACCOUNTS=new Map([
 ['fb0667ab-2695-4c5c-be98-c94800cbf26b',{month:'2026-10'}],
 ['7418f1f0-ab02-4f0b-b8ce-796d2c037bdc',{month:'2026-10'}],
 ['4737c1d4-43ac-4c93-ba51-8eed2346d2d1',{date:'2026-11-12'}]
]);
function isBulkEntryOrder(o){const rule=BULK_ENTRY_ACCOUNTS.get(o&&o.userId);if(!rule)return false;const date=String(o.date||'');return rule.date?date===rule.date:date.startsWith(rule.month)}
function countsForDailyStats(o){return !isBulkEntryOrder(o)}
function countsForLeader(o){return true}
function countsForPersonalRecord(o){return !isBulkEntryOrder(o)}
function leaderBestRecords(orders){
 const masters=new Map();
 for(const o of orders){
  const key=normalizeWorkMaster(o.master);
  if(!key)continue;
  if(!masters.has(key))masters.set(key,{name:o.master,orders:[]});
  masters.get(key).orders.push(o);
 }
 const all=[];
 for(const [masterKey,m] of masters){
  // Дни накопленной работы не считаются в лучший день, но входят в лучший месяц.
  const eligibleDailyOrders=m.orders.filter(o=>!isBulkEntryOrder(o));
  const day=computeMasterRecords(eligibleDailyOrders).day;
  const month=computeMasterRecords(m.orders).month;
  if(day)all.push({kind:'day',key:day[0],amount:day[1],master:m.name});
  if(month)all.push({kind:'month',key:month[0],amount:month[1],master:m.name});
 }
 const best=kind=>all.filter(r=>r.kind===kind).sort((a,b)=>b.amount-a.amount||a.master.localeCompare(b.master,'ru'))[0]||null;
 return {day:best('day'),month:best('month')};
}
let topServicesPeriod='month';
function drawTopServices(){
 const root=$('topServicesList');if(!root)return;
 const date=$('reportDate').value||workToday(),prefix=date.slice(0,topServicesPeriod==='year'?4:7);
 document.querySelectorAll('[data-top-period]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.topPeriod===topServicesPeriod));b.onclick=()=>{topServicesPeriod=b.dataset.topPeriod;drawTopServices()}});
 renderTopServiceRows(root,workOrders.filter(o=>o.date.startsWith(prefix)));
}
const expandedTopLists=new Set(),openServiceRecords=new Set();
// Services typed in by a master (not from the price list): the leader can open their records.
function isCustomService(name){return name==='Услуга СТО'||!WORK_CATALOG.some(x=>x[0]===name)}
function serviceRecords(orders,match){
 const records=[];
 orders.forEach(o=>{const found=new Map();(Array.isArray(o.items)?o.items:[]).forEach(it=>{const name=String(it.name||'Услуга без названия');if(!match(name))return;const rec=found.get(name)||{order:o,name,count:0,sum:0};rec.count+=workItemCount(it);rec.sum+=Number(it.price)||0;found.set(name,rec)});records.push(...found.values())});
 return records.sort((a,b)=>String(b.order.date).localeCompare(String(a.order.date))||String(b.order.createdAt).localeCompare(String(a.order.createdAt)));
}
function drawServiceRecords(records,showName){
 const list=document.createElement('div');list.className='service-records';
 records.forEach(({order,name,count,sum})=>{const card=document.createElement('div');card.className='service-record';
  const line=(cls,left,right)=>{const row=document.createElement('div');row.className=cls;const a=document.createElement('span');a.textContent=left;row.append(a);if(right!==undefined){const b=document.createElement('span');b.textContent=right;row.append(b)}card.append(row)};
  if(showName)line('service-record-name',name+(count>1?' ×'+count:''));
  line('service-record-car',(order.car||'Авто не указано')+(!showName&&count>1?' ×'+count:''),moneyWork(sum));
  line('service-record-meta',order.master||'Мастер не указан',String(order.date).split('-').reverse().join('.'));
  if(order.comment)line('service-record-comment','Комментарий: '+order.comment);
  list.append(card)});
 return list;
}
function renderTopServiceRows(root,orders,key='personal'){
 const leader=key!=='personal';let all=summarizeServices(orders);
 if(leader){const custom=all.filter(([name])=>isCustomService(name));if(custom.length)all=[...all.filter(([name])=>!isCustomService(name)),['Услуга СТО',custom.reduce((n,x)=>n+x[1],0)]]}
 all.sort((a,b)=>(leader?(a[0]==='Услуга СТО')-(b[0]==='Услуга СТО'):0)||b[1]-a[1]);const expanded=expandedTopLists.has(key),top=expanded?all:all.slice(0,10);
 root.replaceChildren();
 if(!top.length){const empty=document.createElement('div');empty.className='empty-orders';empty.textContent='За этот период услуг нет';root.append(empty);return}
 top.forEach(([name,count])=>{const row=document.createElement('div');row.className='top-service-row';row.innerHTML=`<div><span>${esc(name)}</span><strong>${count}</strong></div><div class="top-service-track"><i style="width:${Math.round(count/Math.max(...top.map(x=>x[1]))*100)}%"></i></div>`;root.append(row);
  if(!leader||!isCustomService(name))return;
  const id=key+'|'+name,toggle=document.createElement('button');toggle.type='button';toggle.className='top-service-toggle';toggle.append(...row.childNodes);row.append(toggle);
  const show=()=>{const open=openServiceRecords.has(id);toggle.setAttribute('aria-expanded',String(open));row.querySelector('.service-records')?.remove();if(open)row.append(drawServiceRecords(serviceRecords(orders,isCustomService),true))};
  toggle.onclick=()=>{openServiceRecords[openServiceRecords.has(id)?'delete':'add'](id);show()};show();
 });
 if(all.length<=10)return;
 const more=document.createElement('button');more.type='button';more.className='top-services-more';more.textContent=expanded?'Свернуть':`Показать все (${all.length})`;more.setAttribute('aria-expanded',String(expanded));
 more.onclick=()=>{const before=more.getBoundingClientRect().top;expandedTopLists[expanded?'delete':'add'](key);renderTopServiceRows(root,orders,key);if(expanded)window.scrollBy(0,root.querySelector('.top-services-more').getBoundingClientRect().top-before)};
 root.append(more);
}
const leaderTopOpen={all:false,master:false};
let leaderMasterTopPeriod='month';
// periods: [[key,label,orders]]; with more than one entry the block gets a period switch.
function bdIcon(kind){const i=document.createElement('span');i.className='bd-icon bd-icon-'+kind;i.setAttribute('aria-hidden','true');return i}
function makeLeaderTopServices(kind,title,periods){
 const box=document.createElement('details');box.className='leader-top-services';box.open=leaderTopOpen[kind];
 box.addEventListener('toggle',()=>{leaderTopOpen[kind]=box.open});
 const summary=document.createElement('summary');summary.textContent=title;summary.prepend(bdIcon('top'));
 const body=document.createElement('div');body.className='top-services-body';
 const switcher=document.createElement('div');switcher.className='top-services-periods';
 const list=document.createElement('div');
 const show=()=>{const current=periods.find(p=>p[0]===leaderMasterTopPeriod)||periods[0];switcher.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.period===current[0])));renderTopServiceRows(list,current[2],kind)};
 if(periods.length>1){periods.forEach(([key,label])=>{const b=document.createElement('button');b.type='button';b.dataset.period=key;b.textContent=label;b.onclick=()=>{leaderMasterTopPeriod=key;show()};switcher.append(b)});body.append(switcher)}
 body.append(list);box.append(summary,body);show();return box;
}
function drawPersonalWorkReport(){
 const date=$('reportDate').value||workToday(),month=date.slice(0,7),year=date.slice(0,4),root=$('workReport');root.replaceChildren();
 const masterDaily=$('masterDailyServices'),masterDailyList=$('masterDailyServicesList');
 if(!isLeader){
   const own=workOrders.filter(o=>normalizeWorkMaster(o.master)===normalizeWorkMaster(me));
   const personalDay=computeMasterRecords(own.filter(o=>countsForPersonalRecord(o)&&countsForDailyStats(o)));
   const personalMonth=computeMasterRecords(own);
   const personal={day:personalDay.day,month:personalMonth.month};
   drawTopServices();renderRecordPair($('masterRecords'),{day:personal.day?{key:personal.day[0],amount:personal.day[1]}:null,month:personal.month?{key:personal.month[0],amount:personal.month[1]}:null});
   const monthlyOrders=workOrders.filter(o=>o.date.startsWith(month));
   const activeDays=new Set(monthlyOrders.map(o=>o.date).filter(Boolean)).size;
   const monthlyTotal=monthlyOrders.reduce((sum,o)=>sum+orderSum(o),0);
   const averageNode=$('masterMonthAverage');if(averageNode)averageNode.textContent=activeDays?moneyWork(Math.round(monthlyTotal/activeDays)):moneyWork(0);
   const groups=[['День',workOrders.filter(o=>o.date===date&&countsForDailyStats(o))],['Месяц',workOrders.filter(o=>o.date.startsWith(month))],['Год',workOrders.filter(o=>o.date.startsWith(year))]];
   groups.forEach(([label,list])=>{const box=document.createElement('div');box.className='stat';const serviceCount=list.reduce((n,o)=>n+orderServiceCount(o),0),sum=list.reduce((n,o)=>n+orderSum(o),0);box.innerHTML=`<span>${label}</span><div>${list.length} Авто</div><strong>${serviceCount}</strong><span>услуг</span><div style="margin-top:5px;color:var(--yellow);font-size:12px;font-weight:800">${esc(moneyWork(sum))}</div>`;root.append(box)});
   if(masterDailyList){masterDailyList.replaceChildren();const daily=workOrders.filter(o=>o.date===date&&countsForDailyStats(o)),services=summarizeServices(daily);if(!services.length){const empty=document.createElement('div');empty.className='empty-orders';empty.textContent='За выбранную дату выполненных услуг нет';masterDailyList.append(empty)}else services.forEach(([name,count])=>{const row=document.createElement('div');row.className='daily-service-row';row.innerHTML=`<span>${esc(name)}</span><strong class="service-count-badge">${count}</strong>`;masterDailyList.append(row)})}
 }
 const leaderOrders=workOrders.filter(countsForLeader);
 const leaderRecordBox=$('leaderRecords');if(leaderRecordBox){leaderRecordBox.classList.toggle('hidden',!isLeader);if(isLeader){leaderRecordBox.replaceChildren();const heading=document.createElement('div');heading.className='record-heading';heading.textContent='Рекорды среди мастеров · за всё время';heading.prepend(bdIcon('record'));const pair=document.createElement('div');pair.className='record-pair';leaderRecordBox.append(heading,pair);renderRecordPair(pair,leaderBestRecords(workOrders),true)}}
 const lr=$('leaderStats');if(!lr)return;lr.classList.toggle('hidden',!isLeader);$('leaderControls').classList.toggle('hidden',!isLeader);$('masterReportControls').classList.toggle('hidden',isLeader);if(!isLeader)return;lr.replaceChildren();
 const referenceDate=$('leaderDate').value||workToday();
 const periods=['day','month','year'].map(period=>{const b=periodBoundsFor(referenceDate,period);return {...b,orders:leaderOrders.filter(o=>o.date>=b.from&&o.date<=b.to&&(period!=='day'||countsForDailyStats(o)))}});
 // Show all three periods together, using the selected date as the reference.
 if(leaderSelectedMaster){
   const back=document.createElement('button');back.type='button';back.className='secondary leader-back';back.textContent='← Назад ко всем мастерам';back.onclick=()=>{leaderSelectedMaster=null;drawWorkReport()};lr.append(back);
   const title=document.createElement('h3');title.textContent='Статистика мастера: '+leaderSelectedMaster;lr.append(title);
   periods.forEach(period=>appendPeriodSummary(lr,period.orders.filter(o=>normalizeWorkMaster(o.master)===normalizeWorkMaster(leaderSelectedMaster)),period.label));
   const daily=periods[0].orders.filter(o=>normalizeWorkMaster(o.master)===normalizeWorkMaster(leaderSelectedMaster)),services=summarizeServices(daily);
   const sh=document.createElement('h3');sh.style.marginTop='18px';sh.textContent='Выполненные услуги за день';lr.append(sh);
   if(!services.length){const empty=document.createElement('div');empty.className='empty-orders';empty.textContent='За выбранную дату выполненных услуг нет';lr.append(empty)}
   else services.forEach(([name,count])=>{const line=document.createElement('div');line.className='leader-service-row';line.innerHTML=`<span>${esc(name)}</span><strong class="service-count-badge">${count}</strong>`;lr.append(line)});
   const bounds=periodBoundsFor(referenceDate,'month');
   const prev=new Date(bounds.from+'T12:00:00');prev.setDate(0);
   const prevMonth=periodBoundsFor([prev.getFullYear(),String(prev.getMonth()+1).padStart(2,'0'),'01'].join('-'),'month');
   const current=leaderOrders.filter(o=>o.date>=bounds.from&&o.date<=bounds.to&&normalizeWorkMaster(o.master)===normalizeWorkMaster(leaderSelectedMaster));
   const previous=leaderOrders.filter(o=>o.date>=prevMonth.from&&o.date<=prevMonth.to&&normalizeWorkMaster(o.master)===normalizeWorkMaster(leaderSelectedMaster));
   const dynamics=document.createElement('div');dynamics.className='leader-dynamics';
   const heading=document.createElement('h3');heading.textContent='Динамика мастера: месяц к месяцу';dynamics.append(heading);
   const metrics=[['Сумма работ',current.reduce((n,o)=>n+orderSum(o),0),previous.reduce((n,o)=>n+orderSum(o),0),true],['Авто',current.length,previous.length,false],['Услуги',current.reduce((n,o)=>n+orderServiceCount(o),0),previous.reduce((n,o)=>n+orderServiceCount(o),0),false]];
   metrics.forEach(([label,now,old,isMoney])=>{const item=document.createElement('div');item.className='leader-dynamic-item';const change=old?((now-old)/old*100):null;const value=isMoney?moneyWork(now):String(now);const oldValue=isMoney?moneyWork(old):String(old);const diff=change===null?'нет базы для сравнения':(change>0?'+':'')+change.toFixed(1)+'%';item.textContent=label+': '+value+' (прошлый месяц: '+oldValue+') · '+diff;dynamics.append(item)});
   lr.append(dynamics);
   // Read-only order history for the selected master on the leader-selected date.
   const history=leaderOrders.filter(o=>o.date===referenceDate&&normalizeWorkMaster(o.master)===normalizeWorkMaster(leaderSelectedMaster)).sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
   const historyTitle=document.createElement('h3');historyTitle.className='leader-section';historyTitle.textContent='История заказов за '+referenceDate+' ('+history.length+')';lr.append(historyTitle);
   const historySearch=document.createElement('input');historySearch.type='search';historySearch.placeholder='Поиск по автомобилю, услуге или комментарию';historySearch.setAttribute('aria-label','Поиск по истории заказов');historySearch.style.cssText='width:100%;margin:8px 0 12px;padding:12px;border-radius:10px;border:1px solid #555;background:#161819;color:inherit;font:inherit';lr.append(historySearch);
   const historyList=document.createElement('div');lr.append(historyList);
   function renderMasterHistory(){
     historyList.replaceChildren();const q=historySearch.value.trim().toLocaleLowerCase('ru');
     const found=history.filter(o=>[o.car,o.date,o.comment,...(Array.isArray(o.items)?o.items:[]).map(it=>it.name)].join(' ').toLocaleLowerCase('ru').includes(q));
     if(!found.length){const empty=document.createElement('div');empty.className='empty-orders';empty.textContent='За выбранный день заказы не найдены';historyList.append(empty);return}
     found.forEach(o=>{const card=document.createElement('article');card.className='work-order';const heading=document.createElement('h3');heading.textContent=o.car||'Автомобиль не указан';const meta=document.createElement('div');meta.className='meta';meta.textContent=orderDateTime(o)+' · '+branchLabel(o.branchId)+' · '+o.master+' · '+orderServiceCount(o)+' услуг(и)';const details=document.createElement('div');details.className='detail';details.style.whiteSpace='pre-wrap';details.textContent=(Array.isArray(o.items)?o.items:[]).map(it=>String(it.name||'Услуга')+(workItemCount(it)>1?' × '+workItemCount(it):'')+' — '+moneyWork(it.price)).join('\n');const sum=document.createElement('div');sum.className='sum';sum.textContent='Итого: '+moneyWork(orderSum(o));card.append(heading,meta,details);if(o.comment){const note=document.createElement('div');note.className='detail';note.style.whiteSpace='pre-wrap';note.textContent='Комментарий: '+o.comment;card.append(note)}card.append(sum);historyList.append(card)})
   }
   historySearch.addEventListener('input',renderMasterHistory);renderMasterHistory();
   return;
 }
 const selectedPeriod=periods.find(p=>p.from===periodBoundsFor(referenceDate,leaderPeriodValue).from&&p.to===periodBoundsFor(referenceDate,leaderPeriodValue).to)||periods[0];
 $('leaderPeriodButtons').querySelectorAll('[data-period]').forEach(button=>button.classList.toggle('selected',button.dataset.period===leaderPeriodValue));
 const list=selectedPeriod.orders, totalServices=list.reduce((n,o)=>n+orderServiceCount(o),0),totalSum=list.reduce((n,o)=>n+orderSum(o),0);

 const kpis=document.createElement('div');kpis.className='leader-kpis';
 [['Сумма работ',moneyWork(totalSum)],['Услуг',String(totalServices)],['Авто',String(list.length)]].forEach(([label,value])=>{const box=document.createElement('div');box.className='leader-kpi';const t=document.createElement('span');t.textContent=label;const v=document.createElement('strong');v.textContent=value;box.append(t,v);kpis.append(box)});lr.append(kpis);
 const compareDate=new Date(selectedPeriod.from+'T12:00:00'),prevTo=new Date(compareDate);prevTo.setDate(prevTo.getDate()-1);
 const prevKey=[prevTo.getFullYear(),String(prevTo.getMonth()+1).padStart(2,'0'),String(prevTo.getDate()).padStart(2,'0')].join('-');
 const previous=periodBoundsFor(prevKey,leaderPeriodValue),prevOrders=leaderOrders.filter(o=>o.date>=previous.from&&o.date<=previous.to),prevSum=prevOrders.reduce((n,o)=>n+orderSum(o),0);
 const comparison=document.createElement('div');comparison.className='leader-note';
 comparison.textContent='Сравнение с прошлым периодом: '+(prevSum?((totalSum-prevSum)>=0?'+':'')+Math.round((totalSum-prevSum)/prevSum*100)+'% по сумме работ':'нет базы для сравнения');lr.append(comparison);
 const graphTitle=document.createElement('h3');graphTitle.className='leader-section';graphTitle.textContent='Динамика суммы работ';lr.append(graphTitle);
 const buckets=new Map();
 list.forEach(o=>{const key=leaderPeriodValue==='year'?o.date.slice(0,7):o.date;buckets.set(key,(buckets.get(key)||0)+orderSum(o))});
 const keys=[];
 if(leaderPeriodValue==='day'){keys.push(selectedPeriod.from)}
 else if(leaderPeriodValue==='month'){const [y,m]=selectedPeriod.from.split('-').map(Number);for(let d=1;d<=new Date(y,m,0).getDate();d++)keys.push(`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`)}
 else {for(let m=1;m<=12;m++)keys.push(`${referenceDate.slice(0,4)}-${String(m).padStart(2,'0')}`)}
 const max=Math.max(1,...keys.map(k=>buckets.get(k)||0)),chart=document.createElement('div');chart.className='leader-chart';
 keys.forEach((key,i)=>{const value=buckets.get(key)||0,col=document.createElement('div');col.className='leader-chart-col';col.title=key+' — '+moneyWork(value);const bb=document.createElement('div');bb.className='leader-chart-barbox';const bar=document.createElement('div');bar.className='leader-chart-bar';bar.style.height=(value?Math.max(2,value/max*100):0)+'%';bb.append(bar);const lab=document.createElement('div');lab.textContent=leaderPeriodValue==='year'?String(i+1):leaderPeriodValue==='month'?String(i+1):'День';col.append(bb,lab);chart.append(col)});lr.append(chart);
 const title=document.createElement('h3');title.className='leader-section';title.textContent='Рейтинг мастеров';lr.append(title);
 const namedMasters=rankingMasters();
 const ranked=namedMasters.map(name=>{const orders=list.filter(o=>normalizeWorkMaster(o.master)===normalizeWorkMaster(name));return {name,orders:orders.length,services:orders.reduce((n,o)=>n+orderServiceCount(o),0),sum:orders.reduce((n,o)=>n+orderSum(o),0)}}).sort((a,b)=>b.sum-a.sum||b.services-a.services||a.name.localeCompare(b.name,'ru'));
 const highest=Math.max(1,...ranked.map(r=>r.sum));
 ranked.forEach((r,i)=>{const row=document.createElement('div');row.className='leader-rank';const num=document.createElement('div');num.className='leader-rank-number';num.textContent=i+1;const body=document.createElement('div');body.className='leader-rank-body';const head=document.createElement('div');head.className='leader-rank-head';const btn=document.createElement('button');btn.type='button';btn.textContent=r.name;btn.onclick=()=>{leaderSelectedMaster=r.name;drawWorkReport()};const amount=document.createElement('strong');amount.textContent=moneyWork(r.sum);head.append(btn,amount);const track=document.createElement('div');track.className='leader-rank-track';const fill=document.createElement('div');fill.className='leader-rank-fill';fill.style.width=(r.sum/highest*100)+'%';track.append(fill);const meta=document.createElement('div');meta.className='leader-rank-meta';meta.textContent=r.services+' услуг · '+r.orders+' Авто';body.append(head,track,meta);row.append(num,body);lr.append(row)});
 const guestOrders=list.filter(o=>normalizeWorkMaster(o.master)===normalizeWorkMaster('Гость'));
 if(guestOrders.length){const note=document.createElement('div');note.className='leader-note';note.textContent='Авто «Гость»: '+guestOrders.length+' — включены в общие итоги, но не в рейтинг мастеров.';lr.append(note)}
 const pdfButton=document.createElement('button');pdfButton.type='button';pdfButton.className='secondary';pdfButton.style.marginTop='12px';pdfButton.style.width='100%';pdfButton.textContent='PDF-отчёт руководителя';
 pdfButton.onclick=()=>{const report=window.open('','_blank');if(!report){toast('Разрешите открытие окна для PDF-отчёта');return}const returnUrl=window.location.href;const escPdf=v=>String(v).replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));const rows=ranked.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+escPdf(r.name)+'</td><td>'+r.services+'</td><td>'+r.orders+'</td><td>'+escPdf(moneyWork(r.sum))+'</td></tr>').join('');report.document.write('<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>BARDAHL — отчёт руководителя</title><style>body{font:14px Arial,sans-serif;color:#111;padding:24px}h1{font-size:24px}table{width:100%;border-collapse:collapse;margin-top:18px}th,td{border:1px solid #aaa;padding:9px;text-align:left}th{background:#eee}p{line-height:1.6}@media print{.report-actions{display:none!important}}.report-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:26px;margin-bottom:16px}.report-actions button{padding:12px 18px;border:0;border-radius:9px;background:#243b59;color:white;font-size:15px;cursor:pointer}</style><style id="bardahl-personal-background-css">body[data-bg-style="custom"]{background-image:var(--bardahl-personal-background,none)!important;background-size:cover!important;background-position:center top!important;background-repeat:no-repeat!important;background-attachment:scroll!important}</style></head><body><h1>BARDAHL — статистика мастеров</h1><p>Филиалы: '+escPdf((statsBranch==='all'?'Оба филиала':branchLabel(Number(statsBranch))))+'</p><p>Период: '+escPdf(selectedPeriod.from)+' — '+escPdf(selectedPeriod.to)+'</p><p>Сумма работ: '+escPdf(moneyWork(totalSum))+'<br>Авто: '+list.length+'<br>Услуг: '+totalServices+'</p><h2>Рейтинг мастеров</h2><table><thead><tr><th>№</th><th>Мастер</th><th>Услуг</th><th>Авто</th><th>Сумма работ</th></tr></thead><tbody>'+rows+'</tbody></table><p>Отчёт сформирован на основе сохранённых заказов BARDAHL.</p><div class="report-actions"><button id="back-to-app" type="button">← Вернуться в приложение</button><button id="save-report-pdf" type="button">Сохранить PDF</button></div></body></html>');report.document.close();const backButton=report.document.getElementById('back-to-app');backButton.onclick=()=>{try{report.close()}catch(e){}setTimeout(()=>{if(!report.closed)report.location.replace(returnUrl)},120)};const saveButton=report.document.getElementById('save-report-pdf');saveButton.onclick=async()=>{const original=saveButton.textContent;saveButton.disabled=true;saveButton.textContent='Создаётся PDF…';try{
// Offline PDF writer: each A4 page is drawn on canvas with native Cyrillic font.
const W=1240,H=1754,margin=65;const pages=[];let canvas,ctx,y;
function page(){canvas=report.document.createElement('canvas');canvas.width=W;canvas.height=H;ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.fillStyle='#111';y=margin;pages.push(canvas)}
function line(txt,size=24,bold=false,extra=14){ctx.font=(bold?'bold ':'')+size+'px Arial,sans-serif';ctx.fillStyle='#111';ctx.fillText(String(txt),margin,y);y+=size+extra}
function rule(){ctx.strokeStyle='#aaa';ctx.beginPath();ctx.moveTo(margin,y);ctx.lineTo(W-margin,y);ctx.stroke()}
function newIfNeeded(h){if(y+h>H-margin)page()}
function row(cells,header=false){const widths=[55,350,155,160,390],he=55;newIfNeeded(he+12);if(header){ctx.fillStyle='#eee';ctx.fillRect(margin,y-31,W-2*margin,he)}ctx.strokeStyle='#bbb';ctx.strokeRect(margin,y-31,W-2*margin,he);let x=margin;for(let i=0;i<cells.length;i++){if(i){ctx.beginPath();ctx.moveTo(x,y-31);ctx.lineTo(x,y+he-31);ctx.stroke()}ctx.font=(header?'bold ':'')+'21px Arial,sans-serif';ctx.fillStyle='#111';let t=String(cells[i]);const max=widths[i]-15;while(t.length>1&&ctx.measureText(t).width>max)t=t.slice(0,-2)+'…';ctx.fillText(t,x+8,y+3);x+=widths[i]}y+=he}
page();line('BARDAHL — статистика мастеров',40,true,35);line('Филиалы: '+((statsBranch==='all'?'Оба филиала':branchLabel(Number(statsBranch)))));line('Период: '+selectedPeriod.from+' — '+selectedPeriod.to,27,false,23);line('Сумма работ: '+moneyWork(totalSum),28,false,16);line('Авто: '+list.length,28,false,16);line('Услуг: '+totalServices,28,false,38);line('Рейтинг мастеров',30,true,35);
row(['№','Мастер','Услуг','Авто','Сумма работ'],true);ranked.forEach((r,i)=>row([i+1,r.name,r.services,r.orders,moneyWork(r.sum)]));newIfNeeded(80);y+=35;line('Отчёт сформирован на основе сохранённых заказов BARDAHL.',22);
const encoder=new TextEncoder(),chunks=[],offsets=[0];let length=0;function add(b){chunks.push(b);length+=b.length}function str(t){add(encoder.encode(t))}function obj(n,content){offsets[n]=length;str(n+' 0 obj\n'+content+'\nendobj\n')}
const imgs=pages.map(c=>{const data=c.toDataURL('image/jpeg',0.86).split(',')[1];const binary=atob(data);const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes});
const count=2+pages.length*3;str('%PDF-1.4\n');obj(1,'<< /Type /Catalog /Pages 2 0 R >>');const kids=pages.map((_,i)=>(3+i*3)+' 0 R').join(' ');obj(2,'<< /Type /Pages /Kids ['+kids+'] /Count '+pages.length+' >>');
for(let i=0;i<pages.length;i++){const p=3+i*3,im=p+1,stream=p+2;obj(p,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 '+im+' 0 R >> >> /Contents '+stream+' 0 R >>');offsets[im]=length;str(im+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+W+' /Height '+H+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+imgs[i].length+' >>\nstream\n');add(imgs[i]);str('\nendstream\nendobj\n');const cmd='q 595 0 0 842 0 0 cm /Im0 Do Q\n';obj(stream,'<< /Length '+encoder.encode(cmd).length+' >>\nstream\n'+cmd+'endstream')}
const xref=length;str('xref\n0 '+(count+1)+'\n0000000000 65535 f \n');for(let i=1;i<=count;i++)str(String(offsets[i]).padStart(10,'0')+' 00000 n \n');str('trailer\n<< /Size '+(count+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF');
const blob=new Blob(chunks,{type:'application/pdf'}),filename='BARDAHL-report-'+selectedPeriod.from+'-'+selectedPeriod.to+'.pdf';
const url=report.URL.createObjectURL(blob);const isIOS=/iPad|iPhone|iPod/.test(report.navigator.userAgent)||(/Macintosh/.test(report.navigator.userAgent)&&report.navigator.maxTouchPoints>1);
if(isIOS){const opened=report.open(url,'_blank');if(!opened){report.location.href=url}else{report.alert('PDF открыт. Нажмите «Поделиться» и выберите «Сохранить в Файлы».')}}else{const a=report.document.createElement('a');a.href=url;a.download=filename;report.document.body.appendChild(a);a.click();a.remove()}report.setTimeout(()=>report.URL.revokeObjectURL(url),180000);
}catch(err){report.alert('Не удалось сохранить PDF: '+(err.message||err))}finally{saveButton.disabled=false;saveButton.textContent=original}};report.focus()};lr.append(pdfButton);
 const exportButton=document.createElement('button');exportButton.type='button';exportButton.className='secondary';exportButton.style.marginTop='16px';exportButton.style.width='100%';exportButton.textContent='Скачать рейтинг (Excel / CSV)';
 exportButton.onclick=()=>{const rows=[['Место','Мастер','Услуг','Авто','Сумма (₸)'],...ranked.map((r,i)=>[i+1,r.name,r.services,r.orders,r.sum])];const csv='\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(';')).join('\r\n');downloadWork('bardahl-masters-'+statsBranch+'-'+leaderPeriodValue+'-'+referenceDate+'.csv',csv,'text/csv;charset=utf-8')};lr.append(exportButton);
}

function drawBranchReport(branchId,sourceOrders,branchRecords,branchStats){
 const workOrders=sourceOrders.filter(o=>branchId==='all'||Number(o.branchId)===Number(branchId)),statsBranch=String(branchId);
 let leaderSelectedMaster=leaderMasterByBranch[branchId]||null;
 const scoped={leaderRecords:branchRecords,leaderStats:branchStats,workReport:document.createElement('div')};
 const $=id=>scoped[id]||document.getElementById(id);
 const rankingMasters=()=>[...new Set([...leaderRoster.filter(p=>branchId==='all'||Number(p.branch_id)===Number(branchId)).map(p=>p.display_name),...workOrders.map(o=>o.master)])].filter(n=>n&&normalizeWorkMaster(n)!==normalizeWorkMaster('Гость'));

 const date=$('reportDate').value||workToday(),month=date.slice(0,7),year=date.slice(0,4),root=$('workReport');root.replaceChildren();
 const masterDaily=$('masterDailyServices'),masterDailyList=$('masterDailyServicesList');
 if(!isLeader){
   const own=workOrders.filter(o=>normalizeWorkMaster(o.master)===normalizeWorkMaster(me));
   const personalDay=computeMasterRecords(own.filter(o=>countsForPersonalRecord(o)&&countsForDailyStats(o)));
   const personalMonth=computeMasterRecords(own);
   const personal={day:personalDay.day,month:personalMonth.month};
   renderRecordPair($('masterRecords'),{day:personal.day?{key:personal.day[0],amount:personal.day[1]}:null,month:personal.month?{key:personal.month[0],amount:personal.month[1]}:null});
   const monthlyOrders=workOrders.filter(o=>o.date.startsWith(month));
   const activeDays=new Set(monthlyOrders.map(o=>o.date).filter(Boolean)).size;
   const monthlyTotal=monthlyOrders.reduce((sum,o)=>sum+orderSum(o),0);
   const averageNode=$('masterMonthAverage');if(averageNode)averageNode.textContent=activeDays?moneyWork(Math.round(monthlyTotal/activeDays)):moneyWork(0);
   const groups=[['День',workOrders.filter(o=>o.date===date&&countsForDailyStats(o))],['Месяц',workOrders.filter(o=>o.date.startsWith(month))],['Год',workOrders.filter(o=>o.date.startsWith(year))]];
   groups.forEach(([label,list])=>{const box=document.createElement('div');box.className='stat';const serviceCount=list.reduce((n,o)=>n+orderServiceCount(o),0),sum=list.reduce((n,o)=>n+orderSum(o),0);box.innerHTML=`<span>${label}</span><div>${list.length} Авто</div><strong>${serviceCount}</strong><span>услуг</span><div style="margin-top:5px;color:var(--yellow);font-size:12px;font-weight:800">${esc(moneyWork(sum))}</div>`;root.append(box)});
   if(masterDailyList){masterDailyList.replaceChildren();const daily=workOrders.filter(o=>o.date===date&&countsForDailyStats(o)),services=summarizeServices(daily);if(!services.length){const empty=document.createElement('div');empty.className='empty-orders';empty.textContent='За выбранную дату выполненных услуг нет';masterDailyList.append(empty)}else services.forEach(([name,count])=>{const row=document.createElement('div');row.className='daily-service-row';row.innerHTML=`<span>${esc(name)}</span><strong class="service-count-badge">${count}</strong>`;masterDailyList.append(row)})}
 }
 const leaderOrders=workOrders.filter(countsForLeader);
 const leaderRecordBox=$('leaderRecords');if(leaderRecordBox){leaderRecordBox.classList.toggle('hidden',!isLeader);if(isLeader){leaderRecordBox.replaceChildren();const heading=document.createElement('div');heading.className='record-heading';heading.textContent='Рекорды среди мастеров · за всё время';heading.prepend(bdIcon('record'));const pair=document.createElement('div');pair.className='record-pair';leaderRecordBox.append(heading,pair);renderRecordPair(pair,leaderBestRecords(workOrders),true)}}
 const lr=$('leaderStats');if(!lr)return;lr.classList.toggle('hidden',!isLeader);$('leaderControls').classList.toggle('hidden',!isLeader);$('masterReportControls').classList.toggle('hidden',isLeader);if(!isLeader)return;lr.replaceChildren();
 const referenceDate=$('leaderDate').value||workToday();
 const periods=['day','month','year'].map(period=>{const b=periodBoundsFor(referenceDate,period);return {...b,orders:leaderOrders.filter(o=>o.date>=b.from&&o.date<=b.to&&(period!=='day'||countsForDailyStats(o)))}});
 // Show all three periods together, using the selected date as the reference.
 if(leaderSelectedMaster){
   const back=document.createElement('button');back.type='button';back.className='secondary leader-back';back.textContent='← Назад ко всем мастерам';back.onclick=()=>{leaderMasterByBranch[branchId]=null;drawWorkReport();drawWorkOrders()};lr.append(back);
   const title=document.createElement('h3');title.textContent='Статистика мастера: '+leaderSelectedMaster;lr.append(title);
   periods.forEach(period=>appendPeriodSummary(lr,period.orders.filter(o=>normalizeWorkMaster(o.master)===normalizeWorkMaster(leaderSelectedMaster)),period.label));
   const daily=periods[0].orders.filter(o=>normalizeWorkMaster(o.master)===normalizeWorkMaster(leaderSelectedMaster)),services=summarizeServices(daily);
   const sh=document.createElement('h3');sh.style.marginTop='18px';sh.textContent='Выполненные услуги за день';lr.append(sh);
   if(!services.length){const empty=document.createElement('div');empty.className='empty-orders';empty.textContent='За выбранную дату выполненных услуг нет';lr.append(empty)}
   else services.forEach(([name,count])=>{const line=document.createElement('div');line.className='leader-service-row';line.innerHTML=`<span>${esc(name)}</span><strong class="service-count-badge">${count}</strong>`;lr.append(line)});
   lr.append(makeLeaderTopServices('master','Топ услуг мастера',['month','year'].map(key=>{const b=periodBoundsFor(referenceDate,key);return [key,key==='month'?'Месяц':'Год',leaderOrders.filter(o=>o.date>=b.from&&o.date<=b.to&&normalizeWorkMaster(o.master)===normalizeWorkMaster(leaderSelectedMaster))]})));
   const bounds=periodBoundsFor(referenceDate,'month');
   const prev=new Date(bounds.from+'T12:00:00');prev.setDate(0);
   const prevMonth=periodBoundsFor([prev.getFullYear(),String(prev.getMonth()+1).padStart(2,'0'),'01'].join('-'),'month');
   const current=leaderOrders.filter(o=>o.date>=bounds.from&&o.date<=bounds.to&&normalizeWorkMaster(o.master)===normalizeWorkMaster(leaderSelectedMaster));
   const previous=leaderOrders.filter(o=>o.date>=prevMonth.from&&o.date<=prevMonth.to&&normalizeWorkMaster(o.master)===normalizeWorkMaster(leaderSelectedMaster));
   const dynamics=document.createElement('div');dynamics.className='leader-dynamics';
   const heading=document.createElement('h3');heading.textContent='Динамика мастера: месяц к месяцу';dynamics.append(heading);
   const metrics=[['Сумма работ',current.reduce((n,o)=>n+orderSum(o),0),previous.reduce((n,o)=>n+orderSum(o),0),true],['Авто',current.length,previous.length,false],['Услуги',current.reduce((n,o)=>n+orderServiceCount(o),0),previous.reduce((n,o)=>n+orderServiceCount(o),0),false]];
   metrics.forEach(([label,now,old,isMoney])=>{const item=document.createElement('div');item.className='leader-dynamic-item';const change=old?((now-old)/old*100):null;const value=isMoney?moneyWork(now):String(now);const oldValue=isMoney?moneyWork(old):String(old);const diff=change===null?'нет базы для сравнения':(change>0?'+':'')+change.toFixed(1)+'%';item.textContent=label+': '+value+' (прошлый месяц: '+oldValue+') · '+diff;dynamics.append(item)});
   lr.append(dynamics);
   // История выбранного мастера выводится в общем нижнем разделе без дублирования.
   return;
 }
 const selectedPeriod=periods.find(p=>p.from===periodBoundsFor(referenceDate,leaderPeriodValue).from&&p.to===periodBoundsFor(referenceDate,leaderPeriodValue).to)||periods[0];
 $('leaderPeriodButtons').querySelectorAll('[data-period]').forEach(button=>button.classList.toggle('selected',button.dataset.period===leaderPeriodValue));
 const list=selectedPeriod.orders, totalServices=list.reduce((n,o)=>n+orderServiceCount(o),0),totalSum=list.reduce((n,o)=>n+orderSum(o),0);

 const kpis=document.createElement('div');kpis.className='leader-kpis';
 [['Сумма работ',moneyWork(totalSum)],['Услуг',String(totalServices)],['Авто',String(list.length)]].forEach(([label,value])=>{const box=document.createElement('div');box.className='leader-kpi';const t=document.createElement('span');t.textContent=label;const v=document.createElement('strong');v.textContent=value;box.append(t,v);kpis.append(box)});lr.append(kpis);
 const compareDate=new Date(selectedPeriod.from+'T12:00:00'),prevTo=new Date(compareDate);prevTo.setDate(prevTo.getDate()-1);
 const prevKey=[prevTo.getFullYear(),String(prevTo.getMonth()+1).padStart(2,'0'),String(prevTo.getDate()).padStart(2,'0')].join('-');
 const previous=periodBoundsFor(prevKey,leaderPeriodValue),prevOrders=leaderOrders.filter(o=>o.date>=previous.from&&o.date<=previous.to),prevSum=prevOrders.reduce((n,o)=>n+orderSum(o),0);
 const comparison=document.createElement('div');comparison.className='leader-note';
 comparison.textContent='Сравнение с прошлым периодом: '+(prevSum?((totalSum-prevSum)>=0?'+':'')+Math.round((totalSum-prevSum)/prevSum*100)+'% по сумме работ':'нет базы для сравнения');lr.append(comparison);
 const graphTitle=document.createElement('h3');graphTitle.className='leader-section';graphTitle.textContent='Динамика суммы работ';lr.append(graphTitle);
 const buckets=new Map();
 list.forEach(o=>{const key=leaderPeriodValue==='year'?o.date.slice(0,7):o.date;buckets.set(key,(buckets.get(key)||0)+orderSum(o))});
 const keys=[];
 if(leaderPeriodValue==='day'){keys.push(selectedPeriod.from)}
 else if(leaderPeriodValue==='month'){const [y,m]=selectedPeriod.from.split('-').map(Number);for(let d=1;d<=new Date(y,m,0).getDate();d++)keys.push(`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`)}
 else {for(let m=1;m<=12;m++)keys.push(`${referenceDate.slice(0,4)}-${String(m).padStart(2,'0')}`)}
 const max=Math.max(1,...keys.map(k=>buckets.get(k)||0)),chart=document.createElement('div');chart.className='leader-chart';
 keys.forEach((key,i)=>{const value=buckets.get(key)||0,col=document.createElement('div');col.className='leader-chart-col';col.title=key+' — '+moneyWork(value);const bb=document.createElement('div');bb.className='leader-chart-barbox';const bar=document.createElement('div');bar.className='leader-chart-bar';bar.style.height=(value?Math.max(2,value/max*100):0)+'%';bb.append(bar);const lab=document.createElement('div');lab.textContent=leaderPeriodValue==='year'?String(i+1):leaderPeriodValue==='month'?String(i+1):'День';col.append(bb,lab);chart.append(col)});lr.append(chart);
 lr.append(makeLeaderTopServices('all','Топ услуг за '+({day:'день',month:'месяц',year:'год'}[leaderPeriodValue]||'день'),[[leaderPeriodValue,'',list]]));
 const title=document.createElement('h3');title.className='leader-section';title.textContent='Рейтинг мастеров';lr.append(title);
 const namedMasters=rankingMasters();
 const ranked=namedMasters.map(name=>{const orders=list.filter(o=>normalizeWorkMaster(o.master)===normalizeWorkMaster(name));return {name,orders:orders.length,services:orders.reduce((n,o)=>n+orderServiceCount(o),0),sum:orders.reduce((n,o)=>n+orderSum(o),0)}}).sort((a,b)=>b.sum-a.sum||b.services-a.services||a.name.localeCompare(b.name,'ru'));
 const highest=Math.max(1,...ranked.map(r=>r.sum));
 ranked.forEach((r,i)=>{const row=document.createElement('div');row.className='leader-rank';const num=document.createElement('div');num.className='leader-rank-number';num.textContent=i+1;const body=document.createElement('div');body.className='leader-rank-body';const head=document.createElement('div');head.className='leader-rank-head';const btn=document.createElement('button');btn.type='button';btn.textContent=r.name;btn.onclick=()=>{leaderMasterByBranch[branchId]=r.name;drawWorkReport();drawWorkOrders()};const amount=document.createElement('strong');amount.textContent=moneyWork(r.sum);head.append(btn,amount);const track=document.createElement('div');track.className='leader-rank-track';const fill=document.createElement('div');fill.className='leader-rank-fill';fill.style.width=(r.sum/highest*100)+'%';track.append(fill);const meta=document.createElement('div');meta.className='leader-rank-meta';meta.textContent=r.services+' услуг · '+r.orders+' Авто';body.append(head,track,meta);row.append(num,body);lr.append(row)});
 const guestOrders=list.filter(o=>normalizeWorkMaster(o.master)===normalizeWorkMaster('Гость'));
 if(guestOrders.length){const note=document.createElement('div');note.className='leader-note';note.textContent='Авто «Гость»: '+guestOrders.length+' — включены в общие итоги, но не в рейтинг мастеров.';lr.append(note)}
 const pdfButton=document.createElement('button');pdfButton.type='button';pdfButton.className='secondary';pdfButton.style.marginTop='12px';pdfButton.style.width='100%';pdfButton.textContent='PDF-отчёт руководителя';
 pdfButton.onclick=()=>{const report=window.open('','_blank');if(!report){toast('Разрешите открытие окна для PDF-отчёта');return}const returnUrl=window.location.href;const escPdf=v=>String(v).replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));const rows=ranked.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+escPdf(r.name)+'</td><td>'+r.services+'</td><td>'+r.orders+'</td><td>'+escPdf(moneyWork(r.sum))+'</td></tr>').join('');report.document.write('<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>BARDAHL — отчёт руководителя</title><style>body{font:14px Arial,sans-serif;color:#111;padding:24px}h1{font-size:24px}table{width:100%;border-collapse:collapse;margin-top:18px}th,td{border:1px solid #aaa;padding:9px;text-align:left}th{background:#eee}p{line-height:1.6}@media print{.report-actions{display:none!important}}.report-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:26px;margin-bottom:16px}.report-actions button{padding:12px 18px;border:0;border-radius:9px;background:#243b59;color:white;font-size:15px;cursor:pointer}</style><style id="bardahl-personal-background-css">body[data-bg-style="custom"]{background-image:var(--bardahl-personal-background,none)!important;background-size:cover!important;background-position:center top!important;background-repeat:no-repeat!important;background-attachment:scroll!important}</style></head><body><h1>BARDAHL — статистика мастеров</h1><p>Филиалы: '+escPdf((statsBranch==='all'?'Оба филиала':branchLabel(Number(statsBranch))))+'</p><p>Период: '+escPdf(selectedPeriod.from)+' — '+escPdf(selectedPeriod.to)+'</p><p>Сумма работ: '+escPdf(moneyWork(totalSum))+'<br>Авто: '+list.length+'<br>Услуг: '+totalServices+'</p><h2>Рейтинг мастеров</h2><table><thead><tr><th>№</th><th>Мастер</th><th>Услуг</th><th>Авто</th><th>Сумма работ</th></tr></thead><tbody>'+rows+'</tbody></table><p>Отчёт сформирован на основе сохранённых заказов BARDAHL.</p><div class="report-actions"><button id="back-to-app" type="button">← Вернуться в приложение</button><button id="save-report-pdf" type="button">Сохранить PDF</button></div></body></html>');report.document.close();const backButton=report.document.getElementById('back-to-app');backButton.onclick=()=>{try{report.close()}catch(e){}setTimeout(()=>{if(!report.closed)report.location.replace(returnUrl)},120)};const saveButton=report.document.getElementById('save-report-pdf');saveButton.onclick=async()=>{const original=saveButton.textContent;saveButton.disabled=true;saveButton.textContent='Создаётся PDF…';try{
// Offline PDF writer: each A4 page is drawn on canvas with native Cyrillic font.
const W=1240,H=1754,margin=65;const pages=[];let canvas,ctx,y;
function page(){canvas=report.document.createElement('canvas');canvas.width=W;canvas.height=H;ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.fillStyle='#111';y=margin;pages.push(canvas)}
function line(txt,size=24,bold=false,extra=14){ctx.font=(bold?'bold ':'')+size+'px Arial,sans-serif';ctx.fillStyle='#111';ctx.fillText(String(txt),margin,y);y+=size+extra}
function rule(){ctx.strokeStyle='#aaa';ctx.beginPath();ctx.moveTo(margin,y);ctx.lineTo(W-margin,y);ctx.stroke()}
function newIfNeeded(h){if(y+h>H-margin)page()}
function row(cells,header=false){const widths=[55,350,155,160,390],he=55;newIfNeeded(he+12);if(header){ctx.fillStyle='#eee';ctx.fillRect(margin,y-31,W-2*margin,he)}ctx.strokeStyle='#bbb';ctx.strokeRect(margin,y-31,W-2*margin,he);let x=margin;for(let i=0;i<cells.length;i++){if(i){ctx.beginPath();ctx.moveTo(x,y-31);ctx.lineTo(x,y+he-31);ctx.stroke()}ctx.font=(header?'bold ':'')+'21px Arial,sans-serif';ctx.fillStyle='#111';let t=String(cells[i]);const max=widths[i]-15;while(t.length>1&&ctx.measureText(t).width>max)t=t.slice(0,-2)+'…';ctx.fillText(t,x+8,y+3);x+=widths[i]}y+=he}
page();line('BARDAHL — статистика мастеров',40,true,35);line('Филиалы: '+((statsBranch==='all'?'Оба филиала':branchLabel(Number(statsBranch)))));line('Период: '+selectedPeriod.from+' — '+selectedPeriod.to,27,false,23);line('Сумма работ: '+moneyWork(totalSum),28,false,16);line('Авто: '+list.length,28,false,16);line('Услуг: '+totalServices,28,false,38);line('Рейтинг мастеров',30,true,35);
row(['№','Мастер','Услуг','Авто','Сумма работ'],true);ranked.forEach((r,i)=>row([i+1,r.name,r.services,r.orders,moneyWork(r.sum)]));newIfNeeded(80);y+=35;line('Отчёт сформирован на основе сохранённых заказов BARDAHL.',22);
const encoder=new TextEncoder(),chunks=[],offsets=[0];let length=0;function add(b){chunks.push(b);length+=b.length}function str(t){add(encoder.encode(t))}function obj(n,content){offsets[n]=length;str(n+' 0 obj\n'+content+'\nendobj\n')}
const imgs=pages.map(c=>{const data=c.toDataURL('image/jpeg',0.86).split(',')[1];const binary=atob(data);const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes});
const count=2+pages.length*3;str('%PDF-1.4\n');obj(1,'<< /Type /Catalog /Pages 2 0 R >>');const kids=pages.map((_,i)=>(3+i*3)+' 0 R').join(' ');obj(2,'<< /Type /Pages /Kids ['+kids+'] /Count '+pages.length+' >>');
for(let i=0;i<pages.length;i++){const p=3+i*3,im=p+1,stream=p+2;obj(p,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 '+im+' 0 R >> >> /Contents '+stream+' 0 R >>');offsets[im]=length;str(im+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+W+' /Height '+H+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+imgs[i].length+' >>\nstream\n');add(imgs[i]);str('\nendstream\nendobj\n');const cmd='q 595 0 0 842 0 0 cm /Im0 Do Q\n';obj(stream,'<< /Length '+encoder.encode(cmd).length+' >>\nstream\n'+cmd+'endstream')}
const xref=length;str('xref\n0 '+(count+1)+'\n0000000000 65535 f \n');for(let i=1;i<=count;i++)str(String(offsets[i]).padStart(10,'0')+' 00000 n \n');str('trailer\n<< /Size '+(count+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF');
const blob=new Blob(chunks,{type:'application/pdf'}),filename='BARDAHL-report-'+branchId+'-'+selectedPeriod.from+'-'+selectedPeriod.to+'.pdf';
const url=report.URL.createObjectURL(blob);const isIOS=/iPad|iPhone|iPod/.test(report.navigator.userAgent)||(/Macintosh/.test(report.navigator.userAgent)&&report.navigator.maxTouchPoints>1);
if(isIOS){const opened=report.open(url,'_blank');if(!opened){report.location.href=url}else{report.alert('PDF открыт. Нажмите «Поделиться» и выберите «Сохранить в Файлы».')}}else{const a=report.document.createElement('a');a.href=url;a.download=filename;report.document.body.appendChild(a);a.click();a.remove()}report.setTimeout(()=>report.URL.revokeObjectURL(url),180000);
}catch(err){report.alert('Не удалось сохранить PDF: '+(err.message||err))}finally{saveButton.disabled=false;saveButton.textContent=original}};report.focus()};lr.append(pdfButton);
 const exportButton=document.createElement('button');exportButton.type='button';exportButton.className='secondary';exportButton.style.marginTop='16px';exportButton.style.width='100%';exportButton.textContent='Скачать рейтинг (Excel / CSV)';
 exportButton.onclick=()=>{const rows=[['Место','Мастер','Услуг','Авто','Сумма (₸)'],...ranked.map((r,i)=>[i+1,r.name,r.services,r.orders,r.sum])];const csv='\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(';')).join('\r\n');downloadWork('bardahl-masters-'+statsBranch+'-'+leaderPeriodValue+'-'+referenceDate+'.csv',csv,'text/csv;charset=utf-8')};lr.append(exportButton);
}

// Editing and deletion are permitted only for the authenticated author's orders
// during the first 12 hours after the original database creation timestamp.
const WORK_EDIT_WINDOW_MS=12*60*60*1000;
function canModifyWorkOrder(o){
 if(!o||role!=='master'||!profile||!o.userId||o.userId!==profile.user_id)return false;
 const created=Date.parse(o.createdAt||'');
 return Number.isFinite(created)&&Date.now()>=created&&Date.now()-created<WORK_EDIT_WINDOW_MS;
}
function editWorkOrder(id){if(isManager||isLeader)return toast('Нет доступа к оформлению заказов');const o=workOrders.find(x=>x.id===id);if(!canModifyWorkOrder(o))return toast('Редактирование доступно только для своих заказов в течение 12 часов');editingOrderId=id;$('workComment').value='';$('workComment').classList.add('hidden');$('savedComment').textContent=o.comment?'Комментарий (не редактируется): '+o.comment:'Комментарий не был добавлен';$('savedComment').classList.remove('hidden');$('orderCar').value=o.car;$('orderMaster').value=o.master;$('orderDate').value=o.date;workCart=o.items.map(i=>({...i}));$('saveOrder').textContent='Сохранить изменения';$('cancelEdit').classList.remove('hidden');drawWorkCart();switchPage('orders');scheduleContinuitySave();window.scrollTo({top:0,behavior:'smooth'})}
async function deleteWorkOrder(id){if(isManager||isLeader)return toast('Нет доступа к оформлению заказов');const o=workOrders.find(x=>x.id===id);if(!canModifyWorkOrder(o))return toast('Удаление доступно только для своих заказов в течение 12 часов');if(!confirm(`Удалить заказ «${o.car}» на ${moneyWork(o.total)}?`))return;const r=await db.from('work_orders').delete().eq('id',id).eq('user_id',profile.user_id).gte('created_at',new Date(Date.now()-WORK_EDIT_WINDOW_MS).toISOString());if(r.error)return toast('Не удалось удалить: '+r.error.message);await loadWorkOrders();toast('Заказ удалён')}
function startOrderFromQueue(master){if(isManager||isLeader)return;editingOrderId=null;workCart=[];$('workComment').value='';$('workComment').classList.remove('hidden');$('savedComment').classList.add('hidden');$('orderCar').value='';$('orderMaster').value=master;$('orderDate').value=workToday();$('saveOrder').textContent='Сохранить заказ';$('cancelEdit').classList.add('hidden');drawWorkCart();switchPage('orders');scheduleContinuitySave();$('orderCar').focus()}
function downloadWork(filename,content,type){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('saveOrder').addEventListener('click',saveWorkOrder);$('cancelEdit').addEventListener('click',()=>{editingOrderId=null;workCart=[];$('workComment').value='';$('workComment').classList.remove('hidden');$('savedComment').classList.add('hidden');$('saveOrder').textContent='Сохранить заказ';$('cancelEdit').classList.add('hidden');$('orderCar').value='';$('orderDate').value=workToday();drawWorkCart();scheduleContinuitySave()});$('reportDate').value=workToday();$('leaderDate').value=workToday();function syncMasterMonthLabel(){const date=$('reportDate').value||workToday();const [y,m]=date.split('-').map(Number);$('masterMonthLabel').textContent=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(y,m-1,1)));}
function shiftMasterMonth(delta){const date=$('reportDate').value||workToday();const [y,m,d]=date.split('-').map(Number);const target=new Date(Date.UTC(y,m-1+delta,1));const yy=target.getUTCFullYear(),mm=target.getUTCMonth()+1;const day=Math.min(d,new Date(Date.UTC(yy,mm,0)).getUTCDate());$('reportDate').value=String(yy).padStart(4,'0')+'-'+String(mm).padStart(2,'0')+'-'+String(day).padStart(2,'0');// Keep the month navigation at the same viewport position while reports/history rerender.
 const anchor=$('masterMonthLabel');
 const before=anchor.getBoundingClientRect().top;
 $('reportDate').dispatchEvent(new Event('change',{bubbles:true}));
 const after=anchor.getBoundingClientRect().top;
 if(Number.isFinite(before)&&Number.isFinite(after)&&Math.abs(after-before)>0.5){
   window.scrollBy({top:after-before,left:0,behavior:'instant'});
 }
}
$('masterMonthPrev').addEventListener('click',()=>shiftMasterMonth(-1));$('masterMonthNext').addEventListener('click',()=>shiftMasterMonth(1));syncMasterMonthLabel();
$('reportDate').addEventListener('change',()=>{syncMasterMonthLabel();drawWorkReport();syncAllOrderHistoryDates($('reportDate').value,'master')});$('leaderDate').addEventListener('change',()=>{drawWorkReport();syncAllOrderHistoryDates($('leaderDate').value,'leader')});$('leaderPeriodButtons').addEventListener('click',e=>{const b=e.target.closest('[data-period]');if(!b)return;leaderPeriodValue=b.dataset.period;drawWorkReport()});$('orderSearch').addEventListener('input',onMainHistorySearchInput);$('tabQueue').addEventListener('click',()=>switchPage('queue'));$('tabAccounts').addEventListener('click',()=>switchPage('accounts'));$('tabOrders').addEventListener('click',()=>switchPage('orders'));

function safeCsvCell(value){const s=String(value??'');return /^[\s]*[=+@-]/.test(s)?"'"+s:s}
$('exportCsv').onclick=()=>{if(role==='master')return;const rows=[['Дата','Автомобиль / госномер','Мастер','Услуги','Комментарий','Сумма, KZT'],...workOrders.map(o=>[o.date,o.car,o.master,o.items.map(i=>`${i.name} (${i.price})`).join('; '),o.comment,o.total])],csv='\ufeff'+rows.map(row=>row.map(v=>'"'+safeCsvCell(v).replace(/"/g,'""')+'"').join(';')).join('\r\n');downloadWork(`bardahl-orders-${workToday()}.csv`,csv,'text/csv;charset=utf-8')};
$('backup').onclick=()=>downloadWork(`bardahl-backup-${workToday()}.json`,JSON.stringify({app:'BARDAHL',version:3,exportedAt:new Date().toISOString(),orders:workOrders},null,2),'application/json;charset=utf-8');
$('restoreBtn').onclick=()=>$('restoreFile').click();$('restoreFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(!db)throw Error('Нет соединения с общей базой');if(role!=='master')throw Error('Восстановление доступно только мастеру');if(isManager)throw Error('Менеджеру доступна только очередь. Восстановление заказов доступно мастеру для своих заказов.');const data=JSON.parse(await file.text()),items=Array.isArray(data)?data:data.orders;if(!Array.isArray(items))throw Error('Файл резервной копии не содержит список заказов');if(!confirm(`Восстановить до ${items.length} заказов для мастера ${me}? Заказы с именем другого мастера будут пропущены, а старые заказы без мастера будут записаны на вас.`))return;let imported=0,skipped=0,foreign=0,duplicates=0,invalid=0;for(const o of items){if(!o||!o.car||!Array.isArray(o.items)||!o.items.length||o.items.some(i=>!i||!String(i.name||'').trim()||!Number.isFinite(Number(i.price))||Number(i.price)<=0)){skipped++;continue}const backupMaster=String(o.master||o.master_name||'').trim();if(backupMaster&&backupMaster.toLocaleLowerCase('ru')!==String(me).trim().toLocaleLowerCase('ru')){skipped++;foreign++;continue}const payload={branch_id:queueBranch,car:String(o.car),master_name:me,queue_service:null,order_date:String(o.date||o.order_date||workToday()),items:o.items.map(i=>({name:String(i.name||''),price:Number(i.price)||0,...(i.quantity?{quantity:Number(i.quantity)}:{}),...(i.isCustomSto?{isCustomSto:true}:{})})),total:Number(o.total)||o.items.reduce((a,i)=>a+(Number(i.price)||0),0),comment:String(o.comment||'').slice(0,2000),updated_at:new Date().toISOString()};if(o.id){if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(o.id)){skipped++;continue}payload.id=o.id}payload.total=payload.items.reduce((sum,i)=>sum+i.price,0);const r=await db.from('work_orders').insert(payload);if(r.error){if(r.error.code==='23505'){skipped++;duplicates++;continue}throw r.error}imported++}await loadWorkOrders();alert(`Восстановление завершено.\nИмпортировано: ${imported}\nПропущено: ${skipped}\nДругой мастер: ${foreign}\nДубликаты: ${duplicates}\nНеверный формат или ID: ${skipped-foreign-duplicates}`)}catch(err){toast('Не удалось импортировать: '+(err.message||String(err)))}finally{e.target.value=''}};

// Русский ввод в подсказках авто: транслитерация + словарь частых названий.
const CAR_CYR=/[а-яё]/i;
const CAR_LAT={а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'i',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sh',ъ:'',ы:'i',ь:'',э:'e',ю:'yu',я:'ya'};
const carLatin=t=>[...t].map(c=>CAR_LAT[c]!==undefined?CAR_LAT[c]:c).join('');
const carPhonetic=t=>t.toLowerCase().replace(/[^a-z0-9]/g,'').replace(/ph/g,'f').replace(/ck/g,'k').replace(/kh/g,'h').replace(/sch|sh|zh/g,'6').replace(/ch/g,'4').replace(/ts/g,'s').replace(/c(?=[eiy])/g,'s').replace(/c/g,'k').replace(/x/g,'ks').replace(/q/g,'k').replace(/w/g,'v').replace(/z/g,'s').replace(/y/g,'i').replace(/(.)\1+/g,'$1');
const CAR_ALIASES={'тойота':'toyota','камри':'camry','королла':'corolla','рав':'rav4','рав4':'rav4','прадо':'prado','крузак':'land cruiser','ленд':'land','лэнд':'land','крузер':'cruiser','хайлендер':'highlander','лексус':'lexus','мерседес':'mercedes','мерс':'mercedes','мерин':'mercedes','гелик':'g-class','гелендваген':'g-class','гелентваген':'g-class','бмв':'bmw','бумер':'bmw','ауди':'audi','фольксваген':'volkswagen','фольц':'volkswagen','пассат':'passat','тигуан':'tiguan','туарег':'touareg','шкода':'skoda','октавия':'octavia','хендай':'hyundai','хундай':'hyundai','хёндэ':'hyundai','хендэ':'hyundai','солярис':'solaris','крета':'creta','элантра':'elantra','туксон':'tucson','киа':'kia','церато':'cerato','спортейдж':'sportage','соренто':'sorento','ниссан':'nissan','кашкай':'qashqai','тиида':'tiida','хонда':'honda','цр':'cr','црв':'crv','хтрейл':'x-trail','икстрейл':'x-trail','кашкай':'qashqai','кр':'cr','мазда':'mazda','субару':'subaru','митсубиси':'mitsubishi','мицубиси':'mitsubishi','паджеро':'pajero','аутлендер':'outlander','лансер':'lancer','шевроле':'chevrolet','нексия':'nexia','лачетти':'lacetti','авео':'aveo','кобальт':'cobalt','ларгус':'largus','лада':'lada','ваз':'lada','гранта':'granta','веста':'vesta','нива':'niva','калина':'kalina','приора':'priora','уаз':'uaz','буханка':'452','газель':'gazelle','форд':'ford','фокус':'focus','рено':'renault','логан':'logan','дастер':'duster','сандеро':'sandero','пежо':'peugeot','ситроен':'citroen','опель':'opel','инфинити':'infiniti','порше':'porsche','кайен':'cayenne','макан':'macan','тесла':'tesla','джили':'geely','хавал':'haval','хавейл':'haval','чери':'chery','чанган':'changan','бид':'byd','дэу':'daewoo','матиз':'matiz','вольво':'volvo','ровер':'rover','рендж':'range','ягуар':'jaguar','джип':'jeep','додж':'dodge','кадиллак':'cadillac','линкольн':'lincoln','фиат':'fiat','сузуки':'suzuki','витара':'vitara','джимни':'jimny','исузу':'isuzu','джак':'jac','джетур':'jetour','эксид':'exeed','омода':'omoda','зикр':'zeekr','танк':'tank','гак':'gac','ссангйонг':'ssangyong','сангйонг':'ssangyong'};
// Отдельный список поверх поля: открывается по нажатию, фильтруется при вводе.
function initCarPicker(){
 const input=$('orderCar'),list=$('carPickerList');
 const cars=[...$('carSuggestions').options].map(o=>o.value).filter(Boolean);
 let opened=false;
 function close(){opened=false;list.hidden=true;input.setAttribute('aria-expanded','false')}
 function show(){
  // Слова запроса ищутся в любом порядке, дефисы и пробелы не мешают: «x5 bmw», «crv», «land cruiser 200».
  // Русский ввод («прадо», «камри», «мерс») сопоставляется с латинскими названиями.
  const flat=t=>t.toLocaleLowerCase('ru').replace(/[\s\-_.]+/g,'');
  const extra=car=>/^Toyota Land Cruiser (?:Prado\b.*|100|200|300)$/i.test(car)?' prado прадо':'';
  const tokens=input.value.trim().toLocaleLowerCase('ru').split(/\s+/).filter(Boolean);
  const hasCyr=tokens.some(t=>CAR_CYR.test(t));
  let all;
  if(!tokens.length)all=cars;
  else if(!hasCyr){const ts=tokens.map(flat).filter(Boolean);all=cars.filter(car=>{const f=flat(car+extra(car));return ts.every(t=>f.includes(t))})}
  else{
   const raw=[],ph=[];
   for(const t of tokens){
    if(!CAR_CYR.test(t)){raw.push(flat(t));continue}
    const al=CAR_ALIASES[t.replace(/[^а-яё0-9]/g,'')];
    if(al)al.split(' ').forEach(x=>raw.push(flat(x)));
    else if(/^[а-яё]{1,2}\d*$/.test(t))raw.push([...t].map(c=>({х:'x',с:'c',в:'b',е:'e',а:'a',о:'o',р:'r',к:'k',м:'m',н:'h',т:'t',у:'y'})[c]||CAR_LAT[c]||c).join(''));// модели: «х5», «а6», «рх», «сх5»
    else ph.push(carPhonetic(carLatin(t)));
   }
   const run=skeleton=>cars.filter(car=>{
    const c=car+extra(car),f=flat(c);
    if(!raw.every(t=>f.includes(t)))return false;
    if(!ph.length)return true;
    const k=carPhonetic(c);const kk=skeleton?k.replace(/[aeiou]/g,''):k;
    return ph.every(t=>{const tt=skeleton?t.replace(/[aeiou]/g,''):t;return tt.length>=(skeleton?2:1)&&kk.includes(tt)})
   });
   all=run(false);if(!all.length&&ph.length)all=run(true);
  }
  const LIMIT=100,found=all.slice(0,LIMIT);
  list.replaceChildren();
  if(!found.length){const msg=document.createElement('div');msg.className='car-picker-empty';msg.textContent='Не найдено. Можно ввести название вручную.';list.append(msg)}
  else for(const car of found){const b=document.createElement('button');b.type='button';b.className='car-picker-option';b.textContent=car;b.addEventListener('pointerdown',e=>e.preventDefault());b.addEventListener('click',()=>{input.value=car;close();input.dispatchEvent(new Event('change',{bubbles:true}))});list.append(b)}
  if(all.length>found.length){const more=document.createElement('div');more.className='car-picker-empty';more.textContent='Показаны первые '+found.length+' из '+all.length+'. Продолжайте вводить, чтобы сузить список.';list.append(more)}
  opened=true;list.hidden=false;input.setAttribute('aria-expanded','true');
 }
 input.addEventListener('focus',show);
 input.addEventListener('click',show);
 input.addEventListener('input',show);
 input.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('.car-picker'))close()});
 input.addEventListener('blur',()=>{setTimeout(()=>{if(!list.contains(document.activeElement))close()},160)});
}
initCarPicker();

// Shared history rules: today initially; a new search expands to all time.
let leaderQueueSnapshots={},leaderMasterByBranch={},branchHistoryStates=new Map();
function freshHistoryState(){return {period:'day',date:workToday(),query:''}}
let mainHistoryState=freshHistoryState(),lastOrdersRenderKey='';
function resetNewUiState(){leaderQueueSnapshots={};leaderMasterByBranch={};branchHistoryStates.clear();mainHistoryState=freshHistoryState();lastOrdersRenderKey='';if($('historyPeriod'))$('historyPeriod').value='day';if($('historyDate'))$('historyDate').value=workToday();if($('orderSearch'))$('orderSearch').value=''}
function setHistorySearch(state,value){const query=String(value||'').trim();if(query&&!state.query)state.period='all';if(!query){state.period='day';state.date=workToday()}state.query=query}
function carSearchText(value){
 let s=String(value||'').normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g,'е');
 const aliases={'тойота':'toyota','тоета':'toyota','ниссан':'nissan','хендай':'hyundai','хундай':'hyundai','хендэ':'hyundai','киа':'kia','бмв':'bmw','мерседес':'mercedes','лексус':'lexus','фольксваген':'volkswagen','ауди':'audi','мазда':'mazda','хонда':'honda','митсубиси':'mitsubishi','шевроле':'chevrolet','рено':'renault','форд':'ford','пежо':'peugeot','субару':'subaru','шкода':'skoda','лада':'lada','камри':'camry','королла':'corolla','прадо':'prado'};
 for(const [from,to] of Object.entries(aliases))s=s.replaceAll(from,to);
 const same={'а':'a','в':'b','е':'e','к':'k','м':'m','н':'h','о':'o','р':'p','с':'c','т':'t','у':'y','х':'x'};
 return s.replace(/[авекмнорстух]/g,c=>same[c]).replace(/[^\p{L}\p{N}]/gu,'');
}
function historyOrders(orders,state){
 const q=carSearchText(state.query),date=state.date||workToday();
 return orders.filter(o=>{
  if(q&&!carSearchText(o.car).includes(q))return false;
  if(state.period==='day')return o.date===date;
  if(state.period==='month')return String(o.date||'').slice(0,7)===date.slice(0,7);
  if(state.period==='year')return String(o.date||'').slice(0,4)===date.slice(0,4);
  return true;
 }).slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.createdAt||'').localeCompare(String(a.createdAt||''))||String(b.id).localeCompare(String(a.id)));
}
function syncAllOrderHistoryDates(date,origin){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||'')))return;
 mainHistoryState.date=date;
 for(const state of branchHistoryStates.values())state.date=date;
 if(origin!=='master' && $('reportDate'))$('reportDate').value=date;
 if(origin!=='leader' && $('leaderDate'))$('leaderDate').value=date;
 drawWorkOrders();
 if(isLeader && origin!=='leader')drawWorkReport();
 if(!isLeader && origin!=='master'){syncMasterMonthLabel();drawWorkReport()}
}
function historyDateValue(state){return state.period==='month'?state.date.slice(0,7):state.period==='year'?state.date.slice(0,4):state.date}
function setHistoryDate(state,value){if(state.period==='year'&&/^\d{4}$/.test(value))state.date=value+'-01-01';else if(state.period==='month'&&/^\d{4}-\d{2}$/.test(value))state.date=value+'-01';else if(state.period==='day'&&/^\d{4}-\d{2}-\d{2}$/.test(value))state.date=value;else return false;return true}
function configureHistoryDate(input,state){const type=state.period==='month'?'month':state.period==='year'?'number':'date';if(input.type!==type)input.type=type;input.disabled=state.period==='all';if(state.period==='year'){input.min='1900';input.max='9999';input.step='1'}else{input.removeAttribute('min');input.removeAttribute('max');input.removeAttribute('step')}if(document.activeElement!==input)input.value=historyDateValue(state)}
function historyHint(state,count){const scope=state.period==='all'?'за всё время':state.period==='day'?'за '+state.date:state.period==='month'?'за '+state.date.slice(0,7):'за '+state.date.slice(0,4)+' год';return (state.query?'Результаты поиска ':'Заказы ')+scope+' · '+count}
function orderHistoryCard(o,editable){
 const card=document.createElement('article');card.className='work-order';
 const title=document.createElement('h3');title.textContent=o.car||'Автомобиль не указан';
 const meta=document.createElement('div');meta.className='meta';meta.textContent=orderDateTime(o)+' · '+branchLabel(o.branchId)+' · '+(o.master||'Мастер не указан')+' · '+orderServiceCount(o)+' услуг(и)';
 const detail=document.createElement('div');detail.className='detail';detail.textContent=(o.items||[]).map(i=>String(i.name||'Услуга')+(workItemCount(i)>1?' × '+workItemCount(i):'')+' — '+moneyWork(i.price)).join(' • ');
 const sum=document.createElement('div');sum.className='sum';sum.textContent='Итого: '+moneyWork(orderSum(o));card.append(title,meta,detail);
 if(o.comment){const note=document.createElement('div');note.className='detail';note.style.whiteSpace='pre-wrap';note.textContent='Комментарий: '+o.comment;card.append(note)}card.append(sum);
 if(editable&&canModifyWorkOrder(o)){const actions=document.createElement('div');actions.className='actions';for(const [name,style,action]of [['Редактировать','secondary',()=>editWorkOrder(o.id)],['Удалить','danger',()=>deleteWorkOrder(o.id)]]){const b=document.createElement('button');b.className=style;b.textContent=name;b.onclick=action;actions.append(b)}card.append(actions)}
 return card;
}
function fillHistoryList(root,list,editable){root.replaceChildren();if(!list.length){const empty=document.createElement('div');empty.className='empty-orders';empty.textContent='Заказы по выбранным условиям не найдены';root.append(empty);return}for(const o of list)root.append(orderHistoryCard(o,editable))}
function makeHistoryPeriodSelect(){const select=document.createElement('select');select.setAttribute('aria-label','Период истории заказов');for(const [value,label]of [['day','День'],['month','Месяц'],['year','Год'],['all','Всё время']]){const option=document.createElement('option');option.value=value;option.textContent=label;select.append(option)}return select}
function renderOrderHistoryWidget(root,orders,key){
 if(!branchHistoryStates.has(key))branchHistoryStates.set(key,{...freshHistoryState(),date:mainHistoryState.date});const state=branchHistoryStates.get(key);
 const title=document.createElement('h3');title.textContent='История заказов';
 const search=document.createElement('input');search.type='search';search.placeholder='Марка, модель или госномер';search.value=state.query;search.dataset.historyKey=key;search.id='history-search-'+encodeURIComponent(key);search.setAttribute('aria-label','Поиск автомобиля в истории');
 const controls=document.createElement('div');controls.className='history-filter-controls';const period=makeHistoryPeriodSelect();period.value=state.period;
 const date=document.createElement('input');date.setAttribute('aria-label','Дата периода истории');configureHistoryDate(date,state);controls.append(period,date);
 const hint=document.createElement('div');hint.className='small history-scope';const list=document.createElement('div');
 const update=()=>{period.value=state.period;configureHistoryDate(date,state);const found=historyOrders(orders,state);hint.textContent=historyHint(state,found.length);fillHistoryList(list,found,false)};
 search.addEventListener('input',()=>{setHistorySearch(state,search.value);update()});period.addEventListener('change',()=>{state.period=period.value;update()});const applyDate=()=>{if(setHistoryDate(state,date.value)){syncAllOrderHistoryDates(state.date,'history');update()}};date.addEventListener('input',applyDate);date.addEventListener('change',applyDate);root.append(title,search,controls,hint,list);update();
}
function initializeMainHistory(){
 const controls=$('historyControls'),period=makeHistoryPeriodSelect();period.id='historyPeriod';
 const date=document.createElement('input');date.id='historyDate';date.setAttribute('aria-label','Дата периода истории');controls.append(period,date);
 period.addEventListener('change',()=>{mainHistoryState.period=period.value;drawWorkOrders()});const applyDate=()=>{if(setHistoryDate(mainHistoryState,date.value))syncAllOrderHistoryDates(mainHistoryState.date,'history')};date.addEventListener('input',applyDate);date.addEventListener('change',applyDate);
 configureHistoryDate(date,mainHistoryState);
}
function onMainHistorySearchInput(){setHistorySearch(mainHistoryState,$('orderSearch').value);drawWorkOrders()}
function drawWorkOrders(){
 const root=$('orderHistory');if(!root||!profile)return;
 const selectedLeaderMaster=isLeader?(leaderMasterByBranch[statsBranch]||null):null;
 const allowed=isLeader?workOrders.filter(o=>(statsBranch==='all'||Number(o.branchId)===Number(statsBranch))&&(!selectedLeaderMaster||normalizeWorkMaster(o.master)===normalizeWorkMaster(selectedLeaderMaster))):role==='master'?workOrders.filter(o=>o.userId===profile.user_id):[];
 $('historyPeriod').value=mainHistoryState.period;configureHistoryDate($('historyDate'),mainHistoryState);
 const list=historyOrders(allowed,mainHistoryState);$('historyScopeHint').textContent=(selectedLeaderMaster?'Мастер: '+selectedLeaderMaster+' · ':'')+historyHint(mainHistoryState,list.length);fillHistoryList(root,list,role==='master');
}
function drawWorkReport(){
 if(!isLeader)return drawPersonalWorkReport();
 const focused=document.activeElement,key=focused?.dataset?.historyKey,start=focused?.selectionStart,end=focused?.selectionEnd;
 const records=$('leaderRecords'),stats=$('leaderStats');records.replaceChildren();stats.replaceChildren();records.classList.remove('hidden');stats.classList.remove('hidden');
 $('leaderControls').classList.remove('hidden');$('masterReportControls').classList.add('hidden');$('workReport').replaceChildren();
 initializeLeaderStatsFilter();drawBranchReport(statsBranch,workOrders,records,stats);
 if(key){const input=document.getElementById('history-search-'+encodeURIComponent(key));if(input){input.focus({preventScroll:true});if(start!=null&&typeof input.setSelectionRange==='function')input.setSelectionRange(start,end)}}
}
function syncJoinBranchControl(p){
 const chooser=$('positionChooser');if(!chooser)return;
 let label=$('joinBranchLabel'),select=$('joinBranchSelect');
 if(!select){label=document.createElement('label');label.id='joinBranchLabel';label.htmlFor='joinBranchSelect';label.textContent='Филиал';select=document.createElement('select');select.id='joinBranchSelect';
 for(const id of [1,2]){const option=document.createElement('option');option.value=String(id);option.textContent=branchLabel(id);select.append(option)}
 chooser.prepend(label,select);select.addEventListener('change',async()=>{try{await selectAppBranch(Number(select.value))}finally{select.value=String(queueBranch)}})}
 label.classList.toggle('hidden',p.role!=='master');select.classList.toggle('hidden',p.role!=='master');select.value=String(queueBranch);select.disabled=changingBranch;
}
function initializeLeaderStatsFilter(){
 let select=$('leaderStatsBranch');if(!select){
 const row=document.createElement('div');row.className='leader-stats-branch';const label=document.createElement('label');label.htmlFor='leaderStatsBranch';label.textContent='Филиал для статистики';select=document.createElement('select');select.id='leaderStatsBranch';
 for(const [value,name]of [['1','Металлургов'],['2','КШТ'],['all','Оба филиала']]){const option=document.createElement('option');option.value=value;option.textContent=name;select.append(option)}
 row.append(label,select);$('leaderControls').prepend(row);
 select.addEventListener('change',()=>{statsBranch=select.value;try{localStorage.setItem('bardahl-leader-stats-'+profile.user_id,statsBranch)}catch(e){}drawWorkReport();drawWorkOrders()});
 }select.value=statsBranch;
}
initializeMainHistory();

initWorkForm();$('orderDate').value=workToday();
restoreSession();
// Номер версии внизу страницы: по нему видно, какая версия сейчас загружена.
// Автообновление: пока приложение открыто, раз в минуту и при возврате в него проверяем новую версию.
// Если ничего не набирается и нет черновика заказа, страница перезагружается сама; иначе показываем кнопку «Обновить».
if('serviceWorker' in navigator){(function(){
 let had=!!navigator.serviceWorker.controller,reloading=false,banner=null;
 const busy=()=>{const a=document.activeElement;if(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)&&a.type!=='button'&&a.type!=='checkbox')return true;try{if(($('orderCar')&&$('orderCar').value.trim())||($('workComment')&&$('workComment').value.trim())||(typeof workCart!=='undefined'&&workCart.length))return true}catch(e){}return false};
 const showBanner=()=>{if(banner||reloading)return;banner=document.createElement('div');banner.setAttribute('role','status');banner.style.cssText='position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:3000;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;background:#1b1d1f;border:1px solid #ffd21a;border-radius:12px;color:#fff;font:600 14px/1.3 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5)';const t=document.createElement('span');t.textContent='Доступна новая версия';const b=document.createElement('button');b.type='button';b.textContent='Обновить';b.style.cssText='min-height:34px;padding:0 14px;border:0;border-radius:9px;background:#ffd21a;color:#111;font:800 14px system-ui,sans-serif;cursor:pointer';b.onclick=()=>{reloading=true;location.reload()};banner.append(t,b);document.body.appendChild(banner)};
 // Новая версия сайта: никаких перезагрузок и плашек, пока приложением пользуются.
 // Если приложение свернуто больше 5 минут — тихо подхватываем новую версию в фоне; иначе — при следующем запуске.
 let pending=false,hideTimer=null;
 const quiet=()=>{clearTimeout(hideTimer);if(pending&&!reloading&&document.visibilityState==='hidden')hideTimer=setTimeout(()=>{if(document.visibilityState==='hidden'&&!reloading){reloading=true;location.reload()}},300000)};
 const apply=()=>{pending=true;quiet()};
 document.addEventListener('visibilitychange',quiet);
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!had){had=true;return}apply()});
 window.addEventListener('load',()=>{navigator.serviceWorker.register('./sw.js').then(reg=>{const check=()=>{if(document.visibilityState==='visible')reg.update().catch(()=>{})};setInterval(check,60000);document.addEventListener('visibilitychange',check);window.addEventListener('focus',check);window.addEventListener('online',check)}).catch(()=>{})});
 // Новая версия ставится в фоне: страница обновится, когда приложение свернут, или по кнопке «Обновить».
})();}


/* ===== Администратор платформы: страница «Аккаунты» ===== */
let adminAccounts=[],adminRoleFilter='all',adminReset=null,adminBusy=false;
const ADMIN_ROLE_RU={leader:'Руководитель',manager:'Менеджер',master:'Мастер',accountant:'Бухгалтер'};
async function accountsRequest(action,payload={}){if(!isAdmin)throw new Error('Раздел доступен только администратору');const {data,error}=await db.functions.invoke('manage-accounts',{body:{action,...payload}});if(error){let m=error.message||'Ошибка запроса к серверу';try{const j=await error.context.json();if(j&&j.error)m=j.error}catch(e){}throw new Error(m)}if(data&&data.error)throw new Error(data.error);return data||{}}
async function loadAdminAccounts(){const root=$('adminList');if(!adminAccounts.length)root.innerHTML='<div class="small">Загружаем аккаунты…</div>';try{const d=await accountsRequest('list');adminAccounts=d.accounts||[];renderAdminAccounts()}catch(e){root.textContent='Не удалось загрузить список: '+(e.message||String(e))}}
function adminStatus(a){if(a.deleted_at)return['Архив','archived'];if(a.is_active===false)return['Заблокирован','blocked'];if(a.must_change_password)return['Временный пароль','temp'];return['Активен','ok']}
function renderAdminAccounts(){const q=($('adminSearch').value||'').trim().toLowerCase();const order={leader:0,manager:1,master:2,accountant:3};const list=adminAccounts.filter(a=>(adminRoleFilter==='all'||a.role===adminRoleFilter)&&(!q||String(a.display_name||'').toLowerCase().includes(q)||String(a.email||'').toLowerCase().includes(q))).sort((x,y)=>(Number(!!x.deleted_at)-Number(!!y.deleted_at))||(order[x.role]-order[y.role])||(x.branch_id-y.branch_id)||String(x.display_name).localeCompare(String(y.display_name),'ru'));$('adminCount').textContent=String(list.length);Array.prototype.forEach.call($('adminRoleButtons').querySelectorAll('button'),b=>b.classList.toggle('selected',b.dataset.role===adminRoleFilter));$('adminList').innerHTML=list.length?list.map(a=>{const [st,cls]=adminStatus(a);const arch=!!a.deleted_at;const rs=adminReset&&adminReset.id===a.user_id?'<div class="admin-reset"><span>Новый временный пароль. Передайте его владельцу аккаунта:</span><code>'+esc(adminReset.password)+'</code><button type="button" class="secondary" data-act="copy" data-id="'+esc(a.user_id)+'">Копировать</button></div>':'';return '<div class="admin-row'+(arch?' is-archived':'')+'"><div class="admin-main"><b>'+esc(a.display_name)+'</b><small>'+esc(a.email||'')+'</small><small class="admin-meta">'+esc(ADMIN_ROLE_RU[a.role]||a.role)+' · '+esc(branchLabel(a.branch_id))+'</small></div><span class="admin-status st-'+cls+'">'+st+'</span><div class="admin-actions">'+(arch?'<button type="button" class="secondary" data-act="restore" title="Восстановить из архива" data-id="'+esc(a.user_id)+'">Восстановить</button><button type="button" class="secondary danger-action" data-act="delete" data-id="'+esc(a.user_id)+'">Удалить</button>':'<button type="button" class="secondary" data-act="edit" title="Редактировать" data-id="'+esc(a.user_id)+'">Изменить</button><button type="button" class="secondary" data-act="reset" title="Сбросить пароль" data-id="'+esc(a.user_id)+'">Пароль</button><button type="button" class="secondary" data-act="'+(a.is_active===false?'unblock':'block')+'" title="'+(a.is_active===false?'Разблокировать':'Заблокировать')+'" data-id="'+esc(a.user_id)+'">'+(a.is_active===false?'Разблок.':'Блок.')+'</button><button type="button" class="secondary danger-action" data-act="delete" data-id="'+esc(a.user_id)+'">Удалить</button>')+'</div>'+rs+'</div>'}).join(''):'<div class="small">Ничего не найдено</div>'}
async function adminAct(act,id){if(adminBusy)return;const a=adminAccounts.find(x=>x.user_id===id);if(!a)return;if(act==='edit'){openAdminModal(a);return}if(act==='copy'){try{await navigator.clipboard.writeText(adminReset&&adminReset.password||'');toast('Пароль скопирован')}catch(e){toast('Не удалось скопировать')}return}const txt={reset:'Создать новый временный пароль для «'+a.display_name+'»?\nСтарый пароль перестанет работать.',block:'Заблокировать «'+a.display_name+'»?\nВход в приложение будет закрыт.',unblock:'Разблокировать «'+a.display_name+'»?',delete:'Удалить «'+a.display_name+'» навсегда?\nАккаунт и вход будут удалены без возможности восстановления. Заказы, услуги и вся история работ останутся.',restore:'Восстановить «'+a.display_name+'» из архива?'}[act];if(!txt||!confirm(txt))return;adminBusy=true;try{const d=await accountsRequest(act==='reset'?'reset_password':act,{user_id:id});if(act==='reset'){adminReset={id,password:d.password||''};toast('Новый пароль создан')}else{adminReset=null;toast(act==='delete'?'Аккаунт удалён, история сохранена':'Готово')}await loadAdminAccounts()}catch(e){toast('Не удалось выполнить: '+(e.message||String(e)))}finally{adminBusy=false}}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('#adminList [data-act]');if(b)adminAct(b.dataset.act,b.dataset.id);const r=e.target.closest&&e.target.closest('#adminRoleButtons [data-role]');if(r){adminRoleFilter=r.dataset.role;renderAdminAccounts()}});
document.addEventListener('DOMContentLoaded',()=>{const s=$('adminSearch');if(s)s.addEventListener('input',renderAdminAccounts);const r=$('adminRefresh');if(r)r.addEventListener('click',loadAdminAccounts)});

let adminEditing=null;
function openAdminModal(item){adminEditing=item||null;const edit=!!item;$('adminModalTitle').textContent=edit?'Редактировать аккаунт':'Добавить аккаунт';const parts=edit?String(item.display_name||'').trim().split(/\s+/).filter(Boolean):[];$('adminLast').value=parts[0]||'';$('adminFirst').value=parts.slice(1).join(' ');$('adminEmail').value=edit?(item.email||''):'';$('adminRole').value=edit?item.role:'master';$('adminBranch').value=String(edit?(Number(item.branch_id)===2?2:1):1);$('adminPassword').value='';$('adminPasswordLabel').textContent=edit?'Новый пароль (необязательно)':'Временный пароль';$('adminPassword').placeholder=edit?'Оставьте пустым, чтобы не менять':'Не менее 10 символов';$('adminMustChange').checked=true;[$('adminPasswordLabel'),$('adminPassword'),$('adminMustChange').closest('label')].forEach(e=>e&&e.classList.toggle('hidden',edit));$('adminSave').textContent=edit?'Сохранить':'Добавить';$('adminModal').classList.remove('hidden');document.body.style.overflow='hidden';setTimeout(()=>{try{$('adminLast').focus()}catch(e){}},30)}
function closeAdminModal(){$('adminModal').classList.add('hidden');document.body.style.overflow='';adminEditing=null;$('adminPassword').value=''}
async function saveAdminAccount(){if(adminBusy)return;const last=$('adminLast').value.trim(),first=$('adminFirst').value.trim(),email=$('adminEmail').value.trim().toLowerCase(),password=$('adminPassword').value,edit=!!adminEditing;if(last.length<2)return toast('Введите фамилию');if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return toast('Проверьте электронную почту');if((!edit||password)&&(password.length<10||password.length>128))return toast('Пароль: от 10 до 128 символов');const payload={display_name:(last+' '+first).trim(),email,role:$('adminRole').value,branch_id:Number($('adminBranch').value),password,must_change_password:$('adminMustChange').checked};if(edit)payload.user_id=adminEditing.user_id;const btn=$('adminSave'),label=btn.textContent;adminBusy=true;btn.disabled=true;btn.textContent='Сохраняем…';try{await accountsRequest(edit?'update':'create',payload);toast(edit?'Изменения сохранены':'Аккаунт создан. Передайте почту и временный пароль.');closeAdminModal();await loadAdminAccounts()}catch(e){toast('Не удалось сохранить: '+(e.message||String(e)))}finally{adminBusy=false;btn.disabled=false;btn.textContent=label}}
document.addEventListener('DOMContentLoaded',()=>{const on=(id,fn)=>{const e=$(id);if(e)e.addEventListener('click',fn)};on('adminAddBtn',()=>openAdminModal(null));on('adminModalClose',closeAdminModal);on('adminCancel',closeAdminModal);on('adminSave',saveAdminAccount);document.addEventListener('keydown',e=>{const m=$('adminModal');if(e.key==='Escape'&&m&&!m.classList.contains('hidden'))closeAdminModal()})});
