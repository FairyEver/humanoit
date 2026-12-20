import {Group} from 'three'
import {createTailored} from './tailor.js'
import {contactLimit} from './ease.js'
import {createSatin} from './satin.js'
import {createWrap} from './wrap.js'
import {loadGarment,readLocalGLB} from './import.js'

export const wardrobeItems={
  outer:[{id:'none',name:'无外套'},{id:'warmup',name:'热身夹克'}],
  bottom:[{id:'none',name:'无下装'},{id:'trousers',name:'运动长裤'},{id:'longskirt',name:'缎面半身裙'}],
  head:[{id:'none',name:'无头饰'},{id:'scarf',name:'垂坠头巾'}]
}
const factories={
  scarf:createWrap,
  longskirt:createSatin,
  warmup:body=>createTailored(body,true),
  trousers:body=>createTailored(body,false)
}
export function createWardrobe(body){
  const group=new Group(),stock=new Map(),imports=new Map()
  group.name='衣橱'
  let safety
  const pending=new Map()
  let disposed=false
  function add(slot,id,m,look,limit,coat){
    if(!id||id==='none')return
    if(id!=='custom'&&!stock.has(id)&&factories[id])stock.set(id,factories[id](body))
    const piece=id==='custom'?imports.get(slot):stock.get(id)
    if(!piece)return
    const mesh=piece.update(m,look,limit,coat)
    group.add(mesh)
    return mesh
  }
  function update(m,look={}){
    group.clear()
    group.visible=look.clothing!==false
    if(!group.visible)return
    const limit=look.outer==='warmup'||look.bottom==='trousers'?(safety??=contactLimit(body))(m):null
    add('bottom',look.bottom,m,look,limit)
    const coat=add('outer',look.outer,m,look,limit)
    add('head',look.head,m,look,limit,coat?.geometry?.attributes.position.array)
  }
  async function importGLB(bytes,options={}){
    const slot=options.slot||'outer'
    if(disposed)throw Error('衣橱已卸载。')
    const request=Symbol()
    pending.set(slot,request)
    const ready=await loadGarment(body,bytes,options)
    if(disposed||pending.get(slot)!==request){
      ready.dispose()
      throw Error('更新选择的服装已取代本次导入。')
    }
    removeImport(slot)
    imports.set(slot,ready)
    return ready.info
  }
  function removeImport(slot){
    pending.delete(slot)
    imports.get(slot)?.dispose()
    imports.delete(slot)
  }
  function dispose(){
    disposed=true
    for(const piece of stock.values())piece.dispose()
    for(const slot of imports.keys())removeImport(slot)
    stock.clear()
    group.clear()
    group.removeFromParent()
  }
  return {group,update,dispose,importGLB,removeImport,readLocalGLB}
}
