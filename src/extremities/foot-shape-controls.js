// Zero is the neutral multiplier, so older saves need no migration and a
// mirrored foot can opt out of an inherited setting with an explicit zero.
export const gapKeys=['toeGap12','toeGap23','toeGap34','toeGap45']
export function gapFactor(c,i){
  return c?Math.min(2,Math.max(.25,(1+.01*c.toeGapScale)*(1+.01*c[gapKeys[i]]))):1
}
export function addFootShapeControls(shape){
  const prop=(id,label,min=-100,max=100)=>shape('Feet','Proportions',id,label,min,max)
  prop('footFat','体脂')
  prop('anklePadding','脚踝脂肪垫')
  prop('heelPadding','脚跟饱满度')
  prop('ballPadding','前脚掌饱满度')
  prop('toeBaseFullness','脚趾根部饱满度',0,100)
  prop('littleToeCurve','小趾弯曲度',0,100)
  prop('toesLength','所有脚趾长度',-15,15)
  prop('toesFullness','所有脚趾宽度与厚度',-15,15)
  prop('toesPulp','所有趾腹垫',-20,25)
  const gap=(id,label)=>shape('Feet','Toe gaps',id,label,-75,100)
  gap('toeGapScale','全部趾缝')
  gapKeys.forEach((id,i)=>gap(id,['大脚趾与第二脚趾','第二与第三脚趾','第三与第四脚趾','第四与小脚趾'][i]))
}
