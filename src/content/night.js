// Stable garment types and preset IDs. Recipes remain separate from the private
// character mesh, so the same collection can be fitted on each installation.
const piece=(type,name,slot,id=type)=>({id,type,name,slot})
export const nightPresets=[
  piece('motoJacket','玛瑙黑机车夹克','coat'),
  piece('knitCrew','慵懒针织衫','top'),
  piece('plaidMini','石楠灰格纹半身裙','bottom'),
  piece('plaidMini','墨色格纹半身裙','bottom','plaidInk'),
  piece('checkShirt','梅紫法兰绒衬衫','coat'),
  piece('slipDress','蕾丝吊带连衣裙','dress'),
  piece('hoodie','水洗做旧连帽衫','top'),
  piece('cutoff','牛仔热裤','bottom'),
  piece('longTee','黑色长袖','base'),
  piece('plaidDress','方巾连衣裙','dress'),
  piece('meshTop','网纱长袖','base'),
  piece('tourTee','巡演T恤','top'),
  piece('laceTie','碎花系带上衣','top'),
  piece('cargo','工装牛仔裤','bottom'),
  piece('boots','系带靴','feet'),
  piece('buckles','双扣靴','feet'),
  piece('strider','马具靴','feet'),
  piece('highTops','帆布高帮鞋','feet'),
  piece('beanie','罗纹针织帽','hat'),
  piece('glasses','黑框眼镜','eyes'),
  piece('choker','环形颈链','collar'),
  piece('velvetBand','丝绒颈链','collar'),
  piece('pendant','水滴吊坠','neck'),
  piece('crossChain','十字链条','neck'),
  piece('lockChain','挂锁项链','neck'),
  piece('hipChain','链条腰带','belt'),
  piece('eyeletBelt','鸡眼扣腰带','belt')
]

// A look is a list of editable presets, in dressing order. The last piece
// stays selected. Preserve reference numbers when styles share a cut. The
// fifth sheet is Heather with Front tuck at 100, accessible on the same knit.
export const nightLooks=[
  {ref:1,name:'石楠',ids:['tights','plaidMini','boots','choker','glasses','beanie','knitCrew']},
  {ref:2,name:'梅紫',ids:['tights','buckles','glasses','velvetBand','pendant','slipDress','checkShirt']},
  {ref:3,name:'水洗',ids:['tights','cutoff','strider','glasses','choker','hoodie']},
  {ref:4,name:'斜裁',ids:['tights','longTee','highTops','glasses','choker','crossChain','plaidDress']},
  {ref:6,name:'巡演',ids:['tights','plaidInk','meshTop','boots','glasses','choker','lockChain','hipChain','tourTee']},
  {ref:7,name:'午夜',ids:['boots','cargo','eyeletBelt','glasses','choker','crossChain','laceTie']}
]
