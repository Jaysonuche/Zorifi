'use strict';
// Lifecycle contracts only. Real encoder capability and frame contents are
// verified separately by short-webm-export-browser.cjs using native recording.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync(require.resolve('../app.js'),'utf8');
const recorderSource=app.slice(app.indexOf('function exportMimeCandidates('),app.indexOf('function formatBytes('));
const qualifierSource=app.slice(app.indexOf('async function qualifyWebmEncoder('),app.indexOf('function setExportAudioPitch('));
assert(qualifierSource.startsWith('async function qualifyWebmEncoder('),'Test the actual application qualifier');
const VP8='video/webm;codecs=vp8,opus',VP9='video/webm;codecs=vp9,opus';

function fixture(config={}){
  let clock=0;
  const records=[],calls=[],clones=[],probes=[],urls=[],revoked=[],job={cancelled:false};
  class Track{
    constructor(kind='video',owned=false){this.kind=kind;this.readyState='live';this.owned=owned;this.stops=0;}
    clone(){const clone=new Track(this.kind,true);clones.push(clone);return clone;}
    stop(){this.stops++;this.readyState='ended';}
  }
  const video=new Track(),audio=new Track('audio');
  class Stream{
    constructor(tracks){this.tracks=[...tracks];}
    getTracks(){return [...this.tracks];}
    getVideoTracks(){return this.tracks.filter(track=>track.kind==='video');}
  }
  class Recorder{
    static isTypeSupported(type){return !config.supported||config.supported.includes(type);}
    constructor(stream,options){
      calls.push({stream,options,stoppedBefore:clones.filter(track=>track.stops).length});
      if(config.outcomes?.[options.mimeType]==='constructor-error')throw Error('Native constructor refused this codec');
      this.stream=stream;this.options=options;this.mimeType=options.mimeType;this.state='inactive';this.listeners=new Map();this.stops=0;records.push(this);
    }
    addEventListener(type,callback){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(callback);}
    removeEventListener(type,callback){this.listeners.get(type)?.delete(callback);}
    emit(type,event={}){for(const callback of [...(this.listeners.get(type)||[])])callback(event);this['on'+type]?.(event);}
    start(){this.state='recording';}
    stop(){this.stops++;this.state='inactive';queueMicrotask(()=>{this.emit('dataavailable',{data:new Blob(config.outcomes?.[this.mimeType]==='empty'?[]:['real-data-contract'],{type:this.mimeType})});this.emit('stop');});}
  }
  const context={
    MediaRecorder:Recorder,MediaStream:Stream,Blob,DOMException,
    Phase9:{exportOptions:()=>({videoBitsPerSecond:5000000,audioBitsPerSecond:192000})},
    performance:{now:()=>clock},
    setTimeout(callback,delay){if(delay<=33)return setTimeout(()=>{clock+=delay;callback();},0);return setTimeout(callback,delay);},clearTimeout,
    URL:{createObjectURL(blob){const url='blob:qualification-'+urls.length;urls.push({url,blob});return url;},revokeObjectURL(url){revoked.push(url);}},
    document:{createElement(type){assert.equal(type,'video');const probe={videoWidth:1280,videoHeight:720,unloads:0,removeAttribute(name){assert.equal(name,'src');this.src='';},load(){this.unloads++;}};probes.push(probe);return probe;}},
    async waitForMedia(probe,event){assert.equal(event,'loadeddata');const outcome=config.decodes?.[probes.indexOf(probe)];if(outcome?.error)throw outcome.error;if(outcome?.width!==undefined)probe.videoWidth=outcome.width;if(outcome?.height!==undefined)probe.videoHeight=outcome.height;config.onDecode?.({job,probe});}
  };
  vm.createContext(context);vm.runInContext(recorderSource+'\n'+qualifierSource,context);
  let paints=0,captures=0;
  const stream=new Stream([video,audio]),run=()=>context.qualifyWebmEncoder(stream,{width:1280,height:720,quality:'high',bitrate:5,audioBitrate:192,paint(){paints++;},captureFrame(){captures++;config.onCapture?.({job,captures,records});},job});
  return{run,job,video,audio,stream,records,calls,clones,probes,urls,revoked,context,get paints(){return paints;},get captures(){return captures;}};
}

