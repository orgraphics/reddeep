const { build } = require('esbuild');
const path = require('path');

async function buildScripts() {
  const entries = [
    { in: 'src/content/content.ts', out: 'src/content/content' },
    { in: 'src/background/background.ts', out: 'src/background/background' },
  ];

  for (const entry of entries) {
    await build({
      entryPoints: [path.resolve(__dirname, '..', entry.in)],
      outfile: path.resolve(__dirname, '..', 'dist', entry.out + '.js'),
      bundle: true,
      format: 'iife',
      platform: 'browser',
      target: 'es2020',
      minify: true,
      sourcemap: false,
      treeShaking: true,
    });
    console.log(`Built ${entry.out}.js`);
  }
}

buildScripts().catch((e) => {
  console.error(e);
  process.exit(1);
});
