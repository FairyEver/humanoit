// Explicit setup only. The listener never installs software or runs this module.
import {spawnSync} from 'node:child_process'
import {existsSync, mkdirSync, mkdtempSync, renameSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {nativeRuntime} from '../native.mjs'

function execute(program, args, {capture = false, env = process.env} = {}) {
  const result = spawnSync(program, args, {
    env, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  })
  if (result.error?.code === 'ENOENT') throw new Error(`找不到 ${program}。请检查 README.txt 中的前置要求。`)
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${program} 执行失败。请查看上方输出后重新运行设置。`)
  return result.stdout?.trim()
}

// Keep a failed clone out of the live directory and never reset existing work.
function checkout(root, name, url, revision, run) {
  const dir = join(root, name)
  function verify(path) {
    const head = run('git.exe', ['-C', path, 'rev-parse', 'HEAD'], {capture: true})
    const changes = run('git.exe', ['-C', path, 'status', '--porcelain', '--untracked-files=no'], {capture: true})
    if (head !== revision || changes) throw new Error(`${path} 中应为干净的 ${revision} 检出。你的文件已保留在原处。`)
  }
  if (existsSync(dir)) {
    verify(dir)
  } else {
    const temp = mkdtempSync(join(root, `.${name}-`))
    try {
      run('git.exe', ['clone', '--no-checkout', url, temp])
      run('git.exe', ['-C', temp, 'checkout', '--detach', revision])
      verify(temp)
      renameSync(temp, dir)
    } finally {
      rmSync(temp, {recursive: true, force: true})
    }
  }
  return dir
}

// uv keeps its cache and the Python it downloads in the Humanoit data root.
export function uvEnv(paths, env = process.env) {
  return {...env, UV_CACHE_DIR: paths.uvCache, UV_PYTHON_INSTALL_DIR: paths.python, UV_PYTHON_PREFERENCE: 'only-managed'}
}

export function installCloth({root, paths, bakeCommand} = nativeRuntime(), run = execute) {
  const uv = (args, options) => run('uv.exe', args, {...options, env: uvEnv(paths)})
  run('git.exe', ['--version'])
  uv(['--version'])
  mkdirSync(root, {recursive: true})
  const source = checkout(root, 'source', 'https://github.com/Ni-zav/nedo-blender.git',
    '50feb2ca5fa6e9c20010ca0a78c32f7b3c757720', run)
  // The portable Warp kernels live in this checkout alongside the Mac backend.
  checkout(root, 'metal', 'https://github.com/eDeveloperOZ/NeDO-Metal.git',
    '6322482fb651c9f0c5016c982587b8d3acc442a2', run)
  const venv = join(root, 'venv')
  const cloth = bakeCommand(null)
  const garment = bakeCommand('auto')
  const python = cloth.program
  if (!existsSync(python)) {
    if (existsSync(venv)) throw new Error(`${venv} 中的 Python 环境不完整。请将其移开后重新运行设置。`)
    uv(['venv', '--python', '3.12', venv])
  }
  uv(['pip', 'install', '--python', python, 'numpy==2.5.5', 'scipy==1.18.1', source])
  run(python, [...cloth.args, '--probe'], cloth.options)
  uv(['pip', 'install', '--python', python, 'warp-lang==1.18.0'])
  run(garment.program, [...garment.args, '--probe'], garment.options)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    if (process.platform !== 'win32') throw new Error('请仅在 Windows 上使用此设置。')
    installCloth()
    console.log('布料烘焙已就绪。请重启 Humanoit 伴侣服务并在编辑器中连接。')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
