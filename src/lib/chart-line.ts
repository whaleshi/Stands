import {bn} from './number';
type Point={time:number;value:number};
// Liveline discards points outside the viewport, including the point immediately
// before its left edge. Add display samples between real observations so a sparse
// segment still reaches that edge. Pad a shorter history to the left using its
// first price for line presentation only; source observations remain unchanged.
export function continuousChartLine(points:Point[],windowSeconds:number):Point[]{
 if(!points.length)return points;
 const start=points.at(-1)!.time-windowSeconds*1.1;
 const source=start<points[0].time?[{time:start,value:points[0].value},...points]:points;
 const step=Math.max(windowSeconds/2048,0.01);
 const result:Point[]=[];
 for(let i=1;i<source.length;i++){
  const a=source[i-1],b=source[i];
  if(b.time<start||b.time<=a.time)continue;
  const from=Math.max(a.time,start);
  const span=b.time-a.time;
  for(let time=from;time<b.time;time+=step){
   if(result.at(-1)?.time===time)continue;
   result.push({time,value:bn(b.value).minus(a.value).times((time-a.time)/span).plus(a.value).toNumber()});
  }
  result.push(b);
 }
 return result.length?result:points;
}
