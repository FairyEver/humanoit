import {preference} from '../app/preferences.js'
import {libraryItems} from '../../services/content-catalog.mjs'
import {createExportNotice} from '../epic/export-terms.js'

const researchNotice=[
  '人像头发由 SAFE-Hair 生成，仅限内部非商业研究用途。',
  '贴合后的发丝可能保留源数据。请勿重新分发 USC-HairSalon 数据或模板。',
  'USC-HairSalon · Liwen Hu, Chongyang Ma, Linjie Luo and Hao Li',
  'Single-View Hair Modeling Using a Hairstyle Database (2015)',
  'https://huliwenkidkid.github.io/liwenhu.github.io/',
  'https://huggingface.co/WANGAndyYucheng/SAFE-Hair',
  'https://huggingface.co/jonathandinu/face-parsing#license-and-citation'
].join('\n')

const confirmResearch=createExportNotice('humanoit.export.safe-hair.v1','人像头发条款',`
  <p>此发型使用 SAFE-Hair。其<a href="./licenses/SAFE-Hair.txt" target="_blank" rel="noopener">模型与参考数据条款</a>
  仅允许用于内部非商业研究。</p>
  <p>贴合后的发丝可能保留源数据。请勿重新分发 USC-HairSalon 数据或参考模板。</p>
  <p>选择“同意并下载”即表示我同意本标签页内本次及后续人像头发导出的这些条款。</p>`)

export function researchHair(groom,asset,assetId){
  return groom?.cut==='custom'&&!original.has(assetId)&&!!(groom.strandOnly||asset?.strandOnly||asset?.follicleIds)
}

// Neutral exports switch even a wireframe viewport back to Studio. Inspect
// the exported look before building the rig, independent of preview shading.
export function exportGroom(look,studio,kind){
  if(kind==='assembly')return look.groom
  if(kind==='glb'||kind==='obj')return studio?.root.visible?look.groom:null
  if(!['animation','game','voice'].includes(kind))return null
  const covered=look.clothing!==false&&look.head&&look.head!=='none'
  return look.hair==='studio'&&look.showHair!==false&&!covered?look.groom:null
}

// Strand-only is a storage format. Only a content-addressed asset from
// the approved catalog can override the default portrait terms.
const original=new Map(libraryItems.filter(item=>item.kind==='hairstyle'&&item.strandSha256)
  .map(item=>[item.strandSha256,item.title]))
function sourceTerms(groom,asset,assetId){
  if(!groom)return
  if(groom.cut==='custom'&&original.has(assetId))
    return {confirm:()=>true,notice:original.get(assetId)+' · Humanoit 内容库\nhttps://humanoit.dev/licenses/index.html#library'}
  if(researchHair(groom,asset,assetId))
    return {confirm:confirmResearch,notice:researchNotice}
}

export async function confirmHairExport(groom,asset,assetId){
  if(researchHair(groom,asset,assetId)&&preference('hideResearchHair'))
    throw Error('本项目使用了仅限研究用途的发型。请移除或更换该发型，或查看「设置 → 导出 → 资产用途」。')
  return sourceTerms(groom,asset,assetId)?.confirm()??true
}

export function includeHairNotice(files,groom,asset,assetId){
  const notice=sourceTerms(groom,asset,assetId)?.notice
  if(notice)files['TERMS.txt']=new TextEncoder().encode(notice)
}
