// Keep the fitted A-pose. Mixamo names identify homologous joints for
// retargeting, while the local bind frames still belong to this character.
const names={pelvis:'Hips',spine_01:'Spine',spine_03:'Spine1',spine_05:'Spine2',neck_01:'Neck',head:'Head'}
for(const [side,s] of [['Left','l'],['Right','r']]){
  const limbs={clavicle:'Shoulder',upperarm:'Arm',lowerarm:'ForeArm',hand:'Hand',thigh:'UpLeg',calf:'Leg',foot:'Foot',ball:'ToeBase'}
  for(const [source,target] of Object.entries(limbs))names[source+'_'+s]=side+target
  for(const digit of ['Thumb','Index','Middle','Ring','Pinky']){
    for(let j=1;j<=3;j++)names[digit.toLowerCase()+'_0'+j+'_'+s]=side+'Hand'+digit+j
  }
}

// Several helper joints can map to the same parent. Merge those weights
// and pad unused slots with zeroes as required by glTF.
function remapSkin(geometry,palette){
  const {skinIndex,skinWeight}=geometry.attributes
  const ids=skinIndex.array,weights=skinWeight.array
  if(skinIndex.itemSize!==4||skinWeight.itemSize!==4)throw Error('预期每个顶点有四个蒙皮影响。')
  for(let i=0;i<ids.length;i+=4){
    let end=i,total=0
    for(let j=i;j<i+4;j++){
      const w=weights[j]
      if(w===0)continue
      const id=palette[ids[j]]
      if(id==null||!(w>0&&Number.isFinite(w)))throw Error('游戏蒙皮影响无效。')
      let k=i
      while(k<end&&ids[k]!==id)k++
      if(k===end){ids[k]=id;weights[k]=w;end++}
      else weights[k]+=w
      total+=w
    }
    if(!total)throw Error('缺少游戏蒙皮影响。')
    for(let k=i;k<end;k++)weights[k]/=total
    for(let k=end;k<i+4;k++)ids[k]=weights[k]=0
  }
}

// Only the temporary export scene is modified. Its expression deltas are
// already fitted to the face, eyes, teeth and lashes in neutral space.
export function reduceGameRig(out,{root,bones,skeleton}){
  const kept=bones.filter(b=>Object.hasOwn(names,b.name))
  if(new Set(kept.map(b=>b.name)).size!==Object.keys(names).length||kept.length!==Object.keys(names).length)
    throw Error('游戏骨骼中缺少关节或存在重复关节。')
  const index=new Map(kept.map((bone,i)=>[bone,i]))
  const hips=kept.find(b=>b.name==='pelvis')
  function ancestor(bone){
    while(bone?.isBone&&!index.has(bone))bone=bone.parent
    return bone
  }
  const palette=bones.map(bone=>index.get(ancestor(bone))??index.get(hips))
  const converted=new Set()
  out.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||converted.has(mesh.geometry))return
    if(mesh.skeleton!==skeleton)throw Error('游戏导出中出现意外的第二个骨骼。')
    remapSkin(mesh.geometry,palette)
    converted.add(mesh.geometry)
  })

  // attach preserves world transforms, including rigid jewelry and nails
  // that were attached to a removed finger helper or toe.
  for(const bone of kept){
    const parent=ancestor(bone.parent)
    if(parent!==bone.parent)parent.attach(bone)
    bone.name='mixamorig'+names[bone.name]
  }
  for(const [i,bone] of bones.entries())if(!index.has(bone)){
    for(const child of bone.children.slice())if(!child.isBone)kept[palette[i]].attach(child)
  }
  for(const bone of bones)if(!index.has(bone))bone.removeFromParent()
  root.updateMatrixWorld(true)
  skeleton.bones=kept
  skeleton.boneInverses=[]
  skeleton.init()
  Object.assign(out.userData.ultrahuman,{
    preset:'game',naming:'Mixamo',up:'Y',joints:kept.length,body:kept.length,face:0,shared:0,
    limitations:['请将动画重定向到已贴合的 A 姿势','面部动画仅使用混合形态','无独立的 Mouth Close 姿势','无 tongueRoll 通道']
  })
}
