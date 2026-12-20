import {Section} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {PolicyText} from './PolicyText'
import {uiStringsFor} from '@/lib/ui-strings'
export default function CookiesPage({config,route,content:c}:NativeRouteProps){const u=uiStringsFor(config.language);return <><SiteHeader config={config} currentPath={route.path}/><main className="policy Cookies" id="main"><article>
<Section level={1} title={c.h1} lead={c.heroText} band className="ss-inner-top"/>
<Section><div className="storage">{c.sections.map(s=><article key={s.id} id={s.id}><h2>{s.title}</h2><PolicyText text={s.body}/>{s.items?.map(item=><div key={item.title}><h3>{item.title}</h3><p><PolicyText text={item.body}/></p></div>)}</article>)}</div></Section>
<Section><a href="/">{u.editorHome}</a></Section></article></main><SiteFooter config={config}/></>}
