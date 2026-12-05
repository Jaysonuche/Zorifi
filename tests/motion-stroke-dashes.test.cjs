const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const G=require('../zorifi-motion-graph.js'),Tools=require('../zorifi-vanessa-professional-tools.js');
const action=(command,parameters={},target='stroke')=>({command,target,parameters});
function fixture(geometry={}){const p={projectId:'dash',frameWidth:320,frameHeight:180,duration:4,clips:[],mediaAssets:[],trackStates:{},creatorSettings:{}};G.apply(p,action('layer.create',{id:'stroke',kind:'shape',duration:4,geometry:{type:'rectangle',width:120,height:40,roundness:0,fillEnabled:false,strokeEnabled:true,strokeWidth:6,lineCap:'butt',...geometry}},null));return p;}
function atomic(p,a,pattern){const before=structuredClone(p);assert.throws(()=>G.apply(p,a),pattern);assert.deepEqual(p,before);}
const geometry=(p,time=1)=>G.evaluate(p,time).layers.find(n=>n.id==='stroke').geometry;
function keys(p,property,values=[[0,0],[2,24]]){for(const [time,value]of values)G.apply(p,action('animation.keyframe',{property,time,value,easing:'linear'}));}

test('optional dashed stroke data survives JSON while legacy evaluation and source geometry stay unchanged',()=>{
 const p=fixture(),original=structuredClone(p),before=geometry(p);assert(!Object.hasOwn(before,'strokeDash'));assert(!Object.hasOwn(before,'strokeDashOffset'));G.evaluate(p,3);assert.deepEqual(p,original);
 G.apply(p,action('shape.set',{strokeDash:[12,6,3,6],strokeDashOffset:-9}));const rendered=geometry(p);assert.deepEqual(rendered.strokeDash,[12,6,3,6]);assert.equal(rendered.strokeDashOffset,-9);assert.equal(rendered.fillEnabled,false);assert.equal(rendered.strokeWidth,6);
 assert.deepEqual(geometry(JSON.parse(JSON.stringify(p))),rendered);G.apply(p,action('shape.set',{strokeDash:[],strokeDashOffset:0}));assert.deepEqual(geometry(p).strokeDash,[]);assert.equal(geometry(p).strokeDashOffset,0);assert.deepEqual({...p.clips[0].motion.geometry,strokeDash:undefined,strokeDashOffset:undefined},{...original.clips[0].motion.geometry,strokeDash:undefined,strokeDashOffset:undefined});
});

test('malformed dash arrays, lengths, offsets and excessive pattern sums refuse atomically',()=>{
 for(const change of [{strokeDash:null},{strokeDash:'12,6'},{strokeDash:[12]},{strokeDash:[12,6,3]},{strokeDash:Array(18).fill(2)},{strokeDash:[0,2]},{strokeDash:[.99,2]},{strokeDash:[4097,2]},{strokeDash:[NaN,2]},{strokeDash:[Infinity,2]},{strokeDash:['12',6]},{strokeDash:Array(16).fill(4096)},{strokeDashOffset:1000001},{strokeDashOffset:-1000001},{strokeDashOffset:'0'}])atomic(fixture(),action('shape.set',change));
 const p=fixture();G.apply(p,action('shape.set',{strokeDash:Array(16).fill(2048),strokeDashOffset:-1000000}));assert.equal(geometry(p).strokeDash.length,16);assert.equal(geometry(p).strokeDashOffset,-1000000);
 const corrupt=fixture();corrupt.clips[0].motion.geometry.strokeDash=[10,0];assert.throws(()=>G.evaluate(corrupt,1),/dash length/);
});

test('offset keys interpolate in the native containing clock, retain geometry and share loop timing',()=>{
 const p=fixture({strokeDash:[12,6],strokeDashOffset:7}),source=structuredClone(p.clips[0].motion.geometry);keys(p,'strokeDashOffset');assert.equal(geometry(p,.5).strokeDashOffset,6);assert.equal(geometry(p,1).strokeDashOffset,12);assert.equal(geometry(p,1.5).strokeDashOffset,18);assert.deepEqual(p.clips[0].motion.geometry,source);
 G.apply(p,action('expression.set',{property:'strokeDashOffset',expression:{type:'loop',mode:'cycle'}}));assert.equal(geometry(p,2.5).strokeDashOffset,6);assert.equal(geometry(p,3).strokeDashOffset,12);G.apply(p,action('expression.set',{property:'strokeDashOffset',expression:{type:'loop',mode:'ping-pong'}}));assert.equal(geometry(p,2.5).strokeDashOffset,18);assert.equal(geometry(p,3).strokeDashOffset,12);G.evaluate(p,3.9);assert.equal(geometry(p,.5).strokeDashOffset,6);
});

