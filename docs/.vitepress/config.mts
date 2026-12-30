import { defineConfig } from 'vitepress';
import { NodeTypes } from '@vue/compiler-core';
import { resolveGameVersion } from '../../scripts/local-game-version.mjs';

const base = process.env.SITE_BASE || '/';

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
      // Decorate the rendered heading without changing the page title or slug.
      for (const rule of ['heading_open', 'heading_close']) {
        const render = md.renderer.rules[rule];
        md.renderer.rules[rule] = (tokens, i, options, env, self) => {
          const html = render ? render(tokens, i, options, env, self) : self.renderToken(tokens, i, options);
          if (tokens[i].tag !== 'h1') return html;
          return rule === 'heading_open'
            ? html + '<span class="pc-feature-heading">'
            : ' <FeatureVersion /></span>' + html;
        };
      }
    }
  },
  vite: {
    plugins: [{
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
          ? '加载较慢，点击重新加载' : 'Taking longer than usual. Reload page';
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
        darkModeSwitchLabel: '主题切换'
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
    }
  },

  themeConfig: {
    logo: '/logo.svg',
    search: {
      provider: 'local',
      options: {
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
                const cjkRuns = part.match(/[\u4e00-\u9fff]+/g);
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
