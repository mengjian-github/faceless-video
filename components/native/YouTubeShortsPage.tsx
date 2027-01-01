import {HeroTool,Section,Faq,Cards,Closing,inline} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {uiStringsFor} from '@/lib/ui-strings'
import {DataTable} from './DataTable'
import Editor from './Editor'

type Item={title?:string;body?:string}

/** The worked galleries' equal-width cards; each item is one card with its heading and its body. */
function Gallery({items}:{items:readonly unknown[]}) {
  const list=items as Item[]
  return <Cards>{list.map((item,i)=><div key={i}>{item.title?<h3>{inline(item.title)}</h3>:null}{item.body?<p>{inline(item.body)}</p>:null}</div>)}</Cards>
}

export default function YouTubeShortsPage({config,route,content:c}:NativeRouteProps){
  const u=uiStringsFor(config.language)
  const cta=c.ctas?.[0]
  const actionHref=cta?.href ?? '#film'
  return <><SiteHeader config={config} currentPath={route.path}/><main id="main">
  <HeroTool title={c.h1} id="editor" intro={c.heroText} className="ss-inner-top"><Editor u={u}/></HeroTool>
  {c.sections.map(s=>{
    const items=s.items as unknown as Item[]|undefined
    return <Section key={s.id} id={s.id} title={s.title} band={s.id==='worked-example'}>
      {s.body?s.body.split('\n\n').map((part,j)=><p key={j}>{inline(part)}</p>):null}
      {s.steps?<ol className="steps plans">{s.steps.map((step,j)=><li key={j}><h3>{step.title}</h3><p>{inline(step.body)}</p></li>)}</ol>:null}
      {s.table?<DataTable table={s.table}/>:null}
      {items?.length?<Gallery items={items}/>:null}
    </Section>
  })}
  <Section id="related" title="Next routes through this editor">
    <p>This guide is one way to use the editor: open the <a href="/">faceless video maker</a> on the home page for any cut, and see what the cloud plans add on <a href="/pricing/">Pricing</a>. If you are weighing AI-generated anime clips against a finished video, read the guide to what a <a href="/free-ai-anime-video-generator/">free AI anime video generator</a> actually gives you. And when your starting point is a Reddit post's text rather than photos, the <a href="/reddit-story-video/">Reddit story video maker</a> guide walks that path. And when the lesson is a landscape deck of slides with your own narration, the guide to <a href="/training-videos/">training videos</a> walks that route scene by scene. Arrived here from a search for a free AI text to video tool? The <a href="/ai/">AI text to video</a> page shows a measured export and says plainly what the editor does not generate.</p>
    {c.lastUpdated?<p className="ss-hint"><time dateTime={c.lastUpdated}>{`Last updated on ${c.lastUpdated}`}</time></p>:null}
  </Section>
  {c.faq?.length?<Section title={u.faqTitle}><Faq items={c.faq}/></Section>:null}
  <Closing title={cta?.label ?? 'Add your script'} action={<a className="ss-primary" href={actionHref}>{cta?.label ?? 'Add your script'}</a>}/>
  </main><SiteFooter config={config}/></>
}
