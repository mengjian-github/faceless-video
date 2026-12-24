'use client'
import { usePathname } from 'next/navigation'
import { AccountArea } from '../AccountArea'
import { Header, Footer } from '../Layout'
import type {NativeRouteProps} from '../native/registry'
import {uiStringsFor} from '@/lib/ui-strings'
type Chrome = Pick<NativeRouteProps,'config'> & {currentPath?:string}
function Brand({config}:Chrome){return <a href="/" className="brand">{config.brandLogo&&<img width="36" height="36" alt="" src={config.brandLogo}/>}{config.brandName}</a>}
export function SiteHeader({config,currentPath}:Chrome){
 const t=uiStringsFor(config.language)
 const pathname=usePathname()
 const here=(pathname||currentPath||'/').replace(/\/?$/,'/')
 const link=(l:{label:string;href:string})=><a key={l.href} href={l.href} aria-current={here===l.href.replace(/\/?$/,'/')?'page':undefined}>{l.label}</a>
 // The guide pages share the header's one second-level menu so the row keeps
 // its compact, conventional shape: Pricing on the row, the guides in "Guides".
 const guides=config.nav.filter(l=>l.href!=='/pricing/')
 const row=config.nav.filter(l=>l.href==='/pricing/')
 return <><a className="skip" href="#main">{t.skipToContent}</a><Header actions={<AccountArea labels={{signIn:t.googleLogin}} />} brand={<Brand config={config}/>} menuLabel={t.menu} links={row.map(link)} group={guides.length?{label:t.guidesNav,links:guides.map(link)}:undefined}/></>
}
export function SiteFooter({config}:Chrome){return <Footer smallprint={config.footerNote}><Brand config={config}/>{config.footerGroups?.map(g=><nav key={g.title} aria-label={g.title}><strong>{g.title}</strong>{g.links.map(l=><a key={l.href} href={l.href}>{l.label}</a>)}</nav>)}</Footer>}