test('independent named groups retain their own offset and fill while main dash phase remains separate',()=>{
 const p=fixture({strokeDash:[12,6],strokeDashOffset:3});for(const [id,x,offset]of [['a',-40,5],['b',40,-7]])G.apply(p,action('shape.group',{id,geometry:{type:'ellipse',width:24,height:24,fill:'#334455',strokeEnabled:true,strokeWidth:3,strokeDash:[4,4],strokeDashOffset:offset},transform:{x}}));keys(p,'group:a:strokeDashOffset',[[0,0],[2,16]]);
 const node=G.evaluate(p,1).layers[0];assert.equal(node.geometry.strokeDashOffset,3);assert.equal(node.groups[0].geometry.strokeDashOffset,8);assert.equal(node.groups[1].geometry.strokeDashOffset,-7);assert.equal(node.groups[0].geometry.fill,'#334455');assert.equal(node.groups[0].matrix[4],-40);assert.equal(node.groups[1].matrix[4],40);
 G.apply(p,action('expression.set',{property:'group:a:strokeDashOffset',expression:{type:'loop',mode:'cycle'}}));assert.equal(G.evaluate(p,2.5).layers[0].groups[0].geometry.strokeDashOffset,4);
});

test('valid colon-containing group IDs retain static dash bases, bounded keys and independent cycle clocks',()=>{
 const p=fixture({strokeDash:[12,6],strokeDashOffset:3});for(const [id,offset]of [['accent:line',5],['simple',-7]])G.apply(p,action('shape.group',{id,geometry:{type:'ellipse',width:20,height:20,strokeDash:[4,4],strokeDashOffset:offset}}));
 let n=G.evaluate(p,1).layers[0];assert.equal(n.groups[0].geometry.strokeDashOffset,5);assert.equal(n.groups[1].geometry.strokeDashOffset,-7);assert.equal(n.geometry.strokeDashOffset,3);
 keys(p,'group:accent:line:strokeDashOffset',[[0,0],[2,16]]);atomic(p,action('animation.keyframe',{property:'group:accent:line:strokeDashOffset',time:1,value:1000001}),/Dash offset/);G.apply(p,action('expression.set',{property:'group:accent:line:strokeDashOffset',expression:{type:'loop',mode:'cycle'}}));
 n=G.evaluate(p,2.5).layers[0];assert.equal(n.groups[0].geometry.strokeDashOffset,4);assert.equal(n.groups[1].geometry.strokeDashOffset,-7);assert.equal(n.geometry.strokeDashOffset,3);assert.deepEqual(n.groups[0].geometry.strokeDash,[4,4]);
});

test('precompose and source retiming keep dashed main/group animation in the child clock',()=>{
 const p=fixture({strokeDash:[12,6]});keys(p,'strokeDashOffset');G.apply(p,action('shape.group',{id:'g',geometry:{type:'rectangle',width:20,height:10,strokeDash:[4,2],strokeDashOffset:9}}));keys(p,'group:g:strokeDashOffset',[[0,4],[2,20]]);
 G.apply(p,action('composition.precompose',{id:'nested',layerIds:['stroke'],track:8},null));G.apply(p,action('layer.set',{start:5},'nested'));G.apply(p,action('source.retime',{rate:2,mode:'source'},'nested'));const child=G.evaluate(p,5.5).layers.find(n=>n.id==='stroke');assert.equal(child.localTime,1);assert.equal(child.geometry.strokeDashOffset,12);assert.equal(child.groups[0].geometry.strokeDashOffset,12);assert.deepEqual(G.evaluate(JSON.parse(JSON.stringify(p)),5.5).layers.find(n=>n.id==='stroke').geometry,child.geometry);
});

