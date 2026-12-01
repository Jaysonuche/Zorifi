const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const G=require('../zorifi-motion-graph.js'),Tools=require('../zorifi-vanessa-professional-tools.js');
const action=(command,parameters={},target='stroke')=>({command,target,parameters});
function fixture(extra={}){const p={clips:[],mediaAssets:[],trackStates:{},frameWidth:320,frameHeight:180,duration:4,creatorSettings:{}};G.apply(p,action('layer.create',{id:'stroke',kind:'shape',duration:4,geometry:{type:'path',width:200,height:100,roundness:0,closed:false,points:[{x:-100,y:0},{x:100,y:0}],fillEnabled:false,strokeEnabled:true,strokeWidth:6,strokeDash:[20,20],strokeDashOffset:7,...extra}}));return p;}
const geom=(p,t=1)=>G.evaluate(p,t).layers.find(n=>n.id==='stroke').geometry;
function atomic(p,a,pattern){const before=structuredClone(p);assert.throws(()=>G.apply(p,a),pattern);assert.deepEqual(p,before);}
const point=(c,t)=>{const u=1-t;return {x:u*u*u*c[0].x+3*u*u*t*c[1].x+3*u*t*t*c[2].x+t*t*t*c[3].x,y:u*u*u*c[0].y+3*u*u*t*c[1].y+3*u*t*t*c[2].y+t*t*t*c[3].y};};
// Independent composite Simpson integration of the analytic derivative. No
// production chord/polygon subdivision or endpoint search is reused here.
function arc(c,to=1){const n=16384,h=to/n,speed=t=>{const u=1-t;return Math.hypot(3*(u*u*(c[1].x-c[0].x)+2*u*t*(c[2].x-c[1].x)+t*t*(c[3].x-c[2].x)),3*(u*u*(c[1].y-c[0].y)+2*u*t*(c[2].y-c[1].y)+t*t*(c[3].y-c[2].y)));};let sum=speed(0)+speed(to);for(let i=1;i<n;i++)sum+=(i%2?4:2)*speed(i*h);return sum*h/3;}
function exactEndpoint(c,fraction){const total=arc(c);let lo=0,hi=1;for(let i=0;i<35;i++){const mid=(lo+hi)/2;if(arc(c,mid)<total*fraction)lo=mid;else hi=mid;}return point(c,(lo+hi)/2);}

test('combined straight cubic trim inverts source distance rather than assuming linear parameter time',()=>{
 const p=fixture({trimStart:25,trimEnd:75}),g=geom(p),before=structuredClone(g),t=G.trimmedDashedStroke(g);assert.equal(t.total,200);assert.equal(t.gap,0);assert.equal(t.parts.length,1);assert(Math.abs(t.parts[0][0][0].x+50)<.005);assert(Math.abs(t.parts[0].at(-1)[3].x-50)<.005);assert.equal(t.starts[0],50);assert.deepEqual(g,before);assert(t.visits<200);
});

test('curved dash trim retains original cubics and brackets independent Simpson arc length globally',()=>{
 for(const c of [[{x:0,y:0},{x:0,y:100},{x:100,y:100},{x:100,y:0}],[{x:-40,y:0},{x:220,y:200},{x:-160,y:240},{x:80,y:-20}],[{x:0,y:0},{x:200,y:0},{x:-100,y:0},{x:80,y:0}]]){
  const p=fixture({points:[{...c[0],out:[c[1].x-c[0].x,c[1].y-c[0].y]},{...c[3],in:[c[2].x-c[3].x,c[2].y-c[3].y]}],trimStart:20,trimEnd:80}),trim=G.trimmedDashedStroke(geom(p)),actual=arc(c);assert(trim.gap<=G.DASH_TRIM_LIMITS.gap+1e-8);assert(Math.abs(trim.total-actual)<=trim.gap/2+1e-5);for(const [value,fraction]of [[trim.parts[0][0][0],.2],[trim.parts[0].at(-1)[3],.8]]){const expected=exactEndpoint(c,fraction);assert(Math.hypot(value.x-expected.x,value.y-expected.y)<=G.DASH_TRIM_LIMITS.phaseError,JSON.stringify({c,value,expected}));}assert(Math.abs(trim.starts[0]-.2*actual)<.02);
 }
});

