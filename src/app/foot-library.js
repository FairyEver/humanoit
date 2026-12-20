import {stateFor} from './runtime.js'
import {button} from './ui.js'
import {loadFootProfile,footsieStudy} from './footsie-profile.js'
import {starter} from '../content/starter.js'
import {applyFeet,captureFeet,sameFeet} from '../extremities/foot-presets.js'
import {deleteFeet,listFeet,renameFeet,saveFeet} from '../platform/foot-library.js'
import {digitLibrary} from './digit-library.js'
import {footThumbnail} from './foot-thumbnail.js'

export function footLibrary(ctx){
  const library=digitLibrary(ctx,'foot',{
    items:starter.feet,optional:loadFootProfile,capture:captureFeet,same:sameFeet,apply:applyFeet,thumbnail:footThumbnail,
    list:listFeet,save:saveFeet,rename:renameFeet,remove:deleteFeet
  })
  const open=()=>ctx.task('正在打开 Footsie 2…',async()=>{
    const state=await footsieStudy(stateFor('neutral','epic',ctx.library))
    return ctx.replace(state,{newProject:true,tab:'Feet',sub:'Shape'})
  }).then(changed=>{
    if(!changed)return
    ctx.origin.study='footsie'
    ctx.files.remember()
    return ctx.motion.start('Footsie',0,0)
  })
  library.append(button('打开 Footsie 2 范例',open,'FilePlus2','hand-study',
    '在新的项目标签页中打开带范例灯光的拟合双足'))
  return library
}
