import {z} from 'zod'
import {valid,validAsset,extensions} from '../platform/project-file.js'

// All names are single path components in the editor's Projects folder.
const project=z.string().max(255).refine(valid)
const basename=z.string().min(1).max(80).refine(name=>name.trim()===name&&
  !extensions.test(name)&&!name.toLowerCase().endsWith('.glb')&&valid(name+'.humanoit'))
const fileResult=z.strictObject({file:project})
const preset=z.enum(['rigged','animation','game'])
const textureSize=z.literal([512,1024,2048,4096])
export const commands={
  humanoit_list_projects:{
    description:'列出已授权项目文件夹中的项目文件名，每次 100 个。需要项目访问权限。',
    inputSchema:z.strictObject({offset:z.int().nonnegative().optional()}),
    outputSchema:z.strictObject({files:z.array(project).max(100),nextOffset:z.int().nonnegative().nullable(),current:project.nullable()}),
    readOnly:true
  },
  humanoit_open_project:{
    description:'在已授权项目文件夹中按包含扩展名的文件名打开项目，或切换到其已存在的标签页。其他标签页保持打开。',
    inputSchema:z.strictObject({name:project}),outputSchema:fileResult
  },
  humanoit_save_project:{
    description:'就地保存当前 .humanoit 项目，或提供不含扩展名的新名称进行另存为。将 expectedFile 设为当前确切文件名以防项目切换。需要项目访问权限。另存为绝不会替换已有副本。',
    inputSchema:z.strictObject({name:basename.optional(),expectedFile:project.optional()}),outputSchema:fileResult
  },
  humanoit_export:{
    description:'将新的 GLB 导出到已授权的项目文件夹。提供不含扩展名的名称。动画需要已构建的绑定。请在编辑器中查看任何条款。除非另行指定，否则使用当前编辑器的贴图尺寸。',
    inputSchema:z.strictObject({preset,name:basename.optional(),textureSize:textureSize.optional()}),
    outputSchema:z.strictObject({file:z.string().refine(validAsset),bytes:z.int().positive(),preset,textureSize})
  }
}