// A single parameter may rotate multiple twist joints or translate several
// vertebrae. Derive the mapping from the original sparse rig transformation.
const axes = ['tx', 'ty', 'tz', 'rx', 'ry', 'rz', 'log2Scale']
const ranges = [
  [6, '根节点'],
  [24, '脊柱'],
  [30, '头颈部'],
  [40, '右臂'],
  [50, '左臂'],
  [59, '右腿'],
  [68, '左腿'],
  [95, '右手'],
  [122, '左手'],
  [130, '足部调整'],
  [139, '比例调整'],
  [154, '比例'],
  [179, '右手手指'],
  [204, '左手手指'],
]

export function describeRig(data) {
  const { parameterNames, limits, jointNames, paramRow, paramCol, paramData } = data
  const out = parameterNames.map((name, index) => {
    const min = limits[2 * index],
      max = limits[2 * index + 1]
    const group = ranges.find(([end]) => index < end)[1]
    const unit =
      index < 3
        ? 'dm'
        : index < 130 || index === 151
        ? 'rad'
        : index === 144 || index === 145
        ? 'log2'
        : 'coefficient'
    return { index, name, group, unit, min, max, locked: min === max, targets: [] }
  })
  for (let i = 0; i < paramData.length; i++) {
    const row = paramRow[i],
      joint = Math.floor(row / 7)
    out[paramCol[i]].targets.push(
      Object.freeze({
        joint,
        name: jointNames[joint],
        axis: axes[row % 7],
        factor: paramData[i],
      })
    )
  }
  for (const control of out) {
    Object.freeze(control.targets)
    Object.freeze(control)
  }
  return Object.freeze(out)
}
