import ts from '@typescript-eslint/eslint-plugin';
import parser from '@typescript-eslint/parser';
export default [{ignores:['.next/**','node_modules/**','next-env.d.ts']},{files:['**/*.ts','**/*.tsx'],languageOptions:{parser,parserOptions:{ecmaVersion:'latest',sourceType:'module',ecmaFeatures:{jsx:true}}},plugins:{'@typescript-eslint':ts},rules:{'@typescript-eslint/no-explicit-any':'error','@typescript-eslint/no-unused-vars':['error',{argsIgnorePattern:'^_',varsIgnorePattern:'^_'}]}}];
