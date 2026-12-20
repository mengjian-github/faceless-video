import {Section} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {PolicyText} from './PolicyText'
import {uiStringsFor} from '@/lib/ui-strings'
export default function TermsPage({config,route,content:c}:NativeRouteProps){const u=uiStringsFor(config.language);return <><SiteHeader config={config} currentPath={route.path}/><main className="policy Terms" id="main"><article>
<Section level={1} title={c.h1} lead={c.heroText} band className="ss-inner-top"><nav className="clauseIndex">{c.sections.map(s=><a key={s.id} href={'#'+s.id}>{s.title}</a>)}</nav></Section>
{c.sections.map(s=><Section key={s.id} id={s.id} title={s.title}><PolicyText text={s.body}/></Section>)}
<Section><a href="/">{u.editorHome}</a></Section></article></main><SiteFooter config={config}/></>}
