import {Section,Faq,Closing,Points,inline} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {uiStringsFor} from '@/lib/ui-strings'
import Editor from './Editor'
export default function HomePage({config,route,content:c}:NativeRouteProps){const u=uiStringsFor(config.language);return <><SiteHeader config={config} currentPath={route.path}/><main id="main"><section id="editor" aria-labelledby="editor-title" className="ss-hero ss-lines ss-inner-top"><div className="ss-hero-head"><div><h1 id="editor-title">{c.h1}</h1><p className="ss-lead">Make a faceless video from a script you already wrote, without filming yourself.</p></div></div><div className="ss-hero-tool"><Editor u={u}/></div></section><div className="ss-lines short-answer"><p>{inline(c.heroText)}</p></div>
<Section title="Screen walkthroughs: show the action, then the result" band>
  <p>For a faceless video tutorial, record one change a viewer can check. Here, a blank line separates “Plan the route.” from “Pack the bags.” Watch what happens when we select <strong>Split into scenes</strong>: the scene count changes to two.</p>
</Section>
<Section title="Original recording and captioned cut">
  <p>Both silent clips show the same six seconds. Pause near the start to compare the script, then look for <strong>Scenes (2)</strong> after the scroll. The second video is the editor export.</p>
  <div className="ss-grid">
    <figure className="ss-stack">
      <figcaption><strong>Original</strong> · Script and scene list</figcaption>
      <video controls playsInline preload="none" width="288" poster="/original.jpg" src="/walk.webm" aria-label="Original screen recording: splitting two paragraphs into scenes" />
    </figure>
    <figure className="ss-stack">
      <figcaption><strong>Captioned cut</strong> · Two timed instructions</figcaption>
      <video controls playsInline preload="none" width="288" poster="/scene5.jpg" src="/cut.webm" aria-label="Captioned export: Split the script. Check both scenes." />
    </figure>
  </div>
</Section>
<Section title="Try it with your own recording" band>
  <div className="ss-scroll">
    <table>
      <thead><tr><th scope="col">Time</th><th scope="col">Script</th><th scope="col">On screen</th></tr></thead>
      <tbody>
        <tr><th scope="row" className="time-label">0–2 s</th><td>Split the script.</td><td>“Plan the route.” and “Pack the bags.” appear as separate paragraphs.</td></tr>
        <tr><th scope="row" className="time-label">2–6 s</th><td>Check both scenes.</td><td>The recording scrolls to <strong>Scenes (2)</strong> and holds on the two entries.</td></tr>
      </tbody>
    </table>
  </div>
  <details className="ss-faq-item"><summary>How to make faceless TikTok videos from a screen recording</summary><div className="ss-faq-answer">
  <p>Show one action and give viewers time to check the result. Here’s how the two captions line up with the 9:16 cut above.</p>
  <ol className="steps">
    <li><strong>Paste your script</strong><p>Copy the two caption paragraphs, not the travel plans in the recording:</p><p>Split the script.<br /><br />Check both scenes.</p></li>
    <li><strong>Match each scene</strong><p>Use Choose files to import your screen clips together, then select Split into scenes. Open each scene and pick its recording under Visual for this scene.</p></li>
    <li><strong>Time the change</strong><p>Adjust each scene’s duration in seconds. We used the same file twice: 2 seconds for the action, then 4 seconds for the result. Set Clip start offset to 2 in the second scene so the recording continues instead of restarting.</p></li>
  </ol>
  <p>Check that the frame is <strong>9:16</strong>, then select <strong>Preview</strong>. Export and download the video. Play it on mute. Can you read each caption before it changes and count both scenes before the video ends?</p>
  <p><a href="#film">Add your script in the editor</a></p>
  <p>Making a faceless vertical Short instead? Follow the worked example in <a href="/youtube-shorts/">How to Make Faceless YouTube Shorts</a>.</p>
  <small>Updated <time dateTime="2026-12-18">December 18, 2026</time></small></div></details>
</Section>
{(()=>{const s=c.sections.find(s=>s.id==='shoot-for-the-cut');if(!s)return null;const items=s.items as unknown as (string|{title?:string;body?:string})[]|undefined;return <Section id={s.id} title={s.title}><p>{inline(s.body)}</p><div className="ss-grid"><Points items={(items||[]).map(it=>typeof it==='string'?{text:it}:{title:it.title,text:it.body})}/><figure className="ss-stack"><img src="/images/plug.png" alt="A cable plug curves into the upper part of a vertical frame, leaving the lower part clear." width={480} height={640} loading="lazy"/><figcaption>Framing sketch: the action stays high, the lower frame stays clear for captions.</figcaption></figure></div></Section>})()}
<Section><div className="ss-faq">{c.sections.filter(s=>s.id!=='shoot-for-the-cut').map(s=><details className="ss-faq-item" key={s.id} id={s.id}><summary>{s.title}</summary><div className="ss-faq-answer"><p>{inline(s.body)}</p>{s.steps&&<ol className="steps">{s.steps.map((text,j)=><li key={j}><strong>{text.title}</strong><p>{inline(text.body)}</p></li>)}</ol>}{s.items&&<Points items={(s.items as unknown as (string|{title?:string;body?:string})[]).map(it=>typeof it==='string'?{text:it}:{title:it.title,text:it.body})}/>}</div></details>)}</div></Section>
{c.faq?.length?<Section title={u.faqTitle}><Faq items={c.faq}/></Section>:null}<Closing title="Ready to make your first cut?" action={<a className="ss-primary" href="#film">Add your script</a>}/></main><SiteFooter config={config}/></>}
