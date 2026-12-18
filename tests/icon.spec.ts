import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { QODER_PLUGIN_ICON } from '../src/client/icon.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pngSignature = '89504e470d0a1a0a'

function pngOf(relative: string): Buffer {
  return readFileSync(join(root, relative))
}

function pngSize(bytes: Buffer): { width: number, height: number, bitDepth: number, colorType: number } {
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    bitDepth: bytes[24]!,
    colorType: bytes[25]!,
  }
}

describe('plugin icon assets', () => {
  it('128/64 是真实 RGBA PNG，尺寸正确，内嵌 data URI 与 64px 文件逐字节一致', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { icon?: string }
    expect(manifest.icon).toBe('icons/dsh-connect-qoder-128.png')

    const files = [
      { relative: 'icons/dsh-connect-qoder-128.png', size: 128 },
      { relative: 'icons/dsh-connect-qoder-64.png', size: 64 },
    ]
    for (const { relative, size } of files) {
      const bytes = pngOf(relative)
      expect(bytes.subarray(0, 8).toString('hex'), relative).toBe(pngSignature)
      // 8-bit RGBA：圆角透明通道随 PNG 一起发布。
      expect(pngSize(bytes), relative).toEqual({ width: size, height: size, bitDepth: 8, colorType: 6 })
    }

    const uriPrefix = 'data:image/png;base64,'
    expect(QODER_PLUGIN_ICON.startsWith(uriPrefix)).toBe(true)
    expect(QODER_PLUGIN_ICON.slice(uriPrefix.length)).toBe(pngOf(files[1]!.relative).toString('base64'))
  })
})
