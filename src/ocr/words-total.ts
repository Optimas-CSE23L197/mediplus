// Redundant written totals can help check a damaged printed number.
const UNITS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = ['twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
const SCALES:Record<string,number> = {thousand:1000,lakh:100000,lac:100000,crore:10000000,million:1000000};
function amount(text:string){
  let total=0,group=0;
  for(const word of text.trim().toLowerCase().split(/[\s-]+/)){
    if(word==='and')continue;
    const unit=UNITS.indexOf(word),ten=TENS.indexOf(word);
    if(unit>=0)group+=unit;
    else if(ten>=0)group+=(ten+2)*10;
    else if(word==='hundred'&&group>0)group*=100;
    else if(SCALES[word]&&group>0){total+=group*SCALES[word];group=0;}
    else return null;
  }
  return total+group;
}
export function totalInWords(text:string):number|null{
  const normalized=text.replace(/\s+/g,' ');
  // Explicit complete amount: "two thousand ... rupees and sixty paisa only".
  const words='(?:'+[...UNITS,...TENS,'hundred','and',...Object.keys(SCALES)].join('|')+')';
  const reverse=new RegExp('\\b('+words+'(?:[\\s-]+'+words+')*)\\s+rupees(?:\\s+and\\s+('+words+'(?:[\\s-]+'+words+')*)\\s+pais[ae])?\\s+only','i');
  const match=normalized.match(reverse);
  if(match){
    const main=amount(match[1]),cents=match[2]?amount(match[2]):0;
    if(main!==null&&cents!==null&&cents<100)return main+cents/100;
  }
  const found=normalized.match(/\b(?:rupees|rs\.?)\s*:?\s+([a-z\s-]+?)\s+only/i);
  return found?amount(found[1]):null;
}
