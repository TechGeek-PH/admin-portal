/* Local pedestrian route estimates, with no client-coordinate network requests. */
(function(root){
'use strict';
const gapLimit=30, earth=6371008.8, rad=Math.PI/180;
function dist(a,b){const x=(b[1]-a[1])*rad*Math.cos((a[0]+b[0])*rad/2),y=(b[0]-a[0])*rad;return earth*Math.hypot(x,y)}
const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
function graph(data){
 if(data?.version!==1||!Array.isArray(data.nodes)||!Array.isArray(data.edges)||data.nodes.length>300000||data.edges.length>600000||!data.nodes.length||!data.edges.length||!data.nodes.every(point))throw Error('Invalid local road graph');
 const nodes=data.nodes,adj=nodes.map(()=>[]),edges=[];
 for(const e of data.edges){if(!Array.isArray(e)||e.length!==2||!e.every(i=>Number.isInteger(i)&&i>=0&&i<nodes.length)||e[0]===e[1])throw Error('Invalid road edge');const [a,b]=e,w=dist(nodes[a],nodes[b]);if(w<=0)continue;const idx=edges.length;edges.push({a,b,w,idx});adj[a].push([b,w]);adj[b].push([a,w])}
 return {nodes,adj,edges,sourceDate:data.sourceDate||'unknown'};
}
function snap(g,p){
 if(!point(p))return null;
 let best=null;const k=Math.cos(p[0]*rad);
 for(const e of g.edges){const a=g.nodes[e.a],b=g.nodes[e.b];const ax=(a[1]-p[1])*k,ay=a[0]-p[0],dx=(b[1]-a[1])*k,dy=b[0]-a[0],den=dx*dx+dy*dy;if(!den)continue;const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/den)),q=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])],gap=dist(p,q);if(gap<=gapLimit&&(!best||gap<best.gap))best={e,t,q,gap}}
 return best
}
class Heap{
 constructor(){this.a=[]}
 push(x){let i=this.a.length;this.a.push(x);while(i){let p=(i-1)>>1;if(this.a[p][0]<=x[0])break;this.a[i]=this.a[p];i=p}this.a[i]=x}
 pop(){if(!this.a.length)return null;const out=this.a[0],last=this.a.pop();if(this.a.length){let i=0;while(i*2+1<this.a.length){let j=i*2+1;if(j+1<this.a.length&&this.a[j+1][0]<this.a[j][0])j++;if(this.a[j][0]>=last[0])break;this.a[i]=this.a[j];i=j}this.a[i]=last}return out}
}
function plan(g,origin,targets){
 const start=snap(g,origin);if(!start)return targets.map(()=>null);
 const end=targets.map(p=>snap(g,p)),d=new Float64Array(g.nodes.length).fill(Infinity),prev=new Int32Array(g.nodes.length).fill(-1),heap=new Heap();
 function relax(i,v,from){if(v<d[i]){d[i]=v;prev[i]=from;heap.push([v,i])}}
 relax(start.e.a,start.t*start.e.w,-1);relax(start.e.b,(1-start.t)*start.e.w,-1);
 let item;while((item=heap.pop())){const [v,i]=item;if(v!==d[i])continue;for(const [j,w] of g.adj[i])relax(j,v+w,i)}
 return end.map((s,index)=>{if(!s)return null;
  let last=s.e.a,cost=d[last]+s.t*s.e.w;const b=d[s.e.b]+(1-s.t)*s.e.w;if(b<cost){last=s.e.b;cost=b}
  const same=start.e.idx===s.e.idx?Math.abs(start.t-s.t)*s.e.w:Infinity;let path;
  if(Number.isFinite(same)&&same<=cost){cost=same;path=[start.q,s.q]}else if(Number.isFinite(cost)){const rev=[];for(let i=last;i!==-1;i=prev[i])rev.push(g.nodes[i]);path=[start.q,...rev.reverse(),s.q]}else return null;
  const meters=cost+start.gap+s.gap;if(!Number.isFinite(meters)||meters+2<dist(origin,targets[index]))return null;
  return {meters,seconds:meters/1.25,path,firstGap:start.gap,lastGap:s.gap,source:'Local OSM graph',sourceDate:g.sourceDate}
 })
}
let cached=null;
async function load(signal){
 if(cached)return cached;
 const url=new URL('assets/nap-road-graph.json',root.location.href);
 if(url.origin!==root.location.origin)throw Error('Road graph must be same origin');
 const r=await fetch(url,{signal,credentials:'same-origin',cache:'default',headers:{Accept:'application/json'}});
 if(!r.ok)throw Error('Local road graph unavailable');const size=Number(r.headers.get('content-length'));if(size>30000000)throw Error('Road graph too large');
 const data=await r.json();cached=graph(data);return cached
}
root.TechGeekNapLocalRouting={graph,plan,load,dist};
})(window);
