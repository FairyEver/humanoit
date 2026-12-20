import {component} from './ui.js'

// Shared by the Params and Blend tools. Only snapshots, imported geometry and
// non-empty blends can contain a difference from the statistical body model.
export function bodyDelta(ctx){
  return component(ctx,{id:'bodyDelta',label:'身体增量',min:0,max:1,step:.01,default:1},s=>s,{
    tip:'适配后的顶点和关节偏移强度。0 使用底层模型，1 保留当前编辑的表面。',
    ends:ctx.showEnds,continuous:true,
    disabled:()=>ctx.fixed||!ctx.activeFile||ctx.activeFile.exactFit,
    range:true
  })
}
