const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const sandbox={window:{}};vm.createContext(sandbox);
for(const path of ['assets/nap-local-routing.js','assets/nap-coordinate-planner.js'])vm.runInContext(fs.readFileSync(path,'utf8'),sandbox);
const f=sandbox.window.TechGeekNapLocalRouting,p=sandbox.window.TechGeekNapPlanner;
const g=f.graph({version:1,nodes:[[14.54,121.11],[14.541,121.11],[14.541,121.111],[14.54,121.111],[14.55,121.12],[14.551,121.12]],edges:[[0,1],[1,2],[2,3],[4,5]]});
const rows=f.plan(g,[14.54,121.11],[[14.54,121.111],[14.5405,121.11],[14.55,121.12],[14.6,121.2]]);
assert.ok(rows[0].meters>300&&rows[0].path.length>=4,'detour follows connected street graph');
assert.ok(rows[1].meters>50&&rows[1].meters<60,'same-edge partial length');
assert.equal(rows[2],null,'disconnected road');
assert.equal(rows[3],null,'outside coverage');
assert.equal(f.plan(g,[14.6,121.2],[[14.54,121.11]])[0],null);
assert.ok(f.plan(g,[14.5406,121.11],[[14.5405,121.11]])[0].meters>10);
assert.throws(()=>f.graph({version:1,nodes:[[14.54,121.11]],edges:[[0,1]]}));
assert.ok(p.parse('14.54,121.11'));assert.equal(p.parse('91,121'),null);
const boxes=[{id:'a',status:'ACTIVE',latitude:14.54,longitude:121.11,total_ports:16},{id:'b',status:'MAINTENANCE',latitude:14.54,longitude:121.11,total_ports:16},{id:'c',status:'ACTIVE',latitude:null,longitude:121.11,total_ports:16},{id:'d',status:'ACTIVE',latitude:14.55,longitude:121.11,total_ports:16}];
assert.equal(p.shortlist(boxes,[14.54,121.11],n=>({free:n.id==='d'?0:1,total:16})).map(x=>x.n.id).join(),'a');
assert.ok(p.choose([{direct:5,capacity:{free:1}},{direct:20,route:{meters:30},capacity:{free:1}}])[0].route);
console.log('NAP planner logic checks passed');
if(process.argv[2]){
 const data=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),actual=f.graph(data);
 assert.ok(actual.nodes.length>100&&actual.edges.length>100);
 // Check a connected edge of real map data, not an actual subscriber or NAP coordinate.
 const e=actual.edges.find(x=>x.w>5&&x.w<100);
 assert.ok(e);const pair=f.plan(actual,actual.nodes[e.a],[actual.nodes[e.b]])[0];
 assert.ok(pair&&pair.meters>0&&pair.meters<=e.w+2);
 console.log('Real OSM graph format and connected-edge smoke test passed:',actual.nodes.length,actual.edges.length);
}
