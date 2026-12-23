import {HeroTool,Section,Faq,Cards,Closing,inline} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {uiStringsFor} from '@/lib/ui-strings'
import Editor from './Editor'

type Item={title?:string;body?:string}

/** The "Shape the scenes" cards' equal-width gallery; each item is one card. */
function Gallery({items}:{items:readonly unknown[]}) {
  const list=items as Item[]
  return <Cards>{list.map((item,i)=><div key={i}>{item.title?<h3>{inline(item.title)}</h3>:null}{item.body?<p>{inline(item.body)}</p>:null}</div>)}</Cards>
}

/** The /reddit-story-video/ guide: the same editor, preset for pasted Reddit story text. */
export default function RedditStoryVideoPage({config,route,content:c}:NativeRouteProps){
  const u=uiStringsFor(config.language)
  const action=<a className="ss-primary" href="#editor">Paste your Reddit story</a>
  return <><SiteHeader config={config} currentPath={route.path}/><main id="main">
  <HeroTool title={c.h1} id="editor" intro={c.heroText} className="ss-inner-top"><Editor u={u}/></HeroTool>
  {c.sections.map(s=>{
    const items=s.items as unknown as Item[]|undefined
    return <Section key={s.id} id={s.id} title={s.title}>
      {s.body?<p>{inline(s.body)}</p>:null}
      {items?.length?<Gallery items={items}/>:null}
    </Section>
  })}
  <Section id="related" title="Keep going">
    <p>This guide starts from a story's text. If you start from photos and a recorded voice track instead, follow the <a href="/youtube-shorts/">faceless YouTube Shorts</a> guide; and before paying for generated clips, read what a <a href="/free-ai-anime-video-generator/">free AI anime video generator</a> actually gives you. Any other cut starts from the <a href="/">faceless video maker</a> on the home page.</p>
  </Section>
  {c.lastUpdated||route.lastModified?<p className="ss-hint"><time dateTime={c.lastUpdated??route.lastModified}>{`Last updated on ${c.lastUpdated??route.lastModified}`}</time></p>:null}
  {c.faq?.length?<Section title={u.faqTitle}><Faq items={c.faq}/></Section>:null}
  <Closing title="Paste your Reddit story" action={action}/>
  </main><SiteFooter config={config}/></>
}
