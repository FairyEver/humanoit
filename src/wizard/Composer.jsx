import {useEffect,useRef,useState} from 'react'
import {ArrowRight,ImagePlus,Mic,SendHorizontal,Square,X} from 'lucide-react'
import './composer.css'

const mimeTypes=['image/png','image/jpeg','image/webp']
export function imageError(file){
  if(!mimeTypes.includes(file.type))return '请选择 PNG、JPG 或 WebP 图像。'
  if(!file.size)return '该图像文件为空。'
  return file.size>12*1024*1024?'每张图像不能超过 12 MB。':''
}

function Attachment({file,number,disabled,remove}){
  const [url,setUrl]=useState()
  useEffect(()=>{
    const src=URL.createObjectURL(file)
    setUrl(src)
    return ()=>URL.revokeObjectURL(src)
  },[file])
  return <div className="hw-attachment" title={file.name}>
    <img alt={file.name} src={url} draggable={false}/>
    <span>{number}</span>
    <button type="button" aria-label={'移除图像 '+number} disabled={disabled} onClick={remove}><X size={13}/></button>
  </div>
}

const speechErrors={
  'not-allowed':'请在浏览器设置中允许使用麦克风以进行听写。',
  'service-not-allowed':'此浏览器已禁用语音识别。',
  'audio-capture':'请检查麦克风连接和权限。',
  'no-speech':'未检测到语音。请点击麦克风重试。',
  'network':'语音识别无法连接。请检查网络。'
}

// Only one card may listen at a time. Never submit a transcript automatically.
let activeMic
function useDictation(setText,setError){
  const current=useRef(null)
  const [listening,setListening]=useState(false)
  const [interim,setInterim]=useState('')
  useEffect(()=>{
    // The workspace can be hidden and restored with the draft intact.
    setListening(false)
    setInterim('')
    function hide(){if(document.hidden)current.current?.stop()}
    document.addEventListener('visibilitychange',hide)
    return ()=>{
      document.removeEventListener('visibilitychange',hide)
      const mic=current.current
      if(!mic)return
      current.current=null
      if(activeMic===mic)activeMic=null
      mic.abort()
    }
  },[])

  function toggle(){
    if(current.current){current.current.stop();return}
    const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
    if(!Recognition)return setError('此浏览器不支持语音听写。请尝试使用 Chrome，或使用键盘自带的听写功能。')
    setError('')
    try{
      activeMic?.stop()
      const mic=new Recognition()
      mic.lang=navigator.language
      mic.continuous=true
      mic.interimResults=true
      mic.onresult=event=>{
        if(current.current!==mic)return
        let draft=''
        for(let i=event.resultIndex;i<event.results.length;i++){
          const result=event.results[i],phrase=result[0].transcript.trim()
          if(!phrase)continue
          if(result.isFinal)setText(text=>text+(text&&!/\s$/.test(text)?' ':'')+phrase)
          else draft+=' '+phrase
        }
        setInterim(draft.trim())
      }
      mic.onend=()=>{
        if(current.current!==mic)return
        current.current=null
        if(activeMic===mic)activeMic=null
        setListening(false)
        setInterim('')
      }
      mic.onerror=event=>{
        if(current.current!==mic)return
        setError(speechErrors[event.error]||'听写已停止。请重试麦克风。')
        mic.onend()
      }
      current.current=activeMic=mic
      setListening(true)
      mic.start()
    }catch{
      current.current?.onend()
      setError('无法开始听写。请检查麦克风访问权限后重试。')
    }
  }
  return {listening,interim,toggle}
}

