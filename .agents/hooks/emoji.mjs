// Literal and Unicode-escaped emoji are prohibited in first-party text.
export function emojiLines(text) {
  const decoded=text.replace(/\\u\{([a-f\d]{1,6})\}|\\u([a-f\d]{4})/gi,(_,a,b)=>{
    const code=parseInt(a||b,16);
    return code<=0x10ffff?String.fromCodePoint(code):'';
  });
  return decoded.split(/\r?\n/).flatMap((line,index)=>{
    const pattern=new RegExp('[\\p{Extended_Pictographic}\\p{Emoji_Presentation}'+String.fromCodePoint(0xfe0f,0x20e3)+']','gu');
    const matches=[...line.matchAll(pattern)];
    return matches.some(match=>![0xa9,0xae,0x2122].includes(match[0].codePointAt(0)))?[index+1]:[];
  });
}