test('non-wrapped rectangle offsets retain the original seam and exact full/empty branch',()=>{
 const p=fixture({type:'rectangle',closed:true,width:200,height:100,trimStart:10,trimEnd:70});let trim=G.trimmedDashedStroke(geom(p));assert.equal(trim.total,600);assert(Math.abs(trim.starts[0]-60)<1e-8);assert(Math.abs(trim.parts[0][0][0].x+40)<.005);assert.equal(trim.parts[0].length,3);
 for(const offset of [-90,270]){const shifted=fixture({type:'rectangle',closed:true,width:200,height:100,trimStart:0,trimEnd:25,trimOffset:offset});trim=G.trimmedDashedStroke(geom(shifted));assert.equal(trim.parts.length,1);assert.equal(trim.starts[0],450);}
 assert(G.trimmedDashedStroke({...geom(p),trimStart:0,trimEnd:100,trimOffset:45}).full);assert.equal(G.trimmedDashedStroke({...geom(p),trimStart:40,trimEnd:40}).parts.length,0);
});

test('closed and open seam-crossing families refuse before state mutation, including future keys',()=>{
 for(const closed of [false,true]){const p=fixture({closed});atomic(p,action('shape.set',{trimStart:75,trimEnd:25}),/non-wrapped/);atomic(p,action('shape.set',{trimStart:0,trimEnd:80,trimOffset:180}),/non-wrapped/);}
 const p=fixture({trimStart:0,trimEnd:70});atomic(p,action('animation.keyframe',{property:'shapeTrimOffset',time:1,value:180}),/non-wrapped/);atomic(p,action('animation.keyframe',{property:'shapeTrimStart',time:1,value:90}),/non-wrapped/);atomic(p,action('expression.set',{property:'shapeTrimEnd',expression:{type:'oscillate',amplitude:5}}),/bounded keys/);
 const safe=fixture({trimStart:60,trimEnd:80,trimOffset:180});assert(Math.abs(G.trimmedDashedStroke(geom(safe)).starts[0]-20)<.001);
});

test('normalized seam tolerance cannot silently discard a long-path wrapped fragment',()=>{
 const points=Array.from({length:2000},(_,i)=>({x:i%2?32768:-32768,y:0})),p=fixture({points,strokeDash:[4096,4096]});atomic(p,action('shape.set',{trimStart:20,trimEnd:100,trimOffset:.0000018}),/non-wrapped/);assert.throws(()=>G.trimmedDashedStroke({...geom(p),trimStart:20,trimEnd:100,trimOffset:.0000018}),/seam/);
});

test('combined trim keys share bounded monotone ranges and cycle clocks for main and colon-named groups',()=>{
 const p=fixture({trimStart:0,trimEnd:0});for(const [time,value]of [[0,0],[2,100]])G.apply(p,action('animation.keyframe',{property:'shapeTrimEnd',time,value,easing:'linear'}));G.apply(p,action('expression.set',{property:'shapeTrimEnd',expression:{type:'loop',mode:'cycle'}}));assert.equal(geom(p,2.5).trimEnd,25);assert(Math.abs(G.trimmedDashedStroke(geom(p,2.5)).parts[0].at(-1)[3].x+50)<.005);
 G.apply(p,action('shape.group',{id:'accent:line',geometry:{type:'path',width:100,height:1,points:[{x:-50,y:0},{x:50,y:0}],roundness:0,closed:false,strokeDash:[8,4],trimStart:10,trimEnd:60,trimOffset:30}}));G.apply(p,action('animation.keyframe',{property:'group:accent:line:trimEnd',time:1,value:80,easing:'linear'}));const group=G.evaluate(p,1).layers[0].groups[0].geometry;assert.equal(group.trimEnd,80);assert.equal(group.trimOffset,30);assert(Math.abs(G.trimmedDashedStroke(group).starts[0]-18.333333333333)<.001);
 atomic(p,action('animation.keyframe',{property:'shapeTrimEnd',time:1,value:50,easing:'bezier',bezier:[.2,2,.8,1]}),/Bezier handles/);atomic(p,action('animation.keyframe',{property:'shapeTrimEnd',time:1,value:101}),/Combined trim key/);
});

