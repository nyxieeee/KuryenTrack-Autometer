import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { num, total } from './data';

export function Panel({title,action,children,className=''}:{title:string;action?:ReactNode;children:ReactNode;className?:string}) {
  return <section className={'panel '+className}><header className="panel-head"><h2>{title}</h2>{action}</header>{children}</section>;
}

export function DataTable({headers,rows}:{headers:readonly string[];rows:readonly (readonly ReactNode[])[]}) {
  return <div className="table-wrap" tabIndex={0} role="region" aria-label={headers.join(', ')}>
    <table><thead><tr>{headers.map(header=><th scope="col" key={header}>{header}</th>)}</tr></thead>
    <tbody>{rows.length?rows.map((row,i)=><tr key={i}>{row.map((cell,j)=>j===0?<th scope="row" key={j}>{cell}</th>:<td key={j}>{cell}</td>)}</tr>):<tr><td colSpan={headers.length}>No records match these filters.</td></tr>}</tbody></table></div>;
}

export function Register({rows}:{rows:readonly (readonly [string,ReactNode])[]}) {
  return <dl className="register">{rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export function Gauge({label,value,unit,max,range}:{label:string;value:number|null;unit:string;max:number;range?:readonly [number,number]}) {
  const pivot=117;
  const point=(angle:number,radius:number)=>[110+Math.sin(angle*Math.PI/180)*radius,pivot-Math.cos(angle*Math.PI/180)*radius];
  const [lx,ly]=point(-65,80), [rx,ry]=point(65,80);
  const angle=(measurement:number)=>-65+130*Math.max(0,Math.min(1,measurement/max));
  const formattedRange=range?.map(num);
  const display=formattedRange ? (formattedRange[0]===formattedRange[1]?formattedRange[0]:formattedRange.join('–')) :
    value===null?'Unavailable':num(value);
  const needles=range ? (range[0]===range[1]?[range[0]]:range) : value===null?[]:[value];
  const divisions=max===300||max===12?6:max===1||max===80?4:5;
  const minor=divisions*5;
  const readout=display+(display==='Unavailable'||!unit?'':' '+unit);
  return <div className="gauge" role="img" aria-label={label+': '+readout+(range?' across households':'')+(value!==null&&value>max?' · Outside dial scale':'')}>
    <svg viewBox="0 0 220 151" aria-hidden="true">
      {[7,213].flatMap(x=>[7,144].map(y=><g key={x+':'+y}><circle cx={x} cy={y} r="3" fill="#aaa48e"/><path d={`M${x-1.5} ${y+1}l3 -2`} stroke="#686b5c"/></g>))}
      <text x="110" y="16" className="gauge-title">{label}</text>
      <path d={`M${lx} ${ly}A80 80 0 0 1 ${rx} ${ry}`} fill="none" stroke="#a9a18b" strokeWidth="2"/>
      {Array.from({length:minor+1},(_,i)=>{
        const angle=-65+130*i/minor;
        const [x,y]=point(angle,80),[a,b]=point(angle,i%5===0?68:74),[tx,ty]=point(angle,58);
        return <g key={i}><line x1={x} y1={y} x2={a} y2={b} stroke="#29473c" strokeWidth={i%5===0?1.7:1}/>
          {i%5===0&&<text className="gauge-scale-label" x={tx} y={ty}>{num(max*i/minor)}</text>}</g>;
      })}
      <text x="110" y="94" className="gauge-unit">{unit||'PF'}</text>
      {needles.map((measurement,index)=><line key={index} x1="110" y1={pivot} x2="110" y2={pivot-73}
        stroke={range&&index===0?'#8c6335':'#a53627'} strokeWidth={range?1.8:2.7}
        className="gauge-needle" style={{transform:`rotate(${angle(measurement)}deg)`}}/>)}
      <circle cx="110" cy={pivot} r="6.5" fill="#263e34"/>
      <rect x="28" y="128" width="164" height="17" rx="2" fill="#132c27"/>
      <text key={readout} x="110" y="137" className="gauge-value reading-change" textLength={readout.length>18?150:undefined} lengthAdjust="spacingAndGlyphs">{readout}</text>
    </svg>
    <small className="gauge-caption">{range?'Min / max across households':value!==null&&value>max?'Outside dial scale':value===null?'No reading':'Meter reading'}</small>
  </div>;
}

const colors=['#185b47','#66a083','#c18a3d'];
export function Chart({values,labels,unit,bars=false,instrument=false}:{values:number[][];labels:string[];unit:string;bars?:boolean;instrument?:boolean}) {
  const frame=useRef<SVGSVGElement>(null);
  const [width,setWidth]=useState(590);
  useEffect(()=>{
    const parent=frame.current?.parentElement;
    if(!parent || typeof ResizeObserver==='undefined')return;
    let scheduled=0;
    const observer=new ResizeObserver(([entry])=>{
      const measured=entry.contentRect.width;
      if(measured<=0)return;
      cancelAnimationFrame(scheduled);
      scheduled=requestAnimationFrame(()=>setWidth(Math.max(240,Math.round(measured))));
    });
    observer.observe(parent);
    return ()=>{
      observer.disconnect();
      cancelAnimationFrame(scheduled);
    };
  },[]);
  const raw=Math.max(.01,...values.map(row=>bars?total(row):Math.max(...row)));
  const factor=10**Math.floor(Math.log10(raw))/2;
  const max=Math.ceil(raw/factor)*factor;
  const left=54,right=width-14,span=right-left;
  const y=(v:number)=>154-v/max*130;
  const step=span/Math.max(1,values.length);
  const x=(i:number)=>bars?left+(i+.5)*step:left+i*span/Math.max(1,values.length-1);
  const labelCount=Math.max(2,Math.min(7,Math.floor(span/76)));
  const labelIndexes = new Set(Array.from({length:Math.min(labelCount,labels.length)},(_,i)=>
    Math.round(i*(labels.length-1)/Math.max(1,Math.min(labelCount,labels.length)-1))));
  return <svg ref={frame} className={'chart '+(instrument?'strip':'')} viewBox={`0 0 ${width} 181`} role="img"
    aria-label={`${unit} chart, ${labels[0]} to ${labels.at(-1)}. Maximum ${num(raw)} ${unit}.`}>
    {[0,.25,.5,.75,1].map(t=><g key={t}><path d={`M${left} ${y(max*t)}H${right}`} className="gridline"/><text x={left-8} y={y(max*t)+4} textAnchor="end">{num(max*t)}</text></g>)}
    {bars?values.map((row,i)=><g key={i}><title>{labels[i]} · {num(total(row))} {unit}</title>{row.map((v,j)=><rect key={j} x={x(i)-step*.31} y={y(total(row.slice(0,j+1)))} width={step*.62} height={v/max*130} fill={colors[j%colors.length]}/>)}</g>):
      values[0]?.map((_,j)=><g key={j}>
        {j===0&&<polygon points={`${left},154 ${values.map((row,i)=>x(i)+','+y(row[j])).join(' ')} ${right},154`} fill={instrument?'#bd835733':'#38846525'}/>}
        <polyline points={values.map((row,i)=>x(i)+','+y(row[j])).join(' ')} fill="none" stroke={instrument&&j===0?'#9b3f28':colors[j%colors.length]} strokeWidth="2.5"/>
      </g>)}
    {!bars&&values.map((row,i)=><circle key={i} cx={x(i)} cy={y(row[0])} r="6" fill="transparent"><title>{labels[i]} · {row.map(value=>num(value)+' '+unit).join(' / ')}</title></circle>)}
    {labels.map((label,i)=>labelIndexes.has(i)&&<text key={i} x={i===0?left:i===labels.length-1&&i>0?right:x(i)} y="173" textAnchor={i===0?'start':i===labels.length-1?'end':'middle'}>{label}</text>)}
  </svg>;
}
