// A revision identifies the exact UTF-8 manifest by byte length and digest.
// Stable routes let a newer editor request data with an existing Companion.
import files from './pack-files.json' with {type:'json'}
import accessories from './accessory-catalog.json' with {type:'json'}

export const libraryProtocol=1
export const libraryRoute='/api/humanoit/packages/library'
export const libraryStatusRoute=libraryRoute+'/status'
export const contentOrigin='https://humanoit.dev/library/'
// Publish only the pins. Both private packages use the same immutable
// manifest format as public content so existing Companions can read them.
const footPackages=[{
  id:'footsie2',title:'Footsie 2 · 站姿研究',
  revision:'1364-780080f470f904bf0156b16cf62b3a446bd91c81e4a144ec5053b63f4aa2e582',
  source:'Local Footsie 2 runtime, fitted Tripo reconstruction, BodyParts3D 20130619 adaptation and HappyWan motion',
  use:'可选解剖、皮肤贴图与站姿动态。仅使用已获授权的私有研究副本。'
},{
  id:'footsie2-profile',title:'Footsie 2 · 适配身份',
  revision:'355-7955d663916e209bb8a0ae364e7b0ad2cb330c7bae7e90b0c4e5631ee7608aef',
  source:'Local Humanoit fit to the private Footsie 2 study',
  use:'可选身份与表面适配。仅使用已获授权的私有适配副本。'
}].map(item=>({...item,version:1,kind:'feet',publisher:'Humanoit · private authoring',
  starter:false,distributable:false,dependencies:['character'],
  license:'Authorized local use only',terms:'./licenses/index.html#footsie2',
  keys:Object.keys(files).filter(key=>files[key].group===item.id).sort()
}))
export const contentItems=[...footPackages,{
  id:'porcelain',version:1,kind:'skin',title:'Soft Porcelain',publisher:'Humanoit',
  revision:'352-b6ee93e729b81ed55b88fc9f5599908c621bd523b036131b0ee9b46eaa04cfa6',
  dependencies:['character'],starter:true,distributable:true,
  terms:'./licenses/index.html#porcelain',license:'MIT',source:contentOrigin,
  use:'用于“外观 → 皮肤”的颜色、粗糙度与凹凸贴图。',
  keys:['color','gray','normal'].map(name=>'Addons/skin/porcelain/'+name+'.png')
},{
  id:'sora-05',version:1,kind:'face',title:'Sora 05',publisher:'Humanoit',recommendedFill:'realistic',
  revision:'162-278592f2d8e9c534225df37605fc9c1d24a217d70a363bc8a896c4abd51714dd',
  dependencies:['character'],starter:true,distributable:true,
  terms:'./licenses/index.html#library',license:'Humanoit content terms',source:contentOrigin,
  use:'可用于“面部 → 造型 → 面部预设”的可编辑脸型、肤色、唇部与颈部适配。',
  keys:['Addons/faces/sora-05.face']
},{
  id:'lexi',version:1,kind:'face',title:'Lexi',publisher:'Humanoit · private authoring',recommendedFill:'realistic',
  revision:'159-a45b75774c74aaf172e234e88e1fc3d5d1ed36010529de506589cc4bfc5f717c',
  dependencies:['character'],starter:false,distributable:false,
  terms:'./licenses/index.html#local-faces',license:'Local use only',source:'Authorized local Lexi.face',
  use:'导入已获授权的本地副本，即可在“面部 → 造型 → 面部预设”中使用此脸型。',
  keys:['Addons/faces/lexi.face']
},{
  id:'shadow-blonde',version:1,kind:'hairstyle',title:'Shadow Blonde · 层次波浪发',publisher:'Humanoit',
  revision:'260-36cbfc6e572a9b5df1538591a09d6e774dac82c895196cce42721eb3c70c556c',
  dependencies:['character'],starter:true,distributable:true,
  terms:'./licenses/index.html#library',license:'Humanoit content terms',source:contentOrigin,
  use:'可用于“发型 → 发型 → 库”的可编辑层次波浪卷发，带深色发根。',
  strandSha256:'e4cfa0fa964cc28c4384a9133553e5d188f32d342d74d69f188c04f16e162815',
  keys:['Addons/hairstyles/shadow-blonde.jpg','Addons/hairstyles/shadow-blonde.hair']
},...accessories.map(item=>({...item,kind:'accessories',dependencies:['character'],source:contentOrigin}))
].map(item=>Object.freeze({...item,route:libraryRoute,bytes:item.keys.reduce((sum,key)=>sum+files[key].bytes,0)}))
export const contentFiles=new Map(contentItems.flatMap(item=>item.keys.map((key,index)=>[key,{item,index}])))
export const manifestBytes=({id,version},records)=>JSON.stringify({format:'humanoit-content-1',id,version,
  files:records.map(({bytes,sha256})=>({bytes,sha256}))})
export const contentManifest=item=>manifestBytes(item,item.keys.map(key=>files[key]))
export function manifestRecord(revision){
  const match=typeof revision==='string'&&/^([1-9][0-9]{0,4})-([a-f0-9]{64})$/.exec(revision)
  if(!match||Number(match[1])>16384)throw Error('无效的资源库修订版本。')
  return {bytes:Number(match[1]),sha256:match[2]}
}
export const objectName=record=>'library/'+record.sha256
export const libraryItems=contentItems.filter(item=>item.distributable)
export const libraryObjects=new Map(libraryItems.flatMap(item=>[manifestRecord(item.revision),...item.keys.map(k=>files[k])]
  .map(record=>[objectName(record),record])))
