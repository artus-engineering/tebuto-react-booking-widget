import commonjs from '@rollup/plugin-commonjs'
import resolve from '@rollup/plugin-node-resolve'
import terser from '@rollup/plugin-terser'
import dts from 'rollup-plugin-dts'
import esbuildPlugin from 'rollup-plugin-esbuild'

const esbuild = esbuildPlugin.default ?? esbuildPlugin

import peerDepsExternal from 'rollup-plugin-peer-deps-external'

import pkg from './package.json'

export default [
    {
        input: 'src/index.ts',
        output: [
            {
                file: pkg.main,
                format: 'cjs',
                sourcemap: true
            },
            {
                file: pkg.module,
                format: 'esm',
                sourcemap: true
            }
        ],
        plugins: [
            peerDepsExternal(),
            resolve(),
            commonjs(),
            esbuild({
                tsconfig: './tsconfig.build.json',
                target: 'es2020'
            }),
            terser()
        ],
        external: ['react', 'react-dom']
    },
    {
        input: 'src/index.ts',
        output: [{ file: 'dist/types.d.ts', format: 'es' }],
        plugins: [dts.default()]
    }
]
