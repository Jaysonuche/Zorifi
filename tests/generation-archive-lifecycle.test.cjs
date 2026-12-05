'use strict';
// Deferred public hook fixtures; no provider calls or simulated browser acceptance.
const test=require('node:test'),assert=require('node:assert/strict');
const {GenerationManager}=require('../zorifi-ai-platform.js');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function until(check){for(let i=0;i<30;i++){if(check())return;await tick();}assert.fail('Deferred lifecycle stage was not reached.');}
const inline={status:'complete',url:'data:image/png;base64,'+Buffer.from('INLINE_HISTORY_CANARY').toString('base64'),mimeType:'image/png'};
const create=(manager,extra={})=>manager.create({id:'generation',type:'image',provider:'fixture',model:'fixture',prompt:'Lifecycle fixture',run:async()=>inline,...extra});

test('cancelling delayed archive preparation prevents provider work and late completion',async()=>{
 const gate=deferred();let entered=false,calls=0,signal;
 const manager=new GenerationManager({scope:'alice',prepareArchive:async context=>{entered=true;signal=context.signal;await gate.promise;return{fence:7};}}),job=create(manager,{run:async()=>{calls++;return inline;}}),pending=manager.start(job.id);
 await until(()=>entered);assert.equal(await manager.cancel(job.id),true);assert(signal.aborted);gate.resolve();assert.equal(await pending,null);assert.equal(calls,0);assert.equal(manager.jobs.size,0);assert.equal(manager.history[0].stage,'cancelled');assert.equal(manager.history[0].result,null);
});

test('account and same-owner epoch changes invalidate preparation before provider execution',async()=>{
 for(const kind of ['other-owner','same-owner-epoch']){const gate=deferred();let entered=false,calls=0;const manager=new GenerationManager({scope:'alice',prepareArchive:async()=>{entered=true;await gate.promise;return{fence:1};}}),job=create(manager,{run:async()=>{calls++;return inline;}}),pending=manager.start(job.id);await until(()=>entered);manager.switchScope(kind==='other-owner'?'bob':'alice',[],{force:true});gate.resolve();assert.equal(await pending,null);assert.equal(calls,0);assert.equal(manager.jobs.size,0);assert.deepEqual(manager.history,[]);assert(job.controller.signal.aborted);}
});

test('late prepared media cleans up once after cancellation or owner change',async()=>{
 for(const kind of ['cancel','scope']){const gate=deferred();let entered=false,cleanups=0;const manager=new GenerationManager({scope:'alice',archiveResult:async()=>{entered=true;await gate.promise;return{result:{local:'bounded-descriptor'},cleanup:async()=>{cleanups++;}};}}),job=create(manager),pending=manager.start(job.id);await until(()=>entered);if(kind==='cancel')await manager.cancel(job.id);else manager.switchScope('bob');gate.resolve();assert.equal(await pending,null);assert.equal(cleanups,1);assert.equal(manager.jobs.size,0);assert.equal(manager.history.some(row=>row.stage==='completed'),false);assert(!JSON.stringify(manager.history).includes(inline.url));}
});

test('scope changes or cancellation in a completed observer cannot deliver a stale result',async()=>{
 for(const kind of ['scope','cancel']){let manager,cleanups=0;manager=new GenerationManager({scope:'alice',archiveResult:async()=>({result:{local:'safe'},cleanup:async()=>{cleanups++;}}),onUpdate:item=>{if(item.stage==='completed'&&!item.historyChanged){if(kind==='scope')manager.switchScope('bob');else void manager.cancel(item.id);}}});const job=create(manager);assert.equal(await manager.start(job.id),null);assert.equal(cleanups,1);assert.equal(manager.jobs.size,0);assert.equal(manager.history.some(row=>row.stage==='completed'),false);}
});

test('unavailable media storage preserves the exact live result and small unavailable history',async()=>{
 let calls=0;const manager=new GenerationManager({scope:'alice',prepareArchive:async()=>{throw Error('Device storage unavailable');},archiveResult:async(job,result,{archiveScope})=>{throw Error(archiveScope.error);}}),job=create(manager,{run:async()=>{calls++;return inline;}});assert.equal(await manager.start(job.id),inline);assert.equal(calls,1);assert.equal(manager.jobs.size,0);assert.equal(manager.history[0].stage,'completed');assert.equal(manager.history[0].result,null);assert.match(manager.history[0].historyWarning,/storage unavailable/);assert(JSON.stringify(manager.history).length<2000);assert(!JSON.stringify(manager.history).includes(inline.url));
});

