// Versioned first-party recipes. These stable IDs are part of saved projects.
// The character meshes, solver tables and optional fabric maps are separate.
import {builtInFeet} from './foot-presets.js'
import {builtInHands} from './hand-presets.js'
import {nightPresets} from './night.js'
import {builtInBodies} from './body-presets.js'
export {petite} from './body-presets.js'

export const footsiePreset={
  id:'footsie2',name:'Footsie 2',packages:['footsie2','footsie2-profile'],
  description:'贴合式足部，带有压力趾垫与弹性回弹。'
}

export const starter={
  id:'humanoit-starter',revision:6,title:'Humanoit 入门包',publisher:'Humanoit',
  dependencies:['character'],
  bodies:builtInBodies,
  hands:builtInHands,
  feet:[...builtInFeet,footsiePreset],
  faces:[
    {id:'neutral',label:'中性',recommendedFill:'realistic'},
    {id:'anime',label:'动漫',base:'neutral',animeFace:true,recommendedFill:'anime'}
  ],
  garments:[
    {id:'sandTop',type:'sandTop',name:'沙色短款上衣'},
    {id:'sandShorts',type:'sandShorts',name:'沙色运动短裤'},
    {id:'sweater',type:'sweater',name:'翻领毛衣'},
    {id:'pleats',type:'skirt',name:'刀褶裙'},
    {id:'tights',type:'stocking',name:'透肤连裤袜'},
    {id:'garter',type:'ribbon',name:'缎面吊袜带'},
    ...nightPresets
  ]
}
