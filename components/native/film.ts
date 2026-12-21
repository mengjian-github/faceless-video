export type Scene = {text:string;seconds:number;asset:string;start:number;offset:number;fade:boolean;voice:string}
export type Media = {name:string;url:string;file:File;image?:HTMLImageElement;video?:HTMLVideoElement;audio?:AudioBuffer}
export type Cut = { scenes:Scene[]; media:Media[]; music:string; narration:string; bed:number; speech:number; ink:string; ground:string; brand:string }
/** Why an export ended: 'load' = the encoding script/wasm never loaded; 'run' =
 * it loaded and then threw (recorder error, empty output, muxing); 'cancel' =
 * the visitor cancelled. 'empty' and 'unsupported' are typed input branches. */
export type FilmError='load'|'run'|'cancel'|'empty'|'unsupported'
export const cancelSymbol=Symbol.for('film.cancel')
export const lengthOf=(cut:Cut)=>cut.scenes.reduce((sum,s)=>sum+s.seconds,0)
export function locate(cut:Cut,time:number){
 let index=0, start=0
 while(index<cut.scenes.length-1 && start+cut.scenes[index].seconds<=time){start+=cut.scenes[index++].seconds}
 return {index,scene:cut.scenes[index],local:time-start}
}
export async function load(file:File, ctx:AudioContext):Promise<Media>{
 const url=URL.createObjectURL(file), base={file,name:file.name,url}
 try{
 if(file.type.startsWith('image/')){const image=new Image(); image.src=url; await image.decode(); return {...base,image}}
 if(file.type.startsWith('video/')){
 const video=document.createElement('video'); video.muted=true;video.playsInline=true;video.preload='auto';
 await new Promise<void>((ok,no)=>{video.onloadeddata=()=>ok();video.onerror=no; video.src=url;video.load()});
 if(!video.videoWidth)throw Error()
 const audio=await file.arrayBuffer().then(b=>ctx.decodeAudioData(b)).catch(()=>undefined)
 return {...base,video,audio}
 }
 const audio=await ctx.decodeAudioData(await file.arrayBuffer());return {...base,audio}
 }catch(e){URL.revokeObjectURL(url);throw e}
}
function lines(c:CanvasRenderingContext2D,text:string,max:number){
 const result:string[]=[];let row=''
 for(const word of text.trim().split(/\s+/)){
 if(c.measureText(row+' '+word).width>max && row){result.push(row);row=''}
 if(row)row+=' '
 for(const char of word){if(c.measureText(row+char).width>max && row){result.push(row);row=''} row+=char}
 }if(row)result.push(row);return result
}
export function draw(canvas:HTMLCanvasElement,cut:Cut,time:number,running=false){
 const {scene:s,index,local:t}=locate(cut,time); if(!s)return
 const c=canvas.getContext('2d')!,{width:w,height:h}=canvas,m=Math.min(w,h),progress=Math.min(1,t/s.seconds)
 c.fillStyle=cut.ground;c.fillRect(0,0,w,h)
 const asset=cut.media.find(a=>a.name===s.asset),source=asset?.image||asset?.video,v=asset?.video
 if(source){
 if(v){const pos=Math.min(v.duration-.04,s.offset+t);if(Math.abs(v.currentTime-pos)>.22&&!v.seeking)v.currentTime=Math.max(0,pos);if(running&&v.paused&&!v.ended)void v.play().catch(()=>{})}
 const sw=v?.videoWidth||source.width,sh=v?.videoHeight||source.height,scale=Math.max(w/sw,h/sh)*(v?1:1+.08*progress)
 if(sw&&sh)c.drawImage(source,(w-sw*scale)/2,(h-sh*scale)/2,sw*scale,sh*scale)
 }else{
 c.save(); c.translate(w*(index%2?.14:.88),h*(.26+progress*.3));c.rotate(index+progress*.7);c.lineWidth=m*.042;c.strokeStyle=cut.ink;c.globalAlpha=.16
 for(let i=1;i<=15;i++){c.beginPath();c.ellipse(0,0,m*i*.094,m*i*.066,0,0,2*Math.PI);c.stroke()}
 c.restore()
 }
 if(t>=s.start){
 const size=m*(w>h?.082:.071);c.font=`bold ${size}px Arial, sans-serif`;c.textAlign='center';c.textBaseline='middle'
 const rows=lines(c,s.text,w*.82),pages=Math.ceil(rows.length/3),page=Math.min(pages-1,Math.floor((t-s.start)/(s.seconds-s.start)*pages)),part=rows.slice(page*3,page*3+3)
 const step=size*1.24,center=source?h*.74:h*.5
 part.forEach((line,i)=>{const y=center+(i-(part.length-1)/2)*step,box=c.measureText(line).width+size*.7;if(source){c.fillStyle=cut.ground;c.fillRect((w-box)/2,y-step/2,box,step+1)}c.fillStyle=cut.ink;c.fillText(line,w/2,y+size*.04)})
 }
 if(cut.brand){c.font=`bold ${m*.04}px Arial`;c.textAlign='left';c.fillStyle=cut.ink;c.fillText(cut.brand,w*.07,h*.09,w*.85)}
 if(s.fade){c.globalAlpha=1-Math.min(1,t*5,(s.seconds-t)*5);c.fillStyle='#000';c.fillRect(0,0,w,h);c.globalAlpha=1}
}
export function runFilm(canvas:HTMLCanvasElement,cut:Cut,ctx:AudioContext,from:number,exporting:boolean,tick:(t:number)=>void,finish:(blob?:Blob)=>void,fail:(reason?:FilmError,cause?:unknown)=>void){
 const end=lengthOf(cut)
 const offline=exporting&&typeof VideoEncoder!=='undefined'
 const mimeType=exporting&&!offline&&typeof MediaRecorder!=='undefined'&&typeof canvas.captureStream==='function' ? ['video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/webm;codecs=vp8,opus','video/mp4','video/webm'].find(m=>MediaRecorder.isTypeSupported(m)):undefined
 if(exporting&&(offline||!mimeType)){
  const controller=new AbortController(),signal=controller.signal
  // A failure of import('./portable') itself (script, wasm or chunk never arrived)
  // is a load failure: the module never ran, and only that rejection is treated as
  // one — a bare import() rejection carries no custom field, so it is split here
  // by structure, never by message or inferred field. Once the module is loaded,
  // any throw from portable(), from the recorded file, or the abort that user
  // cancelled is an execution failure, never reported as a load failure.
  void (async()=>{
   let mod:typeof import('./portable')
   try{mod=await import('./portable')}catch(cause){if(!signal.aborted)fail('load',cause);return}
   if(signal.aborted)return
   try{const blob=await mod.portable(canvas,cut,tick,signal);if(!signal.aborted)finish(blob)}
   catch(cause){
    if(signal.aborted){fail('cancel',cause);return}
    const reason:FilmError=(cause as {name?:string}|null)?.name==='AbortError'?'cancel':(cause as {film?:FilmError}|null)?.film==='load'?'load':'run'
    fail(reason,cause)
   }
  })()
  return ()=>controller.abort()
 }
 const dest=exporting?ctx.createMediaStreamDestination():null,master=ctx.createDynamicsCompressor(),sources:AudioBufferSourceNode[]=[]
 master.threshold.value=-6;master.ratio.value=14;master.connect(dest??ctx.destination)
 let recorder:MediaRecorder|undefined,stream:MediaStream|undefined,frame=0,cancelled=false,ended=false
 const parts:Blob[]=[]
 function stop(abort=true){cancelled=abort;ended=true;cancelAnimationFrame(frame);sources.forEach(s=>s.stop());master.disconnect();cut.media.forEach(a=>a.video?.pause());if(recorder&&recorder.state!=='inactive')recorder.stop();else if(!abort)finish();stream?.getTracks().forEach(t=>t.stop())}
 draw(canvas,cut,from)
 if(exporting&&mimeType&&dest){
 stream=canvas.captureStream(30);stream.addTrack(dest.stream.getAudioTracks()[0]);recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:4200000});
 recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};recorder.onstop=()=>{if(!cancelled){if(!parts.length){fail('empty');return}
 const blob=new Blob(parts,{type:mimeType.split(';')[0]})
 if(blob.type==='video/webm')void import('@fix-webm-duration/fix').then(m=>m.fixWebmDuration(blob,end*1000,{logger:false})).catch(()=>blob).then(movie=>{if(!cancelled)finish(movie)})
 else finish(blob)}};recorder.onerror=()=>{stop();fail('run')};recorder.start(500)
 }
 const base=ctx.currentTime
 function add(name:string,start:number,span:number,level:number,loop=false,offset=0){
 const buffer=cut.media.find(x=>x.name===name)?.audio;if(!buffer||start+span<=from||!level)return
 const at=Math.max(0,from-start),pos=offset+at;if(!loop&&pos>=buffer.duration)return
 const node=ctx.createBufferSource(),gain=ctx.createGain();node.buffer=buffer;node.loop=loop;gain.gain.value=level;node.connect(gain).connect(master);node.start(base+Math.max(0,start-from),pos%buffer.duration,span-at);sources.push(node)
 }
 add(cut.music,0,end,cut.bed,true);add(cut.narration,0,end,cut.speech);let pos=0
 for(const s of cut.scenes){add(s.asset,pos,s.seconds,1,false,s.offset);add(s.voice,pos,s.seconds,cut.speech);pos+=s.seconds}
 let last=-1
 function update(){if(ended)return;const t=Math.min(end,from+ctx.currentTime-base);const {index,scene}=locate(cut,t);if(last!==index){cut.media.forEach(a=>{if(a.name!==scene.asset)a.video?.pause()});last=index}
 draw(canvas,cut,t,true);tick(t);if(t>=end)stop(false);else frame=requestAnimationFrame(update)}
 update();return ()=>stop()
}
