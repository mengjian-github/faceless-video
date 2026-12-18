import {HeroTool,Section,Faq,Closing,Points,inline} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {uiStringsFor} from '@/lib/ui-strings'
import Editor from './Editor'
export default function HomePage({config,route,content:c}:NativeRouteProps){const u=uiStringsFor(config.language);return <><SiteHeader config={config} currentPath={route.path}/><main id="main"><HeroTool title={c.h1} id="editor"><Editor u={u}/></HeroTool><div className="ss-lines short-answer"><p>{inline(c.heroText)}</p></div>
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
  <ol className="steps">
    <li><strong>Paste your script</strong><p>Leave a blank line between captions. For this cut, the first paragraph is “Split the script.” and the second is “Check both scenes.”</p></li>
    <li><strong>Match each scene</strong><p>Use Choose files to import your screen clips, then select Split into scenes. Open each scene and pick its recording under Visual for this scene.</p></li>
    <li><strong>Time the change</strong><p>Adjust each scene’s duration in seconds. We used the same file twice: 2 seconds for the action, then 4 seconds for the result. Set Clip start offset to 2 in the second scene so the recording continues instead of restarting.</p></li>
  </ol>
  <p>Select <strong>Preview</strong> and check that the result stays visible long enough to read.</p>
  <p><a href="#film">Add your script in the editor</a></p>
  <small>Updated <time dateTime="2026-12-18">December 18, 2026</time></small>
</Section>
{c.sections.map((s,i)=><Section key={s.id} id={s.id} title={s.title} band={i%2!==0}><p>{inline(s.body)}</p>{s.steps&&<ol className="steps">{s.steps.map((text,j)=><li key={j}><strong>{text.title}</strong><p>{inline(text.body)}</p></li>)}</ol>}{s.items&&<Points items={(s.items as unknown as (string|{title?:string;body?:string})[]).map(it=>typeof it==='string'?{text:it}:{title:it.title,text:it.body})}/>}</Section>)}
{c.faq?.length?<Section title={u.faqTitle}><Faq items={c.faq}/></Section>:null}<Closing title="Ready to make your first cut?" action={<a className="ss-primary" href="#film">Add your script</a>}/></main><SiteFooter config={config}/></>}
