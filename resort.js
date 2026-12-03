
'use strict';
// 代表地点の概算座標。正式な施設座標ではありません。
const resorts=[config.weather];
const state={region:'central',day:0,level:'base'};
const cache=new Map();let fetching=false,requestedAt=null;
const $=s=>document.querySelector(s);
const jstDate=(d=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
const plusDays=(s,n)=>{const d=new Date(s+'T12:00:00+09:00');d.setUTCDate(d.getUTCDate()+n);return jstDate(d)};
const fmt=v=>Number.isFinite(v)?Math.round(v).toString():'—';
const fmtSnow=v=>Number.isFinite(v)?(Math.round(v*10)/10).toFixed(1):'—';
function codeWeather(code){if(code==null)return ['—','予報なし'];if(code===0)return ['☀️','晴れ'];if(code<=3)return ['⛅','晴れ・曇り'];if(code<=48)return ['🌫️','霧'];if((code>=71&&code<=77)||(code>=85&&code<=86))return ['🌨️','雪'];if(code>=95)return ['⛈️','雷雨'];if(code>=51)return ['🌧️','雨・みぞれ'];return ['☁️','曇り']}
function getDaily(json,day){const h=json.hourly;if(!h||!h.time)return null;const date=plusDays(jstDate(),day);const ix=h.time.map((t,i)=>t.slice(0,10)===date?i:-1).filter(i=>i>=0);if(!ix.length)return null;const nums=k=>ix.map(i=>h[k]?.[i]).filter(Number.isFinite);const temps=nums('temperature_2m'),snows=nums('snowfall'),winds=nums('wind_speed_10m'),gusts=nums('wind_gusts_10m');const midday=ix.find(i=>h.time[i].slice(11,13)==='12')??ix[Math.floor(ix.length/2)];return {date,snow:snows.length?snows.reduce((a,b)=>a+b,0):null,tmin:temps.length?Math.min(...temps):null,tmax:temps.length?Math.max(...temps):null,wind:winds.length?Math.max(...winds)/3.6:null,gust:gusts.length?Math.max(...gusts)/3.6:null,code:h.weather_code?.[midday],elevation:json.elevation};}
const targets=resorts.flatMap(r=>['base','top'].map(level=>({r,level,key:r.name+'|'+level,lat:r[level][0],lon:r[level][1]})));
const REQUEST_TIMEOUT_MS=15000;
async function fetchBatch(batch){
 const params=new URLSearchParams({latitude:batch.map(t=>t.lat).join(','),longitude:batch.map(t=>t.lon).join(','),hourly:'temperature_2m,snowfall,wind_speed_10m,wind_gusts_10m,weather_code',wind_speed_unit:'kmh',timezone:'Asia/Tokyo',forecast_days:'4'});
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),REQUEST_TIMEOUT_MS);
 try{
  const response=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{cache:'no-store',signal:controller.signal});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const result=await response.json();
  if(result.error)throw new Error(result.reason||'APIエラー');
  const data=Array.isArray(result)?result:[result];
  if(data.length!==batch.length)throw new Error('地点数が一致しません（'+data.length+'/'+batch.length+'）');
  for(let i=0;i<batch.length;i++){
   if(!data[i]?.hourly?.time)throw new Error('予報データがありません: '+batch[i].r.name);
  }
  data.forEach((json,i)=>cache.set(batch[i].key,{data:json,at:new Date()}));
  return batch.length;
 }finally{clearTimeout(timer)}
}
function explainError(e){if(e?.name==='AbortError')return '通信タイムアウト（15秒）';if(e instanceof TypeError)return 'ネットワーク通信エラー（接続・CORS等）';return e?.message||String(e)}
async function fetchAll(){
 if(fetching)return;fetching=true;$('#refresh').disabled=true;$('#status').className='status';$('#status').textContent='予報を取得しています…';render();
 let success=0;const errors=[];
 try{
  // まず16地点を1回で取得。失敗時は8地点ずつに分割して再試行する。
  try{success=await fetchBatch(targets)}
  catch(e){
   errors.push('一括取得: '+explainError(e));
   const halves=[targets.slice(0,1),targets.slice(1)];
   const results=await Promise.allSettled(halves.map(batch=>fetchBatch(batch)));
   results.forEach((result,i)=>{if(result.status==='fulfilled')success+=result.value;else errors.push((i===0?'前半':'後半')+'1地点: '+explainError(result.reason))});
  }
  requestedAt=new Date();
  const time=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit'}).format(requestedAt);
  $('#status').className='status'+(success<targets.length?' error':'');
  $('#status').textContent=success===targets.length?`取得完了：${success}/${targets.length}地点（${time} JST）`:success?`一部取得成功：${success}/${targets.length}地点（${time} JST）。${errors.join(' ／ ')}`:`取得に失敗しました。${errors.join(' ／ ')}。しばらくしてから更新してください。`;
 }catch(e){$('#status').className='status error';$('#status').textContent='予報取得エラー：'+explainError(e)}
 finally{fetching=false;$('#refresh').disabled=false;render()}
}
function render(){const region=state.region,day=state.day;const date=plusDays(jstDate(),day);$('#period').textContent=`${date.replaceAll('-','/')} の予報 ｜ 麓・山頂付近の代表地点 ｜ 気温：最低〜最高 ／ 降雪：1日合計 ／ 風速：最大`;const grid=$('#grid');grid.replaceChildren();for(const r of resorts){for(const level of ['base','top']){const item=cache.get(r.name+'|'+level);const d=item?getDaily(item.data,day):null;const card=document.createElement('article');card.className='card';const head=document.createElement('div');head.className='card-head';const h=document.createElement('h2');h.textContent=r.name;const sub=document.createElement('span');sub.className='sub';sub.textContent=level==='base'?'麓の代表地点':'山頂付近の代表地点';head.append(h,sub);card.append(head);if(!d){const msg=document.createElement('div');msg.className='empty';msg.textContent=item?'この日の予報データはありません':fetching?'読み込み中…':'データ未取得（更新してください）';card.append(msg);grid.append(card);continue;}const [ico,desc]=codeWeather(d.code);const summary=document.createElement('div');summary.className='summary';const icon=document.createElement('span');icon.className='weather-icon';icon.textContent=ico;const info=document.createElement('div');const temp=document.createElement('div');temp.className='temp';temp.textContent=`${fmt(d.tmin)}〜${fmt(d.tmax)}℃`;const description=document.createElement('div');description.className='desc';description.textContent=desc+'（12時頃の予報）';info.append(temp,description);summary.append(icon,info);card.append(summary);const metrics=document.createElement('div');metrics.className='metrics';const entries=[['降雪予測',fmtSnow(d.snow),'cm','snow'],['最大風速',fmt(d.wind),'m/s',''],['最大瞬間風速',fmt(d.gust),'m/s','']];for(const [k,v,u,cls] of entries){const el=document.createElement('div');el.className='metric';const key=document.createElement('div');key.className='k';key.textContent=k;const val=document.createElement('div');val.className='v '+cls;val.textContent=v;const unit=document.createElement('div');unit.className='u';unit.textContent=u;el.append(key,val,unit);metrics.append(el)}card.append(metrics);const foot=document.createElement('div');foot.className='card-foot';const elevation=document.createElement('span');elevation.textContent=`推定標高：約${fmt(d.elevation)}m`;const source=document.createElement('span');source.textContent='Open-Meteo 予報';foot.append(elevation,source);card.append(foot);grid.append(card)}}}
document.querySelectorAll('[data-region],[data-day],[data-level]').forEach(b=>b.addEventListener('click',()=>{for(const key of ['region','day','level']){if(b.dataset[key]!==undefined){state[key]=key==='day'?Number(b.dataset[key]):b.dataset[key];document.querySelectorAll('[data-'+key+']').forEach(x=>x.classList.toggle('active',x===b));}}render()}));$('#refresh').addEventListener('click',fetchAll);render();fetchAll();

