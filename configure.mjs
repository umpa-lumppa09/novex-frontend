import {writeFile} from 'node:fs/promises';

const backend = new URL(process.env.PAYMENTS_API_ORIGIN ?? '');
if (backend.protocol !== 'https:' || backend.href !== backend.origin+'/' || backend.username || backend.password) {
  throw new Error('PAYMENTS_API_ORIGIN должен содержать только HTTPS origin API.');
}
const projectId = process.env.REOWN_PROJECT_ID ?? '';
if (projectId && !/^[a-f0-9]{32}$/i.test(projectId)) throw new Error('Проверьте REOWN_PROJECT_ID.');
const config = {
  framework:null,
  rewrites:[
    {source:'/api/auth/callback',destination:backend.origin+'/auth/vk/callback'},
    {source:'/payments-api/:path*',destination:backend.origin+'/:path*'}
  ]
};
await writeFile(new URL('./vercel.json',import.meta.url),JSON.stringify(config,null,2)+'\n');
await writeFile(new URL('./wallet-config.mjs',import.meta.url),'export const projectId = '+JSON.stringify(projectId)+';\n');
