import {HeroTool,Section,Faq,Cards,Closing,inline} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {uiStringsFor} from '@/lib/ui-strings'
import {DataTable} from './DataTable'
import Editor from './Editor'

type Item={title?:string;body?:string}

/** The item cards' equal-width gallery; each item is one card with its heading and its body. */
function Gallery({items}:{items:readonly unknown[]}) {
  const list=items as Item[]
  return <Cards>{list.map((item,i)=><div key={i}>{item.title?<h3>{inline(item.title)}</h3>:null}{item.body?<p>{inline(item.body)}</p>:null}</div>)}</Cards>
}

/** The /free-ai-anime-video-generator/ guide: the same editor, for a pasted script plus your own images. */
export default function AiAnimePage({config,route,content:c}:NativeRouteProps){
  const u=uiStringsFor(config.language)
  const cta=c.ctas?.[0]
  const actionHref=cta?.href ?? '#editor'
  return <><SiteHeader config={config} currentPath={route.path}/><main id="main">
  <HeroTool title={c.h1} id="editor" intro={c.heroText} className="ss-inner-top"><Editor u={u}/></HeroTool>
  {c.sections.map(s=>{
    const items=s.items as unknown as Item[]|undefined
    return <Section key={s.id} id={s.id} title={s.title} band={s.id==='script-plus-images'}>
      {s.body?s.body.split('\n\n').map((part,j)=><p key={j}>{inline(part)}</p>):null}
      {s.steps?<ol className="steps">{s.steps.map((step,j)=><li key={j}><strong>{step.title}</strong><p>{inline(step.body)}</p></li>)}</ol>:null}
      {s.table?<DataTable table={s.table}/>:null}
      {items?.length?<Gallery items={items}/>:null}
    </Section>
  })}
  <Section id="related" title="Keep going">
    <p>The guides above compare generators; the editor on this page finishes videos. Start from a story's text in the <a href="/reddit-story-video/">Reddit story video maker</a> guide, or from photos plus a voice track in the <a href="/youtube-shorts/">faceless YouTube Shorts</a> guide — every route ends in the same editor.</p>
    {c.lastUpdated||route.lastModified?<p className="ss-hint"><time dateTime={c.lastUpdated??route.lastModified}>{`Last updated on ${c.lastUpdated??route.lastModified}`}</time></p>:null}
  </Section>
  {c.faq?.length?<Section title={u.faqTitle}><Faq items={c.faq}/></Section>:null}
  <Closing title={cta?.label ?? 'Add your script'} action={<a className="ss-primary" href={actionHref}>{cta?.label ?? 'Add your script'}</a>}/>
  </main><SiteFooter config={config}/></>
}
