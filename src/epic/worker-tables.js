// Each worker has its own module instance. A nested worker can inherit the
// verified tables from its parent before loading any character modules.
export let inheritedTables
export function inheritTables(tables){
  if(!tables)throw Error('预览工作线程缺少角色表。')
  inheritedTables=tables
}
