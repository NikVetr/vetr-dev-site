#!/usr/bin/env node
import {organize} from './core/catalog.js';
import {readFileSync} from 'node:fs';
import {submit} from './core/network.js';
let code='load_dataset';
try {
  const data=JSON.parse(readFileSync(new URL('data/network.json',import.meta.url),'utf8'));
  data.layouts=JSON.parse(readFileSync(new URL('data/layouts.json',import.meta.url),'utf8'));
  data.organizations=organize(data,JSON.parse(readFileSync(new URL('data/catalog.json',import.meta.url),'utf8')),
    JSON.parse(readFileSync(new URL('data/focus.json',import.meta.url),'utf8')));
  code='invalid_request';
  const path=process.argv[2];
  const request=JSON.parse(readFileSync(!path || path==='-' ? 0 : path,'utf8'));
  console.log(JSON.stringify(submit(data,request)));
} catch (error) {
  console.error(JSON.stringify({error:{code,message:String(error)}}));
  process.exitCode=1;
}
