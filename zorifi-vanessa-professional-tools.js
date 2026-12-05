/* Strict tool descriptions and postconditions over Zorifi's existing editor API.
 * No editor store, network access, dynamic code, or ownership bypass lives here. */
(function(root,factory){const common=typeof module==='object'&&module.exports,api=factory(root,common?require('./zorifi-timeline-tracks.js'):root.ZorifiTimelineTracks,common?require('./zorifi-sfx.js'):root.ZorifiSFX);if(common)module.exports=api;else root.ZorifiProfessionalTools=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root,Tracks,SFX){
  'use strict';
  const VERSION=1,MAX_ACTIONS=120,MAX_TIME=86400;
  const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
  const copy=x=>x==null?x:JSON.parse(JSON.stringify(x));
  const fail=message=>{throw new Error(message);};
  const num=(min,max,required=false)=>({type:'number',minimum:min,maximum:max,required});
  const str=(max=160,required=false)=>({type:'string',maxLength:max,minLength:1,required});
  const bool=()=>({type:'boolean'});
  const choose=(values,required=false)=>({type:'string',enum:values,required});
  const id=(required=false)=>({...str(160,required),pattern:'^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,159}$'});
  const color=()=>({type:'string',pattern:'^#[a-fA-F0-9]{6}$'});
  const track=()=>({...num(0,Number.MAX_SAFE_INTEGER),type:'integer'});
  const EASINGS=['linear','hold','ease-in','ease-out','ease-in-out'];
  const CLIP_RANGES={positionX:[-150,150],positionY:[-150,150],scale:[5,500],scaleX:[5,500],scaleY:[5,500],rotation:[-360,360],rotationX:[-180,180],rotationY:[-180,180],anchorX:[0,100],anchorY:[0,100],opacity:[0,100],playbackRate:[.1,8],volume:[0,200],audioPan:[-100,100],blur:[0,30],cropTop:[0,45],cropRight:[0,45],cropBottom:[0,45],cropLeft:[0,45],cornerRadius:[0,50],maskScale:[5,200],maskWidth:[5,200],maskHeight:[5,200],maskRotation:[-360,360],maskX:[-100,100],maskY:[-100,100],maskFeather:[0,100]};
  const VISUAL_RANGES={brightness:[-100,100],contrast:[-100,100],saturation:[0,200],exposure:[-100,100],temperature:[-100,100],tint:[-100,100],highlights:[-100,100],shadows:[-100,100],sharpen:[0,100],blur:[0,30],vignette:[0,100]};
  // Only properties consumed by effectiveMotion, resolvedMaskClip, visualEffectsAt
  // or the audio playback graph are exposed as animated values.
  const KEYFRAME_RANGES={...Object.fromEntries(Object.entries(CLIP_RANGES).filter(([key])=>!['cropTop','cropRight','cropBottom','cropLeft','cornerRadius'].includes(key))),...VISUAL_RANGES,filterIntensity:[0,100]};
  const AUDIO_RANGES={volume:[0,200],audioPan:[-100,100],playbackRate:[.1,8]};
  const definitions={};
  function add(command,category,parameters={},options={}){definitions[command]={command,category,parameters,execution:'editor',permission:'authenticated-project',confirmation:'review-plan',undo:'project-checkpoint',verification:'editor-state-postcondition',...options};}
  const targeted=(command,category,params,options={})=>add(command,category,params,{target:true,...options});
  add('clip.add','timeline',{id:id(true),mediaId:id(true),start:num(0,MAX_TIME,true),duration:num(.05,MAX_TIME,true),sourceStart:num(0,MAX_TIME),track:track(),volume:num(0,200),playbackRate:num(.1,8),fit:choose(['contain','cover','crop'])},{creation:true});
  add('audio.sfx','audio',{id:id(true),soundId:choose((SFX?.CATALOG||[]).map(cue=>cue.id),true),start:num(0,MAX_TIME,true),duration:num(.05,4),volume:num(5,45),track:track()},{creation:true,implementation:'zorifi-sfx.js deterministic original PCM; native audio clips',requiresCostApproval:false});
  targeted('clip.select','timeline',{}, {undo:'not-required'});
  targeted('clip.trim','timeline',{duration:num(.05,MAX_TIME,true),from:choose(['start','end'])});
  targeted('clip.split','timeline',{time:num(0,MAX_TIME,true)});
  targeted('clip.delete','timeline',{}, {destructive:true});
  targeted('clip.ripple_delete','timeline',{}, {destructive:true});
  targeted('clip.move','timeline',{start:num(0,MAX_TIME,true),track:{...track(),required:true}});
  targeted('clip.place','timeline',{start:num(0,MAX_TIME,true),track:{...track(),required:true},mode:choose(['gap','insert','overwrite','append'],true)});
  add('motion.edit','motion-graphics',{operation:choose(['project.settings','scene.benchmark','scene.parallax','preset.apply','preset.custom','layer.create','source.retime','layer.set','layer.parent','layer.delete','layer.duplicate','shape.set','shape.group','background.copy','shape.to_path','shape.vertices','shape.morph','expression.set','expression.remove','animation.keyframe','animation.delete_key','animation.spatial_path','animation.retime','animation.copy','text.animator','text.number','effect.copy','effect.add','effect.set','effect.remove','matte.set','mask.set','mask.morph','camera.set','composition.precompose','composition.settings'],true),dataJson:str(48000,true)},{implementation:'zorifi-motion-graph.js validated native editable graph',confirmation:'review-plan'});
  targeted('clip.set','transform',{property:choose(Object.keys(CLIP_RANGES),true),value:num(-360,500,true)});
  targeted('visual.adjust','colour',{property:choose(Object.keys(VISUAL_RANGES),true),value:num(-100,200,true)});
  targeted('visual.hsl','colour',{hue:num(-180,180),saturation:num(-100,100),lightness:num(-100,100)});
  targeted('visual.grade','colour',{zone:choose(['shadows','midtones','highlights','master'],true),color:{...color(),required:true},intensity:num(0,100,true)});
  targeted('speed.ramp','speed',{preset:choose(['none','impact','cinematic','velocity','smooth'],true)});
  targeted('visual.filter','colour',{id:id(true),intensity:num(0,100)},{catalogue:'filters'});
  targeted('visual.remove_filter','colour',{});
  targeted('visual.effect','effects',{id:id(true)},{catalogue:'effects'});
  targeted('visual.remove_effect','effects',{id:id(true)});
  targeted('visual.chroma','compositing',{enabled:bool(),color:color(),tolerance:num(0,100),softness:num(0,100),spill:num(0,100),shadow:num(0,100)});
  targeted('background.configure','compositing',{maskFeather:num(0,50),maskInvert:bool(),threshold:num(.05,.95),softness:num(.01,.4)});
  targeted('background.reset','compositing',{});
  targeted('visual.mask','compositing',{shape:choose(['none','circle','rectangle','triangle'],true),scale:num(5,200),x:num(-100,100),y:num(-100,100),feather:num(0,100)});
  targeted('effect.apply','effects',{id:id(true),params:{type:'object',additionalProperties:{type:'number'}}},{catalogue:'elementEffects'});
  targeted('effect.remove','effects',{instanceId:id(true)});
  targeted('effect.toggle','effects',{instanceId:id(true),enabled:{...bool(),required:true}});
  targeted('effect.parameter','effects',{instanceId:id(true),property:str(80,true),value:num(-1000,1000,true),time:num(0,MAX_TIME),easing:choose(EASINGS)});
  targeted('animation.apply','animation',{id:id(true),duration:num(.05,600),easing:choose(EASINGS),loops:{type:'integer',minimum:1,maximum:30}},{catalogue:'animations'});
  targeted('animation.remove','animation',{instanceId:id(true)});
  targeted('audio.set','audio',{property:choose(Object.keys(AUDIO_RANGES),true),value:num(-100,200,true)});
  targeted('audio.fade','audio',{in:num(0,30),out:num(0,30)});
  targeted('audio.preset','audio',{id:id(true)},{catalogue:'audioPresets'});
  targeted('audio.noise_reduction','audio',{enabled:bool(),amount:num(0,100)});
  targeted('audio.compressor','audio',{enabled:bool(),threshold:num(-80,0),ratio:num(1,20),attack:num(0,.5),release:num(.01,2),makeup:num(-12,24)});
  targeted('audio.limiter','audio',{enabled:bool(),ceiling:num(-12,0)});
  targeted('audio.ducking','audio',{enabled:bool(),amount:num(0,100),attack:num(.01,2),release:num(.01,4),threshold:num(-80,0)});
  targeted('audio.mute','audio',{enabled:{...bool(),required:true}});
  targeted('keyframe.set','keyframes',{property:choose(Object.keys(KEYFRAME_RANGES),true),time:num(0,MAX_TIME,true),value:num(-360,500,true),easing:choose(EASINGS)});
  targeted('keyframe.delete','keyframes',{property:choose(Object.keys(KEYFRAME_RANGES),true),time:num(0,MAX_TIME,true)});
  targeted('keyframe.animation','keyframes',{preset:choose(['zoom_in','left_to_right','rotate','fade_out','audio_fade_out'],true),duration:num(.05,600),from:num(-360,500),to:num(-360,500),easing:choose(EASINGS)});
  add('text.add','titles',{id:id(true),text:str(160,true),start:num(0,MAX_TIME,true),duration:num(.05,MAX_TIME,true),track:track(),fontId:id(),fontSize:num(10,180),fontWeight:{type:'integer',minimum:100,maximum:900},color:color(),position:num(0,90)},{creation:true});
  targeted('text.edit','titles',{text:str(160,true)});
  targeted('text.style','titles',{fontId:id(),size:num(10,180),color:color(),position:num(0,90)});
  targeted('text.delete','titles',{}, {destructive:true});
  add('caption.style','captions',{fontId:id(),size:num(10,180),color:color(),position:num(0,90)});
  add('caption.delete','captions',{}, {destructive:true});
  targeted('transition.apply','transitions',{id:id(true),duration:num(.1,3)},{catalogue:'transitions'});
  targeted('transition.remove','transitions',{});
  add('project.rename','project',{name:str(80,true)});
  add('project.ratio','project',{value:choose(['16:9','9:16','1:1','4:5'],true)});
  add('project.favorite','project',{enabled:{...bool(),required:true}});
  // These existing actions leave the staged state or start asynchronous external
  // work. Discovery exposes them, but an AI timeline batch cannot invoke them.
  const workflows=[
    ['clip.duplicate','timeline','app.js vanessaActionAdapter: chooseTrack uses the live state'],
    ['clip.freeze','timeline','app.js createFreezeFrame: decodes a real source frame'],
    ['timeline.seek','timeline','app.js seekProject'],['timeline.select_track','timeline','app.js vanessaSelectedTrack'],['timeline.zoom','timeline','app.js state.zoom'],['timeline.snapping','timeline','app.js state.snapping'],
    ['caption.open','captions','app.js captionsPanel'],['caption.generate','captions','app.js generateSmartCaptions; authenticated speech provider'],['caption.translate','captions','app.js translateSmartCaptions; authenticated language provider'],['caption.import','captions','app.js importLocalCaptions; SRT/VTT parser'],['caption.export','captions','app.js exportCaptionSRT'],
    ['colour.lut','colour','zorifi-visual-tools.js parseCube; approximate LUT filter'],['colour.scopes','colour','zorifi-color-scopes.js analyzePixels/ZorifiColorScopesEngine'],
    ['audio.beats','audio','zorifi-audio-engine.js real decoded audio; zorifi-device-lab.js Pulse Desk'],['audio.waveform','audio','zorifi-audio-engine.js decodeWaveform'],['audio.extract','audio','app.js extractAudio'],['audio.record','audio','app.js microphone recording; user gesture/permission'],['audio.stems','audio','netlify/functions/vanessa-stems.mjs'],['audio.music_generate','generation','zorifi-music-studio.js; netlify/functions/vanessa-music.mjs'],
    ['ai.image','generation','netlify/functions/vanessa-image.mjs'],['ai.video','generation','netlify/functions/vanessa-motion.mjs and vanessa-video.mjs'],['ai.voice','generation','netlify/functions/vanessa-voice.mjs'],['ai.background','compositing','zorifi-background-cutout.js and vanessa-background.mjs'],['ai.person_cutout','compositing','zorifi-person-cutout.js; local model download'],['ai.video_enhance','generation','netlify/functions/vanessa-video-tool.mjs; configured media job'],
    ['media.import','media','app.js importFiles; device file chooser'],['media.relink','media','app.js restore/relink local files'],['overlay.layout','compositing','app.js overlay layouts'],['layer.mask_paint','compositing','zorifi-mask-painter.js'],['layer.motion_track','compositing','zorifi-advanced-editing.js estimateFrameTranslation/trackingKeyframes'],['layer.multicam','timeline','zorifi-multicam.js'],['layer.precompose','compositing','zorifi-composition-workspace.js'],['layer.null_camera','compositing','zorifi-composition-workspace.js'],
    ['project.preflight','export','zorifi-production-preflight-workspace.js; read-only local structure and native-render samples'],['project.save','project','app.js saveProject + localStorage/IndexedDB readback'],['project.duplicate','project','app.js copyProjectMedia'],['project.info','project','app.js vanessaActionAdapter'],['project.open_recent','project','app.js loadProject'],['project.versions','project','zorifi-phase11.js addVersion/validateVersion'],['history.undo','history','app.js undo'],['history.redo','history','app.js redo'],
    ['template.create','templates','app.js CreatorPlatform.createTemplate'],['template.use','templates','app.js showUseTemplate'],['template.find','templates','app.js ZorifiTemplateFeed.open'],['template.favorite','templates','app.js saveTemplates'],['creator.format','export','app.js applyCreatorFormat'],['creator.stage','project','app.js creatorSettings.workflowStage'],['export.prepare','export','app.js showExport'],['export.preset','export','app.js showExport'],['export.render','export','app.js export pipeline; actual codec/browser support'],
    ['studio.open','workspace','zorifi-device-integration.js'],['tool.create','recipes','zorifi-tool-registry.js validateRecipe; data recipes only'],['tool.apply','recipes','zorifi-tool-registry.js applyTools; renderer capability checks'],['photos.collage','photos','zorifi-photos.js; separate photo workspace']
  ];
  const providerWorkflows=new Set(['caption.generate','caption.translate','audio.stems','audio.music_generate','ai.image','ai.video','ai.voice','ai.video_enhance']);
  for(const [command,category,implementation] of workflows)add(command,category,{}, {execution:'workflow',implementation,automation:'existing-controls-only',requiresCostApproval:providerWorkflows.has(command),estimatedCost:providerWorkflows.has(command)?'provider quote required before generation':'no provider generation in this action',permission:command==='audio.record'?'explicit-microphone-consent':'authenticated-project',verification:'workflow-specific-result; opening controls is not completion',undo:command==='export.render'?'cancel-if-supported; retain project':'workflow-specific-checkpoint'});
  Object.values(definitions).forEach(Object.freeze);Object.freeze(definitions);
  function defaultCatalog(){return {filters:Object.keys(root.ZorifiVisualTools?.FILTERS||{}),elementEffects:(root.ZorifiMotionEffects?.EFFECTS||[]).map(x=>x.id),effectLibrary:root.ZorifiMotionEffects?.EFFECTS||[],animations:(root.ZorifiMotionEffects?.ANIMATIONS||[]).map(x=>x.id),audioPresets:Object.keys(root.ZorifiAudioEngine?.PRESETS||{})};}
  function catalogFor(options={}){const catalog={...defaultCatalog(),...(options.catalog||options.capabilities||{})};if(catalog.supportedCommands!==undefined&&(!Array.isArray(catalog.supportedCommands)||catalog.supportedCommands.length>200||catalog.supportedCommands.some(command=>typeof command!=='string')))fail('Invalid advertised editing commands.');return catalog;}
  const advertised=(definition,catalog)=>definition.execution!=='editor'||catalog.supportedCommands===undefined||catalog.supportedCommands.includes(definition.command);
  function schemaRule(rule){const out={...rule};delete out.required;return out;}
  function schemaForDefinition(definition,catalog){
    const params=Object.fromEntries(Object.entries(definition.parameters).map(([key,value])=>[key,schemaRule(value)]));
    if(definition.catalogue&&Array.isArray(catalog[definition.catalogue])&&catalog[definition.catalogue].length)params.id={type:'string',enum:catalog[definition.catalogue]};
    if(definition.command==='effect.apply')params.params={type:'object',properties:{},additionalProperties:{type:'number'},description:'Only exact numeric parameter names/ranges from the selected effect definition; unknown names rejected.'};
    if(definition.command==='audio.sfx'&&Array.isArray(catalog.audioTrackIds)&&catalog.audioTrackIds.length)params.track={...params.track,enum:catalog.audioTrackIds.filter(value=>Number.isSafeInteger(value)&&value>=0&&Tracks.kind(value)==='audio'),description:'Optional typed audio-layer ID. Omit to allocate a free layer automatically; track2 is text, not a second audio layer.'};
    if(definition.command==='audio.sfx'&&Array.isArray(catalog.soundEffects))params.soundId={...params.soundId,enum:params.soundId.enum.filter(id=>catalog.soundEffects.some(cue=>(typeof cue==='string'?cue:cue.id)===id))};
    return {
      type:'object',additionalProperties:false,required:['command','target','parameters'],
      properties:{
        command:{type:'string',enum:[definition.command]},
        target:definition.target?schemaRule(id()):{anyOf:[schemaRule(id()),{type:'null'}]},
        parameters:{type:'object',additionalProperties:false,properties:params,required:Object.entries(definition.parameters).filter(([,x])=>x.required).map(([key])=>key)}
      }
    };
  }
  function catalogue(options={}){const catalog=catalogFor(options);return Object.values(definitions).filter(definition=>advertised(definition,catalog)).map(definition=>({...copy(definition),schema:schemaForDefinition(definition,catalog)}));}
  function actionSchema(options={}){const catalog=catalogFor(options);return {anyOf:Object.values(definitions).filter(d=>d.execution==='editor'&&advertised(d,catalog)).map(d=>schemaForDefinition(d,catalog))};}
  function checkValue(value,rule,label){
    if(rule.type==='object'){if(!plain(value)||Object.keys(value).length>16)fail(`Invalid ${label}.`);for(const [key,item] of Object.entries(value)){if(!/^[a-zA-Z][a-zA-Z0-9]{0,47}$/.test(key)||typeof item!=='number'||!Number.isFinite(item))fail(`Invalid ${label}.${key}.`);}return;}
    if(rule.type==='number'||rule.type==='integer'){if(typeof value!=='number'||!Number.isFinite(value)||rule.type==='integer'&&!Number.isSafeInteger(value)||value<rule.minimum||value>rule.maximum)fail(`Invalid ${label}.`);return;}
    if(typeof value!==rule.type)fail(`Invalid ${label}.`);
    if(rule.type==='string'&&(value.length<(rule.minLength||0)||value.length>(rule.maxLength||10000)||rule.pattern&&!new RegExp(rule.pattern).test(value)||rule.enum&&!rule.enum.includes(value)))fail(`Invalid ${label}.`);
  }
  function resolveClip(project,action){return (project.clips||[]).find(clip=>clip.id===(action.target==='selected_clip'?project.selected:action.target));}
  function locked(project,trackId){return project.trackStates?.[trackId]?.locked===true;}
  function visual(clip){return ['video','image','text','shape','solid'].includes(clip?.type);}
  function range(value,limits,label){if(!limits||typeof value!=='number'||value<limits[0]||value>limits[1])fail(`Invalid ${label}.`);}
  function libraryItem(catalog,key,value){const list=catalog[key];return Array.isArray(list)&&list.find(item=>(typeof item==='string'?item:item.id)===value);}
  function soundEffectAsset(soundId){const cue=SFX?.byId(soundId);if(!cue)fail('The requested original sound effect is unavailable.');return {id:'zorifi-sfx-'+cue.id,name:cue.name,type:'audio',duration:cue.duration,kind:'audio',builtin:true,audioTrackId:cue.id,sfxId:cue.id,available:true};}
  const matchingSoundAsset=(asset,expected)=>Boolean(asset)&&['id','type','duration','builtin','audioTrackId','sfxId'].every(key=>asset[key]===expected[key]);
  function soundTrack(project,start,duration){const tracks=[...new Set([Tracks.id('audio',1),...project.clips.map(clip=>clip.track),...Object.keys(project.trackStates||{}).map(Number)])].filter(track=>Number.isSafeInteger(track)&&track>=0),candidates=tracks.filter(track=>Tracks.kind(track)==='audio').sort((a,b)=>Tracks.number(a)-Tracks.number(b));for(const track of candidates)if(!locked(project,track)&&!project.clips.some(clip=>clip.track===track&&start<clip.start+clip.duration-.000001&&start+duration>clip.start+.000001))return track;return Tracks.next(tracks.map(track=>({track})),'audio');}
  function soundPlacement(project,p){
    const asset=soundEffectAsset(p.soundId),visuals=project.clips.filter(clip=>['video','image','shape','solid'].includes(clip.type)&&Number.isFinite(clip.start)&&clip.start>=0&&Number.isFinite(clip.duration)&&clip.duration>0&&!project.trackStates?.[clip.track]?.hidden&&Number(clip.opacity??100)>0),end=Math.max(0,...visuals.map(clip=>clip.start+clip.duration));
    if(!visuals.some(clip=>p.start>=clip.start&&p.start<clip.start+clip.duration))fail('Place the sound effect inside visible project footage.');
    const duration=p.duration??Math.min(asset.duration,end-p.start);if(!Number.isFinite(duration)||duration<.05||duration>asset.duration+.000001||p.start+duration>end+.000001)fail('The sound effect exceeds its source or visual project duration.');
    return {asset,duration,track:p.track??soundTrack(project,p.start,duration),volume:p.volume??20};
  }
  function validateStructure(input,options={}){
    if(!plain(input)||Object.keys(input).some(key=>!['command','target','parameters'].includes(key))||typeof input.command!=='string'||!plain(input.parameters))fail('Malformed professional editing action.');
    const definition=definitions[input.command];if(!definition||definition.execution!=='editor')fail('This tool requires its separate verified workflow.');
    const action=copy(input),p=action.parameters,catalog=catalogFor(options);
    if(!advertised(definition,catalog))fail('This editing command was not advertised by the running editor.');
    if(action.command==='audio.sfx'&&Array.isArray(catalog.soundEffects)&&!catalog.soundEffects.some(cue=>(typeof cue==='string'?cue:cue.id)===p.soundId))fail('This sound cue was not advertised by the running editor.');
    if(Object.keys(p).some(key=>!Object.hasOwn(definition.parameters,key)))fail(`Unknown ${action.command} parameter.`);
    for(const [key,rule] of Object.entries(definition.parameters)){if(p[key]===undefined){if(rule.required)fail(`Missing ${action.command}.${key}.`);}else checkValue(p[key],rule,`${action.command}.${key}`);}
    if(action.target!==undefined&&action.target!==null)checkValue(action.target,id(),`${action.command}.target`);
    if(definition.target&&(typeof action.target!=='string'||!action.target))fail('A clip target is required.');
    if(definition.catalogue&&!libraryItem(catalog,definition.catalogue,p.id))fail(`The requested ${definition.catalogue} ID is unavailable.`);
    if(['clip.set','visual.adjust','audio.set','keyframe.set'].includes(action.command))range(p.value,(action.command==='visual.adjust'?VISUAL_RANGES:action.command==='audio.set'?AUDIO_RANGES:action.command==='keyframe.set'?KEYFRAME_RANGES:CLIP_RANGES)[p.property],p.property);
    if(['text.add','text.style','caption.style'].includes(action.command)&&p.fontId&&!libraryItem(catalog,'fonts',p.fontId))fail('The requested font is unavailable.');
    if(action.command==='effect.apply'){const effect=(catalog.effectLibrary||root.ZorifiMotionEffects?.EFFECTS||[]).find(x=>x.id===p.id);if(!effect?.parameters)fail('The actual effect parameter definition is unavailable.');for(const [key,value] of Object.entries(p.params||{})){const rule=Object.hasOwn(effect.parameters,key)?effect.parameters[key]:null;if(!rule||value<rule.min||value>rule.max)fail(`Invalid effect parameter ${key}.`);}}
    return action;
  }
  function validateAction(input,project,options={}){
    const action=validateStructure(input,options),p=action.parameters,definition=definitions[action.command],catalog=catalogFor(options);
    if(!Array.isArray(project?.clips)||!Array.isArray(project?.mediaAssets))fail('A real editor project is required.');
    if(action.command==='motion.edit'){const graph=root.ZorifiMotionGraph||(typeof require==='function'?require('./zorifi-motion-graph.js'):null);if(!graph)fail('The motion evaluator is unavailable.');let data;try{data=JSON.parse(p.dataJson);}catch{fail('Motion operation parameters must be valid JSON data.');}graph.apply(copy(project),{command:p.operation,target:action.target,parameters:data});return action;}
    const clip=definition.target?resolveClip(project,action):null;
    if(definition.target&&!clip)fail('The target clip does not exist.');
    if(clip&&action.command!=='clip.select'&&(locked(project,clip.track)||clip.zorifiEnding))fail('The target clip is locked or is the automatic ending.');
    if(/^visual\.|^transition\.|^effect\.|^animation\./.test(action.command)&&!visual(clip))fail('This tool requires a visual clip.');
    if(/^audio\./.test(action.command)&&!definition.creation&&!['audio','video'].includes(clip.type))fail('This tool requires video or audio media.');
    if(/^text\.(?!add)/.test(action.command)&&clip.type!=='text')fail('This tool requires a text clip.');
    if(definition.catalogue&&!libraryItem(catalog,definition.catalogue,p.id))fail(`The requested ${definition.catalogue} ID is unavailable.`);
    if(['clip.set','visual.adjust','audio.set','keyframe.set'].includes(action.command))range(p.value,(action.command==='visual.adjust'?VISUAL_RANGES:action.command==='audio.set'?AUDIO_RANGES:action.command==='keyframe.set'?KEYFRAME_RANGES:CLIP_RANGES)[p.property],p.property);
    if(['clip.set','keyframe.set','keyframe.delete'].includes(action.command)&&!['volume','audioPan','playbackRate'].includes(p.property)&&!visual(clip))fail('This property requires a visual clip.');
    if(action.command==='visual.hsl'&&!Object.keys(p).length)fail('Choose at least one HSL property.');
    if(action.command==='speed.ramp'&&(clip.type!=='video'||project.mediaAssets.find(asset=>asset.id===clip.mediaId)?.type!=='video'))fail('A speed ramp requires an actual video source.');
    if(action.command==='clip.trim'&&(p.duration>clip.duration||p.duration===clip.duration))fail('Trim duration must shorten the selected clip.');
    if(action.command==='clip.split'&&(p.time<=clip.start+.05||p.time>=clip.start+clip.duration-.05))fail('Split time must be inside the clip.');
    if(action.command==='clip.move'&&(locked(project,p.track)||Tracks.kind(p.track)!==Tracks.kind(clip.track)))fail('The destination track is locked or has the wrong kind.');
    if(action.command==='clip.place'){const api=root.ZorifiTimelineEditAPI||(typeof require==='function'?require('./zorifi-timeline-edit-api.js'):null);if(!api)fail('The native placement service is unavailable.');api.placeClip(copy(project),{clipId:clip.id,...p});}
    if(action.command.startsWith('background.')){const api=root.ZorifiBackgroundCutout||(typeof require==='function'?require('./zorifi-background-cutout.js'):null);if(!api)fail('The native background service is unavailable.');if(action.command==='background.configure'){if(!Object.keys(p).length)fail('Choose background refinement settings.');api.configure(copy(clip),p);}else api.reset(copy(clip));}
    if(action.command==='audio.fade'&&(!Object.keys(p).length||(p.in||0)>clip.duration||(p.out||0)>clip.duration))fail('Audio fades must fit the selected clip.');
    if(action.command==='transition.apply'&&(p.duration??.6)>clip.duration)fail('The transition is longer than the selected clip.');
    if(action.command==='animation.apply'&&p.duration!==undefined&&p.duration>clip.duration)fail('The animation is longer than the selected clip.');
    if(['keyframe.set','keyframe.delete','effect.parameter'].includes(action.command)&&p.time!==undefined&&(p.time<clip.start||p.time>clip.start+clip.duration))fail('The keyframe must be inside the clip.');
    if(['effect.remove','effect.toggle','effect.parameter'].includes(action.command)&&!(clip.effectStack||[]).some(x=>x.id===p.instanceId))fail('The effect instance does not exist.');
    if(action.command==='animation.remove'&&!(clip.animations||[]).some(x=>x.id===p.instanceId))fail('The animation instance does not exist.');
    if(action.command==='effect.apply'||action.command==='effect.parameter'){
      const effectId=action.command==='effect.apply'?p.id:clip.effectStack.find(x=>x.id===p.instanceId).effectId;
      const effect=(catalog.effectLibrary||root.ZorifiMotionEffects?.EFFECTS||[]).find(x=>x.id===effectId);
      if(!effect?.parameters)fail('The actual effect parameter definition is unavailable.');
      const values=action.command==='effect.apply'?(p.params||{}):{[p.property]:p.value};
      for(const [key,value] of Object.entries(values)){const rule=Object.hasOwn(effect.parameters,key)?effect.parameters[key]:null;if(!rule||value<rule.min||value>rule.max)fail(`Invalid effect parameter ${key}.`);}
    }
    if((action.command==='text.style'||action.command==='caption.style')&&!Object.keys(p).length)fail('Choose at least one text style property.');
    if(['text.add','text.style','caption.style'].includes(action.command)&&p.fontId&&!libraryItem(catalog,'fonts',p.fontId))fail('The requested font is unavailable.');
    if(action.command==='caption.style'||action.command==='caption.delete'){const targets=project.clips.filter(x=>x.autoCaption);if(!targets.length||targets.some(x=>locked(project,x.track)))fail('Generated captions are unavailable or locked.');}
    if(definition.creation){if(project.clips.some(x=>x.id===p.id))fail('New clip IDs must be unique.');const kind=action.command==='text.add'?'text':action.command==='audio.sfx'||project.mediaAssets.find(x=>x.id===p.mediaId)?.type==='audio'?'audio':'video';if(p.track!==undefined&&(locked(project,p.track)||Tracks.kind(p.track)!==kind))fail('The destination track is locked or has the wrong kind.');
      if(action.command==='clip.add'){const asset=project.mediaAssets.find(x=>x.id===p.mediaId);if(!asset||!['video','image','audio'].includes(asset.type)||!(asset.url||asset.builtin||asset.available===true))fail('The source media is unavailable.');if(asset.type==='image'&&((p.sourceStart||0)!==0||(p.playbackRate??1)!==1))fail('Still images use source start zero and normal playback speed.');if(asset.type!=='image'&&(!Number.isFinite(asset.duration)||asset.duration<=0||(p.sourceStart||0)+p.duration*(p.playbackRate||1)>asset.duration+.025))fail('The clip exceeds its source media.');}
      if(action.command==='audio.sfx'){const placement=soundPlacement(project,p),assets=project.mediaAssets.filter(asset=>asset.id===placement.asset.id);if(locked(project,placement.track)||Tracks.kind(placement.track)!=='audio')fail('The destination audio track is locked or has the wrong kind.');if(assets.length>1||assets.length===1&&!matchingSoundAsset(assets[0],placement.asset))fail('A conflicting source occupies the original sound-effect identity.');Object.assign(p,{duration:placement.duration,track:placement.track,volume:placement.volume});}
    }
    if((action.command==='clip.set'||action.command==='audio.set')&&p.property==='playbackRate'){const graph=root.ZorifiMotionGraph||(typeof require==='function'?require('./zorifi-motion-graph.js'):null);graph.apply(copy(project),{command:'layer.set',target:clip.id,parameters:{playbackRate:p.value}});}
    return action;
  }
  function validatePlan(actions,project,options={}){if(!Array.isArray(actions)||!actions.length||actions.length>(options.maxActions||MAX_ACTIONS))fail(`Use between 1 and ${options.maxActions||MAX_ACTIONS} actions.`);return actions.map(action=>validateStructure(action,options));}
  function applyCreation(project,input,options={}){
    const action=validateAction(input,project,options),p=action.parameters;if(!definitions[action.command].creation)fail('This is not a clip creation action.');
    if(action.command==='audio.sfx'){const expected=soundEffectAsset(p.soundId),asset=project.mediaAssets.find(item=>item.id===expected.id)||expected;if(!project.mediaAssets.includes(asset))project.mediaAssets.push(asset);const clip={id:p.id,type:'audio',name:asset.name||expected.name,mediaId:asset.id,start:p.start,duration:p.duration,track:p.track,sourceStart:0,playbackRate:1,volume:p.volume,opacity:100,audioFadeIn:Math.min(.01,p.duration/4),audioFadeOut:Math.min(.12,p.duration/4),soundEffect:true,sfxId:p.soundId,audioEffects:{role:'sfx'},createdByVanessa:true};project.clips.push(clip);project.selected=clip.id;return {status:'SUCCESS',clipId:clip.id,mediaId:asset.id,message:`Added ${clip.name} as an editable sound-effect clip.`};}
    const catalog=catalogFor(options),asset=action.command==='clip.add'?project.mediaAssets.find(x=>x.id===p.mediaId):null,type=asset?.type==='audio'?'audio':asset?'video':'text';
    const trackId=p.track??Tracks.id(type==='text'?'text':type==='audio'?'audio':'video',1);if(locked(project,trackId))fail('The destination track is locked.');
    const clip={id:p.id,type,name:asset?.name||p.text,start:p.start,duration:p.duration,track:trackId,opacity:100,volume:p.volume??(asset?.type==='image'?0:100),playbackRate:p.playbackRate??1,createdByVanessa:true};
    if(asset)Object.assign(clip,{mediaId:asset.id,sourceStart:p.sourceStart??0,scale:100,positionX:0,positionY:0,rotation:0,fit:p.fit||'contain',blendMode:'normal',localFile:Boolean(asset.localFile)});
    else{const fonts=catalog.fonts||[],font=fonts.find(x=>x.id===(p.fontId||'modern'));if(!font||typeof font==='string'||typeof font.family!=='string')fail('The actual font definition is unavailable.');Object.assign(clip,{fontId:font.id,fontFamily:font.family,fontSize:p.fontSize??44,fontWeight:p.fontWeight??700,color:p.color||'#ffffff',align:'center',style:'default',subtitle:'',bottom:p.position??20,letterSpacing:'-.045em',background:'transparent'});}
    project.clips.push(clip);project.selected=clip.id;return {status:'SUCCESS',clipId:clip.id,message:`Added ${clip.name}.`};
  }
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),near=(a,b)=>Math.abs(Number(a)-Number(b))<.00001;
  function verifyAction(action,before,after,options={}){
    const p=action.parameters||{},old=resolveClip(before,action),clip=resolveClip(after,action),command=action.command;
    const yes=condition=>{if(!condition)fail(`The editor did not verify ${command}.`);return true;};
    if(command==='motion.edit'){const graph=root.ZorifiMotionGraph||(typeof require==='function'?require('./zorifi-motion-graph.js'):null),expected=copy(before);graph.apply(expected,{command:p.operation,target:action.target,parameters:JSON.parse(p.dataJson)});return yes(same(expected.clips,after.clips)&&expected.selected===after.selected&&(p.operation!=='project.settings'||['frameWidth','frameHeight','ratio','duration','currentProject','creatorSettings'].every(key=>same(expected[key],after[key]))));}
    if(command==='audio.sfx'){const expected=soundPlacement(before,p),added=after.clips.find(item=>item.id===p.id),asset=after.mediaAssets.find(item=>item.id===expected.asset.id),hadSource=before.mediaAssets.some(item=>item.id===expected.asset.id);return yes(!before.clips.some(item=>item.id===p.id)&&after.clips.length===before.clips.length+1&&before.clips.every(item=>same(item,after.clips.find(next=>next.id===item.id)))&&after.mediaAssets.length===before.mediaAssets.length+(hadSource?0:1)&&before.mediaAssets.every(item=>same(item,after.mediaAssets.find(next=>next.id===item.id)))&&matchingSoundAsset(asset,expected.asset)&&added?.type==='audio'&&added.name===(asset.name||expected.asset.name)&&added.mediaId===expected.asset.id&&added.soundEffect===true&&added.sfxId===p.soundId&&added.audioEffects?.role==='sfx'&&near(added.start,p.start)&&near(added.duration,expected.duration)&&added.track===expected.track&&near(added.volume,expected.volume)&&near(added.sourceStart,0)&&near(added.playbackRate,1)&&near(added.audioFadeIn,Math.min(.01,expected.duration/4))&&near(added.audioFadeOut,Math.min(.12,expected.duration/4))&&after.selected===p.id);}
    if(definitions[command]?.creation){const added=after.clips.find(x=>x.id===p.id);return yes(!before.clips.some(x=>x.id===p.id)&&after.clips.length===before.clips.length+1&&added&&near(added.start,p.start)&&near(added.duration,p.duration)&&(command==='text.add'?added.name===p.text:added.mediaId===p.mediaId));}
    if(command==='clip.select')return yes(after.selected===old?.id);
    if(command==='clip.delete'||command==='clip.ripple_delete'){const expected=copy(before),api=root.ZorifiTimelineEditAPI||(typeof require==='function'?require('./zorifi-timeline-edit-api.js'):null);api.deleteClip(expected,{clipId:old.id,ripple:command==='clip.ripple_delete'});return yes(same(expected.clips,after.clips));}if(command==='text.delete')return yes(old&&!after.clips.some(x=>x.id===old.id)&&after.clips.length===before.clips.length-1);
    if(command==='clip.split'){const right=after.clips.find(x=>x.type===old.type&&x.mediaId===old.mediaId&&!before.clips.some(y=>y.id===x.id)&&near(x.start,p.time)),expected=copy(before),api=root.ZorifiTimelineEditAPI||(typeof require==='function'?require('./zorifi-timeline-edit-api.js'):null);if(!right)return yes(false);api.splitClip(expected,{clipId:old.id,time:p.time,id:right.id});return yes(same(expected.clips,after.clips));}
    if(command==='clip.trim'){const expected=copy(before),api=root.ZorifiTimelineEditAPI||(typeof require==='function'?require('./zorifi-timeline-edit-api.js'):null);api.trimClip(expected,{clipId:old.id,...p});return yes(same(expected.clips,after.clips));}
    if(command==='clip.move'){const expected=copy(before),api=root.ZorifiTimelineEditAPI||(typeof require==='function'?require('./zorifi-timeline-edit-api.js'):null);api.moveClip(expected,{clipId:old.id,...p});return yes(same(expected.clips,after.clips));}
    if(command==='clip.place'){const expected=copy(before),api=root.ZorifiTimelineEditAPI||(typeof require==='function'?require('./zorifi-timeline-edit-api.js'):null);api.placeClip(expected,{clipId:old.id,...p});return yes(same(expected.clips,after.clips)&&after.selected===old.id);}
    if(command.startsWith('background.')){const expected=copy(old),api=root.ZorifiBackgroundCutout||(typeof require==='function'?require('./zorifi-background-cutout.js'):null);command==='background.configure'?api.configure(expected,p):api.reset(expected);return yes(same(expected,clip));}
    if(command==='clip.set'||command==='audio.set'){if(p.property==='playbackRate'){const graph=root.ZorifiMotionGraph||(typeof require==='function'?require('./zorifi-motion-graph.js'):null),expected=copy(before);graph.apply(expected,{command:'layer.set',target:old.id,parameters:{playbackRate:p.value}});const actual=copy(after.clips);for(const c of actual)if(c.id===old.id)delete c.speed;return yes(same(expected.clips.map(c=>{delete c.speed;return c;}),actual));}return yes(clip&&near(clip[p.property],p.value));}
    if(command==='visual.adjust')return yes(near(clip?.visualEffects?.adjustments?.[p.property],p.value));
    if(command==='visual.hsl')return yes(clip&&Object.entries(p).every(([key,value])=>near(clip.visualEffects?.hsl?.[key],value)));
    if(command==='visual.grade')return yes(clip?.visualEffects?.grading?.[p.zone]?.color===p.color&&near(clip.visualEffects.grading[p.zone].intensity,p.intensity));
    if(command==='speed.ramp'){const expected=copy(before),A=root.ZorifiAdvancedEditing||(typeof require==='function'?(require('./zorifi-advanced-editing.js'),root.ZorifiAdvancedEditing):null),captions=root.ZorifiPhase8||(typeof require==='function'?require('./zorifi-phase8.js'):null);A.setSpeedRamp(expected.clips.find(c=>c.id===old.id),p.preset);captions.syncLinkedCaptions(before.clips,expected.clips);return yes(same(expected.clips,after.clips));}
    if(command==='visual.filter')return yes(clip?.visualEffects?.filter?.id===p.id&&near(clip.visualEffects.filter.intensity,p.intensity??100));
    if(command==='visual.remove_filter')return yes(clip?.visualEffects?.filter?.id==='none');
    if(command==='visual.effect')return yes(clip?.clipEffects?.includes(p.id));
    if(command==='visual.remove_effect')return yes(clip&&!clip.clipEffects?.includes(p.id));
    if(command==='visual.chroma')return yes(clip&&clip.chromaKey===(p.enabled!==false)&&clip.chromaColor===(p.color||old.chromaColor||'#00ff00')&&near(clip.chromaTolerance,p.tolerance??38)&&near(clip.chromaSoftness,p.softness??18)&&near(clip.chromaSpill,p.spill??45)&&near(clip.chromaShadow??0,p.shadow??old.chromaShadow??0));
    if(command==='visual.mask')return yes(clip?.maskShape===p.shape&&near(clip.maskScale,p.scale??100)&&near(clip.maskX,p.x??0)&&near(clip.maskY,p.y??0)&&near(clip.maskFeather,p.feather??0));
    if(command==='effect.apply'){const added=(clip?.effectStack||[]).filter(x=>!(old.effectStack||[]).some(y=>y.id===x.id));return yes(added.length===1&&added[0].effectId===p.id&&Object.entries(p.params||{}).every(([key,v])=>near(added[0].params[key],v)));}
    if(command==='effect.remove')return yes(clip&&!(clip.effectStack||[]).some(x=>x.id===p.instanceId));
    if(command==='effect.toggle')return yes(clip?.effectStack?.find(x=>x.id===p.instanceId)?.enabled===p.enabled);
    if(command==='effect.parameter')return yes(near(clip?.effectStack?.find(x=>x.id===p.instanceId)?.params?.[p.property],p.value)&&(p.time===undefined||clip.keyframes?.[`fx:${p.instanceId}:${p.property}`]?.some(x=>near(x.time,p.time)&&near(x.value,p.value))));
    if(command==='animation.apply')return yes((clip?.animations||[]).length===(old.animations||[]).length+1&&(clip.animations||[]).some(x=>x.animationId===p.id&&!old.animations?.some(y=>y.id===x.id))&&Object.keys(clip.keyframes||{}).length>0);
    if(command==='animation.remove')return yes(clip&&!(clip.animations||[]).some(x=>x.id===p.instanceId));
    if(command==='audio.fade')return yes(clip&&Object.entries(p).every(([key,v])=>near(clip[key==='in'?'audioFadeIn':'audioFadeOut'],v)));
    if(command==='audio.mute')return yes(clip?.audioEffects?.muted===p.enabled);
    if(command==='audio.preset')return yes(clip?.audioEffects&&clip.audioPreset===p.id);
    if(command==='audio.noise_reduction')return yes(clip?.audioEffects?.noise?.enabled===(p.enabled!==false)&&near(clip.audioEffects.noise.amount,p.amount??65));
    if(['audio.compressor','audio.limiter','audio.ducking'].includes(command)){const section=clip?.audioEffects?.[command.split('.')[1]];return yes(section&&section.enabled===(p.enabled!==false)&&Object.entries(p).filter(([k])=>k!=='enabled').every(([k,v])=>near(section[k],v)));}
    if(command==='keyframe.set')return yes(clip?.keyframes?.[p.property]?.some(x=>near(x.time,p.time)&&near(x.value,p.value)));
    if(command==='keyframe.delete')return yes(clip&&!clip.keyframes?.[p.property]?.some(x=>Math.abs(x.time-p.time)<.06));
    if(command==='keyframe.animation')return yes(clip&&Object.values(clip.keyframes||{}).flat().length>=2&&!same(old.keyframes,clip.keyframes));
    if(command==='text.edit')return yes(clip?.name===p.text);
    if(command==='text.style'||command==='caption.style'){const targets=command==='text.style'?[clip]:after.clips.filter(x=>x.autoCaption);return yes(targets.length&&targets.every(x=>x&&(!p.fontId||x.fontId===p.fontId)&&(p.size===undefined||near(x.fontSize,p.size))&&(!p.color||x.color===p.color)&&(p.position===undefined||near(x.bottom,p.position))));}
    if(command==='caption.delete')return yes(!after.clips.some(x=>x.autoCaption));
    if(command==='transition.apply')return yes(clip?.transition===p.id&&near(clip.transitionDuration,p.duration??.6));
    if(command==='transition.remove')return yes(clip&&clip.transition==null&&clip.transitionDuration===undefined);
    if(command==='project.rename')return yes(after.currentProject===p.name);
    if(command==='project.ratio')return yes(String(after.ratio).replaceAll(' ','').replace('/',':')===p.value);
    if(command==='project.favorite')return yes(after.favorite===p.enabled);
    fail('No verified editor postcondition is registered for this action.');
  }
  function validateScope(actions,project,{targetIds,range}={}){
    if(!targetIds&&!range)return true;const targets=targetIds?new Set(targetIds):null,clips=new Map((project.clips||[]).map(clip=>[clip.id,copy(clip)]));
    if(targets&&!targets.size)fail('Select the section to fix, or give a timeline time containing media.');
    const inside=clip=>!range||clip.start>=range[0]-.001&&clip.start+clip.duration<=range[1]+.001;
    for(const action of actions){const definition=definitions[action.command],p=action.parameters,clip=clips.get(action.target);
      if(action.command==='motion.edit'){if(p.operation==='project.settings')fail('Project settings affect the whole composition outside the selected section.');const graph=root.ZorifiMotionGraph||(typeof require==='function'?require('./zorifi-motion-graph.js'):null),trial={...project,clips:[...clips.values()].map(copy)};graph.apply(trial,{command:p.operation,target:action.target,parameters:JSON.parse(p.dataJson)});const changed=[...clips.values()].filter(old=>!same(old,trial.clips.find(next=>next.id===old.id)));if(changed.some(old=>!inside(old)||targets&&!targets.has(old.id))||trial.clips.some(next=>!clips.has(next.id)&&(targets||!inside(next))))fail('The motion edit changes layers outside the requested section.');clips.clear();for(const next of trial.clips)clips.set(next.id,next);continue;}
      if(action.command==='clip.place'){const trial={...project,clips:[...clips.values()].map(copy)},api=root.ZorifiTimelineEditAPI||(typeof require==='function'?require('./zorifi-timeline-edit-api.js'):null);api.placeClip(trial,{clipId:clip?.id,...p});const changed=[...clips.values()].filter(old=>!same(old,trial.clips.find(next=>next.id===old.id)));if(changed.some(old=>!inside(old)||targets&&!targets.has(old.id))||trial.clips.some(next=>!inside(next)&&changed.some(old=>old.id===next.id)))fail('Placement would move or overwrite material outside the requested section.');clips.clear();for(const next of trial.clips)clips.set(next.id,next);continue;}
      if(definition?.creation){const placement=action.command==='audio.sfx'?soundPlacement({...project,clips:[...clips.values()]},p):null,duration=placement?.duration??p.duration;if(targets||!inside({start:p.start,duration}))fail('The proposal adds material outside the requested section.');const type=action.command==='audio.sfx'?'audio':action.command==='text.add'?'text':project.mediaAssets?.find(asset=>asset.id===p.mediaId)?.type==='audio'?'audio':'video';clips.set(p.id,{id:p.id,type,start:p.start,duration,track:p.track??placement?.track??Tracks.id(type,1)});continue;}
      if(!definition?.target||!clip||targets&&!targets.has(clip.id))fail('The proposal changes material outside the requested section.');
      if(action.command==='clip.split'&&range&&Math.abs(p.time-range[1])<.001&&clip.start>=range[0]&&clip.start<range[1]&&clip.start+clip.duration>range[1]){clip.duration=p.time-clip.start;continue;}
      if(action.command==='clip.select'&&range&&clip.start<range[1]&&clip.start+clip.duration>range[0])continue;
      if(!inside(clip)||action.command==='clip.move'&&!inside({start:p.start,duration:clip.duration}))fail('Split at the section boundary before changing a clip that extends outside it.');
      if(action.command==='clip.trim')clip.duration=p.duration;
      if(action.command==='clip.move')clip.start=p.start;
      if(['clip.delete','clip.ripple_delete','text.delete'].includes(action.command)){if(action.command==='clip.ripple_delete')fail('Ripple deletion could move material outside the requested section.');clips.delete(clip.id);}
    }return true;
  }
  return Object.freeze({VERSION,MAX_ACTIONS,DEFINITIONS:definitions,CLIP_RANGES,VISUAL_RANGES,AUDIO_RANGES,KEYFRAME_RANGES,catalogue,actionSchema,validateStructure,validateAction,validatePlan,applyCreation,verifyAction,resolveClip,validateScope,soundEffectAsset});
});
