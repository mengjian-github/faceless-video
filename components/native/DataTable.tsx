import {inline} from '../Layout'
import type {PageTable} from '@/lib/content'

/** One content-section table: the kit's data-table look, scrolling on a phone inside its own .ss-scroll frame. */
export function DataTable({table}:{table:PageTable}){
  return <div className="ss-scroll"><table className="data-table">
    {table.caption?<caption>{inline(table.caption)}</caption>:null}
    <thead><tr>{table.columns.map(col=><th key={col} scope="col">{inline(col)}</th>)}</tr></thead>
    <tbody>{table.rows.map((row,i)=><tr key={i}>{row.cells.map((cell,j)=><td key={j}>{inline(cell)}</td>)}</tr>)}</tbody>
  </table></div>
}
