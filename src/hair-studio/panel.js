import {div,h,button,info,titleRow,choose,slider,picker,select,row,toggle,section,readFile,attr} from '../app/ui.js'
import {saveAsset} from '../app/storage.js'
import {settings,regions,stride,defaultAccent} from './curves.js'
import {detailDefaults} from './strand-detail.js'
import {adaptiveStrands} from './strand-preview.js'
import {encodeAsset,fitDefaults,readWig,solve,finishSolve} from './import.js'
import {createPanel,steps} from './create.js'
import {applyStyle,libraryPanel,readHairFile,rememberPreview,saveRow} from './library.js'
import {example} from './example.js'
import {scissors} from './scissors.js'
import {cutBounds} from './trim.js'
import {rootHold} from './flow.js'
import {brush} from './brush.js'
import {balancePins} from './balance-pins.js'
import {shapeTool} from './lock-shape.js'
import {sculptStroke} from './sculpt.js'
import {lockGroups} from './lock-groups.js'
import {paintSelection} from './paint-selection.js'
import {refineLocks} from './lock-refine-panel.js'
import {resetEdits} from './reset-edits.js'
import {referenceTools} from './reference.js'
import {blendTools} from './blend-panel.js'
import {silhouetteTools} from './silhouette-panel.js'
import {fitTools} from './fit-panel.js'
import './studio.css'

const sessions=new WeakMap()
const isCutTool=tool=>tool==='Cut'||tool==='Scissors'
const toolNames={Orbit:'平移',Select:'选择',Sculpt:'雕刻',Shape:'造型',Grab:'抓取',Comb:'梳理',Puff:'蓬松',Smooth:'平滑',Scissors:'剪刀',Cut:'剪切',Grow:'生长',Part:'分缝',Pin:'固定',Tint:'着色',Untint:'去色',Roots:'发根'}
const regionNames={All:'全部',Fringe:'刘海',Sides:'两侧',Back:'后侧'}
const proportional=tool=>tool==='Sculpt'||tool==='Part'
function getUI(s){
  if(!sessions.has(s))sessions.set(s,{mode:'Library',page:'Edit',zone:0,tool:'Orbit',size:52,strength:80,cutSize:10,cutDepth:30,rootShift:20,brushDepth:12,singleGuide:false})
  return sessions.get(s)
}
const guard=(ctx,fn)=>async()=>{try{await fn()}catch(e){ctx.error(e)}}

// Only retain the alternative palette while this review draft is open.
const portraitChoices=new WeakMap()

