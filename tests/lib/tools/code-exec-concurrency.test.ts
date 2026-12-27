import { beforeEach, describe, expect, it, vi } from 'vitest'

type Files = Record<string, { file: { contents: string } }>

// Stands in for the browser sandbox, with the two properties that matter here:
// only one instance can be booted, and `node <file>` reads the file some time
// after spawn returns, from a file system every call shares.
const sandbox = vi.hoisted(() => ({
  boots: 0,
  failNextBoot: false,
  files: new Map<string, string>(),
}))

vi.mock('@webcontainer/api', () => ({
  WebContainer: {
    async boot() {
      if (sandbox.failNextBoot) {
        sandbox.failNextBoot = false
        throw new Error('network down')
      }
      if (++sandbox.boots > 1) throw new Error('Only a single WebContainer instance can be booted')
      return {
        async mount(files: Files) {
          for (const [path, { file }] of Object.entries(files)) sandbox.files.set(path, file.contents)
        },
        async spawn(_command: string, [path]: string[]) {
          let write: (text: string) => void
          const output = new ReadableStream<string>({
            start(controller) {
              write = (text) => { controller.enqueue(text); controller.close() }
            },
          })
          const exit = new Promise<number>((resolve) => setTimeout(() => {
            // The "program" is its own output
            write(sandbox.files.get(path) ?? `missing ${path}`)
            resolve(0)
          }, 5))
          return { output, exit, kill() {} }
        },
        fs: {
          async rm(path: string) { sandbox.files.delete(path) },
        },
      }
    },
  },
}))

async function loadTool() {
  const { codeExecTool } = await import('@/lib/tools/code-exec/webcontainer')
  return (code: string) => codeExecTool.execute('', { code, timeout: 5 })
}

describe('code execution with overlapping calls', () => {
  beforeEach(() => {
    vi.resetModules()
    sandbox.boots = 0
    sandbox.failNextBoot = false
    sandbox.files.clear()
  })

  it('boots one sandbox when the first calls arrive together', async () => {
    const run = await loadTool()

    const results = await Promise.all([run('alpha'), run('bravo')])

    expect(results.map((r) => r.success)).toEqual([true, true])
    expect(sandbox.boots).toBe(1)
  })

  it('runs each call its own program', async () => {
    const run = await loadTool()
    await run('warm up') // booted, so only the files can collide

    const results = await Promise.all([run('alpha'), run('bravo')])

    expect(results.map((r) => r.output)).toEqual(['alpha', 'bravo'])
  })

  it('leaves no program behind in the sandbox', async () => {
    const run = await loadTool()

    await run('alpha')

    expect([...sandbox.files.keys()]).toEqual([])
  })

  it('can boot again after a boot that failed', async () => {
    const run = await loadTool()
    sandbox.failNextBoot = true

    const failed = await run('alpha')
    const retried = await run('alpha')

    expect(failed.success).toBe(false)
    expect(retried).toMatchObject({ success: true, output: 'alpha' })
  })
})
