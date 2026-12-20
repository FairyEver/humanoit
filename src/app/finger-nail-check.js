import {fingerNailGroup} from '../extremities/finger-nails.js'
import {fingerNailOverlaps} from '../extremities/finger-nail-overlap.js'

const pending=new WeakMap()
const fingerNames={thumb:'拇指',index:'食指',middle:'中指',ring:'无名指',pinky:'小指',little:'小指'}
const label=name=>{const stem=name.split('_')[0];return (name.endsWith('_l')?'左':'右')+(fingerNames[stem]??stem)}

export function checkFingerNails(stage,output){
  pending.get(stage)?.()
  const {body,mesh,geometry}=stage.figure
  const hits=fingerNailOverlaps(body,geometry.attributes.position.array,fingerNailGroup(mesh))
  output.classList.toggle('overlap',!!hits?.length)
  if(!hits)output.textContent=stage.look?.shade==='wire'
    ?'退出线框视图以检查凸起的指甲。'
    :'在 手部 → 造型 → 指甲 中启用凸起指甲。'
  else output.textContent=hits.length?'检测到重叠 · '+hits.map(label).join(' · '):'未检测到指甲重叠。'

  // A result applies to one pose. The next figure update only clears it.
  function clear(){
    output.textContent=''
    output.classList.remove('overlap')
    stage.onUpdate.delete(clear)
    pending.delete(stage)
  }
  pending.set(stage,clear)
  stage.onUpdate.add(clear)
}
