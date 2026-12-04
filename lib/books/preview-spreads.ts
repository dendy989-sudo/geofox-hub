export function facingWindow(numbers: readonly number[], index: number, spread: boolean) {
  const current=numbers[index];
  if (current === undefined) return {left:0,right:0,previous:-1,next:-1};
  const left=spread?current-(current%2):current;
  const right=spread?left+1:current;
  let previous=-1;
  let next=-1;
  for(let i=0;i<numbers.length;i++){
    if(numbers[i]<left)previous=i;
    if(numbers[i]>right&&next===-1)next=i;
  }
  return {left,right,previous,next};
}