test('keyed trim families use native first/last key holds instead of an ignored base value',()=>{
 const p=fixture({trimStart:0,trimEnd:100});for(const [time,value]of [[0,0],[2,60]])G.apply(p,action('animation.keyframe',{property:'shapeTrimEnd',time,value}));for(const [time,value]of [[0,0],[2,90]])G.apply(p,action('animation.keyframe',{property:'shapeTrimOffset',time,value}));const g=geom(p,1),trim=G.trimmedDashedStroke(g);assert.equal(g.trimEnd,30);assert.equal(g.trimOffset,45);assert(Math.abs(trim.starts[0]-25)<.001);assert(Math.abs(trim.parts[0].at(-1)[3].x+15)<.005);
 const full=fixture();G.apply(full,action('expression.set',{property:'shapeTrimOffset',expression:{type:'oscillate',amplitude:20}}));assert(G.trimmedDashedStroke(geom(full)).full);
});

test('morph endpoint derivative bounds cover intermediate curves without mutating original vertices',()=>{
 const p=fixture({points:[{x:-50,y:0,out:[50,100]},{x:50,y:0,in:[-50,100]}],trimStart:10,trimEnd:80});for(const [time,height]of [[0,120],[2,-120]])G.apply(p,action('shape.morph',{time,closed:false,points:[{x:-50,y:0,out:[50,height]},{x:50,y:0,in:[-50,height]}]}));const before=structuredClone(p);
 for(let t=0;t<=2;t+=.1){const g=geom(p,t),trim=G.trimmedDashedStroke(g);assert(trim.parts.length);assert(trim.gap<=.025+1e-9);assert(trim.visits<G.DASH_TRIM_LIMITS.work);}assert.deepEqual(p,before);atomic(p,action('shape.set',{roundness:1}),/roundness to zero/);
});

test('native primitive origins are preserved by requiring explicit conversion before partial combined strokes',()=>{
 for(const geometry of [{type:'ellipse',width:80,height:40,roundness:0},{type:'rectangle',width:80,height:40,roundness:10},{type:'grid',width:80,height:40,roundness:0,closed:false}]){const p=fixture(geometry);atomic(p,action('shape.set',{trimEnd:70}),/Convert|closed shape/);G.apply(p,action('shape.to_path'));G.apply(p,action('shape.set',{trimEnd:70}));assert(G.trimmedDashedStroke(geom(p)).parts.length);}
 const p=fixture({type:'star',width:80,height:80,roundness:3});G.apply(p,action('shape.set',{trimEnd:70}));atomic(p,action('animation.keyframe',{property:'shapeWidth',time:1,value:100}),/animated rounded polygons/);
});

test('combined dimensions and work/coordinates are bounded before commit while reusable copies remain independent',()=>{
 const p=fixture({trimStart:10,trimEnd:70,repeater:{count:64,x:0}});assert(G.validateGraph(p).valid);const before=structuredClone(p);atomic(p,action('shape.vertices',{points:[{x:40000,y:0},{x:40100,y:0}]}),/control coordinate/);assert.deepEqual(p,before);
 atomic(p,action('shape.vertices',{points:[{x:-6000,y:0,out:[0,12000]},{x:6000,y:0,in:[0,12000]}]}),/precision budget/);
 const full=fixture({points:[{x:40000,y:0},{x:40100,y:0}]});assert(G.validateGraph(full).valid);
 const dimensions=fixture({type:'rectangle',closed:true,width:1920,height:1080,roundness:0,trimStart:10,trimEnd:70});G.apply(dimensions,action('animation.keyframe',{property:'shapeWidth',time:2,value:2560}));assert(Math.abs(G.trimmedDashedStroke(geom(dimensions,1)).total-7280)<1e-8);
});

