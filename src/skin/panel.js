import './panel.css'
import {download} from '../app/download.js'
import {skinValues,readSkinFile} from './file.js'
export {skinValues}
import {inspectCheek} from './focus.js'
import {skinGroups,skinDefaults,skinLibrary,tones,finishes,views,applyFinish} from './parameters.js'

// Display-only labels. Group names, finish keys and view values stay unchanged
// because they are used as state keys, filters and shader channel indices.
const groupLabels={
  'Library detail':'库细节',
  'Body detail':'身体细节',
  'Body pigmentation':'身体色素',
  'Pigment':'色素',
  'Blood & color variation':'血液与色彩变化',
  'Subsurface scattering':'次表面散射',
  'Oil & highlights':'油脂与高光',
  'Pores & fine lines':'毛孔与细纹',
  'Photo detail':'照片细节',
  'Freckles & spots':'雀斑与斑点'
}
const finishLabels={
  Natural:'自然',
  'Soft matte':'柔哑光',
  Dewy:'水润',
  Oily:'油光',
  'After exercise':'运动后',
  Freckled:'雀斑',
  Weathered:'风霜',
  Custom:'自定义'
}
const viewLabels={
  Shaded:'着色',
  Albedo:'反照率',
  Roughness:'粗糙度',
  Oil:'油光',
  Curvature:'曲率',
  Thickness:'厚度',
  Scattering:'散射',
  Specular:'高光',
  Normals:'法线',
  'Micro relief':'微观起伏',
  'Detail fade':'细节衰减'
}

