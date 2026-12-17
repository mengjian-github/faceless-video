import {chromium,webkit} from 'playwright'
import fs from 'node:fs/promises'
import path from 'node:path'
const {SHIPSITE_URL:base,SHIPSITE_BROWSER:engine,SHIPSITE_FIXTURES:manifest}=process.env
const browser=await ({chromium,webkit}[engine]).launch()
const controls=[],downloads=[],realInput=[],overflow=[],consoleErrors=[],failedRequests=[]
const result={controls,downloads,realInput,overflow,consoleErrors,failedRequests}
function check(name,ok,detail=''){controls.push({name,ok:!!ok,detail});if(!ok)throw Error(name+': '+detail)}
async function page(phone=false){
 const p=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},isMobile:phone,hasTouch:phone})
 if(phone)await p.addInitScript(()=>{delete Navigator.prototype.gpu})
 p.on('console',m=>{if(m.type()==='error'&&!/\[Report Only\]|delivered in report-only mode/i.test(m.text()))consoleErrors.push(m.text())})
 p.on('pageerror',e=>consoleErrors.push(e.message))
 const record=(r,s)=>{if(new URL(r.url()).origin===new URL(base).origin)failedRequests.push([r.url(),s])}
 p.on('requestfailed',r=>record(r,r.failure()?.errorText));p.on('response',r=>{if(r.status()>=400)record(r,r.status())})
 await p.goto(base);await p.waitForTimeout(700);return p
}
async function width(p){if(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth))overflow.push(p.url())}
async function save(p,name,seconds,timeout=90000,withAudio=true){
 await p.click('[data-tool-primary]');await p.waitForSelector('[data-download]',{timeout});const event=p.waitForEvent('download',{timeout});await p.click('[data-download]');const dl=await event
 const bytes=await fs.readFile(await dl.path());const type=bytes.toString('ascii',4,8)==='ftyp'?'mp4':bytes.readUInt32BE()===0x1a45dfa3?'webm':''
 const ok=bytes.length>2000&&type!=='';downloads.push({name,type,bytes:bytes.length,ok});check('video bytes',ok)
 const metadata=await p.evaluate(async()=>{const v=document.createElement('video');v.muted=true;v.playsInline=true;v.src=document.querySelector('[data-download]').href;await new Promise((res,rej)=>{v.onloadeddata=res;v.onerror=()=>rej(Error('cannot decode'))});if(!isFinite(v.duration)){v.currentTime=1e5;await new Promise(r=>v.onseeked=r)}return [v.videoWidth,v.videoHeight,v.duration]})
 check(name+' dimensions and duration',metadata[0]===720&&metadata[1]===1280&&Math.abs(metadata[2]-seconds)<1.5,metadata.join(' / '))
 if(name!=='story'&&engine==='chromium'){
  const peak=await p.evaluate(async()=>{
   const ctx=new AudioContext()
   try{
    const response=await fetch(document.querySelector('[data-download]').href)
    let audio
    try{audio=await ctx.decodeAudioData(await response.arrayBuffer())}catch{return 0}
    let max=0
    for(let ch=0;ch<audio.numberOfChannels;ch++){
     const samples=audio.getChannelData(ch)
     for(let i=0;i<Math.min(audio.sampleRate*5,samples.length);i++)max=Math.max(max,Math.abs(samples[i]))
    }
    return max
   }finally{await ctx.close()}
  })
  check(name+' decoded audio',withAudio?(peak>0.005&&peak<1):(peak<0.005),String(peak))
 }
 const again=p.waitForEvent('download');await p.click('[data-download]');check('download again',bytes.equals(await fs.readFile(await (await again).path())))
}
function tone(){const b=Buffer.alloc(44+44100*24);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(44100,24);b.writeUInt32LE(88200,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);for(let i=44;i<b.length;i+=2)b.writeInt16LE(Math.sin(i*.03)*10000,i);return {name:'Notes.wav',mimeType:'audio/wav',buffer:b}}
try{
 if(engine==='chromium'&&manifest){const m=JSON.parse(await fs.readFile(manifest,'utf8')),p=await page();const assignments=m.assignments.filter(a=>a.tool==='cut');const file=k=>path.join(process.cwd(),m.dir,m.fixtures[assignments.find(a=>a.input===k).fixture].file)
 const story=await fs.readFile(file('script'),'utf8'),t=Date.now();const record={tool:'cut',fixtures:assignments.map(a=>a.fixture),ok:false,finished:false,seconds:0};realInput.push(record)
 await p.fill('#script',story);await p.setInputFiles('#media',file('media'));await p.waitForSelector('.assets [data-media]',{timeout:120000});await p.click('[data-tool-primary]');await p.waitForSelector('canvas');const n=await p.locator('[data-scene]').count();check('story split',n>5,String(n));check('first visual',await p.locator('[data-scene] select').first().inputValue());const seconds=Number(await p.locator('.monitor input[type=range]').getAttribute('max'));check('story duration',seconds>30,String(seconds));
 if(seconds<465)await save(p,'story',seconds,480000);else{await p.click('[data-tool-primary]');let last=-1;while(Date.now()-t<475000){await p.waitForTimeout(5000);const current=await p.locator('progress').evaluate(e=>e.value);if(current<=last)throw Error('story stalled');last=current}record.detail=`${n} scenes, export at ${last}s of ${seconds}s`;await p.click('.monitor button')}
 Object.assign(record,{ok:true,finished:seconds<465,seconds:(Date.now()-t)/1000});await p.close()}
 for(const phone of engine==='chromium'?[false,true]:[false]){
 const p=await page(phone);await width(p);const script=p.locator('#script'),primary=p.locator('[data-tool-primary]');await primary.evaluate(b=>b.click());check('missing script',await p.locator('[role=alert]').first().isVisible());await p.click('#sample');check('sample',await script.inputValue());await script.fill('Gather loose cables.\n\nUnplug unused chargers.\n\nTie each coil loosely.\n\nClip leads under the desk.');await primary.click();const scenes=p.locator('[data-scene]');check('four scenes',await scenes.count()===4);const first=scenes.first();await first.locator('[data-move-down]').click();check('move down',(await first.innerText()).includes('Unplug'));await scenes.nth(1).locator('button').nth(1).click();check('move up',(await first.innerText()).includes('Gather'))
 for(const row of await scenes.all())await row.locator('input[type=number]').first().fill('5');await p.selectOption('#ratio','1:1');check('square',await p.locator('canvas').evaluate(e=>e.width===e.height));await p.selectOption('#ratio','16:9');await p.selectOption('#ratio','9:16');await first.locator('summary').click();await first.locator('textarea').fill('Gather the cables.');await first.locator('details input[type=number]').first().fill('0.2');await first.locator('details input[type=number]').last().fill('0.1');await first.locator('input[type=checkbox]').click();await first.locator('summary').click();await scenes.nth(1).locator('.jump').click();check('scene jump',(await p.locator('output').innerText()).startsWith('5.0'));
 await p.setInputFiles('#media',tone());await p.waitForSelector('.assets button');await p.click('.options summary');await p.selectOption('#resolution','1080');check('full HD',await p.locator('canvas').evaluate(e=>e.width===1080));await p.selectOption('#resolution','720');await p.fill('.settings input:not([type])','Desk');for(const color of await p.locator('.settings input[type=color]').all())await color.evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))},(await color.inputValue())==='#ffffff'?'#fffbee':'#154740');for(const slider of await p.locator('.settings input[type=range]').all()){await slider.press('Home');await slider.press('ArrowRight');check('level',Number(await slider.inputValue())===.01);await slider.press('End')}
 for(const id of ['#music','#voice']){await p.selectOption(id,'Notes.wav');check(id,await p.inputValue(id)==='Notes.wav');await p.selectOption(id,'')}
 await p.click('.options summary');await first.locator('summary').click();await first.locator('select').last().selectOption('Notes.wav');await first.locator('summary').click();await first.locator('.jump').click();
 const play=p.locator('.monitor button').first(),seek=p.locator('.monitor input[type=range]');await play.click();await p.waitForTimeout(1000);check('play',Number(await seek.inputValue())>0&&/pause/i.test(await play.innerText()));await play.click();const paused=await seek.inputValue();await p.waitForTimeout(300);check('pause',paused===await seek.inputValue()&&/^Preview$/.test(await play.innerText())&&await play.getAttribute("aria-pressed")==="false");await seek.press('Home');check('seek',Number(await seek.inputValue())===0);await p.locator('.monitor button').nth(1).click();await primary.click();await p.waitForSelector('progress');await p.click('.monitor button');await save(p,phone?'phone':'desktop',20);if(phone){await p.click('.assets button');await save(p,'phone silent',20,90000,false)}await width(p);if(!phone)for(const selector of ['#script','canvas','.monitor input','#ratio','.options summary','[data-download]'])check('fold '+selector,await p.locator(selector).evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));await first.locator('button').last().click();check('remove',await scenes.count()===3);await p.click('.options button');check('reset',!(await script.inputValue()));
 for(const route of ['privacy','terms','cookies','refund','pricing','contact']){await p.goto(new URL('/'+route+'/',base).href);await p.waitForTimeout(400);await width(p);if(route==='pricing'){await p.locator('.period button').last().click();check('annual',await p.locator('.period button').last().getAttribute('aria-pressed')==='true');await p.locator('.period button').first().click()}}
 await p.fill('[name=email]','verify@example.com');await p.fill('[name=message]','Editor verification: please disregard this automatic contact check.');await p.click('form[data-shipsite-contact] button');await p.waitForFunction(()=>/sent|saved|received|thank/i.test(document.querySelector('[data-shipsite-status]').textContent));check('contact',true);await p.close()
 }
}catch(e){console.error(e);controls.push({name:'flow',ok:false,detail:e.message.slice(0,300)})}finally{await browser.close();console.log('VERIFY_LIVE '+JSON.stringify(result));if(controls.some(c=>!c.ok)||overflow.length||consoleErrors.length||failedRequests.length)process.exitCode=1}