export function hairPanel(ctx,colors){
  const state=ctx.s,ui=getUI(state),studio=ctx.stage.figure.studio
  const strandTool=tool=>isCutTool(tool)||tool==='Shape'||tool==='Select'||proportional(tool)||tool==='Roots'&&ui.traceRootLine
  if(ctx.openHairGenerator){ui.mode='Generate';ctx.openHairGenerator=false}
  const area=div('groom-studio pad stack')
  const panel=()=>{ctx.panel(false);ctx.repaint()}
  const switchTo=page=>{ui.page=page;panel()}
  const mode=value=>{if(ui.mode===value&&!ui.edit)return;ui.mode=value;ui.edit=false;panel()}
  const abort=new AbortController()
  const alive=()=>ctx.s===state&&!abort.signal.aborted
  let cleanup=()=>{}
  ctx.clearHairPanel=()=>{
    abort.abort();cleanup();ui.token=(ui.token||0)+1;ui.busy=false
    const editing=ctx.s===state&&ctx.tab==='Hair'&&ctx.sub==='Hairstyle'&&ui.edit&&ui.mode==='Library'&&ui.page==='Edit'
    if(!editing&&ctx.s===state&&studio.view&&state.look.groom&&!state.look.groom.pending){
      const preferred=state.look.groom.renderMode==='strands'?'Strands':'Hybrid'
      if(studio.mode!==preferred){studio.display(preferred);studio.refresh()}
      if(strandTool(ui.tool))ui.tool='Orbit'
    }
  }
  const look=state.look
  // Older unfinished wigs can resume fitting without replacing the source.
  if(look.hair==='studio'&&look.groom?.pending&&!ui.resumed){
    ui.resumed=true;ui.mode='Generate'
    ui.draft={groom:structuredClone(look.groom),data:studio.asset,item:state.attachments.groom,color:look.hairColor}
  }
  const draft=ui.mode==='Generate'&&ui.draft
  const s=draft?draft.groom:look.groom
  const redraw=(write,phase)=>{
    if(draft){write(s);studio.refresh();ctx.refresh();return}
    ctx.edit(st=>{write(st.look.groom);studio.refresh()},phase,{scene:false})
    if(phase!=='drag'&&ctx.motion.active)ctx.motion.refresh()
  }
  const field=(label,key,min,max,unit='',target='global',step=1)=>{
    const zone=target==='zone'&&ui.zone
    const read=()=>target==='local'?ui[key]:target==='fit'?(s.fit[key]??0):zone?s.zones[zone]?.[key]??s[key]:s[key]??detailDefaults[key]??settings(s.cut)[key]
    const saved=state=>{
      const g=state.look.groom??settings(s.cut)
      if(target==='fit')return g.fit?.[key]??fitDefaults[key]??0
      return zone?g.zones[zone]?.[key]??g[key]:g[key]??detailDefaults[key]??settings(g.cut)[key]
    }
    return slider(ctx,{label,min,max,unit,step},read,(v,p)=>{
      if(target==='local')ui[key]=v
      else redraw(g=>{
        if(target==='fit')g.fit[key]=v
        else if(zone)(g.zones[zone]??={})[key]=v
        else g[key]=v
      },p)
    },draft||target==='local'?{}:{saved})
  }
  async function preview(groom,data,name,color=look.hairColor,checkPlacement=false,choice){
    const item=await saveAsset(encodeAsset(data),name)
    if(!alive())return
    const next=ui.draft={groom,data,item,color,checkPlacement,name:groom.title||''}
    if(choice)portraitChoices.set(next,choice)
    if(!groom.pending){
      next.recentId=crypto.randomUUID()
      next.name=groom.title||name.replace(/\.(glb|obj)$/i,'')+' · '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})
    }
    ui.mode='Generate';ui.edit=false
    panel();ctx.focus('head')
    if(next.recentId){
      await rememberPreview(ctx,next)
    }
  }
  async function load(file,key,generated=false){
    if(!file||!alive())return
    if(/\.locks\.json$/i.test(file.name)){
      if(file.size>1e6)throw Error('请选择小于 1 MB 的发束配方文件。')
      const {authorHair}=await import('./author.js')
      const {data,groom,color,name}=authorHair(JSON.parse(await file.text()))
      if(alive())await preview(groom,data,name,color,false)
      return
    }
    if(/\.hair$/i.test(file.name)){
      const entry=await readHairFile(file)
      if(alive())await applyStyle(ctx,entry)
      return
    }
    let data
    if(key){
      const {cleanBust}=await import('./cleanup.js')
      data=await cleanBust(file,key,abort.signal,generated,studio.scalpRadius)
    }else data=file==='sample'?example():await readWig(file)
    if(!data||!alive())return
    const fit={...fitDefaults,...data.fit}
    if(data.up)fit.up=data.up
    const checkPlacement=!key&&file!=='sample'&&!data.fit
    await preview({...settings('custom'),pending:true,fit},data,file.name||'练习波波头',data.color,checkPlacement)
  }
  async function fromPortrait(buffer,edge){
    const {fitSafeHair,portraitChoice}=await import('./safe-hair.js')
    if(!alive())return
    const {data,color,mapping,pigment}=fitSafeHair(buffer,studio.scalpRadius)
    const groom={...settings('custom'),fit:{...fitDefaults,follow:false},strandOnly:true,pending:false,
      density:20000,clump:0,frizz:0,hold:rootHold(data.fibers),renderMode:'strands',width:120}
    if(Number.isFinite(edge)){
      const {min,max}=cutBounds(data)
      const height=Math.round(edge*mapping.scaleY+mapping.originY)
      if(height>min&&height<=max)groom.edgeHeight=height
    }
    await preview(groom,data,'人像发型',color,false,portraitChoice(groom,color,pigment,look))
  }
  function trimControls(){
    const {min,max}=cutBounds(draft?.data||studio.asset)
    if(max<=min)return div('')
    const update=(write,phase)=>{
      redraw(write,phase)
      if(draft&&phase!=='drag')rememberPreview(ctx,draft).catch(e=>ctx.error(e))
    }
    const amount=slider(ctx,{label:'修剪发梢',min:0,max:max-min,unit:'mm'},()=>s.endHeight==null?0:s.endHeight-min,
      (v,p)=>update(g=>{if(v)g.endHeight=min+v;else delete g.endHeight},p))
    const variation=slider(ctx,{label:'发梢变化',min:0,max:15,unit:'mm'},()=>s.tipVariation||0,
      (v,p)=>update(g=>g.tipVariation=v,p),{disabled:()=>s.endHeight==null})
    const actions=div('groom-row')
    if(s.edgeHeight!=null)actions.append(button('使用人像边缘',()=>update(g=>g.endHeight=g.edgeHeight,'commit'),'Scissors','secondary'))
    const reset=button('重置修剪',()=>update(g=>{delete g.endHeight;delete g.tipVariation},'commit'),'RotateCcw','link')
    ctx.watch(()=>{reset.disabled=s.endHeight==null&&!s.tipVariation})
    actions.append(reset)
    return div('stack',amount,variation,actions)
  }
  const open=button('导入',guard(ctx,async()=>load(await readFile('.glb,.obj,.hair,.locks.json'))),'Upload','link','打开 .hair 发型、.locks.json 配方，或仅含毛发的 OBJ / GLB')
  const remove=()=>ctx.edit(st=>{
    Object.assign(st.look,{hair:'none',showHair:true})
    delete st.look.groom;delete st.attachments.groom
    ui.edit=false
  },'commit',{panel:true})
  const generate=()=>mode('Generate')
  area.append(choose('发型',[['Library','发型库'],['Generate','生成']],ui.mode,mode,'hair-modes'))
  if(ui.mode==='Library'){
    const notice=info('')
    ctx.watch(()=>{
      notice.textContent=look.hair==='none'?'':look.clothing!==false&&look.head&&look.head!=='none'?'头饰遮挡了此发型，请在「服装」中移除。':
        look.showHair===false?'请勾选视口上方的「显示头发」以查看此发型。':
        look.shade==='wire'?'请退出线框模式以预览头发。':''
    })
    area.append(notice)
    if(!ui.edit||look.hair!=='studio'||!s||s.pending){
      const forget=id=>{if(ui.draft?.recentId===id)ui.draft=null}
      area.append(libraryPanel(ctx,{open,generate,forget,edit:()=>{ui.edit=true;ui.page='Edit';panel()},remove,signal:abort.signal}))
      return area
    }
    area.append(titleRow(s.title||'当前发型',button('返回发型库',()=>mode('Library'),'ChevronLeft','link')),
      choose('发型工具',[['Edit','编辑'],['Motion','动态'],['Bake','烘焙']],ui.page,switchTo,'groom-tabs'))
  }else if(!draft){
    area.append(createPanel(ctx,ui,(file,key)=>load(file,key,true),abort.signal,fromPortrait))
    const local=div('stack',
      button('清理头模 GLB',guard(ctx,async()=>load(await readFile('.glb'),'lime')),'Scan','secondary fill'),
      button('试用练习假发',guard(ctx,()=>load('sample')),'Box','secondary fill'))
    area.append(section(ctx,'旧版网格工具',[local]))
    return area
  }else{
    // Mount only the candidate on the current head. Saving the project,
    // undo history and the original attachment stay independent of fitting.
    const prev=studio.asset,prevId=studio.assetId
    const previewLook={hair:'studio',groom:s,hairColor:draft.color,head:'none',shade:'studio',showHair:true}
    const token=Symbol('preview')
    cleanup=()=>{
      ctx.hairPreview=null
      if(ctx.s===state&&studio.assetId===token){
        studio.attach(prevId,prev?encodeAsset(prev):null)
        ctx.draw()
      }
    }
    const back=()=>{ui.draft=null;panel();ctx.focus('head')}
    try{
      studio.attach(token,encodeAsset(draft.data))
      ctx.hairPreview={state,look:previewLook}
      ctx.draw()
    }catch(e){
      cleanup();area.append(info(e.message),button('返回设计',back,'ChevronLeft','secondary fill'))
      return area
    }
    area.append(steps(s.pending?2:3))
    if(!s.pending){
      const color=attr(h('input'),{type:'color','aria-label':'发色'})
      color.value=draft.color
      const choice=portraitChoices.get(draft),saved=info('')
      const changedColor=()=>{
        if(!choice)return
        delete draft.id
        saved.textContent=''
      }
      color.oninput=()=>{previewLook.hairColor=draft.color=color.value;changedColor();ctx.draw()}
      color.onchange=guard(ctx,()=>rememberPreview(ctx,draft))
      area.append(titleRow('检查发型'),info(s.strandOnly?
        '旋转以检查后侧和两侧。应用后即可使用笔刷，或保存副本供其他项目使用。':
        '可在「发型库 → 最近使用」中找到此发型。在此应用，或保存副本供所有项目使用。'),
        row('发色',color))
      if(choice){
        const change=async(enabled,copy)=>{
          const prev=choice.enabled,prevCopy=choice.useFinish
          choice.select(draft,enabled,copy)
          previewLook.hairColor=color.value=draft.color
          try{ctx.draw()}catch(error){
            choice.select(draft,prev,prevCopy)
            previewLook.hairColor=color.value=draft.color
            if(palette)palette.querySelector('input').checked=prev
            if(finish)finish.querySelector('input').checked=prevCopy
            try{ctx.draw()}catch(restore){return ctx.error(restore)}
            return ctx.error(error)
          }
          changedColor()
          try{await rememberPreview(ctx,draft)}catch(error){ctx.error(error)}
        }
        const palette=choice.hasPortrait&&toggle('使用人像配色',choice.enabled,v=>change(v,choice.useFinish))
        const finish=choice.hasFinish&&toggle('使用当前质感',choice.useFinish,v=>change(choice.enabled,v))
        if(palette)area.append(palette,info(choice.lowlights?
          '估算底色、深色发根和暗部挑染。会开启精细发丝。应用后可在「质感」中编辑发根，并用「着色」绘制暗部挑染。':
          '估算底色和深色发根。会开启精细发丝。应用后可在「质感」中编辑发根。'))
        if(finish)area.append(finish,info('从当前发型复制发丝粗细、光泽、明暗和颜色。'+
          (palette?' 启用后，人像配色优先。':'')))
      }
      if(s.strandOnly)area.append(trimControls())
      area.append(
        button('应用发型',()=>applyStyle(ctx,draft),'Check','primary fill'),
        saveRow(ctx,draft,entry=>{
          // The user may have switched palettes while the library saved.
          if(choice&&(entry.color!==draft.color||JSON.stringify(entry.groom)!==JSON.stringify(draft.groom)))return
          draft.name=entry.name;draft.id=entry.id;saved.textContent='已保存为 '+entry.name+'。'
        }),
        saved)
      if(!s.strandOnly)area.append(button('调整贴合',()=>{s.pending=true;panel()},'Scan','secondary fill'))
      area.append(button('返回设计',back,'ChevronLeft','link'))
      return area
    }
    area.append(button('返回设计',back,'ChevronLeft','link'))
  }
  if(s.pending){
    const msg=info(draft?.checkPlacement?
      '自动摆放结果不确定，请在生成头发前检查旋转、大小和抬升。':
      '环绕查看耳朵和后颈，确认假发贴合后再批准。')
    if(s.edits.length||s.lockGroups||s.rootOffsets||s.guideWidths)msg.textContent+=' 重新求解会清除笔触、调整、绘制的发根和已保存的分组。'
    msg.setAttribute('role','status')
    const bar=attr(h('progress','groom-progress'),{max:100,'aria-label':'正在生成头发'})
    bar.hidden=true
    const run=button('确认形状并生成头发',async()=>{
      if(run.disabled)return
      const cancel=new AbortController()
      const signal=AbortSignal.any([abort.signal,cancel.signal])
      stop.onclick=()=>cancel.abort()
      run.disabled=run.hidden=fit.inert=true
      stop.hidden=bar.hidden=false
      bar.removeAttribute('value')
      msg.textContent='正在准备毛发求解器…'
      function progress(p){
        bar.value=p
        msg.textContent='正在生成 20,000 根发丝 · '+p+'%'
      }
      try{
        const {positions,indices,flowMap}=studio.asset
        const curves=await solve(studio.source.geometry,s.fit,progress,signal,flowMap,flowMap?.coverage?studio.scalpRadius:null)
        if(!alive())return
        stop.hidden=true
        bar.value=100
        msg.textContent='正在准备预览…'
        const g=finishSolve(s,curves)
        await preview(g,{positions,indices,flowMap,...curves},draft.item.name,draft.color)
        if(ctx.s===state)ctx.notify('头发已就绪 · '+curves.links.length.toLocaleString()+' 根发丝')
      }catch(e){
        if(alive())msg.textContent=cancel.signal.aborted?'已取消求解，贴合设置未更改。':e.message
        else if(ctx.s===state&&e.message!=='Solve cancelled')ctx.error(e)
      }finally{
        run.disabled=run.hidden=fit.inert=false
        stop.hidden=bar.hidden=true
        stop.onclick=null
      }
    },'Waypoints','primary fill')
    const stop=button('取消求解',null,'X','secondary fill');stop.hidden=true
    const up=draft?.data?.up
    const axis=up&&row('朝向轴',select('假发朝向轴',[['auto','自动 · '+up.toUpperCase()+' 轴朝上'],['y','Y 轴朝上'],['z','Z 轴朝上']],
      draft.axis??'auto',value=>redraw(g=>{
        draft.axis=value
        const selected=value==='auto'?up:value
        if(g.fit.up===selected)return
        g.fit.up=selected
        // Only replace untouched automatic values. Keep manual adjustments.
        for(const [key,initial] of Object.entries(draft.data.fit??{})){
          const previous=g.fit.up===up?fitDefaults[key]:initial
          if(g.fit[key]===previous)g.fit[key]=g.fit.up===up?initial:fitDefaults[key]
        }
      },'commit')))
    const fit=div('stack',axis,toggle('线框叠加',s.wire,v=>redraw(g=>g.wire=v,'commit')),
      row('毛发梳理',select('毛发梳理',[['follow','跟随网格'],['raw','原始走向'],['comb','梳理后'],['bangs','梳理并留刘海']],
        s.fit.follow?'follow':!s.fit.comb?'raw':s.fit.bangs?'bangs':'comb',
        v=>redraw(g=>{g.fit.follow=v==='follow';g.fit.comb=v==='comb'||v==='bangs';g.fit.bangs=v==='bangs'},'commit'))),
      toggle('顺滑长波浪',!!s.fit.longLocks,v=>redraw(g=>g.fit.longLocks=v,'commit')),
      row('发缝',select('发缝',['自动','中分','左侧','右侧','发旋'].map((v,i)=>[i,v]),s.fit.parting,v=>redraw(g=>g.fit.parting=+v,'commit'))),
      ...[['发际线','hairline',-45,55,'°'],['胸前垂落','drape',-150,150,'mm'],['胸前摆向','sweep',-100,100,'mm'],['大小','scale',40,220,'%'],['高度','height',40,180,'%'],['深度','depth',40,180,'%'],['抬升','y',-130,130,'mm'],['前移','z',-150,150,'mm'],['左右','x',-120,120,'mm'],['旋转','yaw',-180,180,'°'],['俯仰','pitch',-180,180,'°']].map(a=>field(...a,'fit')))
    area.append(titleRow('贴合假发'),msg,bar,run,stop,fit)
    return area
  }
  const status=attr(info(''),{role:'status'})
  function strandStatus(){
    const view=studio.view
    if(!view?.reduced)return '完整发丝 · 原始引导线运动'
    if(view.refining)return '自适应发丝 · 原始引导线运动'
    return '自适应发丝 · '+(2*view.mesh.geometry.instanceCount).toLocaleString()+' 个毛发三角面'
  }
  function syncStrands(){
    if(studio.mode!=='Strands'||ui.page==='Bake'||['building','error'].includes(studio.lockStatus.phase))return
    const text=strandStatus()
    if(status.textContent!==text)status.textContent=text
  }
  ctx.stage.onRender.add(syncStrands)
  abort.signal.addEventListener('abort',()=>ctx.stage.onRender.delete(syncStrands),{once:true})
  const rebuild=button('重建发束',guard(ctx,async()=>{
    if(rebuild.disabled)return
    try{await studio.ensureLocks({rebuild:true})}
    catch(e){if(e.name!=='AbortError')throw e}
  }),'RefreshCw','secondary fill')
  ctx.watch(()=>{rebuild.disabled=studio.lockStatus.phase==='building'||!studio.root.visible})
  studio.watchLocks(result=>{
    const {phase,progress,stats,parents}=result
    rebuild.disabled=phase==='building'||!studio.root.visible
    rebuild.hidden=phase!=='error'&&ui.page!=='Bake'
    status.textContent=phase==='error'?'无法准备发束。'+result.message:
      phase==='building'?'正在准备发束 · '+Math.round(progress*100)+'%':
      studio.mode==='Strands'&&ui.page!=='Bake'?strandStatus():
      phase==='ready'?stats.locks+' 个发束 · '+parents+' 条运动引导线'+(studio.locks.storageError?' · 仅本次会话':''):
      ui.page==='Bake'?'需要时将准备发束。':''
    status.hidden=!status.textContent
  },abort.signal)
  if(ui.page==='Edit'){
    area.append(picker(ctx,'hairColor','颜色',colors))
    if(s.strandOnly)area.append(trimControls())
    if(s.cut==='custom'&&!s.strandOnly)area.append(button('重新贴合原始假发',()=>{
      const refit=structuredClone(s)
      refit.fit.comb??=true
      ui.draft={groom:{...refit,pending:true},item:state.attachments.groom,data:studio.asset,color:look.hairColor}
      generate()
    },'Scan','secondary fill'))
    const modes=[['Hybrid','混合'],['Strands','发丝'],['Locks','发束'],['Guides','引导线']]
    if(s.cut==='custom'&&!s.strandOnly)modes.push(['Shape','造型'])
    function show(v){
      if(strandTool(ui.tool)&&v!=='Strands')ui.tool='Orbit'
      if(v==='Hybrid'||v==='Strands'){
        const choice=v.toLowerCase()
        if((s.renderMode??'hybrid')!==choice){
          ctx.edit(st=>{st.look.groom.renderMode=choice},'commit')
        }
      }
      studio.display(v);studio.refresh();panel()
    }
    function tool(k){
      const wasStrands=strandTool(ui.tool)
      ui.tool=k
      if(proportional(k)&&ui.through)ui.singleGuide=false
      if(strandTool(k))studio.display('Strands')
      else if(wasStrands)studio.display(s.renderMode==='strands'?'Strands':'Hybrid')
      if(wasStrands||strandTool(k))studio.refresh()
      ctx.panel(true)
    }
    area.append(choose('显示头发',modes,studio.mode,show,'groom-display'),status,rebuild)
    const disposeReference=referenceTools(ctx,ui,area)
    silhouetteTools(ctx,ui,area,abort.signal)
    fitTools(ctx,ui,area,abort.signal)
    area.append(titleRow('笔刷'),choose('毛发笔刷',[['Orbit','平移'],['Select','选择'],['Sculpt','雕刻'],['Shape','造型'],['Grab','抓取'],['Comb','梳理'],['Puff','蓬松'],['Smooth','平滑'],['Scissors','剪刀'],['Cut','剪切'],['Grow','生长'],['Part','分缝'],['Pin','固定'],['Tint','着色'],['Untint','去色'],['Roots','发根']],ui.tool,tool,'dense'),
      row('分区',select('头发分区',regions.map((r,i)=>[i,regionNames[r]??r]),ui.zone,k=>{ui.zone=+k;ctx.panel(true)})))
    const groups=lockGroups(ctx,ui,area)
    abort.signal.addEventListener('abort',()=>{groups.dispose();disposeReference()},{once:true})
    const coloring=ui.tool==='Tint'||ui.tool==='Untint'
    if(coloring||s.edits.some(e=>e.op==='Tint')){
      const input=attr(h('input'),{type:'color','aria-label':'挑染色'})
      input.value=s.accent??defaultAccent
      input.oninput=()=>redraw(g=>g.accent=input.value,'drag')
      input.onchange=()=>redraw(g=>g.accent=input.value,'commit')
      ctx.watch(()=>{input.value=ctx.s.look.groom?.accent??defaultAccent})
      area.append(row('挑染色',input))
    }
    if(ui.tool==='Roots')area.append(toggle('绘制发根线',!!ui.traceRootLine,v=>{
      ui.traceRootLine=v
      studio.display(v||s.renderMode==='strands'?'Strands':'Hybrid')
      studio.refresh()
      ctx.panel(true)
    }))
    if(ui.tool==='Roots'&&ui.traceRootLine){
      area.append(info('在可见头发上沿颜色过渡中心横向拖绘。松开后将发根长度设为最多 120 mm。按 Esc 取消，按住 Alt 旋转视角。'),
        field('笔刷深度','brushDepth',1,80,'mm','local'))
      cleanup=brush(ctx,ui)
    }else if(isCutTool(ui.tool)){
      if(studio.mode==='Strands'){
        const sweep=ui.tool==='Cut'
        const action=sweep?'点击或扫过散落的发丝。':'在头发上拖出一条线。'
        area.append(info(action+' 松开后沿标记修剪。按 Esc 取消。按住 Alt 旋转视角。'))
        if(sweep)area.append(field('半径','cutSize',2,80,'px','local'))
        area.append(field('剪切深度','cutDepth',1,80,'mm','local'),
          info('处理碎发时降低深度；要剪透较粗的发束可增大深度。'))
        cleanup=sweep?brush(ctx,ui):scissors(ctx,ui)
      }else area.append(info('切换到发丝模式以使用'+(toolNames[ui.tool]||ui.tool)+'。'))
    }else if(ui.tool!=='Orbit'){
      const roots=ui.tool==='Roots'
      if(roots)area.append(field('长度偏移','rootShift',-120,120,'mm','local'))
      const selecting=ui.tool==='Select',tracing=ui.tool==='Shape',sculpt=proportional(ui.tool)
      const hint=roots?'在可见发束上绘制发根长度。设为 0 可恢复整体长度。绘制会开启精细发丝。':
        ui.tool==='Part'?'从发缝处开始。向右拖动可分开，向左拖动可合拢，向上拖动可抬起两侧。按 Esc 取消。':
        sculpt?'拖动以重塑轮廓。开启「穿透图层」也会移动圆圈内被遮挡的发束。按 Esc 取消。':
        tracing?'从发束上开始，向其发梢描绘新路径。松开后应用。按 Esc 取消。':
        selecting?'涂抹以选中发束。按住 Shift 可添加发束。选择「全部引导线」可清除选区。':
        coloring?'在发束上涂抹以更改挑染色。可使用「强度」混合。':'在可见发束上拖动并松开以应用。'
      area.append(info(hint+' 按住 Alt 旋转视角。'),field('半径','size',3,240,'px','local'))
      if(!selecting)area.append(field('强度','strength',1,100,'%','local'))
      if(sculpt)area.append(toggle('穿透图层',ui.through,v=>{
        ui.through=v
        if(v)ui.singleGuide=false
        ctx.panel(true)
      }))
      if(!sculpt||!ui.through)area.append(field('笔刷深度','brushDepth',1,80,'mm','local'),
        toggle('单条引导线',ui.singleGuide,v=>{ui.singleGuide=v}))
      paintSelection(ctx,ui,area)
      if(sculpt)cleanup=shapeTool(ctx,ui,(...args)=>sculptStroke(studio.styled,ui,...args))
      else cleanup=tracing?shapeTool(ctx,ui):brush(ctx,ui,selecting?groups.select:undefined)
    }
    refineLocks(ctx,ui,area)
    blendTools(ctx,ui,area)
    const detailed=toggle('精细发丝',s.strandDetail,value=>redraw(g=>g.strandDetail=value,'commit'))
    const adaptive=toggle('自适应视口',adaptiveStrands(s),value=>redraw(g=>g.adaptiveStrands=value,'commit'))
    const preview=div('stack',adaptive,info('拖动时减少三角面以提升流畅度。关闭后可查看所有发丝的完整细节。照片和导出仍保留完整细节。'))
    const root=attr(h('input'),{type:'color','aria-label':'发根颜色'})
    root.oninput=()=>redraw(g=>g.rootColor=root.value,'drag')
    root.onchange=()=>redraw(g=>g.rootColor=root.value,'commit')
    const depth=field('自阴影','strandDepth',0,100,'%')
    const chroma=field('色彩对比','strandChroma',0,100,'%')
    const fullness=field('发梢饱满度','tipFullness',0,100,'%')
    const hairline=field('发际线柔和度','rootFade',0,24,'mm')
    const dye=div('stack',row('发根颜色',root),field('发根长度','rootLength',0,120,'mm'),
      field('发根过渡','rootFeather',1,80,'mm'),hairline,depth,chroma,fullness,
      info('「发根」笔刷按发束调整颜色长度。在发丝模式下，「发际线柔和度」让每根纤维在头皮处渐显，「发梢饱满度」在发梢附近保留更多粗细。'))
    ctx.watch(()=>{
      const g=ctx.s.look.groom
      detailed.querySelector('input').checked=!!g?.strandDetail
      adaptive.querySelector('input').checked=adaptiveStrands(g)
      preview.hidden=!g?.strandDetail||studio.mode!=='Strands'||!studio.view?.canReduce
      dye.hidden=!g?.strandDetail
      hairline.hidden=depth.hidden=chroma.hidden=fullness.hidden=studio.mode!=='Strands'
      root.value=g?.rootColor??detailDefaults.rootColor
    })
    area.append(field('长度','length',35,160,'%','zone'),field('蓬松度','volume',-30,100,'%','zone'),
      field('卷曲','curl',0,100,'%','zone'),field('扫向','part',-100,100,'%','zone'),
      section(ctx,'纤维细节',[field('发丝','density',1000,20000,'','global',500),field('粗细','width',30,210,'%'),
        field('覆盖率','coverage',0,150,'%'),info('「覆盖率」在混合模式下填补细发之间的空隙；「粗细」控制每根纤维。'),
        field('发簇','clump',0,100,'%'),field('毛躁度','frizz',0,100,'%')]),
      section(ctx,'质感',[field('光泽','gloss',0,100,'%'),field('深色发根','roots',0,100,'%'),field('浅色发梢','tips',0,100,'%'),detailed,preview,dye]))
    resetEdits(ctx,ui,area)
  }
  if(ui.page==='Motion'){
    const balance=button('平衡固定点',()=>{
      const stroke=balancePins(studio.styled,ui.zone)
      if(!stroke)return ctx.notify('此分区无需额外固定。')
      redraw(g=>g.edits.push(stroke),'commit')
      if(ctx.s.look.groom?.edits.at(-1)===stroke){
        const n=stroke.hits.length
        ctx.notify('已为 '+n+' 条引导线添加固定。')
      }
    },'Pin','secondary fill')
    ctx.watch(()=>{balance.disabled=ctx.loading||!studio.root.visible||!studio.styled})
    area.append(titleRow('动力学'),status,rebuild,div('groom-row',
      button('摇晃测试',()=>studio.shake(),'Play','primary fill'),
      button('静止',()=>{redraw(g=>g.wind=0,'commit');studio.stop();ctx.stage.render()},'Pause','secondary fill')),
      button('自然垂落至身体和服装',()=>{
        studio.refit()
        if(studio.stats)ctx.notify('已将 '+studio.stats.touched.toLocaleString()+' 根发丝自然垂落贴合当前服装')
      },'RefreshCw','secondary fill'),
      info('摇晃测试会对引导线施加横向冲量。风力会持续作用，直到按下「静止」。'),
      row('分区',select('固定分区',regions.map((v,i)=>[i,regionNames[v]??v]),ui.zone,v=>{ui.zone=+v;ctx.panel(true)})),
      field('发根固定','hold',0,98,'%','zone'),balance,
      info('为所选分区添加一笔「固定」。固定越强越不易移动，发梢仍然自由。'),
      field('刚度','stiffness',0,100,'%'),
      field('阻尼','damping',1,100,'%'),field('风','wind',-100,100,'%'))
    if(s.renderMode!=='strands')area.append(field('表面摩擦','friction',0,150,'%'),
      info('摩擦越大，发梢越容易在皮肤和服装上停住再滑动。设为 0 可查看完全自由滑动的相同动态。'))
  }
  if(ui.page==='Bake'){
    const count=info('')
    area.append(titleRow('导出发型'),count,status,rebuild)
    ctx.watch(()=>{
      count.textContent=studio.root.visible?(studio.base.src.length/stride)+' 条引导线 · '+s.density.toLocaleString()+' 根纤维 · 每条 24 点':''
    })
    const targets=[
      ['console','主机 / PC · 已烘焙'],
      ['portable','高细节 · GLB'],
      ['mobile','移动端 · 精简']
    ]
    const detail={
      console:'含细密发丝特写、烘焙发束动画和接触效果。包含四个 GLB、GPU 数据和一个 Three.js 播放器。',
      portable:'四个蒙皮或刚性 GLB，含精细特写。无需自定义播放器。',
      mobile:'三个轻量 GLB。近景最多 3,000 个顶点，中景 1,500 个，远景人群 500 个。'
    }
    const clips=[['auto','动态或摇晃'],['dynamic','仅动态'],['shake','摇晃示例']]
    const motion={
      auto:'若有匹配的「动态」循环则使用，否则导出三秒摇晃动画。',
      dynamic:'需要为此发型和服装完成「动态」循环。不会导出示例动画。',
      shake:'即使已有「动态」循环，也使用三秒「摇晃测试」。'
    }
    // These are export preferences. They never become edits to the groom
    // or invalidate the published body, hair and garment tracks.
    ui.gameTarget??='console'
    ui.gameMotion??='auto'
    const gameDescription=()=>detail[ui.gameTarget]+' '+motion[ui.gameMotion]
    for(const [type,label,desc] of [
      ['style','保存可编辑样式','可在另一个 Humanoit 角色上打开此 .hair 文件。'],
      ['workspace','工作区副本 · ZIP','将 .hair 和 .jpg 一起解压到 Projects/Hairstyles，然后重新打开发型库。'],
      ['game','游戏包 · ZIP',gameDescription()],
      ['live','运行时数据','包含贴合后的纤维、运动绑定、发片、贴图和绑定的 ZIP。'],
      ['glb','发片 · GLB','静态发片，带有人像空间中的贴合发梢、覆盖和颜色。'],
      ['abc','Unreal 毛发 · ABC','以厘米为单位的引导线和纤维。在 Unreal 中绑定到目标头部。'],
      ['motion','烘焙摇晃 · 3 秒','30 fps 的 90 帧引导线位置，包含当前风力设置。']
    ]){
      const hint=info(desc)
      const game=type==='game'
      const prefs=[]
      if(game){
        const setting=(label,items,key)=>{
          const input=select(label,items,ui[key],value=>{
            ui[key]=value
            hint.textContent=gameDescription()
          })
          prefs.push(input.querySelector('select'))
          return row(label,input)
        }
        area.append(titleRow('游戏导出'),setting('目标',targets,'gameTarget'),setting('动画',clips,'gameMotion'))
      }
      let exporting=false
      const save=button(label,guard(ctx,async()=>{
        if(exporting)return
        exporting=save.disabled=true
        for(const p of prefs)p.disabled=true
        hint.textContent='正在准备毛发…'
        try{
          const {bake}=await import('./bake.js')
          await bake(ctx,type,{onProgress:text=>{hint.textContent=text},signal:abort.signal,
            target:ui.gameTarget,animation:ui.gameMotion})
        }catch(e){if(e.name!=='AbortError')throw e}
        finally{
          exporting=false;save.disabled=!studio.root.visible
          for(const p of prefs)p.disabled=false
          hint.textContent=game?gameDescription():desc
        }
      }),'Download',type==='style'?'primary fill':'secondary fill')
      ctx.watch(()=>{save.disabled=exporting||!studio.root.visible})
      area.append(div('groom-save',save,hint))
      if(game)area.append(titleRow('其他格式'))
    }
  }
  return area
}
