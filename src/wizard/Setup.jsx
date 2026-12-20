import React,{useEffect,useRef,useState} from 'react'
import {Box,ChevronRight,Copy,Images,Link2} from 'lucide-react'
import {getIntegrationStatus} from '../app/api-keys.js'
import {ensureCompanion} from '../platform/companion.js'
import './setup.css'

function useKeys(){
  const [keys,setKeys]=useState()
  useEffect(()=>{
    let version=0
    async function refresh(){
      const current=++version
      const result=await getIntegrationStatus().catch(()=>null)
      if(current===version)setKeys(result)
    }
    const controller=new AbortController()
    for(const name of ['humanoit-keys-changed','humanoit-companion-changed','focus'])
      window.addEventListener(name,refresh,{signal:controller.signal})
    refresh()
    return ()=>{version++;controller.abort()}
  },[])
  return keys
}

function Provider({id,name,icon:Icon,keys,allowed,requesting,toggle,settings,children}){
  const disabled=keys?.[id+'Enabled']===false||(id==='tripo'&&keys?.tripoMulti===false)
  const status=keys===undefined?'检查中…':!keys?'检查设置':!keys[id]?'添加 API 密钥':
    disabled?'在设置中启用':'密钥已保存'
  const ready=keys?.[id]&&!disabled
  const label=id==='gemini'?'允许助手向 Gemini 发送参考图，为本次新建角色向导进行付费图像生成，重新加载后仍然有效':
    '允许本次新建角色向导使用付费 Tripo 扫描。通过十个视角后将启动与已配对助手协作的详细头部扫描。'
  return <div className="hw-provider">
    <button type="button" className="hw-provider-link" onClick={()=>settings(id)}
      title={'打开设置 → 集成 → '+name+' 以管理你的 API 密钥'}>
      <Icon size={16}/>
      <span><strong>{name}<em data-ready={!!ready}>{status}<ChevronRight size={12}/></em></strong>
        <small>{children}</small></span>
    </button>
    <button type="button" className="hw-allow" role="switch" aria-checked={allowed}
      aria-label={label} title={label} disabled={!allowed&&(!ready||requesting)}
      onClick={()=>toggle(id,!allowed)}><span/></button>
  </div>
}

function Pairing({assistant,settings}){
  const paired=assistant.paired,ready=paired&&assistant.control&&assistant.capture
  const waiting=assistant.linked&&!paired
  const detail=waiting?'正在重新连接…':!assistant.enabled?'启用 MCP':!paired?'配对助手':!ready?'允许控制与画面捕获':'已连接'
  const hint=waiting?'请启动同一个助手。如果它提示没有保存的配对信息，请打开设置并选择「续期配对并复制」。':
    '在设置中启用 MCP，并将一次性配对说明复制到受信任的助手。允许控制与视口捕获。允许访问项目文件，以便进行 Tripo 扫描和保存项目。'
  return <button type="button" className="hw-provider-link hw-pair" onClick={()=>settings('mcp')}
    title={hint}>
    <Link2 size={16}/>
    <span><strong>MCP<em data-ready={ready}>{detail}<ChevronRight size={12}/></em></strong>
      <small>{ready?'已可访问对话与图像。':waiting?'打开设置以重新连接或续期配对。':'配对后可共享对话与图像。'}</small></span>
  </button>
}

export function Setup({state,act,assistant,handoff,onSettings,notify,allowGeneration,setAllowGeneration}){
  const [,refresh]=useState(0)
  useEffect(()=>{
    const update=()=>refresh(n=>n+1)
    assistant.changes.addEventListener('change',update)
    return ()=>assistant.changes.removeEventListener('change',update)
  },[assistant])
  const pairing=assistant.enabled&&!assistant.linked&&!assistant.paired
  const keys=useKeys()
  const [pending,setPending]=useState(false)
  const manual=useRef(null)
  const request=useRef(null)
  useEffect(()=>()=>request.current?.abort(),[state.id])
  async function toggle(id,enabled){
    if(enabled){
      const controller=new AbortController()
      request.current=controller
      setPending(true)
      try{
        const available=await ensureCompanion('wizard',{signal:controller.signal}).catch(()=>false)
        if(controller.signal.aborted)return
        if(!available)return notify('请连接 Humanoit 伴侣服务以允许生成。')
      }finally{setPending(false)}
    }
    if(id==='gemini')setAllowGeneration(enabled)
    else await act({type:'tripo',enabled}).catch(()=>{}) // act displays failures
  }
  function copied(){
    handoff.copied()
    notify('指令已复制。请粘贴到受信任的本地助手中以开始或继续构建。')
  }
  async function copy(){
    let text
    try{text=await handoff.text()}catch(error){return notify(error.message)}
    try{
      await navigator.clipboard.writeText(text)
      copied()
    }catch{
      if(!manual.current)return
      const area=manual.current.querySelector('textarea')
      area.value=text
      manual.current.showModal()
      area.select()
    }
  }
  return <section className="hw-setup" aria-label="新建角色向导集成">
    <Provider id="gemini" name="Nano Banana" icon={Images} keys={keys} settings={onSettings}
      allowed={allowGeneration} toggle={toggle} requesting={pending}>
      付费预览图 · 保存供本次新建角色向导使用
    </Provider>
    <Provider id="tripo" name="Tripo" icon={Box} keys={keys} settings={onSettings}
      allowed={state.tripo} toggle={toggle} requesting={pending}>
      通过后执行详细头部扫描 · 付费
    </Provider>
    <Pairing assistant={assistant} settings={onSettings}/>
    <button type="button" className="hw-copy" onClick={copy} aria-label="复制 LLM 指令"
      aria-describedby={pairing?'hw-pair-code':undefined}
      data-next={state.started&&!state.instructionsCopied&&state.nodes.ideation.status==='ready'}
      title={pairing?'包含你的一次性配对码。请仅粘贴到受信任的本地助手中。':
        '将此新建角色向导的对话和图像共享给你的受信任本地助手。'}>
      <Copy size={14}/><span>复制 LLM 指令
        {pairing&&<small id="hw-pair-code">包含一次性 MCP 配对码</small>}</span>
    </button>
    <dialog key={state.id} ref={manual} className="hw-copy-manual" aria-label="复制 LLM 指令"
      onClose={e=>{e.currentTarget.querySelector('textarea').value=''}}>
      <h3>请将选中的文本复制到受信任的本地助手中。</h3>
      <textarea readOnly aria-label="LLM 指令" onCopy={e=>{
        const area=e.currentTarget
        if(area.value&&area.selectionStart===0&&area.selectionEnd===area.value.length)copied()
      }}/>
      <button type="button" className="hw-copy" onClick={()=>manual.current.close()}>完成</button>
    </dialog>
  </section>
}
