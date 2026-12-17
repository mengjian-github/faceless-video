// Approved policy prose is plain text with the occasional [label](/path/) or
// [label](https://host/) link; render those as anchors, never raw HTML.
export function PolicyText({text}:{text:string}){return <>{String(text).split(/(\[[^\]]+\]\((?:\/|https:\/\/)[^)]*\))/).map((part,j)=>{const m=part.match(/^\[([^\]]+)\]\((\/[^)]*|https:\/\/[^)]*)\)$/);return m?<a key={j} href={m[2]}>{m[1]}</a>:part})}</>}
