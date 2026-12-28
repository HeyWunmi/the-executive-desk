import { build } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'

const { output } = await build({
  publicDir: false,
  build: {
    write: false,
    assetsInlineLimit: 1000000,
    rollupOptions: { input: 'src/prototype/entry.tsx' },
  },
})
const js = output
  .find((x) => x.type === 'chunk')
  .code.replaceAll(
    '/novasync-official-logo-cropped.png',
    'data:image/png;base64,' +
      readFileSync('public/novasync-official-logo-cropped.png').toString(
        'base64',
      ),
  )
  .replaceAll('</script', '<\\/script')
const css = output.find((x) => x.fileName.endsWith('.css')).source
writeFileSync(
  process.argv[2],
  '<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>' +
    css +
    '</style><div id="root"></div><script type="module">' +
    js +
    '</script></html>',
)
