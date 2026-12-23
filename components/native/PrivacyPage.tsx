import {Section} from '../Layout'
import {SiteHeader,SiteFooter} from '../site/SiteChrome'
import type {NativeRouteProps} from './registry'
import {PolicyText} from './PolicyText'
import {uiStringsFor} from '@/lib/ui-strings'
import type {PageContent} from '@/lib/content'
type TableData=NonNullable<PageContent['sections'][number]['table']>
function DataTable({table}:{table:TableData}){
 return <div className="ss-scroll"><table><caption>{table.caption}</caption><thead><tr>{table.columns.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{table.rows.map((r,i)=><tr key={i}>{r.cells.map((x,j)=>j?<td key={j}>{x}</td>:<th key={j} scope="row">{x}</th>)}</tr>)}</tbody></table></div>
}
export default function PrivacyPage({config,route,content:c}:NativeRouteProps){const u=uiStringsFor(config.language);return <><SiteHeader config={config} currentPath={route.path}/><main className="policy Privacy" id="main"><article>
<Section level={1} title={c.h1} lead={c.heroText} band className="ss-inner-top"/>
{c.sections.map((s,i)=><Section key={s.id} id={s.id} title={s.title} band={i%2===0}><PolicyText text={s.body}/>
{s.items?.map(item=><div key={item.title}><h3>{item.title}</h3><PolicyText text={item.body || ''}/></div>)}
{s.table?<DataTable table={s.table}/>:null}</Section>)}
<Section><a href="/">{u.editorHome}</a></Section></article></main><SiteFooter config={config}/></>}