// Sapporo Kokusai: read the latest IDs directly from GitHub.
const sapporoLiveFallback = {summit:'XubwukNz4c0',base:'CwctgpN64hc',snow:'4SIMlMa3Cvo'};
async function loadSapporoLiveIds(){
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),5000);
  try {
    const response = await fetch('https://raw.githubusercontent.com/snow-monitor-2026/hokkaido-ski/main/livecams.json',{cache:'no-store',signal:controller.signal});
    if(!response.ok) throw new Error('HTTP '+response.status);
    const ids = (await response.json()).sapporo;
    const keys = Object.keys(sapporoLiveFallback);
    if(!ids || !keys.every(k=>typeof ids[k]==='string' && /^[A-Za-z0-9_-]{11}$/.test(ids[k])) || new Set(keys.map(k=>ids[k])).size!==3) throw new Error('Invalid camera IDs');
    return ids;
  } catch(e) { console.warn('Live camera IDs: using fallback',e); return sapporoLiveFallback; }
  finally { clearTimeout(timer); }
}

const sapporoLiveIds=config.id==='sapporo'?loadSapporoLiveIds():null;
const cams=config.cams;for(const [name,id,type] of cams){const card=document.createElement('article');card.className='card';card.innerHTML=`<div class="card-head"><h2>${name}</h2></div><div class="media"><button>▶ 再生</button></div><div class="links"><a class="link" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/live/${id}">YouTubeで開く ↗</a></div>`;if(type==='image'||type==='embed'){const media=card.querySelector('.media');const el=document.createElement(type==='image'?'img':'iframe');el.title=name;el.alt=name;const refresh=()=>{el.src=id+(id.includes('?')?'&':'?')+'_refresh='+Date.now()};media.replaceChildren(el);card.querySelector('.links').innerHTML='<button>↻ 更新</button>';card.querySelector('.links button').onclick=refresh;refresh();if(type==='image')setInterval(refresh,300000);document.getElementById('camsgrid').append(card);continue;}const liveKey=config.id==='sapporo'?({'山頂':'summit','山麓':'base','降雪':'snow'}[name]):null;if(liveKey){sapporoLiveIds.then(ids=>{card.querySelector('.links a').href='https://www.youtube.com/live/'+ids[liveKey]})}card.querySelector('button').onclick=async()=>{const videoId=liveKey?(await sapporoLiveIds)[liveKey]:id;const f=document.createElement('iframe');f.src=`https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&playsinline=1`;f.title=name;f.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';f.allowFullscreen=true;card.querySelector('.media').replaceChildren(f)};document.getElementById('camsgrid').append(card)};const ROAD_BASE='https://www.road-info-prvs.mlit.go.jp/roadinfo/img/doro_gazo/pc/';function roadStamp(ms){const d=new Date(ms+9*3600000);return String(d.getUTCFullYear())+String(d.getUTCMonth()+1).padStart(2,'0')+String(d.getUTCDate()).padStart(2,'0')+String(d.getUTCHours()).padStart(2,'0')+String(d.getUTCMinutes()).padStart(2,'0')+'00'}
function roadLabel(stamp){return stamp.slice(0,4)+'/'+stamp.slice(4,6)+'/'+stamp.slice(6,8)+' '+stamp.slice(8,10)+':'+stamp.slice(10,12)}
function roadImage(c,media,status){
  const img=document.createElement('img');img.alt=c.name+' 道路カメラ';img.referrerPolicy='strict-origin-when-cross-origin';
  media.replaceChildren(img);
  const slot=5*60000, start=Math.floor(Date.now()/slot)*slot;
  let back=0;
  const attempt=()=>{
    if(!img.isConnected)return;
    if(back>6){status.textContent='画像を取得できません。公式サイトでご確認ください。';status.classList.add('error');media.replaceChildren();const p=document.createElement('div');p.className='placeholder';p.textContent='画像を取得できません';media.append(p);return;}
    const stamp=roadStamp(start-back*slot);
    img.onload=()=>{if(!img.isConnected)return;status.classList.remove('error');status.textContent='画像URLの時刻：'+roadLabel(stamp)+'（JST）｜約5分ごとに再確認';};
    img.onerror=()=>{back++;attempt();};
    img.src=ROAD_BASE+stamp+'/'+c.id+'.jpeg';
  };
  status.textContent='画像を確認中…';status.classList.remove('error');attempt();
}
if(config.road){const refreshRoad=()=>roadImage(config.road,document.getElementById('roadmedia'),document.getElementById('roadstatus'));document.getElementById('roadrefresh').onclick=refreshRoad;refreshRoad();setInterval(refreshRoad,300000);}const memo=document.getElementById('memo');try{memo.value=localStorage.getItem(config.id+'-memo')||'';memo.addEventListener('input',()=>{try{localStorage.setItem(config.id+'-memo',memo.value)}catch{}})}catch{}