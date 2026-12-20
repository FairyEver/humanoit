import {checkWardrobeSize} from '../app/storage.js'
import {damageRegions} from './definitions.js'
import {committedMarks,createDamageTest,damageRecord} from './damage-test.js'
import {normalizeDamageBake} from './damage-record.js'

// Selection, history and job lifetimes are editor concerns. No runtime or
// reference to a DOM node is retained in an item or in its compact marks.
export function garmentTests(ctx,{records,selected,canInteract,dragging,redraw}){
  const tests=new Map()
  function session(item){
    if(!damageRegions(item).length)return
    let test=tests.get(item.id)
    if(!test){
      test=createDamageTest()
      test.onRupture=ok=>ctx.notify(ok?'针织已破开 · 已释放抓取':'此处无法再添加破口。',!ok)
      tests.set(item.id,test)
    }
    return test
  }
  function affected(target){
    return [...tests].filter(([id,test])=>{
      if(typeof target==='string')return id===target
      if(!target)return true
      const next=target.items?.find(item=>item.id===id)
      return !next||!damageRegions(next).length||!test.compatible(next)
    })
  }
  function hasDraft(target){return affected(target).some(([,test])=>test.dirty)}
  function confirmReplace(target){
    return !hasDraft(target)||window.confirm('放弃未烘焙的破损更改？选择取消可继续编辑，或先执行烘焙。')
  }
  function clearTests(target){
    const removed=affected(target)
    for(const [id] of removed)tests.delete(id)
    return ()=>{for(const [id,test] of removed)tests.set(id,test)}
  }
  function damageStatus(id=selected()?.id){
    const item=ctx.s.wardrobe?.items.find(i=>i.id===id),instance=records.get(id)?.instance
    const test=tests.get(id),dirty=!!test?.dirty
    const saved=committedMarks(item),marks=test?.marks??saved
    const openings=marks.filter(m=>m.kind==='opening').length
    const active=!!(instance?.pulling||instance?.pinCount||dragging())
    const busy=!canInteract()||!!ctx.pending||!item?.visible||!instance?.group.visible
    const valid=!!item&&!instance?.suspended&&(!test||test.compatible(item))
    const inactive=instance?.inactiveMarks?.length??0
    const playing=!!ctx.motion?.clothing
    const blockedReason=playing?(busy?'正在准备动态…':'停止播放后才能烘焙破损或恢复完整针织。'):
      busy?'请返回可编辑的姿势，并确保服装可见。':
      !valid?'此测试已不再贴合。请恢复剪裁或重置测试。':
      active?'请松开抓取和固定，让面料自然定型。':
      inactive?'当前剪裁范围外的 '+inactive+' 个标记将保留。':''
    return {dirty,openings,pins:instance?.pinCount??0,runs:marks.length-openings,baked:saved.length,busy,active,valid,inactive,blockedReason,
      canBake:!playing&&!busy&&!active&&valid&&dirty,canReset:!busy&&(active||dirty),
      canRestore:!playing&&!busy&&!active&&!dirty&&!!saved.length}
  }
  function publish(restore){
    const item=selected(),status=damageStatus()
    if(!(restore?status.canRestore:status.canBake))return
    const id=item.id,test=tests.get(id),revision=test?.revision
    const prior=item.damageBake,project=ctx.s
    try{
      const next=restore?undefined:normalizeDamageBake(damageRecord(test.marks))
      const wardrobe=project.wardrobe
      checkWardrobeSize({...wardrobe,items:wardrobe.items.map(i=>i===item?{...item,damageBake:next}:i)})
      // Switch the contact source before the synchronous editor draw. If the
      // transaction aborts, restore the draft independently of history.
      if(ctx.s!==project||item!==selected()||test?.revision!==revision||prior!==item.damageBake)return
      tests.delete(id)
      const instance=records.get(id)?.instance
      instance?.useTest(null)
      ctx.edit(()=>{
        if(next)item.damageBake=next
        else delete item.damageBake
      },'commit',{panel:true})
      if(project!==ctx.s||item!==selected()||item.damageBake!==next){
        if(test)tests.set(id,test)
        redraw()
        return
      }
      ctx.notify(restore?'已恢复完整针织':next?'已将破损烘焙至 '+item.name:'已将修复烘焙至 '+item.name)
    }catch(error){
      if(test&&project===ctx.s&&item.damageBake===prior)tests.set(id,test)
      ctx.error(error)
    }
  }
  return {session,hasDraft,confirmReplace,clearTests,damageStatus,
    bakeDamage:()=>publish(false),restoreIntact:()=>publish(true)}
}
