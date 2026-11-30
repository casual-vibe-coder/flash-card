import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {transformSync} from 'esbuild';
import * as icons from 'lucide-react';
import {parseScriptureText,SCRIPTURE_TEMPLATE} from './scripture-import.js';
import {normalizeDuplicateText} from './card-duplicates.js';
const source=fs.readFileSync(new URL('./App.jsx',import.meta.url),'utf8');
const a=source.indexOf('function ScriptureImportScreen('),b=source.indexOf('// ─────────────────────────────────────────────────────────────\n// GRAMMAR IMPORT',a);
const compiled=transformSync(source.slice(a,b)+'\nglobalThis.Screen=ScriptureImportScreen;',{loader:'jsx',jsxFactory:'React.createElement'}).code;
const ctx={React,...icons,useState:React.useState,useRef:React.useRef,useMemo:React.useMemo,parseScriptureText,SCRIPTURE_TEMPLATE,normalizeDuplicateText,defaultDeckId:d=>d[0]?.id||'',DeckPicker:()=>null,Hdr:({title})=>React.createElement('h1',null,title),buildManualCard:(b,x)=>({...b,...x}),MANUAL_TYPES:{hadith:'Hadith',quran_verse:'Quran verse'}};
vm.createContext(ctx);vm.runInContext(compiled,ctx);
test('bulk import screen renders its input state with the format helper and no runtime errors',()=>{
 const out=renderToStaticMarkup(React.createElement(ctx.Screen,{decks:[{id:'d1',title:'Quran & Hadith'}],cardStates:{},onBack(){},onSave(){}}));
 assert(out.includes('Bulk import Quran'));assert(out.includes('Read entries'));assert(out.includes('Upload'));
});