test('animation copy and retime use the same scalar channels while retaining target dash artwork',()=>{
 const p=fixture({strokeDash:[12,6]});keys(p,'strokeDashOffset');G.apply(p,action('layer.create',{id:'target',kind:'shape',start:1,duration:3,geometry:{type:'ellipse',width:40,height:20,strokeDash:[2,8],strokeDashOffset:7}},null));const original=structuredClone(p.clips[1].motion.geometry);
 G.apply(p,action('animation.copy',{sourceId:'stroke',properties:['strokeDashOffset'],at:1},'target'));assert.deepEqual(p.clips[1].keyframes.strokeDashOffset.map(k=>k.time),[1,3]);assert.equal(G.evaluate(p,2).layers.find(n=>n.id==='target').geometry.strokeDashOffset,12);assert.deepEqual(p.clips[1].motion.geometry,original);
 G.apply(p,action('animation.retime',{layerIds:['target'],from:1,to:3,newFrom:1,newTo:4},'target'));assert.deepEqual(p.clips[1].keyframes.strokeDashOffset.map(k=>k.time),[1,4]);assert.equal(G.evaluate(p,2.5).layers.find(n=>n.id==='target').geometry.strokeDashOffset,12);
});

test('dash offset keys require finite bounded monotone values and unsupported expression types refuse',()=>{
 for(const parameters of [{property:'strokeDashOffset',time:0,value:1000001},{property:'strokeDashOffset',time:0,value:10,easing:'overshoot'},{property:'strokeDashOffset',time:0,value:10,easing:'bezier',bezier:[.2,2,.8,1]},{property:'group:missing:strokeDashOffset',time:0,value:10}])atomic(fixture({strokeDash:[12,6]}),action('animation.keyframe',parameters));
 for(const expression of [{type:'oscillate',amplitude:10},{type:'bounce'},{type:'link',layerId:'stroke',property:'rotation'}])atomic(fixture({strokeDash:[12,6]}),action('expression.set',{property:'strokeDashOffset',expression}),/bounded keys/);
 const p=fixture({strokeDash:[12,6]});keys(p,'strokeDashOffset',[ [0,-1000000],[2,1000000] ]);G.apply(p,action('animation.keyframe',{property:'strokeDashOffset',time:0,value:-1000000,easing:'bezier',bezier:[.25,0,.75,1]}));assert(Math.abs(geometry(p,1).strokeDashOffset)<1e-6);
});

test('dash/Trim Paths combine without restarting phase while unsupported seams and imported bounds refuse',()=>{
 const p=fixture({strokeDash:[12,6]});G.apply(p,action('shape.set',{trimStart:10,trimEnd:70}));const trim=G.trimmedDashedStroke(geometry(p));assert.equal(trim.parts.length,1);assert(Math.abs(trim.starts[0]-32)<1e-8);
 for(const parameters of [{trimStart:75,trimEnd:25},{trimStart:0,trimEnd:80,trimOffset:180}])atomic(p,action('shape.set',parameters),/non-wrapped/);
 atomic(p,action('animation.keyframe',{property:'shapeTrimStart',time:0,value:90}),/non-wrapped/);atomic(p,action('expression.set',{property:'shapeTrimEnd',expression:{type:'oscillate',amplitude:1}}),/bounded keys/);
 G.apply(p,action('shape.group',{id:'g',geometry:{type:'path',closed:false,points:[{x:0,y:0},{x:20,y:0}],roundness:0,strokeDash:[3,3],trimStart:10,trimEnd:60}}));G.apply(p,action('animation.keyframe',{property:'group:g:trimEnd',time:0,value:80}));assert.equal(G.evaluate(p,1).layers[0].groups[0].geometry.trimEnd,80);
 G.apply(p,action('layer.create',{id:'source',kind:'shape',duration:4,geometry:{roundness:0}},null));G.apply(p,action('animation.keyframe',{property:'shapeTrimEnd',time:0,value:100},'source'));G.apply(p,action('animation.copy',{sourceId:'source',properties:['shapeTrimEnd']},'stroke'));assert.equal(geometry(p).trimEnd,100);
 const corrupt=structuredClone(p);corrupt.clips[0].motion.geometry.trimEnd=-1;assert.throws(()=>G.validateGraph(corrupt),/trimEnd/);
});

test('dashed work bounds include dimension key maxima, expressions and repeater counts before commit',()=>{
 const p=fixture({strokeDash:[1,1]});atomic(p,action('shape.set',{width:1000,height:1000,repeater:{count:64,x:0}}),/131072/);
 G.apply(p,action('shape.set',{width:100,height:20,repeater:{count:64,x:0}}));atomic(p,action('animation.keyframe',{property:'shapeWidth',time:2,value:2000}),/131072/);atomic(p,action('animation.keyframe',{property:'shapeHeight',time:2,value:20001}),/dimension/);atomic(p,action('expression.set',{property:'shapeWidth',expression:{type:'oscillate',amplitude:1}}),/dimensions cannot use expressions/);
 const animated=fixture({width:1000,height:1000,strokeDash:[1,1],repeater:{count:1,x:0}});atomic(animated,action('animation.keyframe',{property:'shapeRepeatCount',time:1,value:2}),/131072/);
});

