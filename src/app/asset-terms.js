import {attr,div,h,icon,span} from './ui.js'
import {researchHair} from '../hair-studio/export-terms.js'
import {preference} from './preferences.js'

const link=(title,href)=>attr(h('a','',title),{href,target:'_blank',rel:'noopener noreferrer'})

export function assetTerms(ctx){
  const {engine,look,wardrobe}=ctx.s
  const epic=engine==='epic'
  const studio=ctx.stage.figure.studio
  const groom=look.hair==='studio'&&look.groom
  const portrait=researchHair(groom,studio?.asset,studio?.assetId)
  const stocking=look.clothing!==false&&wardrobe?.items.some(item=>item.type==='stocking'&&item.visible!==false)
  const warning=portrait||stocking
  const summary=h('summary','',icon(warning?'TriangleAlert':'FileText',15),
    span('',warning?'查看受限素材':epic?'MetaHuman 素材 · 导出条款':'素材条款'),icon('ChevronDown',14))
  const rows=div('terms-rows')
  const row=(label,...text)=>rows.append(h('strong','',label),div('',...text))
  if(epic){
    row('GLB & OBJ','两者均使用 Epic 几何体，即使经过自定义贴合也是如此。GLB 还包含绑定和材质。')
    row('Unity',link('Epic 允许使用其他引擎','https://www.metahuman.com/license'),'。商业分发前请查看 ',
      link('协议','./licenses/Unreal-Engine.txt'),'。')
    row('其他文件','贴图、Creator 状态、模板和装配体均使用 Epic 数据。测量 CSV 仅包含数字和标签。')
  }else row('体形与绑定',link('Momentum Human Rig','./body/NOTICE.txt'),' · ',link('Apache 2.0','./body/LICENSE.txt'))
  if(portrait)row('SAFE-Hair',link('仅限内部非商业研究。','./licenses/SAFE-Hair.txt'),
    preference('hideResearchHair')?' 请移除此发型后再导出角色。':' 商业使用前请替换此发型。')
  if(stocking)row('丝袜','细节贴图的分发权利正在审核中。')
  row('致谢','请分别核查导入的服装、发型和贴图的授权。 ',link('许可与致谢','./licenses/index.html#exports'))
  const details=h('details','asset-terms',summary,rows)
  details.open=!!warning
  return details
}