test('retime, nesting and copied trim channels keep original-path phase in containing clocks',()=>{
 const p=fixture({trimStart:0,trimEnd:0});for(const [time,value]of [[0,0],[2,100]])G.apply(p,action('animation.keyframe',{property:'shapeTrimEnd',time,value}));G.apply(p,action('composition.precompose',{id:'nested',layerIds:['stroke'],track:8},null));G.apply(p,action('layer.set',{start:5},'nested'));G.apply(p,action('source.retime',{rate:2,mode:'source'},'nested'));const child=G.evaluate(p,5.5).layers.find(n=>n.id==='stroke');assert.equal(child.localTime,1);assert.equal(child.geometry.trimEnd,50);assert(Math.abs(G.trimmedDashedStroke(child.geometry).parts[0].at(-1)[3].x)<.005);
 const copied=fixture({trimStart:0,trimEnd:0});for(const [time,value]of [[0,0],[2,100]])G.apply(copied,action('animation.keyframe',{property:'shapeTrimEnd',time,value}));G.apply(copied,action('layer.create',{id:'target',kind:'shape',duration:4,geometry:{type:'rectangle',roundness:0,strokeDash:[8,4],trimStart:0,trimEnd:0}},null));G.apply(copied,action('animation.copy',{sourceId:'stroke',properties:['shapeTrimEnd']},'target'));assert.equal(G.evaluate(copied,1).layers.find(n=>n.id==='target').geometry.trimEnd,50);
});

test('legacy solid trim data and original full dashed stroke arithmetic remain unchanged',()=>{
 const g=fixture().clips[0].motion.geometry,before=structuredClone(g),legacy=G.trimmedStroke({...g,strokeDash:[],trimStart:25,trimEnd:75});assert.equal(legacy.parts.length,1);assert.equal(legacy.parts[0].length,1);assert(Math.abs(legacy.parts[0][0][0].x+50)<.2);assert(Math.abs(legacy.parts[0][0][3].x-50)<.2);assert.deepEqual(G.trimmedDashedStroke(g),{full:true,parts:[],starts:[]});assert.deepEqual(g,before);
});

test('one translucent native stroke uses original dash prefix and restores all caller dash state',()=>{
 const context={dash:[],lineDashOffset:0,stack:[],strokes:[],path:[],beginPath(){this.path=[];},moveTo(x,y){this.path.push(['M',x,y]);},lineTo(x,y){this.path.push(['L',x,y]);},bezierCurveTo(...values){this.path.push(['C',...values]);},rect(){},roundRect(){},fill(){},save(){this.stack.push({dash:[...this.dash],offset:this.lineDashOffset});},restore(){const v=this.stack.pop();this.dash=v.dash;this.lineDashOffset=v.offset;},setLineDash(value){this.dash=[...value];},stroke(){this.strokes.push({dash:[...this.dash],offset:this.lineDashOffset,alpha:this.globalAlpha,path:structuredClone(this.path)});},globalAlpha:.5};
 const scope={ZorifiMotionGraph:G};vm.runInNewContext(fs.readFileSync(require.resolve('../zorifi-motion-renderer.js'),'utf8'),scope);scope.ZorifiMotionRenderer.shape(context,geom(fixture({trimStart:25,trimEnd:75})));assert.equal(context.strokes.length,1);assert.equal(context.strokes[0].offset,57);assert.equal(context.strokes[0].alpha,.5);assert.deepEqual(context.dash,[]);assert.equal(context.lineDashOffset,0);assert(context.strokes[0].path.some(op=>op[0]==='L'));assert(!context.strokes[0].path.some(op=>op[0]==='C'));
 const curved=geom(fixture({points:[{x:-100,y:0,out:[0,-70]},{x:100,y:0,in:[0,-70]}],trimStart:25,trimEnd:75}));scope.ZorifiMotionRenderer.shape(context,curved);assert(context.strokes.at(-1).path.some(op=>op[0]==='C'),'Genuinely curved pieces must keep their original cubic trace.');
});

test('reviewed Vanessa proposals use the same combined native validator and preserve locks/source geometry',()=>{
 const p=fixture(),before=structuredClone(p),input={command:'motion.edit',target:'stroke',parameters:{operation:'shape.set',dataJson:JSON.stringify({trimStart:10,trimEnd:70})}},a=Tools.validateAction(input,p);assert.deepEqual(p,before);G.apply(p,action(a.parameters.operation,JSON.parse(a.parameters.dataJson)));assert(Tools.verifyAction(a,before,p));assert.deepEqual(p.clips[0].motion.geometry.points,before.clips[0].motion.geometry.points);p.trackStates[0]={locked:true};atomic(p,action('shape.set',{trimEnd:60}),/Unlock/);
});
