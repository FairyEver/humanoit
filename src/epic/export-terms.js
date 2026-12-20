// End-user downloads only. Local saves and checkpoints never pass through here.
const agreementKey='humanoit.export.character.2026-12-10'
// Only fixed local text can enter the consent dialog. File names and project
// metadata never become markup.
const contents=new Map([
  ['obj','此 OBJ 包含 Epic 角色几何体。适配自定义网格会改变其形状，并保留模板拓扑结构。'],
  ['glb','此 GLB 包含 Epic 角色几何体、绑定数据与材质。'],
  ['animation','此动画 GLB 包含 Epic 身体与面部几何体及绑定数据。'],
  ['game','此游戏 GLB 使用 Epic 几何体与绑定数据，即使采用精简骨架也如此。'],
  ['templates','这些 OBJ 模板包含 Epic 几何体与 UV。'],
  ['bodyState','此身体记录包含针对 Epic 身体与骨架的调整。'],
  ['faceState','此面部记录包含针对 Epic 面部的调整。'],
  ['maps','这些贴图可能包含 Epic 面部与身体纹理。'],
  ['faceMaps','这些贴图可能包含 Epic 面部纹理。'],
  ['assembly','此装配体包含 Epic 几何体、绑定数据与编辑记录。']
])
export function createExportConsent(){
  return createExportNotice(agreementKey,'角色资源包条款',kind=>`
      <p>${contents.get(kind)??'角色导出可能包含来自 Epic Games 的网格、绑定数据、贴图或头发。'}</p>
      <p>请查阅<a href="./licenses/Unreal-Engine.txt" target="_blank" rel="noopener">发布方协议</a>（December 10, 2026，2026 年 12 月 10 日）。</p>
      <p>选择“同意并下载”即表示我接受该协议，包括适用的版税义务，
      适用于本次及后续受该协议涵盖的导出。对于我所代表的任何组织，我拥有代表其同意的授权。</p>
      <p><a href="./licenses/index.html#exports" target="_blank" rel="noopener">其他资源条款与致谢</a></p>`)
}

// Each notice uses its own versioned key and fixed, application-owned text.
export function createExportNotice(key,title,content){
  let accepted=false,pending
  return function confirmExport(kind){
    if(accepted)return true
    try{if(sessionStorage.getItem(key)==='accepted')return true}catch{}
    if(pending)return pending
    const dialog=document.createElement('dialog')
    dialog.className='license-dialog'
    dialog.setAttribute('aria-label',title)
    dialog.innerHTML=`
      <h2>${title}</h2>
      ${typeof content==='function'?content(kind):content}
      <form method="dialog">
        <button value="cancel" autofocus>取消</button>
        <button value="agree">同意并下载</button>
      </form>`
    document.body.append(dialog)
    dialog.showModal()
    pending=new Promise(resolve=>{
      dialog.onclose=()=>{
        accepted=dialog.returnValue==='agree'
        if(accepted)try{sessionStorage.setItem(key,'accepted')}catch{}
        dialog.remove()
        pending=null
        resolve(accepted)
      }
    })
    return pending
  }
}

// Shared text for the existing README files in covered archives. Keep their
// entry names stable so existing importers and project files still work.
export const epicExportNotice=[
  '',
  'For assets from Epic Games, retain the applicable notices and review the publisher terms before sharing.',
  'https://www.unrealengine.com/eula/unrealengine',
  'Unreal® is a trademark or registered trademark of Epic Games, Inc. in the United States of America and elsewhere.',
  'Unreal® Engine, Copyright 1998 - 2026, Epic Games, Inc. All rights reserved.'
]
