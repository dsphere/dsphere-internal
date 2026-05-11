import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { codeInspectorPlugin } from 'code-inspector-plugin';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const port = env.VITE_API_PORT || '8443';
  const devServerPort = Number(env.VITE_DEV_SERVER_PORT || env.FRONTEND_PORT) || 5173;
  // 仅当显式设置 VITE_DEV_HMR_HOST 时固定 HMR 主机；否则由浏览器按当前页面 hostname 连接（本机 localhost 与局域网 IP 均可）
  const hmrHost = (env.VITE_DEV_HMR_HOST || '').trim();
  // Vite 5+ 会校验 Host；内网穿透（natapp/ngrok 等）子域名经常变化。不设 env 时开发服放行全部 Host；需要白名单则设 VITE_DEV_ALLOWED_HOSTS=a.com,b.com
  const devAllowedHostsRaw = (env.VITE_DEV_ALLOWED_HOSTS || '').trim();
  const devAllowedHostsList = devAllowedHostsRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const devAllowedHosts: true | string[] =
    devAllowedHostsList.length > 0 ? devAllowedHostsList : true;

  return {
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    plugins: [
      codeInspectorPlugin({ bundler: 'vite', showSwitch: true }),
      react(),
    ],
    base: '/',
    server: {
      host: '0.0.0.0',  // 监听所有网络接口，允许通过 IP 访问
      port: devServerPort,
      strictPort: false,
      allowedHosts: devAllowedHosts,
      hmr: {
        protocol: 'ws',
        port: devServerPort,
        ...(hmrHost ? { host: hmrHost } : {}),
      },
      proxy: {
        '/api': {
          target: `http://localhost:${port}`,
          changeOrigin: true,
          secure: false,
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq, req) => {
              const cookie = req.headers.cookie;
              if (cookie) {
                proxyReq.setHeader('Cookie', cookie);
              }
            });
          },
        },
        '/mcp': {
          target: `http://localhost:${port}`,
          changeOrigin: true,
          secure: false,
        },
        '/ws/dsphere': {
          target: `ws://localhost:${port}`,
          ws: true,
          changeOrigin: true,
          secure: false,
        },
      }
    },
    build: {
      outDir: 'dist',
      // 生产构建生成 source map，出错时堆栈可对应到源码；Docker 构建需配合 NODE_OPTIONS=--max-old-space-size=4096 避免 OOM
      sourcemap: true,
    },
  };
});
