export const vectorColors = {motion:'#165fa8',force:'#7533a1',field:'#946000',normal:'#495666'};

// Native MathML keeps vector accents visible in the stationary controls.
export function vectorMath(symbol,subscript=''){
  const vector=`<mover accent="true"><mi>${symbol}</mi><mo>→</mo></mover>`;
  return `<math xmlns="http://www.w3.org/1998/Math/MathML" aria-label="Vektor ${symbol}${subscript?' '+subscript:''}">${subscript?`<msub>${vector}<mi>${subscript}</mi></msub>`:vector}</math>`;
}