function assertOriginalAlive(f){assert.equal(f.video.stops,0,'The actual recording video track must survive qualification');assert.equal(f.audio.stops,0,'The original audio track must not be owned by the video probe');}
function assertOwnedReleased(f){assert(f.clones.every(track=>track.stops===1),'Every owned probe clone must close exactly once');assert(f.records.every(record=>record.state==='inactive'&&record.stops===1),'Every started probe recorder must stop');assert.deepEqual(f.revoked,f.urls.map(item=>item.url),'All temporary media URLs must be revoked');assert(f.probes.every(probe=>probe.src===''&&probe.unloads===1),'Decoded probe media must release its source');assertOriginalAlive(f);}

test('WebM qualification decodes a real-result contract on an owned video-only clone and keeps the source alive',async()=>{
  const f=fixture();assert.equal(await f.run(),VP8);assert.equal(f.calls.length,1);assert.deepEqual(f.records[0].stream.getTracks().map(track=>track.kind),['video']);assert.notEqual(f.records[0].stream.getVideoTracks()[0],f.video);assert(f.paints>0&&f.captures>0,'Qualification must pump source frames');assert.equal(f.probes.length,1);assert.equal(f.urls[0].blob.size>0,true);assertOwnedReleased(f);
});

test('Cancel before WebM preparation creates no recorder, clone or temporary URL',async()=>{
  const f=fixture();f.job.cancelled=true;await assert.rejects(f.run(),error=>error.name==='AbortError');assert.equal(f.calls.length,0);assert.equal(f.clones.length,0);assert.equal(f.urls.length,0);assertOriginalAlive(f);
});

test('Cancel during WebM warmup stops only owned resources without trying another codec',async()=>{
  const f=fixture({onCapture({job,captures}){if(captures===3)job.cancelled=true;}});await assert.rejects(f.run(),error=>error.name==='AbortError');assert.equal(f.calls.length,1);assert.equal(f.urls.length,0);assertOwnedReleased(f);
});

test('Cancel arriving during decoded-frame verification cannot return a qualified codec',async()=>{
  const f=fixture({onDecode({job}){job.cancelled=true;}});await assert.rejects(f.run(),error=>error.name==='AbortError');assert.equal(f.calls.length,1);assert.equal(f.probes.length,1);assertOwnedReleased(f);
});

test('Empty WebM data is refused and its clone closes before a fallback codec is tried',async()=>{
  const f=fixture({outcomes:{[VP8]:'empty'}});assert.equal(await f.run(),VP9);assert.equal(f.calls.length,2);assert.equal(f.calls[1].stoppedBefore,1);assert.equal(f.probes.length,1,'An empty result must not be presented as decodable video');assertOwnedReleased(f);
});

test('Incorrect decoded dimensions reject every candidate and release all probe resources',async()=>{
  const f=fixture({decodes:[{width:640},{height:360},{width:640,height:360}]});await assert.rejects(f.run(),/could not verify video.*incorrect video dimensions/);assert.equal(f.calls.length,3);assertOwnedReleased(f);
});

test('A security failure stops qualification without codec fallback or source disposal',async()=>{
  const f=fixture({onCapture(){throw new DOMException('Canvas is not origin-clean','SecurityError');}});await assert.rejects(f.run(),error=>error.name==='SecurityError');assert.equal(f.calls.length,1);assertOwnedReleased(f);
});

test('A pinned WebM constructor failure cannot fall back to an unverified native codec',()=>{
  const f=fixture({outcomes:{[VP8]:'constructor-error'}});assert.throws(()=>f.context.createExportRecorder(f.stream,'webm',1280,720,{verifiedMime:VP8}),/verified WebM video encoder.*Native constructor refused/);assert.equal(f.calls.length,1);assert.equal(f.calls[0].options.mimeType,VP8);assertOriginalAlive(f);
});
