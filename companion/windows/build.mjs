import {mkdtemp, readdir, readFile, rename, rm, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {zipSync} from 'fflate'

// The shared packager verifies the download. Check the staged executable, too,
// so an accidental cross-architecture copy fails before publishing a ZIP.
function checkRuntime(node, arch) {
  const pe = node.length >= 64 && node.readUInt16LE() === 0x5a4d ? node.readUInt32LE(0x3c) : 0
  if (!pe || pe + 6 > node.length || node.readUInt32LE(pe) !== 0x4550 ||
      node.readUInt16LE(pe + 4) !== (arch === 'x64' ? 0x8664 : 0xaa64)) {
    throw new Error(`bin/node.exe 应为 Windows ${arch} 可执行文件`)
  }
}

export async function buildWindows({stage, out, arch}) {
  if (arch !== 'x64' && arch !== 'arm64') throw new Error(`不支持的 Windows 架构：${arch}`)
  const files = Object.create(null)
  const seen = new Set()
  function add(name, data) {
    const key = name.toLowerCase()
    if (seen.has(key)) throw new Error(`重复的 Windows 压缩包路径：${name}`)
    seen.add(key)
    files[name] = data
  }
  async function collect(dir, prefix = '') {
    for (const entry of await readdir(dir, {withFileTypes: true})) {
      const path = join(dir, entry.name)
      const name = prefix + entry.name
      if (/[<>:"\\|?*]|[. ]$/.test(entry.name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(entry.name)) {
        throw new Error(`无效的 Windows 压缩包路径：${name}`)
      }
      if (entry.isDirectory()) await collect(path, name + '/')
      else if (entry.isFile()) add(name, await readFile(path))
      else throw new Error(`应为普通文件或目录：${name}`)
    }
  }
  await collect(stage)
  for (const name of ['bin/node.exe', 'companion/main.mjs', 'companion/native.mjs', 'scripts/cloth-bake/solve.py', 'scripts/cloth-bake/garment.py']) {
    if (!files[name]?.length) throw new Error(`缺少暂存文件：${name}`)
  }
  checkRuntime(files['bin/node.exe'], arch)
  add('companion/windows/setup.mjs', await readFile(new URL('setup.mjs', import.meta.url)))
  for (const name of ['Start Humanoit Companion.cmd', 'Set Up Cloth Baking.cmd', 'README.txt']) {
    const text = await readFile(new URL(name, import.meta.url), 'utf8')
    add(name, Buffer.from(text.replace(/\r?\n/g, '\r\n')))
  }
  const zip = `humanoit-companion-windows-${arch}.zip`
  const work = await mkdtemp(join(out, '.windows-'))
  try {
    await writeFile(join(work, zip), zipSync({'Humanoit Companion': files}, {level: 6}))
    await rename(join(work, zip), join(out, zip))
    return join(out, zip)
  } finally {
    await rm(work, {recursive: true, force: true})
  }
}
