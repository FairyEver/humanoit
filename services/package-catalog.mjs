import {libraryProtocol,libraryRoute,libraryStatusRoute,contentItems} from './content-catalog.mjs'
// Fixed publisher inputs. The library also accepts a manifest ID, resolved
// only against allowlisted Humanoit objects. No client-supplied URLs or paths.
import {characterRoutes,requiredKeys} from './character-catalog.mjs'
import {anatomyArchive} from './anatomy-source.mjs'
import files from './pack-files.json' with {type:'json'}

const unreal='https://www.unrealengine.com/eula/unrealengine'
const epic={publisher:'Epic Games',terms:unreal,license:'Unreal Engine EULA · 5.9'}
export const groups={
  character:{...epic,title:'角色编辑器',use:'身体、头部、绑定、DNA 与生成的表格数据。'},
  skin:{...epic,title:'皮肤细节',use:'皮肤面板中的九张可选 2K 法线与凹陷贴图。'},
  ...Object.fromEntries(contentItems.map(item=>[item.id,item])),
  athletic:{...epic,title:'运动体型',use:'BodySources 中的可选身体来源。'},
  momentum:{title:'Momentum Human Rig',publisher:'Meta',license:'Apache 2.0',terms:'./body/NOTICE.txt',
    use:'旧版身体绑定与影棚着色。请在本地重新打包 v1.2.2 绑定。'},
  anatomy:{title:'面部解剖',publisher:'BodyParts3D',license:'CC BY 4.0',terms:'./licenses/BodyParts3D.txt',
    use:'用于组织模拟的颅骨几何。请在本地运行图集转换器。'},
  textiles:{title:'After Hours 面料细节',publisher:'Humanoit · private authoring',revision:'after-hours-textiles-v1',
    license:'Local use only · distribution pending review',terms:'https://ai.google.dev/gemini-api/terms',
    source:'Local material swatches generated with Google Nano Banana from user-supplied references',
    use:'可选服装表面贴图。仅导入已获授权的本地副本，然后重新打开工作区。'},
  stockings:{title:'丝袜细节',publisher:'Sakura Rabbit',license:'Rights review pending',
    use:'褶皱、织纹与破损贴图。仅使用从你有权使用的来源在本地转换的文件。'}
}
// Verify size and digest together, including supported earlier versions.
export function fileVersions(record){
  return [record,record.legacy,record.original,...(record.previous??[])].filter(Boolean)
}
export function expectedHash(record,size){
  return fileVersions(record).find(pin=>pin.bytes===size)?.sha256
}
export function matchesHash(record,size,hash){
  return Number.isSafeInteger(size)&&typeof hash==='string'&&
    fileVersions(record).some(pin=>pin.bytes===size&&pin.sha256===hash)
}
export const entries=Object.entries(files)
export const footsieKeys=entries.filter(([,record])=>record.group==='footsie2'||record.group==='footsie2-profile').map(([key])=>key)
export const textileKeys=entries.filter(([,record])=>record.group==='textiles').map(([key])=>key)
export const packageBase='/api/humanoit/packages'
export const fileRoute=key=>packageBase+'/file/'+key
export const modelRoute=id=>packageBase+'/model/'+id
export const models={
  face:{title:'面部特征点',use:'在参考照片中识别面部特征。',bytes:3758596,
    url:'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
    sha256:'64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff'},
  pose:{title:'身体特征点',use:'将姿势和轮廓与参考照片匹配。',bytes:9398198,
    url:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
    sha256:'5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1'}
}
for(const [id,file] of Object.entries(models))Object.freeze(Object.assign(file,{
  publisher:'Google MediaPipe',license:'Apache 2.0',terms:'./licenses/MediaPipe.txt',
  revision:'mediapipe-v1-'+file.sha256,path:id+'.task'
}))
Object.freeze(models)
export const conversions={
  anatomy:{...groups.anatomy,bytes:2797236,key:'Addons/anatomy/atlas.json',path:'atlas.json',
    url:anatomyArchive.url,
    use:'下载选定的颅骨表面并在本地简化，用于组织模拟。'}
}
for(const [id,item] of Object.entries(conversions))Object.freeze(Object.assign(item,{
  revision:id+'-v1-'+files[item.key].sha256
}))
export const managed=Object.freeze({...models,...conversions})

export const packageRoutes=new Map([
  [packageBase,['GET']],
  [libraryRoute,['GET','POST']],[libraryStatusRoute,['GET']],
  ...characterRoutes,
  ...entries.map(([key])=>[fileRoute(key),['GET']]),
  ...Object.keys(managed).map(id=>[modelRoute(id),['GET','POST']])
])

// Older Companions reject unknown routes before CORS. Probing one would
// look like a network failure and disconnect the entire editor session.
export function supportsPackageRoute(path,service){
  if(path===libraryRoute||path===libraryStatusRoute)return service?.library===libraryProtocol
  return packageRoutes.has(path)
}

export function inventory(present){
  const found=new Set(present)
  return Object.fromEntries(Object.keys(groups).map(id=>{
    const list=id==='character'?requiredKeys:entries.filter(([,record])=>record.group===id).map(([key])=>key)
    const missing=list.filter(key=>!found.has(key))
    return [id,{count:list.length,bytes:list.reduce((n,key)=>n+files[key].bytes,0),missing}]
  }))
}

// Only these add-ons can be requested by their legacy asset URLs.
export const addonPaths=new Map(entries.filter(([key])=>key.startsWith('Addons/')&&(!/\.(txt|json)$/.test(key)||key.startsWith('Addons/accessories/')||footsieKeys.includes(key)))
  .map(([key])=>[key.slice('Addons/'.length),key]))
export const atlasKey='Addons/anatomy/atlas.json'
export const contactKey='Addons/stockings/contact.txt'
