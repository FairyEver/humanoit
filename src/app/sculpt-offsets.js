import {profileOffsets} from '../survey/profile.js'
import {neckSections} from '../survey/neck.js'

export const sculptOffsets={
  ...profileOffsets,
  shoulderSpan:['肩宽',-36,36],shoulderLevel:['肩高',-40,40],neckLift:['颈部高度',-22,22],
  ...Object.fromEntries(neckSections.map(([id,label,max,,min=-max])=>[id,[label,min,max]])),
  sternalDrop:['胸骨位置',-16,16],pelvisLift:['骨盆高度',-24,24],pelvicSpan:['骨盆宽度',-26,26],
  calfLength:['小腿长度',-40,40],headWidth:['头部宽度',-18,18],headDepth:['头部深度',-18,18],headHeight:['头部高度',-18,18],
  palmDepth:['手掌厚度',-6,6],heelWidth:['脚跟宽度',-12,12],ballDepth:['前脚掌厚度',-9,9],
  innerAnkle:['内踝',-8,8],outerAnkle:['外踝',-8,8],forefoot:['前脚掌宽度',-14,14]
}
