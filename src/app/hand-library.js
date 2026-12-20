import {starter} from '../content/starter.js'
import {crossedHands} from '../content/crossed-hands.js'
import {applyHands,captureHands,sameHands} from '../extremities/hand-presets.js'
import {deleteHands,listHands,renameHands,saveHands} from '../platform/hand-library.js'
import {digitLibrary} from './digit-library.js'
import {handThumbnail} from './hand-thumbnail.js'
import {stateFor} from './runtime.js'
import {button} from './ui.js'

export function handLibrary(ctx){
  const library=digitLibrary(ctx,'hand',{
    items:starter.hands,capture:captureHands,same:sameHands,apply:applyHands,thumbnail:handThumbnail,
    list:listHands,save:saveHands,rename:renameHands,remove:deleteHands
  })
  // The web editor holds the character pack in one browser tab. Park the
  // current project with its undo stack and reuse the same live workspace.
  const open=()=>ctx.task('正在打开交叉双手…',()=>{
    const state=crossedHands(stateFor('asian','epic',ctx.library))
    return ctx.replace(state,{newProject:true,tab:'Hands',sub:'Shape'})
  })
  library.append(button('打开交叉双手范例',open,'FilePlus2','hand-study',
    '在新的项目标签页中打开配对姿势与特写灯光'))
  return library
}
