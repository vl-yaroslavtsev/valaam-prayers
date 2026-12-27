import https from "node:https";
import path from "path";
import vue from "@vitejs/plugin-vue";
import legacy from "@vitejs/plugin-legacy";
import { VitePWA } from "vite-plugin-pwa";
import config from "./package.json" with { type: "json" };
import { generateIconTypes } from "./scripts/generate-icon-types.js";

const SRC_DIR = path.resolve(import.meta.dirname, "./src");
const PUBLIC_DIR = path.resolve(import.meta.dirname, "./public");
const BUILD_DIR = path.resolve(import.meta.dirname, "./www");
const ICONS_DIR = path.resolve(SRC_DIR, "assets/icons");

// Отдельный агент: общий агент Node при длинной очереди картинок рвёт TLS
// («socket disconnected before secure TLS connection was established»), и прокси отвечает 502.
const uploadProxyAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 8,
});

// Перегенерирует src/types/icon-name.d.ts из файлов src/assets/icons,
// чтобы тип IconName не приходилось прописывать вручную.
function svgIconTypesPlugin() {
  return {
    name: "svg-icon-types",
    buildStart() {
      generateIconTypes();
    },
    configureServer(server) {
      generateIconTypes();
      server.watcher.on("add", (file) => {
        if (file.startsWith(ICONS_DIR) && file.endsWith(".svg")) generateIconTypes();
      });
      server.watcher.on("unlink", (file) => {
        if (file.startsWith(ICONS_DIR) && file.endsWith(".svg")) generateIconTypes();
      });
    },
  };
}

process.env.VITE_APP_VER = config.version;

export default async ({ mode }) => {
  // `vite build --mode debug` — читаемая сборка для отладки в нативной обёртке.
  const isDebugBuild = mode === "debug";

  return {
    css: {
      preprocessorOptions: {
        less: {
          math: "parens-division",
        },
      },
    },
    plugins: [
      svgIconTypesPlugin(),
      vue({
        template: {
          compilerOptions: {
            isCustomElement: (tag) => tag.includes("swiper-"),
          },
        },
      }),
      // Двойная сборка: modern (Baseline Widely Available) + legacy (browserslist: Chrome >= 60, iOS/Safari >= 15).
      legacy(),
      VitePWA({
        injectRegister: "auto",
        registerType: "prompt",
        strategies: "injectManifest",
        srcDir: "",
        filename: "service-worker.js",
        // Файл — public/manifest.json. Ссылку в HTML не вставляем: её добавляет только браузер, не WebView.
        manifest: false,
        devOptions: {
          enabled: true,
          type: "module",
        },
        injectManifest: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: [
            "**/*.{woff,woff2,js,css,png,jpg,svg,html}",
            "**/manifest*.json",
          ],
        },
      }),
    ],
    root: SRC_DIR,
    base: "",
    publicDir: PUBLIC_DIR,
    build: {
      outDir: BUILD_DIR,
      assetsInlineLimit: 0,
      emptyOutDir: true,
      // Не даём CSS-минификатору переписывать синтаксис в фичи новее Chrome 60 / Safari 15.
      cssTarget: ["chrome60", "safari15", "ios15"],
      sourcemap: isDebugBuild,
      minify: !isDebugBuild,
      cssMinify: !isDebugBuild,
      rolldownOptions: {
        treeshake: true,
        output: {
          codeSplitting: {
            groups: [
              {
                name: "f7-vue",
                test: /node_modules[\\/]framework7-vue(?:[\\/]|$)/,
                priority: 20,
              },
              {
                name: "swiper",
                test: /node_modules[\\/]swiper(?:[\\/]|$)/,
                priority: 10,
              },
              {
                name: "f7",
                test: /node_modules[\\/]framework7(?:[\\/]|$)/,
                priority: 5,
              },
              {
                name: "svg-icons",
                test: (id) =>
                  id.includes("/assets/icons/") && id.includes(".svg?raw"),
                priority: 10,
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        "@": SRC_DIR,
      },
    },
    // framework7/types указывает на .d.ts без runtime-экспортов;
    // Vite 8/Rolldown падает на нём при prebundle, если импорт не type-only.
    optimizeDeps: {
      exclude: ["framework7/types"],
    },
    server: {
      host: true,
      // Картинки app.valaam.ru отдают ACAO только для https://valaam.ru.
      // В dev скачивание иконок идёт на тот же origin, Vite проксирует /upload.
      proxy: {
        "/upload": {
          target: "https://app.valaam.ru",
          changeOrigin: true,
          agent: uploadProxyAgent,
          // Иначе зависшее рукопожатие держит скачивание до дефолтных 2 минут и заканчивается 502.
          proxyTimeout: 20_000,
        },
      },
    },
  };
};