test('unavailable optional storage retains existing language and HTTPS history',async()=>{
 for(const [type,result]of [['language',{languageKind:'script',result:{title:'Retained script',script:'Keep this editable text'}}],['image',{status:'complete',url:'https://media.example.invalid/result.png',mimeType:'image/png',duration:2}]]){const manager=new GenerationManager({scope:'alice',prepareArchive:async()=>{throw Error('Device storage unavailable');},archiveResult:async()=>{throw Error('Device storage unavailable');}}),job=create(manager,{type,run:async()=>result});assert.equal(await manager.start(job.id),result);assert.equal(manager.history[0].stage,'completed');if(type==='language')assert.deepEqual(manager.history[0].result,result);else assert.equal(manager.history[0].result?.url,result.url);assert.equal(manager.jobs.size,0);}
});

test('archive-hook failure does not misreport successful provider output as failed',async()=>{
 const manager=new GenerationManager({scope:'alice',archiveResult:async()=>{throw Error('Device quota is full');}}),job=create(manager);assert.equal(await manager.start(job.id),inline);assert.equal(manager.history[0].stage,'completed');assert.equal(manager.history[0].result,null);assert.match(manager.history[0].historyWarning,/quota/);assert.equal(manager.jobs.size,0);
});

test('duplicate active and completed IDs refuse while a cancelled ID may be retried',async()=>{
 const manager=new GenerationManager({scope:'alice'}),job=create(manager);assert.throws(()=>create(manager),/unique/);assert.equal(manager.jobs.get(job.id),job);await manager.start(job.id);assert.throws(()=>create(manager),/unique/);const retry=create(manager,{id:'retry'});await manager.cancel(retry.id);const next=create(manager,{id:'retry'});assert.equal(await manager.start(next.id),inline);assert.equal(manager.history.filter(row=>row.id==='retry').length,1);assert.equal(manager.history.find(row=>row.id==='retry').stage,'completed');
});

test('second start cannot duplicate provider work during prepare, provider or archive waits',async()=>{
 for(const phase of ['prepare','provider','archive']){const gate=deferred();let entered=false,calls=0;const manager=new GenerationManager({scope:'alice',prepareArchive:async()=>{if(phase==='prepare'){entered=true;await gate.promise;}return{};},archiveResult:async()=>{if(phase==='archive'){entered=true;await gate.promise;}return{result:null};}}),job=create(manager,{run:async()=>{calls++;if(phase==='provider'){entered=true;await gate.promise;}return inline;}}),first=manager.start(job.id);await until(()=>entered);const second=manager.start(job.id).then(value=>({value}),error=>({error}));gate.resolve();assert.equal(await first,inline);const other=await second;assert(other.error||other.value===inline);assert.equal(calls,1);assert.equal(manager.jobs.size,0);assert.equal(manager.history.filter(row=>row.id===job.id).length,1);}
});

test('observer exceptions cannot lose a successful live result or leave an active latch',async()=>{
 let calls=0;const manager=new GenerationManager({scope:'alice',onUpdate:()=>{throw Error('Observer fixture failure');}}),job=create(manager,{run:async()=>{calls++;return inline;}});assert.equal(await manager.start(job.id),inline);assert.equal(calls,1);assert.equal(manager.jobs.size,0);assert.equal(manager.history[0].stage,'completed');assert.equal(manager.history[0].result,null);
});

