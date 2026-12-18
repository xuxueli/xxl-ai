/*
 * 跨平台打包前置：补齐目标平台的可选原生依赖（当前为 @firecrawl/anydoc-*）。
 *   - npm 会按本机 os/cpu 跳过其它平台的可选依赖，跨平台打包前需要单独安装；
 *   - 通过 npm pack 获取目标平台包并解压到 node_modules，不改 package.json / lock，也不使用 --force；
 *   - 目标包版本从已安装依赖的 optionalDependencies 读取，避免脚本里硬编码版本号；
 *   - 暂存目录建在 node_modules 内，避免 os.tmpdir 与项目跨分区时 rename 失败。
 *
 * @author xuxueli 2026-12-19
 */

const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const tar = require('tar')

const rootDir = path.resolve(__dirname, '..')
const [platform, arch, libc = ''] = process.argv.slice(2)

if (!platform || !arch) {
  console.error('用法：node scripts/install-target-deps.cjs <platform> <arch> [libc]')
  process.exit(1)
}

/* 本机平台已由 npm install 正常安装，无需补齐 */
if (platform === process.platform && arch === process.arch) {
  console.log(`[target-deps] 目标平台与本机一致（${platform}-${arch}），跳过`)
  process.exit(0)
}

/* 从已安装的 @firecrawl/anydoc 读取可选平台包，按目标 os/cpu/libc 选中唯一依赖 */
const anydocPkgPath = require.resolve('@firecrawl/anydoc/package.json', { paths: [rootDir] })
const anydocPkg = JSON.parse(fs.readFileSync(anydocPkgPath, 'utf8'))
let candidates = Object.entries(anydocPkg.optionalDependencies ?? {}).filter(([name]) =>
  name.includes(`-${platform}-${arch}`)
)
if (platform === 'win32') {
  candidates = candidates.filter(([name]) => name.endsWith('-msvc'))
} else if (platform === 'linux') {
  candidates = candidates.filter(([name]) => name.endsWith(`-${libc || 'gnu'}`))
}
if (candidates.length !== 1) {
  console.error(`[target-deps] 找不到 ${platform}-${arch} 对应的可选依赖`)
  process.exit(1)
}

const [packageName, version] = candidates[0]
const targetDir = path.join(rootDir, 'node_modules', ...packageName.split('/'))
const installedPkgPath = path.join(targetDir, 'package.json')

/* 已安装目标版本且入口文件完整时幂等跳过 */
if (fs.existsSync(installedPkgPath)) {
  try {
    const installed = JSON.parse(fs.readFileSync(installedPkgPath, 'utf8'))
    const mainFile = path.join(targetDir, installed.main || '')
    if (installed.version === version && installed.main && fs.existsSync(mainFile)) {
      console.log(`[target-deps] ${packageName}@${version} 已存在，跳过`)
      process.exit(0)
    }
  } catch {
    /* 已安装包损坏时按缺失重新安装 */
  }
}

/* 暂存目录建在 node_modules 内，保证与目标目录同分区；解压完成后整体 rename */
const tempDir = fs.mkdtempSync(path.join(rootDir, 'node_modules', '.target-deps-'))

try {
  /* npm pack 仅下载指定平台包，不触发平台校验、不改动依赖声明 */
  const packArgs = ['pack', `${packageName}@${version}`, '--pack-destination', tempDir, '--json']
  const npmExecPath = process.env.npm_execpath
  const output = npmExecPath
    ? execFileSync(process.execPath, [npmExecPath, ...packArgs], { cwd: rootDir, encoding: 'utf8' })
    : execFileSync(
        process.platform === 'win32' ? 'npm.cmd' : 'npm',
        packArgs,
        { cwd: rootDir, encoding: 'utf8', shell: process.platform === 'win32' }
      )
  const tarballName = JSON.parse(output)[0]?.filename
  if (!tarballName) {
    throw new Error('npm pack 未返回压缩包文件名')
  }
  tar.extractSync({ file: path.join(tempDir, tarballName), cwd: tempDir })
  fs.rmSync(targetDir, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(targetDir), { recursive: true })
  fs.renameSync(path.join(tempDir, 'package'), targetDir)
  console.log(`[target-deps] 已安装 ${packageName}@${version}`)
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true })
}
