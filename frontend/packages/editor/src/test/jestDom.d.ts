// matcher の実体は vitest の setupFiles（frontend/src/test/setup.ts）で読み込まれるが、
// このパッケージの tsconfig はそれを含まないので型だけここで取り込む
/// <reference types="@testing-library/jest-dom/vitest" />
