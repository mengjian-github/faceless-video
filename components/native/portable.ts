import {ArrayBufferTarget,Muxer} from 'webm-muxer'
import {draw,locate,lengthOf,type Cut} from './film'

// Offline export: render every frame ahead of wall-clock time so a long script
// does not record in real time. WebCodecs encodes the canvas directly (fast);
// the audio bed is mixed once in an OfflineAudioContext.
export async function portable(canvas:HTMLCanvasElement,cut:Cut,tick:(n:number)=>void,signal:AbortSignal){
 const duration=lengthOf(cut),fps=15,rate=48000
 const sound=cut.media.some(a=>a.audio&&[cut.music,cut.narration,...cut.scenes.flatMap(s=>[s.asset,s.voice])].includes(a.name))
 const mux=new Muxer({target:new ArrayBufferTarget(),video:{codec:'V_VP8',width:canvas.width,height:canvas.height,frameRate:fps},audio:sound?{codec:'A_OPUS',sampleRate:rate,numberOfChannels:2}:undefined,firstTimestampBehavior:'offset'})
 let mix:AudioBuffer|undefined,audio:AudioEncoder|undefined,error:unknown
 if(sound){
  const ctx=new OfflineAudioContext(2,Math.ceil(duration*rate),rate),master=ctx.createDynamicsCompressor()
  master.threshold.value=-6;master.ratio.value=14;master.connect(ctx.destination)
  function add(name:string,at:number,length:number,level:number,loop=false,offset=0){
   const buffer=cut.media.find(m=>m.name===name)?.audio;if(!buffer||offset>=buffer.duration)return
   const node=ctx.createBufferSource(),gain=ctx.createGain();node.buffer=buffer;node.loop=loop;gain.gain.value=level;node.connect(gain).connect(master);node.start(at,offset,length)
  }
  add(cut.music,0,duration,cut.bed,true);add(cut.narration,0,duration,cut.speech);let pos=0
  for(const s of cut.scenes){add(s.asset,pos,s.seconds,1,false,s.offset);add(s.voice,pos,s.seconds,cut.speech);pos+=s.seconds}
  mix=await ctx.startRendering();signal.throwIfAborted()
  audio=new AudioEncoder({output:(chunk,meta)=>mux.addAudioChunk(chunk,meta),error:e=>{error=e}})
  audio.configure({codec:'opus',sampleRate:rate,numberOfChannels:2,bitrate:128000})
 }
 const video=new VideoEncoder({output:(chunk,meta)=>mux.addVideoChunk(chunk,meta),error:e=>{error=e}})
 video.configure({codec:'vp8',width:canvas.width,height:canvas.height,bitrate:2_500_000,framerate:fps,latencyMode:'quality'})
 const frameUs=Math.round(1e6/fps)
 let sample=0
 try{
  for(let i=0;i<Math.ceil(duration*fps);i++){
   signal.throwIfAborted();if(error)throw error
   const t=i/fps,{scene,local}=locate(cut,t),clip=cut.media.find(m=>m.name===scene.asset)?.video
   if(clip){
    const at=Math.max(0,Math.min(clip.duration-.04,scene.offset+local))
    if(Math.abs(clip.currentTime-at)>.01)await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('seek')),5000);clip.onseeked=()=>{clearTimeout(timer);resolve()};clip.currentTime=at})
   }
   draw(canvas,cut,t)
   const frame=new VideoFrame(canvas,{timestamp:Math.round(t*1e6),duration:frameUs})
   video.encode(frame,{keyFrame:i%30===0});frame.close()
   if(video.encodeQueueSize>8)await new Promise<void>(resolve=>{const h=()=>{if(video.encodeQueueSize<=4){video.removeEventListener('dequeue',h);resolve()}};video.addEventListener('dequeue',h)})
   if(mix&&audio)while(sample<mix.length&&sample<(i+1)*rate/fps){
    const n=Math.min(960,mix.length-sample),data=new Float32Array(n*2)
    for(let c=0;c<2;c++)data.set(mix.getChannelData(c).subarray(sample,sample+n),c*n)
    const block=new AudioData({data,format:'f32-planar',sampleRate:rate,numberOfChannels:2,numberOfFrames:n,timestamp:Math.round(sample*1e6/rate)})
    audio.encode(block);block.close();sample+=n
   }
   tick(t);if(i%4===0)await new Promise(r=>setTimeout(r,0))
  }
  await video.flush();await audio?.flush();if(error)throw error
  mux.finalize();return new Blob([mux.target.buffer],{type:'video/webm'})
 }finally{if(video.state!=='closed')video.close();if(audio&&audio.state!=='closed')audio.close()}
}