test('private hook context, preparation fences and promises stay out of public metadata',async()=>{
 const events=[],sentinel='PRIVATE_ARCHIVE_CONTEXT_265',privatePromise=Promise.resolve('PRIVATE_ARCHIVE_PROMISE_265');let contextSeen=false;
 const manager=new GenerationManager({scope:'alice',prepareArchive:async()=>({fence:sentinel,privatePromise,current:()=>true}),archiveResult:async(job,result,context)=>{contextSeen=context.archiveScope.fence===sentinel&&context.archiveScope.privatePromise===privatePromise;return{result:{local:'safe-descriptor'},cleanup:async()=>{}};},onUpdate:item=>events.push(item)}),job=create(manager);assert.equal(await manager.start(job.id),inline);assert(contextSeen);for(const item of [...events,...manager.history]){const json=JSON.stringify(item);assert(!json.includes(sentinel));assert(!json.includes('PRIVATE_ARCHIVE_PROMISE_265'));for(const key of ['archiveScope','prepareArchive','archiveResult','privatePromise','runningPromise','startPromise'])assert.equal(Object.hasOwn(item,key),false);assert(!Object.values(item).some(value=>value instanceof Promise));}assert.equal(Object.hasOwn(manager.history[0],'epoch'),false);assert.equal(manager.jobs.size,0);
});

test('unsupported inline video aliases remain live without raw data in JSON history',async()=>{
 const data='data:video/mp4;base64,'+Buffer.from('INLINE_VIDEO_HISTORY_CANARY').toString('base64');for(const result of [{url:data},{videoUrl:data},{videoUrls:[data]},{url:'https://media.example.invalid/video.mp4',videoUrls:[data]}]){const manager=new GenerationManager({scope:'alice'}),job=create(manager,{type:'video',run:async()=>result});assert.equal(await manager.start(job.id),result);assert.equal(manager.history[0].stage,'completed');assert.equal(manager.history[0].result,null);assert(!JSON.stringify(manager.history).includes(data));}
});

test('primitive inline media stays live without JSON archival while language primitives remain intact',async()=>{
 const data='data:image/png;base64,AAAA';
 for(const type of ['image','music','voice','video']){const manager=new GenerationManager({scope:'alice'}),job=create(manager,{type,run:async()=>data});assert.equal(await manager.start(job.id),data);assert.equal(manager.history[0].stage,'completed');assert.equal(manager.history[0].result,null);assert(!JSON.stringify(manager.history).includes(data));const restored=new GenerationManager({scope:'alice'});restored.restore([{...manager.history[0],result:data}]);assert.equal(restored.history[0].result,null);}
 for(const value of ['Keep this editable sentence','data:image/png;base64,AAAA']){const manager=new GenerationManager({scope:'alice'}),job=create(manager,{type:'language',run:async()=>value});assert.equal(await manager.start(job.id),value);assert.equal(manager.history[0].result,value);}
});

test('prepared archive hooks cannot bypass inline-media sanitization with a primitive result',async()=>{
 const data='data:image/png;base64,AAAA';
 for(const type of ['image','music','voice','video']){const live={status:'complete',url:data},manager=new GenerationManager({scope:'alice',archiveResult:async()=>({result:data})}),job=create(manager,{type,run:async()=>live});assert.equal(await manager.start(job.id),live);assert.equal(manager.history[0].stage,'completed');assert.equal(manager.history[0].result,null);assert(!JSON.stringify(manager.history).includes(data));}
 const text='A preserved language response',manager=new GenerationManager({scope:'alice',archiveResult:async()=>({result:text})}),job=create(manager,{type:'language',run:async()=>text});assert.equal(await manager.start(job.id),text);assert.equal(manager.history[0].result,text);
});

test('late progress cannot change archives and independent jobs retain completion order',async()=>{
 const a=deferred(),b=deferred(),progress={};const manager=new GenerationManager({scope:'alice'}),one=create(manager,{id:'one',type:'language',run:async context=>{progress.one=context.update;return a.promise;}}),two=create(manager,{id:'two',type:'language',run:async context=>{progress.two=context.update;return b.promise;}}),first=manager.start(one.id),second=manager.start(two.id);b.resolve({text:'second finished first'});await second;a.resolve({text:'first finished last'});await first;assert.deepEqual(manager.history.map(row=>row.id),['one','two']);const before=JSON.stringify(manager.history);assert.equal(progress.one({stage:'failed',result:{text:'late'}}),null);assert.equal(progress.two({progress:10}),null);assert.equal(JSON.stringify(manager.history),before);assert.equal(manager.jobs.size,0);
});
