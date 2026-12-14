import {useState} from 'react'
import {Data,Space,labels,ledger} from './model'
import {Plus,Minus,Move,MapPin} from 'lucide-react'
export function Lot({d,select,editing}:{d:Data,select:(s:Space)=>void,editing:boolean}){
const [zoom,Z]=useState(1),[filter,F]=useState(-1)
const {status,active}=ledger(d)
const counts=labels.map((_,i)=>d.spaces.filter(s=>status(s)===i).length)
return <div className="lot">
<div className="toolbar"><MapPin size={18}/> Pompano Beach <span className="grow"/><button aria-label="Zoom out" onClick={()=>Z(Math.max(.6,zoom-.2))}><Minus/></button><button onClick={()=>Z(1)}>{Math.round(zoom*100)}%</button><button aria-label="Zoom in" onClick={()=>Z(Math.min(2,zoom+.2))}><Plus/></button></div>
<div className="viewport"><div className="plan" style={{width:900*zoom,height:1520*zoom}}>
<svg viewBox="0 0 900 1520" width="100%" height="100%" aria-hidden>
<path d="M20 20 H880 V1350 H730 V1500 H20Z" stroke="#617889" strokeWidth="3" fill="#233b50"/>
<path d="M215 1260V92H640V1090M215 1260H565V1375H890" fill="none" stroke="#678095" strokeWidth="3" strokeDasharray="20 18"/>
<g fill="#bcd0df" fontSize="35"><text x="199" y="600">↕</text><text x="624" y="600">↕</text><text x="405" y="105">↔</text><text x="377" y="1270">↔</text></g>
<text x="744" y="1415" fill="#ffd584" fontWeight="bold" fontSize="22">← Entrance</text></svg>
{d.spaces.map(s=>{const i=status(s);return <button key={s.id} className={'bay s'+i} style={{left:s.x*100+'%',top:s.y*100+'%',transform:'translate(-50%,-50%) rotate('+s.angle+'deg) scale('+zoom+')',opacity:filter<0||filter===i?1:.22,width:s.id>=105&&s.id<=112?74:100}} aria-label={'Space '+s.id+' '+labels[i]} title={labels[i]} onClick={()=>select(s)}>{s.id}</button>})}
</div></div>
<aside><h2>{editing?'Edit layout':'Lot overview'}</h2><strong className="big">{active.length} / 130</strong> occupied
<div className="strip">{counts.map((n,i)=><i key={i} className={'s'+i} style={{flex:n}}/>)}</div>
{labels.map((l,i)=><button key={l} className={'row '+(filter===i?'chosen':'')} onClick={()=>F(filter===i?-1:i)}><i className={'dot s'+i}/>{l}<span className="grow"/>{counts[i]}</button>)}
<p><Move size={16}/> Pan by scrolling or swiping. {editing?'Choose a number to adjust its position.':'Select a space to view or assign it.'}</p>
<button onClick={()=>document.querySelector('.viewport')?.scrollTo({top:1520*zoom,left:900*zoom})}>Find entrance</button></aside></div>
}