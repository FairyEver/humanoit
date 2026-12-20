// 简体中文界面映射与显示标签辅助模块
// 注意：仅用于界面展示，禁止改动项目序列化键、状态键、URL 参数与内部 ID。

export const TAB_LABELS = Object.freeze({
  Presets: '预设',
  Body: '体形',
  Face: '面部',
  Eyes: '眼睛',
  Hair: '发型',
  Hands: '手部',
  Feet: '足部',
  Style: '外观',
  Clothing: '服装',
  Pose: '姿势',
  Dynamics: '动力学',
  Animation: '动画'
})

export const SUBTAB_LABELS = Object.freeze({
  Params: '参数',
  Sculpt: '雕刻',
  Blend: '混合',
  Measure: '测量',
  Shape: '造型',
  Precision: '精调',
  Transform: '变换',
  Features: '五官',
  Expression: '表情',
  Iris: '虹膜',
  Optics: '光学',
  Motion: '动态',
  Presets: '预设',
  Hairstyle: '发型',
  'Brows & lashes': '眉睫',
  Pose: '姿势',
  Skin: '皮肤',
  Makeup: '妆容',
  Materials: '材质',
  Textures: '贴图',
  Scene: '场景',
  Outfit: '穿搭',
  Library: '库',
  Load: '加载',
  Ring: '环带',
  Probe: '探针',
  Material: '材质',
  Voice: '语音',
  Contacts: '接触',
  Bake: '烘焙',
  Preview: '预览',
  Posture: '体态',
  Skeleton: '骨骼',
  Rigging: '绑定'
})

export const VIEW_LABELS = Object.freeze({
  front: '正面',
  threeQuarter: '四分之三侧',
  left: '左侧',
  right: '右侧',
  back: '背面',
  top: '顶视',
  bottom: '底视'
})

export const CROP_LABELS = Object.freeze({
  full: '全身',
  far: '远景',
  head: '头部',
  eyes: '眼部',
  mouth: '口部',
  torso: '躯干',
  hips: '臀部',
  handPair: '双手',
  hands: '手部',
  legs: '腿部',
  feet: '足部'
})

export const QUALITY_PROFILE_LABELS = Object.freeze({
  Epic: '极致',
  High: '高',
  Medium: '中'
})

export const SIDE_LABELS = Object.freeze({
  left: '左侧',
  both: '双侧',
  right: '右侧'
})

export const REGION_LABELS = Object.freeze({
  Whole: '全身',
  Global: '整体',
  Torso: '躯干',
  Upper: '上身',
  Lower: '下身',
  Arms: '手臂',
  Legs: '腿部',
  Head: '头部',
  Face: '面部',
  Hands: '手部',
  Feet: '足部'
})

export const ENGINE_LABELS = Object.freeze({
  epic: 'MetaHuman',
  momentum: 'Momentum'
})

export const BODY_GROUP_LABELS = Object.freeze({
  Global: '整体',
  'Upper Torso': '上身',
  'Lower Torso': '下身',
  Neck: '颈部',
  Arms: '手臂',
  Legs: '腿部',
  Diagnostics: '诊断数据'
})

export const FACE_GROUP_LABELS = Object.freeze({
  Proportions: '比例',
  Brows: '眉毛',
  'Brow muscles': '眉部肌肉',
  Eyes: '眼睛',
  Nose: '鼻子',
  Cheeks: '脸颊',
  Mouth: '嘴部',
  Lips: '嘴唇',
  'Jaw and chin': '下颌与下巴',
  Jaw: '下颌',
  Ears: '耳朵',
  Teeth: '牙齿'
})

export const MATERIAL_GROUP_LABELS = Object.freeze({
  Skin: '皮肤',
  Eyes: '眼睛',
  Brows: '眉毛',
  Lips: '嘴唇',
  Nails: '指甲'
})

export const DENTAL_PRESET_LABELS = Object.freeze({
  Natural: '自然',
  'Front pair': '门牙突出',
  Spaced: '牙缝较宽',
  Pointed: '尖犬齿',
  Uneven: '不齐',
  Rounded: '圆润'
})

export function tTab(id) {
  return TAB_LABELS[id] ?? id
}

export function tSub(id) {
  return SUBTAB_LABELS[id] ?? id
}

export function tView(id) {
  return VIEW_LABELS[id] ?? id
}

export function tCrop(id) {
  return CROP_LABELS[id] ?? id
}

export function tQualityProfile(name) {
  return QUALITY_PROFILE_LABELS[name] ?? name
}

export function tSide(id) {
  return SIDE_LABELS[id] ?? id
}

export function tRegion(id) {
  return REGION_LABELS[id] ?? id
}

export function tBodyGroup(group) {
  return BODY_GROUP_LABELS[group] ?? group
}

export function tFaceGroup(group) {
  return FACE_GROUP_LABELS[group] ?? group
}

export function tMaterialGroup(group) {
  return MATERIAL_GROUP_LABELS[group] ?? group
}

export function tDentalPreset(name) {
  return DENTAL_PRESET_LABELS[name] ?? name
}

export function tResetLabel(hasSave) {
  return hasSave ? '上次保存点' : '初始状态'
}