export function Composer({placeholder,submitLabel='发送',onSubmit,requireImages,requireText,disabled,large}){
  const input=useRef(null)
  const [files,setFiles]=useState([])
  const [text,setText]=useState('')
  const [error,setError]=useState('')
  const [drag,setDrag]=useState(false)
  const [sending,setSending]=useState(false)
  const {listening,interim,toggle}=useDictation(setText,setError)
  const locked=disabled||sending
  const hasText=!!text.trim(),hasImages=files.length>0
  const canSend=!locked&&!listening&&(hasText||hasImages)&&(!requireText||hasText)&&(!requireImages||hasImages)
  const micLabel=listening?'停止听写':'使用麦克风听写'
  const shortcut=large?'Ctrl / ⌘ + Enter':'Enter'

  function add(incoming){
    if(locked)return
    const images=Array.from(incoming)
    const valid=images.filter(file=>!imageError(file))
    const rejected=images.find(imageError)
    setError(rejected?imageError(rejected):'')
    setFiles(previous=>previous.concat(valid))
  }

  async function submit(){
    if(!canSend)return
    setSending(true)
    setError('')
    try{
      await onSubmit({text:text.trim(),files})
      setText('')
      setFiles([])
    }catch(e){setError(e.message||'发送失败，请重试。')}
    finally{setSending(false)}
  }

  return <div className={'hw-composer'+(large?' hw-composer-large':'')+(drag?' hw-drag':'')}
    onDragOver={e=>{
      if(!e.dataTransfer.types.includes('Files'))return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect=locked?'none':'copy'
      setDrag(!locked)
    }}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDrag(false)}}
    onDrop={e=>{
      if(!e.dataTransfer.types.includes('Files'))return
      e.preventDefault()
      e.stopPropagation()
      setDrag(false)
      add(e.dataTransfer.files)
    }}
    onPaste={e=>{
      if(!e.clipboardData.files.length)return
      e.preventDefault()
      e.stopPropagation()
      add(e.clipboardData.files)
    }}>
    <input ref={input} type="file" multiple hidden disabled={locked} accept={mimeTypes.join(',')}
      onChange={e=>{add(e.target.files);e.target.value=''}}/>
    {large&&!files.length&&<button type="button" className="hw-drop" disabled={locked} onClick={()=>input.current.click()}>
      <ImagePlus size={26} strokeWidth={1.6}/>
      <strong>拖放参考图</strong>
      <span>浏览或粘贴 · PNG、JPG、WebP，每张不超过 12 MB</span>
    </button>}
    {files.length>0&&<div className="hw-attachments">
      {files.map((file,index)=><Attachment key={index} file={file} number={index+1} disabled={locked}
        remove={()=>setFiles(files.filter((_,i)=>i!==index))}/>)}
    </div>}
    <div className="hw-compose-box">
      <textarea aria-label={placeholder||'消息'} placeholder={placeholder} value={text}
        rows={large?3:1} disabled={disabled} readOnly={sending} required={requireText}
        onChange={e=>setText(e.target.value)}
        onKeyDown={e=>{
          if(e.key!=='Enter'||e.shiftKey||e.nativeEvent.isComposing||large&&!e.ctrlKey&&!e.metaKey)return
          e.preventDefault()
          e.stopPropagation()
          submit()
        }}/>
      <div className="hw-compose-tools">
        <button type="button" disabled={locked} className="hw-compose-icon" aria-label="添加图像"
          title="添加图像或粘贴截图" onClick={()=>input.current.click()}><ImagePlus size={16}/></button>
        <button type="button" disabled={locked&&!listening} className="hw-compose-icon"
          aria-label={micLabel} aria-pressed={listening} onClick={toggle}
          title={listening?micLabel:'听写 · 浏览器可能会将语音发送至其转写服务'}>
          {listening?<Square size={12} fill="currentColor"/>:<Mic size={16}/>}
        </button>
        <span role="status">{listening?'正在聆听…':files.length>0?files.length+' 张图像':null}</span>
        <button type="button" className="hw-compose-send" disabled={!canSend} onClick={submit}
          title={submitLabel+' ('+shortcut+')'}>
          {sending?'发送中…':submitLabel}{large?<ArrowRight size={14}/>:<SendHorizontal size={14}/>}
        </button>
      </div>
    </div>
    {interim&&<div className="hw-transcript">{interim}</div>}
    {error&&<div role="alert">{error}</div>}
  </div>
}