// Inspector state is local. Diagnostic channels never go into a saved look.
export function skinPanel({read,change,base,saved,resetLabel,focus,stage,view,onMacro,packages,open=new Map()}){
  const root=document.createElement('div')
  const epic=stage.figure.body.engine==='epic'
  const groups=skinGroups.filter(g=>epic||g.name!=='Body detail')
  root.className='skin-panel'
  root.innerHTML=`
    <div class="sk-intro">
      <div class="sk-actions"><button data-zoom="head">面部</button><button data-zoom="macro" title="缩放至脸颊以检查毛孔">微距</button><button data-zoom="hands">手部</button><button data-zoom="full">全身</button><button class="sk-reset">重置皮肤</button></div>
      <label class="sk-view">检查<select aria-label="检查皮肤">${views.map(v=>'<option value="'+v+'">'+(viewLabels[v]??v)+'</option>').join('')}</select></label>
      <label class="sk-view">库<select aria-label="皮肤库"></select></label>
      <span class="sk-library-status" role="status" hidden></span>
      <button type="button" class="sk-packages" hidden>打开扩展包</button>
      <div class="sk-tone"><label>基础肤色 <input type="color" aria-label="自定义肤色"></label><output></output></div>
      <div class="sk-colors">${tones.map(t=>`<button aria-label="肤色 ${t}" title="${t}" style="background:${t}"></button>`).join('')}</div>
      <label class="sk-view">肤质<select aria-label="皮肤肤质">${Object.keys(finishes).map(v=>'<option value="'+v+'">'+(finishLabels[v]??v)+'</option>').join('')}<option value="Custom" disabled>${finishLabels.Custom}</option></select></label>
    </div>
    ${groups.map(({name,controls})=>`<details ${name==='Library detail'?'class="sk-library"':''} ${(open.get(name)??['Library detail','Body detail','Pigment'].includes(name))?'open':''}>
      <summary>${groupLabels[name]??name}</summary>
      ${name==='Photo detail'?'<div class="sk-actions"><button class="sk-map">移除照片细节</button></div>':''}
      ${controls.map(c=>`<div class="sk-row" data-control="${c.id}" title="${c.tip}">
        <div><label for="sk-${c.id}">${c.label}</label><input type="number" aria-label="${c.label} 值" step="${c.step}" min="${c.min}" max="${c.max}"><span>${c.unit}</span><button aria-label="重置 ${c.label}" title="重置 ${c.label}">↺</button></div>
        <input id="sk-${c.id}" type="range" aria-label="${c.label}" min="${c.min}" max="${c.max}" step="${c.step}">
      </div>`).join('')}
    </details>`).join('')}
    <div class="sk-files"><button>导入皮肤</button><button>保存皮肤</button><input type="file" accept=".json" hidden></div>
    <p role="status"></p>`
  const one=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)]
  const [inspect,library,finish]=all('select'),color=one('[type=color]'),chips=all('.sk-colors button')
  for(const [id,label] of Object.entries(skinLibrary))library.add(new Option(label,id))
  const status=one('p[role=status]'),libraryStatus=one('.sk-library-status')
  const openPackages=one('.sk-packages')
  if(packages)openPackages.onclick=packages
  const rows=[]
  const material=stage.figure.surface.material
  const textureStatus=document.createElement('p')
  const textureChanged=()=>{
    libraryStatus.textContent=material.userData.skinLibraryStatus||''
    libraryStatus.hidden=!libraryStatus.textContent||library.value==='procedural'
    openPackages.hidden=!packages||libraryStatus.hidden||!stage.figure.surface.library?.failed
    textureStatus.textContent=material.userData.bodyTextureStatus||''
    textureStatus.hidden=!textureStatus.textContent
  }
  material.addEventListener('bodytexture',textureChanged)
  const matches=Object.entries(finishes).map(([key])=>{
    const fields={}
    applyFinish(fields,key)
    return [key,Object.entries(fields)]
  })
  function refresh(){
    const look=read(),s=skinValues(look),initial=saved?skinValues(saved()):skinDefaults
    library.value=s.skinLibrary
    one('.sk-library').classList.toggle('sk-inactive',s.skinLibrary==='procedural')
    textureChanged()
    const remove=one('.sk-map')
    remove.disabled=!look.faceMap
    remove.textContent=look.faceMap?'移除照片细节':'暂无照片细节'
    color.value=s.skin||base()
    one('output').textContent=color.value.toUpperCase()
    chips.forEach((b,i)=>b.setAttribute('aria-pressed',tones[i]===color.value))
    for(const {c,bar,num,button,row} of rows){
      const v=s[c.id]
      if(document.activeElement!==num)num.value=v
      bar.value=v
      row.style.setProperty('--amount',((v-c.min)/(c.max-c.min))*100+'%')
      button.disabled=v===initial[c.id]
      if(saved){
        button.title='重置 '+c.label+' 为 '+resetLabel()+' · '+initial[c.id]+c.unit
        row.classList.toggle('changed',!button.disabled)
      }
    }
    finish.value=matches.find(([,values])=>values.every(([id,v])=>v===s[id]))?.[0]||'Custom'
    inspect.selectedIndex=stage.figure.surface.uniforms.skinLight.value.z
  }
  function edit(fn,phase='commit'){
    status.textContent=''
    change(fn,phase)
    refresh()
  }
  function diagnostic(i){
    stage.figure.surface.uniforms.skinLight.value.z=i
    inspect.selectedIndex=i
    stage.render()
  }
  inspect.onchange=()=>diagnostic(inspect.selectedIndex)
  library.onchange=()=>{const id=library.value;edit(look=>look.skinLibrary=id)}
  for(const b of all('[data-zoom]'))b.onclick=()=>{
    if(b.dataset.zoom!=='macro')return focus(b.dataset.zoom)
    onMacro?.()
    inspectCheek(stage,view)
  }
  function bind(input,apply){
    let active=false
    input.oninput=()=>{active=true;edit(apply,'drag')}
    input.onchange=input.onblur=input.onpointercancel=()=>{
      if(active){active=false;edit(apply,'end')}
    }
  }
  bind(color,look=>look.skin=color.value)
  chips.forEach((b,i)=>b.onclick=()=>edit(look=>look.skin=tones[i]))
  finish.onchange=()=>{const key=finish.value;edit(look=>applyFinish(look,key))}
  one('.sk-map').onclick=()=>edit(look=>{delete look.faceMap})
  one('.sk-reset').onclick=()=>{diagnostic(0);edit(look=>Object.assign(look,saved?skinValues(saved()):{...skinDefaults,skinLibrary:'procedural',skin:base(),faceMap:null}))}
  all('details').forEach((box,i)=>{
    const {name,controls}=groups[i]
    if(name==='Body detail'&&!stage.figure.surface.uniforms.bodyDetailMap.value){
      box.querySelectorAll('.sk-row').forEach(row=>row.remove())
      const note=document.createElement('p')
      note.className='sk-missing'
      note.textContent='身体细节需要可选的皮肤细节扩展包。'
      box.append(note)
      if(packages){
        const setup=document.createElement('button')
        setup.type='button'
        setup.className='sk-packages'
        setup.textContent='打开扩展包'
        setup.onclick=packages
        box.append(setup)
      }
      return
    }
    if(name==='Body detail'){
      box.append(textureStatus)
    }
    box.ontoggle=()=>{if(box.isConnected&&!box.hasAttribute('data-filter'))open.set(name,box.open)}
    box.querySelectorAll('.sk-row').forEach((row,j)=>{
      const c=controls[j],[num,bar]=row.querySelectorAll('input'),button=row.querySelector('button')
      if(c.id==='skinBodyTexture'){
        // Fetch only the final selection when dragging across the nine sets.
        bar.oninput=()=>{num.value=bar.value}
        bar.onchange=()=>edit(look=>look[c.id]=+bar.value)
      }else bind(bar,look=>look[c.id]=+bar.value)
      button.onclick=()=>edit(look=>look[c.id]=saved?skinValues(saved())[c.id]:c.default)
      if(saved){
        button.classList.add('reset-value')
        row.querySelector('label').ondblclick=()=>button.click()
      }
      num.onkeydown=e=>{
        if(e.key==='Escape'){num.value=bar.value;e.stopPropagation();num.blur()}
        if(e.key==='Enter')num.blur()
      }
      num.onchange=()=>{
        if(num.value===''){num.value=bar.value;return}
        bar.value=num.value
        num.value=bar.value
        edit(look=>look[c.id]=+bar.value)
      }
      rows.push({c,bar,num,button,row})
    })
  })
  const file=one('[type=file]'),[load,save]=all('.sk-files button')
  load.onclick=()=>file.click()
  file.onchange=async()=>{
    const item=file.files[0]
    if(!item)return
    try{
      // A full face map plus the optional 512 × 256 lip chart occupy 1.29 MB.
      if(item.size>1.4e6)throw Error()
      const values=readSkinFile(JSON.parse(await item.text()))
      if(root.isConnected)edit(look=>Object.assign(look,values))
    }catch{status.textContent='请选择从此面板保存的 Humanoit 皮肤 JSON 文件。'}
    file.value=''
  }
  save.onclick=()=>{
    const data=JSON.stringify({format:'humanoit-skin-1',skin:skinValues(read())},null,2)
    download(data,'Humanoit-skin.json','application/json')
  }
  refresh()
  return {root,refresh,clearView:()=>{
    material.removeEventListener('bodytexture',textureChanged)
    if(inspect.selectedIndex&&stage.renderer.domElement.isConnected)diagnostic(0)
  }}
}
