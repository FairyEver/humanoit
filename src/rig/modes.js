// Reading the rig mode does not require the installed animation catalog.
export const modes=['joints','shapes']
export const rigTypes=[['joints','仅关节'],['shapes','关节与形态']]
export const isRigged=s=>s?.rig?.version===1&&modes.includes(s.rig.mode)
