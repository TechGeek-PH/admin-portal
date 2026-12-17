/* Read-only NAP coordinate planner. Optional private Valhalla route endpoint. */
(function(root){
'use strict';
const limit=250, maxCandidates=12, colors=['#1556cf','#7d32c5','#d97706'];
const valid=(lat,lng)=>Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180&&!(lat===0&&lng===0);
function parse(text){const m=String(text).trim().match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*,\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))$/);if(!m||!valid(Number(m[1]),Number(m[2])))return null;return [Number(m[1]),Number(m[2])]}
function distance(a,b){const r=Math.PI/180,dlat=(b[0]-a[0])*r,dlng=(b[1]-a[1])*r;const h=Math.sin(dlat/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dlng/2)**2;return 6371008.8*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))))}
function shortlist(naps,point,cap){return naps.filter(n=>String(n.status||'').trim().toUpperCase()==='ACTIVE'&&String(n.latitude??'').trim()!==''&&String(n.longitude??'').trim()!==''&&valid(+n.latitude,+n.longitude)&&Number.isInteger(+n.total_ports)&&+n.total_ports>0&&+n.total_ports<=64).map(n=>({n,at:[+n.latitude,+n.longitude],capacity:cap(n),direct:distance(point,[+n.latitude,+n.longitude])})).filter(x=>x.capacity.free>0).sort((a,b)=>a.direct-b.direct||b.capacity.free-a.capacity.free||String(a.n.id).localeCompare(String(b.n.id)))}
function decode(shape){if(typeof shape!=='string'||shape.length>1000000)throw Error('Invalid route shape');let i=0,lat=0,lng=0,out=[];function next(){let v=0,shift=0,b;do{if(i>=shape.length||shift>30)throw Error('Invalid route shape');b=shape.charCodeAt(i++)-63;if(b<0||b>63)throw Error('Invalid route shape');v|=(b&31)<<shift;shift+=5}while(b>=32);return v&1?~(v>>1):v>>1}while(i<shape.length){lat+=next();lng+=next();const p=[lat/1e6,lng/1e6];if(!valid(...p))throw Error('Invalid route coordinate');out.push(p)}if(out.length<2)throw Error('Empty route');return out}
function choose(rows){return rows.slice().sort((a,b)=>{if(!!a.route!==!!b.route)return a.route?-1:1;return (a.route?.meters??a.direct)-(b.route?.meters??b.direct)||b.capacity.free-a.capacity.free}).slice(0,3)}
function mount(opts){
 const {map,getState,cap,selectNap,isEditing}=opts, $=id=>document.getElementById(id), field=$('napPlanCoordinates'), result=$('napPlanResults'), status=$('napPlanStatus'), run=$('napPlanRun'), pick=$('napPlanPick'), clear=$('napPlanClear'), gps=$('napPlanGps');
 const overlays=L.layerGroup().addTo(map);let picking=false,generation=0,controller=null;
 function reset(message){generation++;controller?.abort();controller=null;overlays.clearLayers();result.replaceChildren();status.textContent=message||'Enter coordinates or choose a point on the map.';run.disabled=false}
 function stopPick(){picking=false;pick.textContent='Pick client location on map';pick.setAttribute('aria-pressed','false')}
 function setPoint(point){field.value=point.map(v=>v.toFixed(7)).join(', ');reset('Location selected. Click Find NAP Options.');L.circleMarker(point,{radius:8,color:'#fff',weight:3,fillColor:'#dc2626',fillOpacity:1}).addTo(overlays).bindTooltip('Client location')}
 function node(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e}
 field.addEventListener('input',()=>{stopPick();reset()});
 pick.addEventListener('click',()=>{if(picking){stopPick();status.textContent='Map selection cancelled.';return}if(isEditing()){status.textContent='Cancel NAP pin editing first.';return}picking=true;pick.textContent='Cancel client location pick';pick.setAttribute('aria-pressed','true');status.textContent='Click the proposed client location on the map.'});
 map.on('click',e=>{if(!picking||isEditing())return;stopPick();setPoint([e.latlng.lat,e.latlng.lng])});
 clear.addEventListener('click',()=>{stopPick();field.value='';reset()});
 if(gps)gps.addEventListener('click',()=>{
  if(!navigator.geolocation){status.textContent='GPS not available in this app.';return}
  stopPick();reset('Getting current location…');const current=generation;
  navigator.geolocation.getCurrentPosition(p=>{if(current!==generation)return;setPoint([p.coords.latitude,p.coords.longitude]);status.textContent='GPS captured (estimated accuracy '+Math.round(p.coords.accuracy)+' m). Check the pin then Find NAP Options.'},()=>{if(current===generation)status.textContent='GPS unavailable or permission denied. Enter coordinates manually or pick on map.'},{enableHighAccuracy:true,timeout:12000,maximumAge:0});
 });
 function endpoint(){const raw=root.TechGeekNapRouteEndpoint;if(!raw)return null;try{const url=new URL(raw,location.origin);if(url.origin!==location.origin||url.username||url.password||url.search||url.hash)return null;return url}catch{return null}}
 async function getRoute(base,point,row,signal){
  const url=new URL(base.href);url.searchParams.set('json',JSON.stringify({locations:[{lat:point[0],lon:point[1]},{lat:row.at[0],lon:row.at[1]}],costing:'pedestrian',units:'kilometers'}));
  const res=await fetch(url,{signal,credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(!res.ok)throw Error('Routing unavailable');const data=await res.json(),trip=data.trip,meters=Number(trip?.summary?.length)*1000,seconds=Number(trip?.summary?.time);
  if(!Number.isFinite(meters)||meters<0||!Number.isFinite(seconds)||seconds<0||!Array.isArray(trip?.legs)||!trip.legs.length)throw Error('Invalid route response');
  const path=trip.legs.flatMap(leg=>decode(leg.shape));const firstGap=distance(point,path[0]),lastGap=distance(row.at,path[path.length-1]);if(firstGap>50||lastGap>50||meters+firstGap+lastGap+2<row.direct)throw Error('Route endpoints too far from pins');
  return {meters:meters+firstGap+lastGap,seconds:seconds+(firstGap+lastGap)/1.25,path,firstGap,lastGap,source:'Private routing service'}
 }
 function render(point,rows,summary){
  overlays.clearLayers();result.replaceChildren();const bounds=[point];
  L.circleMarker(point,{radius:9,color:'#fff',weight:3,fillColor:'#dc2626',fillOpacity:1}).addTo(overlays).bindTooltip('Client location');
  rows.forEach((row,i)=>{
   const color=colors[i],card=node('article');card.className='nap-plan-card';card.style.borderLeftColor=color;
   const title=node('strong',(i+1)+'. '+(row.n.display_name||row.n.nap_id||'NAP'));card.append(title);
   const km=row.route?Math.ceil(row.route.meters):null;
   const details=node('p',row.capacity.free+' / '+row.capacity.total+' estimated free ports · '+Math.round(row.direct)+' m straight-line');card.append(details);
   card.append(node('p',row.route?km+' m estimated mapped route incl. endpoint gaps · '+Math.ceil(row.route.seconds/60)+' min walking · '+(row.route.source||'Mapped route')+(row.route.sourceDate?' ('+row.route.sourceDate+')':''):'Walking route not verified — straight-line estimate only'));
   card.append(node('p',row.route?(km<=limit?'Within 250 m on map; verify actual cable run':'Above 250 m on map; survey required'):(row.direct>limit?'Straight-line already above 250 m':'Cable distance unknown; field survey required')));
   const buttons=node('div');buttons.className='nap-plan-actions';
   const view=node('button','View ports');view.type='button';view.addEventListener('click',()=>{const current=getState();if(!current.reliable||!current.naps.some(n=>String(n.id)===String(row.n.id))){status.textContent='NAP data changed; run the check again.';return}selectNap(row.n.id,true)});buttons.append(view);
   const directions=node('a','Open walking directions');const u=new URL('https://www.google.com/maps/dir/');u.search=new URLSearchParams({api:'1',origin:point.join(','),destination:row.at.join(','),travelmode:'walking'}).toString();directions.href=u.href;directions.target='_blank';directions.rel='noopener noreferrer';directions.title='Opens Google Maps and shares these coordinates with Google';buttons.append(directions);card.append(buttons);result.append(card);
   const path=row.route?row.route.path:[point,row.at];L.polyline(path,{color,weight:4,opacity:.85,dashArray:row.route?'8 7':'2 9'}).addTo(overlays).bindTooltip('Option '+(i+1)+(row.route?' · mapped route':' · straight line only'));
   if(row.route){L.polyline([point,path[0]],{color,weight:2,dashArray:'2 8'}).addTo(overlays);L.polyline([path[path.length-1],row.at],{color,weight:2,dashArray:'2 8'}).addTo(overlays)}
   L.circleMarker(row.at,{radius:10,color,fillColor:'#fff',fillOpacity:.9,weight:3}).addTo(overlays).bindTooltip('Option '+(i+1),{permanent:true,direction:'right'});path.forEach(p=>bounds.push(p));bounds.push(row.at);
  });
  status.textContent=summary;if(rows.length)map.fitBounds(L.latLngBounds(bounds).pad(.15),{maxZoom:19});
 }
 run.addEventListener('click',async()=>{
  stopPick();reset();const point=parse(field.value);if(!point){status.textContent='Invalid coordinates. Use latitude, longitude (decimal degrees).';return}
  const state=getState();if(!state.reliable){status.textContent='Live NAP data unavailable or refreshing. Try again after refresh.';return}
  const ranked=shortlist(state.naps,point,cap);if(!ranked.length){render(point,[],'No mapped ACTIVE NAP with estimated free ports found. Check missing coordinates or capacity.');return}
  const current=generation,base=endpoint(),candidates=ranked.slice(0,maxCandidates);controller=new AbortController();const requestController=controller,signal=requestController.signal;run.disabled=true;
  try{
   status.textContent='Checking up to '+candidates.length+' nearby eligible NAPs via mapped walking routes…';
   const timer=setTimeout(()=>requestController.abort(),18000);
   try{
    if(base){for(let i=0;i<candidates.length&&!signal.aborted;i+=3){await Promise.all(candidates.slice(i,i+3).map(async row=>{try{row.route=await getRoute(base,point,row,signal)}catch{row.route=null}}))}}
    else if(root.TechGeekNapLocalRouting){try{const graph=await root.TechGeekNapLocalRouting.load(signal);if(!signal.aborted){const routes=root.TechGeekNapLocalRouting.plan(graph,point,candidates.map(row=>row.at));candidates.forEach((row,i)=>row.route=routes[i])}}catch{/* Explicit fallback below */}}
   }finally{clearTimeout(timer)}
   if(current!==generation)return;
   const latest=getState();if(!latest.reliable){status.textContent='NAP data refreshing; run the check again.';return}
   const live=new Map(shortlist(latest.naps,point,cap).map(row=>[String(row.n.id),row]));
   const usable=candidates.flatMap(row=>{const now=live.get(String(row.n.id));return now&&distance(row.at,now.at)<1?[{...now,route:row.route}]:[]});
   const verified=usable.filter(row=>row.route).length;
   render(point,choose(usable),'Compared '+usable.length+' of '+ranked.length+' eligible NAPs (up to '+maxCandidates+' nearest by straight line); '+verified+' mapped routes. '+(verified===0?'No usable road graph or route found; dotted lines show straight-line estimates only. ':verified<usable.length?'Unverified options are fallback estimates. ':'')+'Port counts are from loaded assignments, not reservations. Confirm poles, access, optical budget and actual cable length on site.');
  }finally{if(current===generation){run.disabled=false;controller=null}}
 });
}
root.TechGeekNapPlanner={mount,parse,distance,shortlist,choose,decode};
})(window);