test('dashed workload bounds include morph endpoints even when the current frame is small',()=>{
 const p=fixture({type:'path',closed:false,points:[{x:-10,y:0},{x:10,y:0}],width:20,height:1,strokeDash:[1,1],repeater:{count:64,x:0}});G.apply(p,action('shape.morph',{time:0,closed:false,points:[{x:-10,y:0},{x:10,y:0}]}));atomic(p,action('shape.morph',{time:2,closed:false,points:[{x:-1000,y:0},{x:1000,y:0}]}),/131072/);
 const group=fixture();G.apply(group,action('shape.group',{id:'g',geometry:{type:'path',closed:false,points:[{x:-10,y:0},{x:10,y:0}],width:20,height:1,strokeDash:[1,1],repeater:{count:64,x:0}}}));atomic(group,action('shape.morph',{groupId:'g',time:2,closed:false,points:[{x:-1000,y:0},{x:1000,y:0}]}),/131072/);
});

test('stored dash segment totals are globally bounded independently of inexpensive geometry',()=>{
 const p=fixture({width:1,height:1,strokeDash:Array(16).fill(2048)}),layer=p.clips[0];p.clips=Array.from({length:1024},(_,i)=>({...structuredClone(layer),id:'dash'+i}));assert.equal(G.validateGraph(p).layers,1024);p.clips.push({...structuredClone(layer),id:'over'});assert.throws(()=>G.validateGraph(p),/16384 stored dash segments/);
});

test('locks and reviewed Vanessa use real native dashed geometry without mutating the validated input',()=>{
 const p=fixture(),before=structuredClone(p),input={command:'motion.edit',target:'stroke',parameters:{operation:'shape.set',dataJson:JSON.stringify({strokeDash:[12,6],strokeDashOffset:8})}},validated=Tools.validateAction(input,p);assert.deepEqual(p,before);G.apply(p,action(validated.parameters.operation,JSON.parse(validated.parameters.dataJson)));assert(Tools.verifyAction(validated,before,p));assert.equal(geometry(p).strokeDashOffset,8);assert.deepEqual(geometry(p).strokeDash,[12,6]);const invalid=structuredClone(p);invalid.clips[0].motion.geometry.strokeDashOffset=9;assert.throws(()=>Tools.verifyAction(validated,before,invalid));
 p.trackStates[0]={locked:true};atomic(p,action('shape.set',{strokeDashOffset:9}),/Unlock/);const masked=fixture();atomic(masked,action('mask.set',{type:'rectangle',strokeDash:[2,2]}),/unsupported fields/);
});

test('Canvas dash state is scoped so a later solid helper, masks and callers retain original drawing state',()=>{
 const context={dash:[],lineDashOffset:0,stack:[],strokes:[],beginPath(){},rect(){},roundRect(){},fill(){},save(){this.stack.push({dash:[...this.dash],offset:this.lineDashOffset});},restore(){const v=this.stack.pop();this.dash=v.dash;this.lineDashOffset=v.offset;},setLineDash(value){this.dash=[...value];},stroke(){this.strokes.push({dash:[...this.dash],offset:this.lineDashOffset});}};
 const scope={ZorifiMotionGraph:G};vm.runInNewContext(fs.readFileSync(require.resolve('../zorifi-motion-renderer.js'),'utf8'),scope);const shape=scope.ZorifiMotionRenderer.shape,g=fixture().clips[0].motion.geometry;
 shape(context,{...g,strokeDash:[12,6],strokeDashOffset:4});assert.deepEqual(context.strokes[0],{dash:[12,6],offset:4});assert.deepEqual(context.dash,[]);assert.equal(context.lineDashOffset,0);shape(context,g);assert.deepEqual(context.strokes[1],{dash:[],offset:0});
 context.setLineDash([5,5]);context.lineDashOffset=2;shape(context,{...g,strokeDash:[12,6],strokeDashOffset:-3});assert.deepEqual(context.dash,[5,5]);assert.equal(context.lineDashOffset,2);
});
