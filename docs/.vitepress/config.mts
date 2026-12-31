import { fileURLToPath } from 'node:url';
import { simulatorSnapshot } from '../../scripts/simulator-snapshot.mjs';
import { defineConfig } from 'vitepress';
import { NodeTypes } from '@vue/compiler-core';
import { resolveGameVersion } from '../../scripts/local-game-version.mjs';

const base = (process.env.SITE_BASE || '/').replace(/\/*$/, '/');

// VitePress adds the app's dynamic imports to every page's modulepreload list.
// Retain static dependencies and let the router request deferred views on use.
const deferredFiles = new Set<string>();

export default defineConfig({
  router: { prefetchLinks: false },
  transformHead({ head }) {
    for (let i = head.length - 1; i >= 0; i--) {
      const [tag, attrs] = head[i];
      if (tag === 'link' && attrs?.rel === 'modulepreload' && deferredFiles.has(attrs.href)) {
        head.splice(i, 1);
      }
    }
  },
  base,
  lastUpdated: false,
  cleanUrls: true,
  // Give native controls in our Vue templates v-pc-pending. Their listeners
  // may hydrate much later than the page shell, even inside another view.
  vue: {
    template: {
      compilerOptions: {
        nodeTransforms: [(node, ctx) => {
          if (node.type !== NodeTypes.ELEMENT || !['button', 'input', 'select', 'textarea'].includes(node.tag)) return;
          if (!ctx.filename.replace(/\\/g, '/').includes('/.vitepress/theme/components/')) return;
          node.props.push({
            type: NodeTypes.DIRECTIVE, name: 'pc-pending', loc: node.loc,
            exp: undefined, arg: undefined, modifiers: []
          });
        }]
      }
    }
  },
  markdown: {
    config(md) {
      const linkOpen = md.renderer.rules.link_open;
      md.renderer.rules.link_open = (tokens, i, options, env, self) => {
        const token = tokens[i];
        if (env.relativePath?.startsWith('ja/') && token.attrGet('class') === 'header-anchor') {
          const title = token.attrGet('aria-label')?.match(/^Permalink to "(.*)"$/)?.[1];
          if (title) token.attrSet('aria-label', '「' + title + '」へのリンク');
        }
        return linkOpen ? linkOpen(tokens, i, options, env, self) : self.renderToken(tokens, i, options);
      };
      // Decorate the rendered heading without changing the page title or slug.
      for (const rule of ['heading_open', 'heading_close']) {
        const render = md.renderer.rules[rule];
        md.renderer.rules[rule] = (tokens, i, options, env, self) => {
          const html = render ? render(tokens, i, options, env, self) : self.renderToken(tokens, i, options);
          if (env.indexing || tokens[i].tag !== 'h1') return html;
          return rule === 'heading_open'
            ? html + '<span class="pc-feature-heading">'
            : ' <FeatureVersion /></span>' + html;
        };
      }
    }
  },
  vite: {
    worker: { plugins: () => [simulatorSnapshot()] },
    plugins: [simulatorSnapshot(), {
      name: 'guide-language-links',
      enforce: 'pre',
      resolveId(source, importer) {
        if (source === '../composables/langs' && importer?.replace(/\\/g, '/').includes('/theme-default/components/VPNav')
            && !importer.includes('VPNavBarTitle')) {
          return fileURLToPath(new URL('./theme/utils/ja-shell.langs.ts', import.meta.url)).replace(/\\/g, '/');
        }
      },
      // VitePress 1.x hard-codes these accessible labels in its Vue templates.
      transform(source, id) {
        if (!id.includes('/theme-default/components/') || !id.endsWith('.vue')) return;
        if (id.endsWith('/VPNavScreenTranslations.vue')) {
          return source.replace('class="title"', 'class="title" :aria-expanded="isOpen"')
            .replace('<ul class="list">', '<ul v-show="isOpen" class="list">');
        }
        const labels: Record<string, [string, string, string?]> = {
          VPNavBarHamburger: ['mobile navigation', 'モバイルメニュー', 'aria-label'],
          VPNavBarExtra: ['extra navigation', '言語と表示モード', 'label'],
          VPNavBarMenu: ['Main Navigation', 'メインメニュー'],
          VPSidebar: ['Sidebar Navigation', 'サイドメニュー'],
          VPSidebarItem: ['toggle section', '項目の開閉', 'aria-label']
        };
        const label = labels[id.slice(id.lastIndexOf('/') + 1, -4)];
        if (!label) return;
        const [en, ja, attr] = label;
        const text = "guideLang === 'ja-JP' ? '" + ja + "' : '" + en + "'";
        return source.replace('</script>', "import { useData as guideData } from 'vitepress'\nconst { lang: guideLang } = guideData()\n</script>")
          .replace(attr ? attr + '="' + en + '"' : en, attr ? ':' + attr + '="' + text + '"' : '{{ ' + text + ' }}');
      }
    }, {
      name: 'guide-deferred-views',
      apply: 'build',
      generateBundle(_, bundle) {
        for (const item of Object.values(bundle)) {
          if (item.type === 'chunk' && item.isDynamicEntry) deferredFiles.add(base + item.fileName);
        }
      }
    }],
    define: { __PC_LOCAL_GAME_VERSION__: JSON.stringify(resolveGameVersion()) },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            const norm = id.replace(/\\/g, '/');
            if (
              id.startsWith('\0vite') ||
              norm.includes('plugin-vue:export-helper') ||
              (norm.includes('vitepress/dist/client/app') && !norm.endsWith('vitepress/dist/client/app/index.js')) ||
              norm.includes('vitepress/dist/client/shared') ||
              /@vue\/(runtime|shared|reactivity)/.test(norm)
            ) {
              return 'framework';
            }
            if (
              norm.includes('/.vitepress/data/legend-challenges.json') ||
              norm.includes('/.vitepress/data/league-challenges.json') ||
              norm.includes('/.vitepress/data/mega-raid-challenges.json') ||
              norm.includes('/.vitepress/data/chapter-mega-raids.json')
            ) {
              return 'data-challenges';
            }
          }
        }
      }
    }
  },

  head: [
    // The app cannot show its own error if a startup dependency never arrives.
    ['script', {}, `(() => {
      // Even a disabled button receives pointerdown. If it becomes enabled
      // before release, the browser can still send it a click.
      const guardPress = event => {
        const control = event.target.closest('[data-pc-pending]');
        if (!control) return;
        const guard = click => {
          if (!click.detail) return; // keyboard or assistive activation
          click.preventDefault();
          click.stopImmediatePropagation();
        };
        control.addEventListener('click', guard, true);
        document.addEventListener('pointerdown', () => control.removeEventListener('click', guard, true),
          { capture: true, once: true });
      };
      document.addEventListener('pointerdown', guardPress, true);
      const retry = document.createElement('button');
      let ready = false;
      let observer;
      const pending = () => !ready || document.querySelector('[data-pc-pending]');
      const finish = () => {
        if (pending() && !document.querySelector('.pc-load-retry[role="alert"]')) return;
        document.removeEventListener('pointerdown', guardPress, true);
        clearTimeout(timer);
        observer?.disconnect();
        retry.remove();
      };
      const timer = setTimeout(() => {
        if (!pending()) return finish();
        if (document.querySelector('.pc-load-retry')) return;
        retry.type = 'button';
        retry.className = 'pc-load-retry';
        retry.textContent = document.documentElement.lang.startsWith('zh')
          ? '加载较慢，点击重新加载' : document.documentElement.lang.startsWith('ja')
          ? '読み込みに時間がかかっています。再読み込みする' : 'Taking longer than usual. Reload page';
        retry.onclick = () => location.reload();
        document.body.append(retry);
        // Only monitor the DOM on slow loads. A route change or a late
        // hydration can remove the last pending control after the timeout.
        observer = new MutationObserver(finish);
        observer.observe(document.body, {
          subtree: true, childList: true, attributeFilter: ['data-pc-pending']
        });
      }, 15000);
      window.addEventListener('guide:ready', () => {
        ready = true;
        finish();
      }, { once: true });
    })()`],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}favicon.svg` }],
    ['meta', { name: 'theme-color', content: '#d94834' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    [
      'link',
      {
        rel: 'stylesheet',
        media: 'print',
        onload: "this.media='all'",
        href: 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap'
      }
    ]
  ],

  locales: {
    root: {
      label: '简体中文',
      lang: 'zh-CN',
      title: 'PokeCatch Online 攻略站',
      description: 'PokeCatch Online 开荒配队、挂机刷图、全神兽路线与完整图鉴检索',
      themeConfig: {
        siteTitle: 'PokeCatch 攻略站',
        langMenuLabel: '切换语言',

        nav: [
          { text: '首页', link: '/' }
        ],

        sidebar: [
          {
            text: '阵容配队',
            items: [
              { text: '地区开荒', link: '/guide/progression-teams' },
              { text: '从零神兽', link: '/guide/legendary-route' },
              { text: '精英挑战', link: '/guide/legendary-challenges' },
              { text: '宝可方块首领', link: '/guide/bloc-boss' },
              { text: '地下通道', link: '/guide/underground' },
              { text: '糖果工厂', link: '/guide/candy-factory' },
            ]
          },
          {
            text: '优先养成',
            items: [
              { text: '养成路线', link: '/guide/growth-route' },
              { text: '核心养成', link: '/guide/core-growth' },
              { text: '爬塔养成', link: '/guide/tower-priority' },
              { text: '交换异色', link: '/guide/shiny-trade' }
              // 暂隐藏待校准栏目：异色推荐 / 口味优先 / 进阶优先 / 属性强度
              // { text: '异色推荐', link: '/guide/shiny-priority' },
              // { text: '口味优先', link: '/guide/taste-priority' },
              // { text: '进阶优先', link: '/guide/rank-priority' },
              // { text: '属性强度', link: '/guide/type-tier-list' }
            ]
          },
          {
            text: '实用工具',
            items: [{ text: '我的 Box', link: '/tools/box' }, { text: '劳动所得', link: '/tools/elite-earnings' }, { text: '胜率模拟', link: '/tools/win-rate' }]
          },
          {
            text: '数据资料',
            items: [
              { text: '图鉴大全', link: '/reference/pokedex' },
              { text: '挂机资源', link: '/guide/farming' },
              { text: '甜甜蜜树', link: '/reference/honey-tree' },
              { text: '超级进化', link: '/reference/mega' },
              { text: '首领光环', link: '/reference/boss-aura' },
              { text: '交易市场', link: '/reference/trade-market' },
              { text: '游戏城', link: '/reference/casino' },
              { text: '解密方法', link: '/reference/secrets' }
            ]
          }
        ],

        outline: {
          level: [2, 3],
          label: '本页目录'
        },

        docFooter: {
          prev: '上一篇',
          next: '下一篇'
        },

        lastUpdated: {
          text: '最近更新'
        },

        returnToTopLabel: '回到顶部',
        sidebarMenuLabel: '目录',
        darkModeSwitchLabel: '主题切换',
        notFound: {
          title: '页面未找到', quote: '链接可能已更改，或页面已被移除。',
          linkText: '返回首页', linkLabel: '返回中文首页'
        }
      }
    },

    en: {
      label: 'English',
      lang: 'en-US',
      link: '/en/',
      title: 'PokeCatch Online Guide',
      description: 'PokeCatch Online progression teams, AFK farming, full legendary route, and complete Pokédex search',
      themeConfig: {
        siteTitle: 'PokeCatch Guide',
        langMenuLabel: 'Language',

        nav: [
          { text: 'Home', link: '/en/' }
        ],

        sidebar: [
          {
            text: 'Team Guides',
            items: [
              { text: 'Progression', link: '/en/guide/progression-teams' },
              { text: 'Zero-to-All Route', link: '/en/guide/legendary-route' },
              { text: 'Elite Challenges', link: '/en/guide/legendary-challenges' },
              { text: 'Pokéblock Boss', link: '/en/guide/bloc-boss' },
              { text: 'Underground', link: '/en/guide/underground' },
              { text: 'Candy Factory', link: '/en/guide/candy-factory' },
            ]
          },
          {
            text: 'Priority & Tiers',
            items: [
              { text: 'Growth Route', link: '/en/guide/growth-route' },
              { text: 'Core Training', link: '/en/guide/core-growth' },
              { text: 'Tower Training', link: '/en/guide/tower-priority' },
              { text: 'Shiny Trades', link: '/en/guide/shiny-trade' }
              // Temporarily hidden pending calibration: Shiny Priority / Taste Priority / Rank Priority / Type Tier List
              // { text: 'Shiny Priority', link: '/en/guide/shiny-priority' },
              // { text: 'Taste Priority', link: '/en/guide/taste-priority' },
              // { text: 'Rank Priority', link: '/en/guide/rank-priority' },
              // { text: 'Type Tier List', link: '/en/guide/type-tier-list' }
            ]
          },
          {
            text: 'Tools',
            items: [{ text: 'My Box', link: '/en/tools/box' }, { text: 'Elite Rewards', link: '/en/tools/elite-earnings' }, { text: 'Win Rate Simulator', link: '/en/tools/win-rate' }]
          },
          {
            text: 'Reference',
            items: [
              { text: 'Pokédex', link: '/en/reference/pokedex' },
              { text: 'AFK Farming', link: '/en/guide/farming' },
              { text: 'Honey Tree', link: '/en/reference/honey-tree' },
              { text: 'Mega Evolution', link: '/en/reference/mega' },
              { text: 'Boss Aura', link: '/en/reference/boss-aura' },
              { text: 'Trade Market', link: '/en/reference/trade-market' },
              { text: 'Game Corner', link: '/en/reference/casino' },
              { text: 'Secrets & Puzzles', link: '/en/reference/secrets' }
            ]
          }
        ],

        outline: {
          level: [2, 3],
          label: 'On this page'
        },

        docFooter: {
          prev: 'Previous page',
          next: 'Next page'
        },

        lastUpdated: {
          text: 'Last updated'
        },

        returnToTopLabel: 'Back to top',
        sidebarMenuLabel: 'Menu',
        darkModeSwitchLabel: 'Appearance'
      }
    },
    ja: {
      label: '日本語',
      lang: 'ja-JP',
      link: '/ja/',
      title: 'PokeCatch Online 攻略ガイド',
      description: 'PokeCatch Online の地方別攻略、パーティ編成、放置周回、伝説ポケモンの入手方法とポケモン図鑑。',
      themeConfig: {
        siteTitle: 'PokeCatch 攻略',
        langMenuLabel: '言語を切り替える',
        nav: [{ text: 'ホーム', link: '/ja/' }],
        sidebar: [
          {
            text: 'パーティ編成',
            items: [
              { text: '地方別攻略', link: '/ja/guide/progression-teams' },
              { text: '伝説ポケモンの入手ルート', link: '/ja/guide/legendary-route' },
              { text: 'エリートチャレンジ', link: '/ja/guide/legendary-challenges' },
              { text: 'ポロックボス', link: '/ja/guide/bloc-boss' },
              { text: '地下通路', link: '/ja/guide/underground' },
              { text: 'アメ工場', link: '/ja/guide/candy-factory' }
            ]
          },
          {
            text: '育成の優先度',
            items: [
              { text: '育成ルート', link: '/ja/guide/growth-route' },
              { text: '主力ポケモンの育成', link: '/ja/guide/core-growth' },
              { text: 'バトルタワーの育成', link: '/ja/guide/tower-priority' },
              { text: '色違い交換', link: '/ja/guide/shiny-trade' }
            ]
          },
          {
            text: '便利ツール',
            items: [
              { text: 'マイボックス', link: '/ja/tools/box' },
              { text: 'エリート報酬', link: '/ja/tools/elite-earnings' },
              { text: '勝率シミュレーター', link: '/ja/tools/win-rate' }
            ]
          },
          {
            text: 'データ集',
            items: [
              { text: 'ポケモン図鑑', link: '/ja/reference/pokedex' },
              { text: '放置周回', link: '/ja/guide/farming' },
              { text: 'あまいミツの木', link: '/ja/reference/honey-tree' },
              { text: 'メガシンカ', link: '/ja/reference/mega' },
              { text: 'ボスのオーラ', link: '/ja/reference/boss-aura' },
              { text: '取引市場', link: '/ja/reference/trade-market' },
              { text: 'ゲームコーナー', link: '/ja/reference/casino' },
              { text: '謎解き', link: '/ja/reference/secrets' }
            ]
          }
        ],
        outline: { level: [2, 3], label: 'このページの目次' },
        docFooter: { prev: '前のページ', next: '次のページ' },
        lastUpdated: { text: '最終更新' },
        returnToTopLabel: 'ページ上部へ',
        sidebarMenuLabel: 'メニュー',
        darkModeSwitchLabel: '表示モード',
        lightModeSwitchTitle: 'ライトモードに切り替える',
        darkModeSwitchTitle: 'ダークモードに切り替える',
        skipToContentLabel: '本文へ移動',
        notFound: {
          title: 'ページが見つかりません', quote: 'リンク先が変更されたか、ページが削除された可能性があります。',
          linkText: 'ホームに戻る', linkLabel: '日本語のホームに戻る'
        }
      }
    }
  },

  themeConfig: {
    logo: '/logo.svg',
    search: {
      provider: 'local',
      options: {
        // VitePress indexes headings only when the permalink is their last child.
        _render(src, env, md) {
          const searchEnv = { ...env, indexing: true };
          const html = md.render(src, searchEnv);
          return searchEnv.frontmatter?.search === false ? '' : html;
        },
        miniSearch: {
          options: {
            tokenize: (text: string) => {
              const tokens: string[] = [];
              const rawParts = text
                .toLowerCase()
                .split(/[\s\-_.,:;!?()[\]{}"'`/\\|<>~@#$%^&*+=，。、！？：；（）【】《》“”’·—…]+/)
                .filter(Boolean);
              for (const part of rawParts) {
                tokens.push(part);
                const cjkRuns = part.match(/[\u3040-\u30ff\u4e00-\u9fff]+/g);
                if (cjkRuns) {
                  for (const run of cjkRuns) {
                    const maxLen = Math.min(run.length, 24);
                    for (let i = 0; i < maxLen; i++) {
                      const suffix = run.slice(i);
                      if (suffix.length >= 1) tokens.push(suffix);
                    }
                  }
                }
              }
              return tokens;
            }
          }
        },
        locales: {
          root: {
            translations: {
              button: {
                buttonText: '搜索攻略',
                buttonAriaLabel: '搜索攻略'
              },
              modal: {
                noResultsText: '没有找到相关内容',
                resetButtonTitle: '清空搜索',
                footer: {
                  selectText: '选择',
                  navigateText: '切换',
                  closeText: '关闭'
                }
              }
            }
          },
          ja: {
            translations: {
              button: { buttonText: '攻略を検索', buttonAriaLabel: '攻略を検索' },
              modal: {
                displayDetails: '詳細を表示', noResultsText: '検索結果がありません',
                resetButtonTitle: '検索条件をクリア', backButtonTitle: '検索を閉じる',
                footer: {
                  selectText: '選択', navigateText: '移動', closeText: '閉じる', selectKeyAriaLabel: '決定キー',
                  navigateUpKeyAriaLabel: '上矢印キー', navigateDownKeyAriaLabel: '下矢印キー', closeKeyAriaLabel: 'Esc キー'
                }
              }
            }
          },
          en: {
            translations: {
              button: {
                buttonText: 'Search Guide',
                buttonAriaLabel: 'Search Guide'
              },
              modal: {
                noResultsText: 'No results found',
                resetButtonTitle: 'Reset search',
                footer: {
                  selectText: 'to select',
                  navigateText: 'to navigate',
                  closeText: 'to close'
                }
              }
            }
          }
        }
      }
    }
  }
});
