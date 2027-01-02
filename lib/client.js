/**
 * dsh-gallery · 客户端半侧
 * ============================================================================
 * 右上角一个图标 → 展开图库面板：缩略图墙 / 喜好 / 垃圾桶（可还原）/ R18 过滤 /
 * 多图翻页 / 切上一作下一作 / 缩放拖动看图。
 *
 * 数据全部走宿主接口（见 lib/http.mjs），这里不碰文件系统。
 * ============================================================================
 */
window.__ModuleLoader__.load({
  id: 'dsh-gallery',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement

    const STYLE_ID = 'dsh-gallery'
    const STYLE_VERSION = '6'
    const OPEN_KEY = 'dsh-gallery:open'
    const SIZE_KEY = 'dsh-gallery:size'
    const ONLYFAV_KEY = 'dsh-gallery:onlyfav'
    const R18_KEY = 'dsh-gallery:r18'

    const CANDIDATES = ['/api/gallery', '/gallery/api']
    let BASE = null

    const resolveBase = async () => {
      if (BASE) return BASE
      for (const b of CANDIDATES) {
        try {
          const r = await fetch(`${b}/ping`, { credentials: 'same-origin', signal: AbortSignal.timeout(3000) })
          if (r.ok) { BASE = b; return b }
        } catch { /* 试下一条 */ }
      }
      BASE = CANDIDATES[0]
      return BASE
    }

    const asJson = async (res) => {
      const text = await res.text().catch(() => '')
      let data = null
      try { data = text ? JSON.parse(text) : null } catch { /* 不是 JSON */ }
      if (!res.ok) {
        const detail = data?.error || text.slice(0, 160) || res.statusText
        throw new Error(`HTTP ${res.status}${detail ? '：' + detail : ''}`)
      }
      return data
    }

    const request = async (p, opts = {}) => {
      const b = await resolveBase()
      const timeoutMs = 25000
      const ctl = new AbortController()
      const timer = setTimeout(() => ctl.abort(), timeoutMs)
      try {
        const res = await fetch(b + p, { credentials: 'same-origin', ...opts, signal: ctl.signal })
        return await asJson(res)
      } catch (e) {
        if (e?.name === 'AbortError' && !opts.retried) {
          // 超时重试一次：库大的时候第一次可能正好撞上缩略图预热
          clearTimeout(timer)
          return request(p, { ...opts, retried: true })
        }
        if (e?.name === 'AbortError') throw new Error(`请求超时（${Math.round(timeoutMs / 1000)} 秒）—— 插件后端没响应`)
        throw e
      } finally { clearTimeout(timer) }
    }
    const jget = (p) => request(p)
    const jpost = (p, body) => request(p, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {}),
    })

    /** 图片地址（裸 HTTP 路由，`<img src>` 用） */
    // edge > 0 时让服务端生成缩略图（图墙用），0 = 原图（看图用）
    const imgUrl = (rel, edge = 0) => `/gallery-img?p=${encodeURIComponent(rel)}${edge > 0 ? `&t=${edge}` : ''}`

    function ensureStyle() {
      const existing = document.querySelector(`style[data-plugin="${STYLE_ID}"]`)
      if (existing !== null && existing.dataset.version === STYLE_VERSION) return
      if (existing !== null) existing.remove()
      const style = document.createElement('style')
      style.dataset.plugin = STYLE_ID
      style.dataset.version = STYLE_VERSION
      style.textContent = `
.gxg-launch{position:fixed;z-index:1200;right:18px;top:118px;width:48px;height:48px;border-radius:24px;border:1px solid var(--dsw-alias-border-l2,rgba(128,140,160,.22));background:var(--dsw-alias-bg-layer-1,#1b1d22);color:var(--dsw-alias-label-primary,#e8ecf4);display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.35);padding:0}
.gxg-launch:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,140,160,.14))}
.gxg-launch[data-open="true"]{display:none}
.gxg-panel{position:fixed;z-index:1199;right:18px;top:118px;width:560px;height:640px;display:none;flex-direction:column;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2,rgba(128,140,160,.22));border-radius:12px;background:var(--dsw-alias-bg-layer-1,#1b1d22);color:var(--dsw-alias-label-primary,#e8ecf4);box-shadow:0 16px 40px rgba(0,0,0,.42);font:13px/1.5 "Segoe UI","Microsoft YaHei",system-ui,sans-serif;overflow:hidden}
.gxg-panel[data-open="true"]{display:flex}
.gxg-head{flex:none;display:flex;align-items:center;gap:6px;padding:12px 14px;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(128,140,160,.16));user-select:none}
.gxg-title{flex:1;min-width:0;font-size:14px;color:var(--dsw-alias-label-secondary,#93a0b5);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gxg-tool{width:30px;height:30px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#93a0b5);cursor:pointer;padding:0;font-size:17px;line-height:1}
.gxg-tool:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,140,160,.16))}
.gxg-tool[data-on="true"]{color:#ff6b8a;background:var(--dsw-alias-interactive-bg-hover,rgba(128,140,160,.16))}
.gxg-tool:disabled{opacity:.35;cursor:default}
.gxg-tool-text{width:auto;min-width:30px;padding:0 9px;font-size:12px;white-space:nowrap;display:inline-flex;align-items:center;gap:4px}
.gxg-tool{position:relative}
.gxg-tool[data-tip]:hover::after{content:attr(data-tip);position:absolute;top:calc(100% + 7px);left:50%;transform:translateX(-50%);z-index:30;padding:5px 9px;border-radius:7px;background:rgba(16,18,24,.97);color:#eef2f8;font-size:12px;line-height:1.5;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.45);pointer-events:none;border:1px solid rgba(255,255,255,.08)}
.gxg-tool[data-tip]:hover::before{content:'';position:absolute;top:100%;left:50%;transform:translateX(-50%);border:5px solid transparent;border-bottom-color:rgba(16,18,24,.97);z-index:30;pointer-events:none}
.gxg-body{flex:1;min-height:0;overflow:auto;padding:8px}
.gxg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px}
.gxg-cellwrap{position:relative}
.gxg-cell{position:relative;display:block;width:100%;box-sizing:border-box;padding:0;border:0;border-radius:8px;overflow:hidden;background:rgba(128,128,128,.12);cursor:pointer;aspect-ratio:3/4}
.gxg-cell img{width:100%;height:100%;object-fit:cover;display:block}
.gxg-cell[data-r18="true"]::after{content:'R-18';position:absolute;left:4px;top:4px;font-size:9px;padding:1px 4px;border-radius:4px;background:rgba(190,40,60,.85);color:#fff}
.gxg-cell-tools{position:absolute;right:4px;top:4px;z-index:2;display:flex;gap:4px;opacity:0;transition:opacity .15s ease}
.gxg-cellwrap:hover .gxg-cell-tools,.gxg-cellwrap[data-fav="true"] .gxg-cell-tools,.gxg-cell-tools:focus-within{opacity:1}
.gxg-mini{width:26px;height:26px;border:0;border-radius:13px;padding:0;display:grid;place-items:center;font:14px/1 "Segoe UI",system-ui,sans-serif;cursor:pointer;background:rgba(20,22,28,.78);color:#e8ecf4;box-shadow:0 2px 8px rgba(0,0,0,.35)}
.gxg-mini:hover{background:rgba(46,52,64,.95)}
.gxg-followtag{position:absolute;left:4px;bottom:4px;z-index:2;font-size:9px;line-height:1.5;padding:1px 5px;border-radius:5px;background:rgba(20,22,28,.72);color:#9aa5b4;pointer-events:none;letter-spacing:.5px}
.gxg-followtag[data-state="yes"]{background:rgba(30,120,80,.85);color:#c9f7dd}
.gxg-followtag[data-state="pending"]{background:rgba(150,110,20,.85);color:#ffe6a8}
.gxg-followtag[data-state="cancel"]{background:rgba(150,70,40,.85);color:#ffd9c7}
.gxg-mini[data-act="fav"][data-on="true"]{color:#ff6b8a}
.gxg-mini[data-act="follow"][data-on="true"]{color:#5bd39a}
.gxg-menu{position:fixed;z-index:1300;min-width:140px;padding:4px;border-radius:8px;background:var(--dsw-alias-bg-layer-1,#1b1d22);border:1px solid var(--dsw-alias-border-l2,rgba(128,140,160,.22));box-shadow:0 12px 28px rgba(0,0,0,.45);display:flex;flex-direction:column;gap:2px}
.gxg-menu button{border:0;background:transparent;color:var(--dsw-alias-label-primary,#e8ecf4);text-align:left;font:12px/1.6 inherit;padding:6px 8px;border-radius:6px;cursor:pointer}
.gxg-menu button:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,140,160,.16))}
.gxg-empty{color:var(--dsw-alias-label-tertiary,#8a9099);text-align:center;padding:30px 10px;font-size:12px;line-height:1.8;white-space:pre-line}
.gxg-group{display:flex;align-items:baseline;gap:6px;padding:8px 2px 4px;user-select:none}
.gxg-group:first-child{padding-top:0}
.gxg-group-name{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary,#e8ecf4)}
.gxg-group-count{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a9099)}
.gxg-view{display:flex;flex-direction:column;height:100%;position:relative}
.gxg-viewbar{flex:none;display:flex;align-items:center;gap:5px;padding-bottom:8px}
.gxg-vlabel{min-width:58px;text-align:center;font-size:13px;color:var(--dsw-alias-label-tertiary,#8a9099);user-select:none}
.gxg-imgwrap{position:relative;flex:1;min-height:0;display:flex}
.gxg-viewimgbox{flex:1;min-height:0;overflow:auto;display:flex;background:rgba(0,0,0,.3);border-radius:8px;cursor:grab}
.gxg-viewimgbox[data-panning="true"]{cursor:grabbing}
.gxg-viewimgbox img{display:block;flex:0 0 auto;margin:auto;transform-origin:center center}
.gxg-viewimgbox[data-fit="true"] img{max-width:100%;max-height:100%;width:auto;height:auto}
.gxg-viewimgbox[data-fit="false"] img{max-width:none;max-height:none}
.gxg-nav{position:absolute;top:50%;transform:translateY(-50%);z-index:4;width:36px;height:64px;border:0;border-radius:10px;padding:0;display:grid;place-items:center;font:26px/1 "Segoe UI",system-ui,sans-serif;color:#e8ecf4;background:rgba(20,22,28,.55);box-shadow:0 6px 18px rgba(0,0,0,.35);cursor:pointer;opacity:.28;transition:opacity .16s ease,background .16s ease}
.gxg-view:hover .gxg-nav{opacity:1}
.gxg-nav:hover{background:rgba(46,52,64,.92)}
.gxg-nav.prev{left:4px}
.gxg-nav.next{right:4px}
.gxg-nav:disabled{display:none}
.gxg-pager-float{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);z-index:3;display:flex;align-items:center;gap:4px;padding:3px 6px;border-radius:14px;background:rgba(18,20,26,.72);box-shadow:0 6px 18px rgba(0,0,0,.4);opacity:.32;transition:opacity .16s ease}
.gxg-view:hover .gxg-pager-float{opacity:1}
.gxg-pager-float .gxg-tool{width:38px;height:34px;font-size:22px;color:#e8ecf4}
.gxg-pager-float .gxg-vlabel{color:#e8ecf4;min-width:70px;font-size:14px}
.gxg-cap{flex:none;padding-top:6px;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8a9099);white-space:pre-wrap;word-break:break-word;max-height:66px;overflow:auto}
.gxg-toast{position:absolute;left:10px;right:10px;bottom:10px;z-index:6;padding:7px 11px;border-radius:8px;background:rgba(18,20,26,.92);color:var(--dsw-alias-label-primary,#e8ecf4);font-size:12px;line-height:1.5;opacity:0;transform:translateY(6px);transition:opacity .16s ease,transform .16s ease;pointer-events:none;box-shadow:0 8px 22px rgba(0,0,0,.4)}
.gxg-toast[data-show="true"]{opacity:1;transform:none}
.gxg-toast[data-action="true"]{pointer-events:auto;display:flex;align-items:center;gap:8px}
.gxg-toast[data-action="true"] span{flex:1;min-width:0}
.gxg-toast button{flex:none;border:0;border-radius:6px;background:rgba(255,255,255,.16);color:#fff;font:11px/1 inherit;padding:4px 8px;cursor:pointer}
.gxg-trash{display:flex;flex-direction:column;gap:2px}
.gxg-trash-bar{display:flex;align-items:center;justify-content:space-between;padding:2px 2px 6px;color:var(--dsw-alias-label-secondary,#93a0b5);font-size:11px}
.gxg-trash-row{display:flex;align-items:center;gap:8px;padding:6px;border-radius:8px;background:rgba(128,140,160,.06)}
.gxg-trash-row:hover{background:rgba(128,140,160,.13)}
.gxg-trash-thumb{width:44px;height:44px;object-fit:cover;border-radius:6px;flex:none;background:rgba(0,0,0,.25)}
.gxg-trash-info{flex:1;min-width:0}
.gxg-trash-name{font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gxg-trash-meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a9099);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gxg-trash-acts{display:flex;gap:4px;flex:none}
.gxg-link{border:0;background:transparent;color:var(--dsw-alias-state-business-primary,#679efe);font:11px/1 inherit;cursor:pointer;padding:4px 6px;border-radius:6px}
.gxg-link:hover{background:rgba(128,140,160,.16)}
.gxg-danger{color:#ff6b6b}
.gxg-edge{position:absolute;z-index:3}
.gxg-edge.w{left:0;top:10px;bottom:10px;width:6px;cursor:ew-resize}
.gxg-edge.e{right:0;top:10px;bottom:10px;width:6px;cursor:ew-resize}
.gxg-edge.n{top:0;left:10px;right:10px;height:6px;cursor:ns-resize}
.gxg-edge.s{bottom:0;left:10px;right:10px;height:6px;cursor:ns-resize}
.gxg-edge.nw{left:0;top:0;width:16px;height:16px;cursor:nwse-resize}
.gxg-edge.ne{right:0;top:0;width:16px;height:16px;cursor:nesw-resize}
.gxg-edge.sw{left:0;bottom:0;width:16px;height:16px;cursor:nesw-resize}
.gxg-edge.se{right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize}
.gxg-artists{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;padding:2px}
.gxg-artist-card{position:relative;display:block;padding:0;border:0;border-radius:10px;overflow:hidden;cursor:pointer;background:rgba(128,128,128,.12);aspect-ratio:3/4}
.gxg-artist-card img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .25s ease}
.gxg-artist-card:hover img{transform:scale(1.04)}
.gxg-artist-mask{position:absolute;left:0;right:0;bottom:0;display:flex;flex-direction:column;gap:1px;padding:22px 8px 7px;background:linear-gradient(transparent,rgba(8,10,14,.88))}
.gxg-artist-name{font-size:12px;font-weight:600;color:#f2f5fa;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gxg-artist-meta{font-size:10px;color:#a9b3c2;text-align:left}
.gxg-artist-bar{display:flex;align-items:center;gap:8px;padding:2px 2px 8px;flex-wrap:wrap}
.gxg-artist-back{border:0;border-radius:6px;background:rgba(128,140,160,.16);color:#e8ecf4;font:12px/1.6 inherit;padding:3px 9px;cursor:pointer}
.gxg-artist-back:hover{background:rgba(128,140,160,.3)}
.gxg-artist-title{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary,#e8ecf4)}
.gxg-stats{display:flex;flex-direction:column;gap:10px;padding:2px 2px 8px}
.gxg-stats-day{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary,#e8ecf4)}
.gxg-stats-block{border-radius:10px;background:rgba(128,140,160,.07);padding:8px 10px;display:flex;flex-direction:column;gap:5px}
.gxg-stats-title{font-size:12px;color:var(--dsw-alias-label-secondary,#93a0b5);margin-bottom:2px}
.gxg-stats-row{display:flex;align-items:center;gap:8px;font-size:12px}
.gxg-stats-k{flex:none;min-width:76px;color:var(--dsw-alias-label-tertiary,#8a9099)}
.gxg-stats-v{color:var(--dsw-alias-label-primary,#e8ecf4)}
.gxg-chips{display:flex;flex-wrap:wrap;gap:6px}
.gxg-chip{border-radius:999px;background:rgba(103,158,254,.16);color:#9dc0ff;font-size:11px;padding:3px 9px;line-height:1.4}
.gxg-bar{flex:1;height:8px;border-radius:4px;background:rgba(128,140,160,.15);overflow:hidden}
.gxg-bar i{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,#679efe,#8f7bff)}
.gxg-stats-hint{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a9099);line-height:1.6}
.gxg-badge{position:absolute;left:8px;top:8px;display:flex;align-items:center;gap:8px;z-index:3;padding:7px 12px;border-radius:11px;background:rgba(14,16,22,.72);backdrop-filter:blur(3px);font-size:15px;line-height:1.4;opacity:.72;transition:opacity .16s ease;user-select:text;max-width:calc(100% - 16px)}
.gxg-view:hover .gxg-badge{opacity:1}
.gxg-badge-item{cursor:pointer;border-radius:6px;padding:2px 6px;color:#e8ecf4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:280px}
.gxg-badge-item:hover{background:rgba(255,255,255,.16)}
.gxg-badge-item[data-disabled="true"]{cursor:default;color:#8a9099}
.gxg-badge-item[data-disabled="true"]:hover{background:transparent}
.gxg-badge-id{color:#9dc0ff;font-variant-numeric:tabular-nums}
.gxg-badge-follow{border:0;border-radius:7px;padding:2px 9px;font:600 13px/1.6 inherit;cursor:pointer;color:#fff;background:linear-gradient(135deg,#4f8dfd,#8f7bff);white-space:nowrap;transition:filter .15s ease,opacity .15s ease}
.gxg-badge-follow:hover{filter:brightness(1.14)}
.gxg-badge-follow:disabled{cursor:default;opacity:.75}
.gxg-badge-follow[data-state="queued"]{background:rgba(120,140,170,.3);color:#cfe0ff}
.gxg-badge-follow[data-state="followed"]{background:rgba(46,160,110,.28);color:#9fe6c0}
.gxg-badge-follow[data-state="confirm"]{background:rgba(220,90,80,.34);color:#ffd9d5}
.gxg-badge-follow[data-state="unfollowing"]{background:rgba(120,140,170,.3);color:#cfe0ff}
`
      document.head.append(style)
    }

    // 相册：相框 + 山 + 太阳（36px，跟 80px 的按钮配）
    const ICON = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M3.5 17.5l5.5-5.5 4.5 4.5 3-3 4 4"/></svg>'

    /** 装上图库：右上角小图标 ↔ 面板 ↔ 单图查看 */
    function installGallery() {
      if (document.querySelector('.gxg-panel') !== null) return null
      ensureStyle()

      const launcher = document.createElement('button')
      launcher.type = 'button'
      launcher.className = 'gxg-launch'
      launcher.title = '图库'
      launcher.innerHTML = ICON

      const panel = document.createElement('div')
      panel.className = 'gxg-panel'

      const head = document.createElement('div')
      head.className = 'gxg-head'
      const title = document.createElement('span')
      title.className = 'gxg-title'
      title.textContent = '图库'

      /** 文字按钮（还原 / 彻底删除 这种要一眼看懂的动作） */
      function mkTextTool(label, tip, onClick) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'gxg-link'
        b.textContent = label
        b.title = tip
        if (/删除/.test(label)) b.classList.add('gxg-danger')
        b.style.cssText = 'flex:none;padding:2px 9px;border-radius:7px;border:1px solid rgba(255,255,255,.16);margin-left:2px'
        b.addEventListener('click', (ev) => { ev.stopPropagation(); onClick() })
        return b
      }

      const mkTool = (label, tip, onClick) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'gxg-tool'
        b.textContent = label
        b.title = tip
        b.addEventListener('click', (event) => { event.stopPropagation(); onClick() })
        return b
      }

      const favFilter = mkTool('♥', '只看喜好', () => {
        onlyFav = !onlyFav
        try { window.localStorage.setItem(ONLYFAV_KEY, onlyFav ? '1' : '0') } catch { /* 忽略 */ }
        syncHead()
        if (viewingTrash) { void renderTrash(); return }
        // 喜好 → 拉全部喜好（不分页）；切回来 → 回到分页最新一页
        pageBefore = ''
        localStart = 0
        void load(true)
      })
      const followFilter = mkTool('👤', '只看关注画师', () => {
        onlyFollow = !onlyFollow
        followArtist = null
        try { window.localStorage.setItem(ONLYFOLLOW_KEY, onlyFollow ? '1' : '0') } catch { /* 忽略 */ }
        syncHead()
        if (viewingTrash) void renderTrash()
        else renderGrid()
      })
      const r18Hide = mkTool('⊘', '隐藏 R18', () => setR18Mode(r18Mode === 'hide' ? 'all' : 'hide'))
      const r18Only = mkTool('18+', '只看 R18', () => setR18Mode(r18Mode === 'only' ? 'all' : 'only'))
      r18Only.style.fontSize = '12px'
      const trashBtn = mkTool('🗑', '垃圾桶', () => {
        viewingTrash = !viewingTrash
        viewingStats = false
        syncHead()
        if (viewingTrash) void renderTrash()
        else renderGrid()
      })
      const statsBtn = mkTool('📊', '今天的统计', () => {
        viewingStats = !viewingStats
        syncHead()
        if (viewingStats) void renderStats()
        else if (viewingTrash) void renderTrash()
        else renderGrid()
      })
      const refreshBtn = mkTool('⟳', '刷新', () => { void load(true) })
      const closeBtn = mkTool('—', '收起', () => setOpen(false))

      const pagerOlder = mkTool('‹‹', '看更早的作品', () => {
        if (!pageWindow?.hasMore) return
        body.scrollTop = 0
        // 服务端有分页就用游标；没有（老服务端）就本地翻
        if (pageWindow.local) { localStart += Math.max(1, items.length); void load(true) }
        else { pageBefore = pageWindow.nextBefore || ''; void load(true) }
      })
      const pagerNewest = mkTool('››', '回到最新一页', () => {
        if (pageWindow?.local ? localStart <= 0 : !pageBefore) return
        body.scrollTop = 0
        if (pageWindow?.local) { localStart = 0 } else { pageBefore = '' }
        void load(true)
      })
      head.append(title, favFilter, followFilter, r18Hide, r18Only, trashBtn, statsBtn, refreshBtn, closeBtn)

      const body = document.createElement('div')
      body.className = 'gxg-body'

      // 翻页条放底部：不动头部原有按钮的位置（用户已经习惯那个布局）
      const pagerBar = document.createElement('div')
      pagerBar.className = 'gxg-pagerbar'
      pagerBar.style.cssText = 'flex:none;display:flex;align-items:center;gap:8px;padding:4px 6px 2px;border-top:1px solid rgba(255,255,255,.08)'
      const pagerInfo = document.createElement('span')
      pagerInfo.className = 'gxg-vlabel'
      pagerInfo.style.flex = '1'
      pagerInfo.style.whiteSpace = 'normal'
      pagerBar.append(pagerOlder, pagerInfo, pagerNewest)
      panel.append(head, body, pagerBar)

      // 尺寸记忆
      try {
        const saved = JSON.parse(window.localStorage.getItem(SIZE_KEY) ?? 'null')
        if (saved && Number(saved.w) > 0 && Number(saved.h) > 0) {
          panel.style.width = `${Math.max(320, Math.min(window.innerWidth - 24, Number(saved.w)))}px`
          panel.style.height = `${Math.max(260, Math.min(window.innerHeight - 24, Number(saved.h)))}px`
        }
      } catch { /* 忽略 */ }

      let items = []
      let cfg = null
      // 关注状态唯一真源：按画师 id 记一份。图墙格子和角标都读它，
      // 否则两处各自拿 item 上的旧字段，就会出现「一边排队中、一边已关注」。
      const followState = new Map()
      function followStateOf(it) {
        const id = Number(it?.artistId)
        const base = {
          followed: it?.followed === true,
          pendingFollow: it?.pendingFollow === true,
          pendingUnfollow: it?.pendingUnfollow === true,
        }
        if (!Number.isFinite(id)) return base
        const cached = followState.get(id)
        if (cached) return { ...base, ...cached }
        followState.set(id, base)
        return base
      }
      function setFollowState(artistId, patch) {
        const id = Number(artistId)
        if (!Number.isFinite(id)) return
        const next = { ...(followState.get(id) || {}), ...patch }
        followState.set(id, next)
        for (const it of items) {
          if (Number(it.artistId) !== id) continue
          if ('followed' in patch) it.followed = patch.followed
          if ('pendingFollow' in patch) it.pendingFollow = patch.pendingFollow
          if ('pendingUnfollow' in patch) it.pendingUnfollow = patch.pendingUnfollow
        }
        try { if (view) view.refreshFollow?.(); else repaintFollowTags(id) } catch { /* 忽略 */ }
      }

      /** 图墙里某位画师所有格子的关注标签，按共享缓存重画（不重建整面墙） */
      function repaintFollowTags(artistId) {
        const id = String(artistId)
        for (const w of body.querySelectorAll('.gxg-cellwrap')) {
          if (w.dataset.artistId !== id) continue
          const tag = w.querySelector('.gxg-followtag')
          if (!tag) continue
          const s = followStateOf(items.find((x) => x.key === w.dataset.key) || {})
          if (s.pendingUnfollow) { tag.dataset.state = 'cancel'; tag.textContent = '取消中' }
          else if (s.followed) { tag.dataset.state = 'yes'; tag.textContent = '已关注' }
          else if (s.pendingFollow) { tag.dataset.state = 'pending'; tag.textContent = '排队中' }
          else { tag.dataset.state = 'no'; tag.textContent = '未关注' }
        }
      }
      const ONLYFOLLOW_KEY = 'dsh-gallery:only-follow'
      /** ISO 时间 → 本地 'YYYY-MM-DD HH:mm'（Pixiv 的 createDate 带 +09:00，必须转） */
      function fmtWhen(s) {
        if (!s) return ''
        const d = new Date(s)
        if (Number.isNaN(d.getTime())) return String(s).replace('T', ' ').slice(0, 16)
        const p = (n) => String(n).padStart(2, '0')
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
      }
      let followArtist = null // 关注画师视图里当前点开的画师
      let onlyFollow = (() => { try { return window.localStorage.getItem(ONLYFOLLOW_KEY) === '1' } catch { return false } })()
      let onlyFav = (() => { try { return window.localStorage.getItem(ONLYFAV_KEY) === '1' } catch { return false } })()
      let r18Mode = (() => {
        try { const v = window.localStorage.getItem(R18_KEY); return v === 'hide' || v === 'only' ? v : 'all' } catch { return 'all' }
      })()
      let viewingTrash = false
      let viewingStats = false
      let lastSig = ''
      let visibleItems = []
// 分页：一次只拉最近 N 天；pageBefore 是上一页最旧那件（空 = 最新一页）
let pageBefore = ''
let allItems = []      // 本地模式下的全量（服务端不分页时用）
let localStart = 0     // 本地模式的起始下标
let pageWindow = null
const PAGE_DAYS = 7
      let view = null
      let dragPan = null
      let dragResize = null
      let menu = null
      let toastEl = null
      let toastTimer = 0
      let pollTimer = 0

      const isR18 = (it) => Boolean(it.rating) && it.rating !== 'all'

      function syncHead() {
        favFilter.dataset.on = String(onlyFav)
        followFilter.dataset.on = String(onlyFollow)
        followFilter.title = onlyFollow ? '显示全部' : '只看关注画师'
        favFilter.title = onlyFav ? '显示全部' : '只看喜好'
        r18Hide.dataset.on = String(r18Mode === 'hide')
        r18Hide.title = r18Mode === 'hide' ? '不隐藏 R18' : '隐藏 R18'
        r18Only.dataset.on = String(r18Mode === 'only')
        r18Only.title = r18Mode === 'only' ? '显示全部' : '只看 R18'
        trashBtn.dataset.on = String(viewingTrash)
        trashBtn.title = viewingTrash ? '回到图库' : '垃圾桶'
        statsBtn.dataset.on = String(viewingStats)
        statsBtn.title = viewingStats ? '回到图库' : '今天的统计'
      }

      function setR18Mode(mode) {
        r18Mode = mode
        try { window.localStorage.setItem(R18_KEY, mode) } catch { /* 忽略 */ }
        syncHead()
        if (viewingTrash) void renderTrash()
        else renderGrid()
      }

      function setOpen(open) {
        panel.dataset.open = open ? 'true' : 'false'
        launcher.dataset.open = open ? 'true' : 'false'
        if (!open) closeMenu()
        try { window.localStorage.setItem(OPEN_KEY, open ? '1' : '0') } catch { /* 忽略 */ }
        if (open) void load(false)
      }

      launcher.addEventListener('click', () => setOpen(true))

      function toast(text, action) {
        if (toastEl === null) {
          toastEl = document.createElement('div')
          toastEl.className = 'gxg-toast'
          panel.append(toastEl)
        }
        toastEl.textContent = ''
        toastEl.dataset.action = action ? 'true' : 'false'
        const span = document.createElement('span')
        span.textContent = text
        toastEl.append(span)
        if (action) {
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.textContent = action.label
          btn.addEventListener('click', (ev) => {
            ev.stopPropagation()
            toastEl.dataset.show = 'false'
            action.run()
          })
          toastEl.append(btn)
        }
        toastEl.dataset.show = 'true'
        window.clearTimeout(toastTimer)
        toastTimer = window.setTimeout(() => { if (toastEl !== null) toastEl.dataset.show = 'false' }, action ? 6000 : 2800)
      }


      /** 复制到剪贴板（老浏览器退回 execCommand） */
      async function copyText(text) {
        try {
          if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true }
        } catch { /* 退回 */ }
        try {
          const ta = document.createElement('textarea')
          ta.value = text
          ta.style.position = 'fixed'
          ta.style.opacity = '0'
          document.body.append(ta)
          ta.select()
          const ok = document.execCommand('copy')
          ta.remove()
          return ok
        } catch { return false }
      }
      /** 相对路径 → 本机绝对路径（Windows 风格） */
      function absPathOf(rel) {
        const rootDir = String(cfg?.root || '').replace(/[\\/]+$/, '')
        const winRel = String(rel || '').replace(/\//g, '\\')
        return [rootDir, winRel].filter(Boolean).join('\\')
      }

      /** 把一张图复制到剪贴板（统一转 PNG，方便直接粘到聊天软件） */
      /** JPEG/WebP 等 → PNG（Chromium 的图片剪贴板只吃 PNG） */
      async function toPngBlob(blob) {
        const bitmap = await createImageBitmap(blob)
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        canvas.getContext('2d').drawImage(bitmap, 0, 0)
        return await new Promise((resolve, reject) => {
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('转 PNG 失败'))), 'image/png')
        })
      }

      /** 兼容做法：把图片放进可编辑容器选中后 execCommand('copy')（不需要剪贴板权限） */
      async function copyBySelection(blob) {
        const url = URL.createObjectURL(blob)
        const holder = document.createElement('div')
        holder.contentEditable = 'true'
        holder.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none'
        const img = document.createElement('img')
        img.src = url
        holder.append(img)
        document.body.append(holder)
        try {
          await new Promise((resolve) => {
            if (img.complete) resolve()
            else { img.onload = resolve; img.onerror = resolve }
          })
          holder.focus()
          const range = document.createRange()
          range.selectNode(img)
          const sel = window.getSelection()
          sel.removeAllRanges()
          sel.addRange(range)
          return document.execCommand('copy')
        } finally {
          try { window.getSelection()?.removeAllRanges() } catch { /* 忽略 */ }
          holder.remove()
          URL.revokeObjectURL(url)
        }
      }

      /**
       * 复制图片：① Clipboard API（转 PNG）→ ② 选中图片 execCommand → ③ 复制文件路径
       * 返回 { ok, how, path?, error? }，调用方据此给不同提示。
       */
      async function copyImageToClipboard(rel) {
        let firstErr = ''
        // ⓪ 桌面版：让主进程用 Electron 的剪贴板直接写（最稳，不受页面焦点/权限限制）
        try {
          await jpost('/gallery/copy-image', { file: rel })
          return { ok: true, how: 'host' }
        } catch (e) {
          firstErr = '主进程复制不可用（' + (e?.message ?? e) + '）'
        }
        try {
          const res = await fetch(imgUrl(rel))
          if (!res.ok) throw new Error('读取图片失败 HTTP ' + res.status)
          const blob = await res.blob()

          try {
            // 页面没焦点时 clipboard.write 会直接 NotAllowedError，先给一次机会再走兼容路径
            if (!document.hasFocus()) { try { window.focus() } catch { /* 忽略 */ } }
            const png = blob.type === 'image/png' ? blob : await toPngBlob(blob)
            if (typeof ClipboardItem !== 'function' || !navigator.clipboard?.write) {
              throw new Error('这个环境不支持 ClipboardItem')
            }
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
            return { ok: true, how: 'clipboard' }
          } catch (e) {
            firstErr = (e?.name ? e.name + ': ' : '') + (e?.message ?? e)
          }

          try {
            if (await copyBySelection(blob)) return { ok: true, how: 'execCommand' }
          } catch (e) {
            firstErr = firstErr || ('选中复制失败：' + (e?.message ?? e))
          }

          const p = absPathOf(rel)
          const okText = await copyText(p)
          return { ok: false, how: 'path', path: p, copiedPath: okText, error: firstErr }
        } catch (e) {
          return { ok: false, how: 'none', error: (e?.name ? e.name + ': ' : '') + (e?.message ?? e) }
        }
      }

      /** 在资源管理器里定位文件 */
            async function revealFile(item, rel) {
        try {
          await jpost('/gallery/reveal', rel ? { file: rel } : { key: item.key })
          toast('已在资源管理器里定位')
        } catch (e) {
          const msg = String(e?.message ?? e)
          // 旧后端还没有这个接口：退化成「复制路径」，至少能直接粘到资源管理器
          if (msg.includes('404')) {
            const p = absPathOf(rel)
            const ok = await copyText(p)
            toast(ok ? '这个版本还不支持直接定位，已复制路径：' + p : '定位失败：' + msg)
            return
          }
          toast('定位失败：' + msg)
        }
      }

      /** 看图页的右键菜单：复制图片 / 复制路径 / 定位文件 / Pixiv 链接 */
      function openViewerMenu(event, item, rel) {
        closeMenu()
        menu = document.createElement('div')
        menu.className = 'gxg-menu'
        const row = (text, onClick) => {
          const b = document.createElement('button')
          b.type = 'button'
          b.textContent = text
          b.addEventListener('click', (ev) => { ev.stopPropagation(); onClick() })
          return b
        }
        const absPath = absPathOf(rel)
        const rows = [
          row('📋 复制图片', async () => {
            closeMenu()
            const r = await copyImageToClipboard(rel)
            if (r.ok && (r.how === 'host' || r.how === 'clipboard')) toast('已复制图片，可直接粘贴')
            else if (r.ok) toast('已复制图片（兼容模式）')
            else if (r.how === 'path') toast(`复制图片失败（${r.error || '未知原因'}），已复制路径`)
            else toast('复制图片失败：' + (r.error || '未知原因'))
          }),
          row('🔗 复制文件路径', async () => {
            closeMenu()
            const ok = await copyText(absPath)
            toast(ok ? '已复制路径：' + absPath : '复制失败')
          }),
          row('📂 在文件夹中显示', () => { closeMenu(); void revealFile(item, rel) }),
          ...(item.artistId ? [row('📥 收这位画师的全部作品', async () => {
            closeMenu()
            try {
              await jpost('/gallery/collect-artist', { artistId: item.artistId, artistName: item.artist || '' })
              toast(`已排队：下一轮会去收 ${item.artist || '这位画师'} 的作品`)
            } catch (e) {
              toast('排队失败：' + (e?.message ?? e))
            }
          })] : []),
        ]
        if (item.id) {
          rows.push(row('🌐 复制 Pixiv 链接', async () => {
            closeMenu()
            const url = 'https://www.pixiv.net/artworks/' + item.id
            const ok = await copyText(url)
            toast(ok ? '已复制：' + url : '复制失败')
          }))
        }
        menu.append(...rows)
        menu.style.left = `${Math.max(8, Math.min(event.clientX, window.innerWidth - 180))}px`
        menu.style.top = `${Math.max(8, Math.min(event.clientY, window.innerHeight - 170))}px`
        document.body.append(menu)
        removeMenuOff()
        menuOff = (ev) => {
          if (menu === null) { removeMenuOff(); return }
          if (!menu.contains(ev.target)) closeMenu()
        }
        window.setTimeout(() => { if (menu !== null) window.addEventListener('mousedown', menuOff, true) }, 0)
      }

      /* ── 右键菜单 ── */
      let menuOff = null
      function removeMenuOff() {
        if (menuOff !== null) { window.removeEventListener('mousedown', menuOff, true); menuOff = null }
      }
      function closeMenu() {
        removeMenuOff()
        if (menu !== null) { menu.remove(); menu = null }
      }
      function openMenu(event, item) {
        closeMenu()
        menu = document.createElement('div')
        menu.className = 'gxg-menu'
        const row = (text, onClick) => {
          const b = document.createElement('button')
          b.type = 'button'
          b.textContent = text
          b.addEventListener('click', (ev) => { ev.stopPropagation(); onClick() })
          return b
        }
        menu.append(
          row(item.fav ? '♥ 取消喜好' : '♥ 标记为喜好', () => { closeMenu(); void toggleFav(item) }),
          row('🗑 移入垃圾桶', () => { closeMenu(); void deleteItem(item) }),
        )
        menu.style.left = `${Math.max(8, Math.min(event.clientX, window.innerWidth - 160))}px`
        menu.style.top = `${Math.max(8, Math.min(event.clientY, window.innerHeight - 100))}px`
        document.body.append(menu)
        removeMenuOff()
        menuOff = (ev) => {
          if (menu === null) { removeMenuOff(); return }
          if (!menu.contains(ev.target)) closeMenu()
        }
        window.setTimeout(() => { if (menu !== null) window.addEventListener('mousedown', menuOff, true) }, 0)
      }

      /* ── 喜好 / 删除 ── */
      function paintFav(key, fav) {
        for (const el of panel.querySelectorAll(`[data-key="${key}"][data-act="fav"]`)) {
          el.dataset.on = String(fav)
          el.title = fav ? '取消喜好' : '标记为喜好'
        }
        for (const el of panel.querySelectorAll(`[data-key="${key}"][data-role="cell"]`)) el.dataset.fav = String(fav)
      }

      async function toggleFav(item) {
        const next = item.fav !== true
        item.fav = next
        paintFav(item.key, next)
        try {
          await jpost('/gallery/fav', { key: item.key, fav: next })
          toast(next ? '已标记为喜好' : '已取消喜好')
          if (onlyFav && !next && !viewingTrash) {
            items = items.filter((x) => x.key !== item.key)
            const keep = body.scrollTop
            renderGrid()
            body.scrollTop = keep
          }
        } catch (e) {
          item.fav = !next
          paintFav(item.key, !next)
          toast(`喜好没存上：${e?.message ?? e}`)
        }
      }

            async function deleteItem(item) {
        closeMenu()
        const inViewer = Boolean(view)
        const navIndex = inViewer ? visibleItems.findIndex((x) => x.key === item.key) : -1
        try {
          const r = await jpost('/gallery/delete', { key: item.key })
          items = items.filter((x) => x.key !== item.key)
          visibleItems = visibleItems.filter((x) => x.key !== item.key)
          if (inViewer && visibleItems.length) {
            // 看图页里删除：直接跳到下一张（删到最后一张就停在新的一张上）
            const nextIndex = Math.min(navIndex < 0 ? 0 : navIndex, visibleItems.length - 1)
            openViewer(visibleItems[nextIndex])
          } else {
            view = null
            const keep = body.scrollTop
            renderGrid()
            body.scrollTop = keep
          }
          const miss = Array.isArray(r?.missing) ? r.missing.length : 0
          toast(`已移入垃圾桶：${item.title || ''}${miss ? `（${miss} 个文件本来就不在）` : ''}`, {
            label: '撤销',
            run: () => { void restoreItem(r?.bin) },
          })
        } catch (e) {
          toast(`删除失败：${e?.message ?? e}`)
        }
      }

      async function restoreItem(bin) {
        try {
          const r = await jpost('/gallery/restore', { bin })
          toast(`已还原（${r?.restored?.length ?? 0} 个文件）`)
          void load(false)
        } catch (e) {
          toast(`还原失败：${e?.message ?? e}`)
        }
      }

      async function purgeItem(target) {
        try {
          const r = await jpost('/gallery/purge', target)
          toast(`已彻底删除 ${r?.purged?.length ?? 0} 件`)
          if (viewingTrash) void renderTrash()
        } catch (e) {
          toast(`彻底删除失败：${e?.message ?? e}`)
        }
      }

      /* ── 列表 ── */
      async function loadConfig() {
        try {
          const r = await jget('/config')
          cfg = r?.cfg || null
          title.textContent = cfg?.title || '图库'
          launcher.title = cfg?.title || '图库'
        } catch (e) {
          title.textContent = '图库（连不上后端）'
        }
      }

      async function load(manual) {
        if (manual) title.textContent = '刷新中…'
        if (!cfg) await loadConfig()
        try {
          // 本地分页（全部一次拉回）：不依赖服务端分页状态，翻页永远可翻
        const qs = new URLSearchParams({ limit: '3000', days: '120' })
        const data = await jget('/gallery?' + qs.toString())
        let next = Array.isArray(data.items) ? data.items : []
        allItems = next.slice()

        if (onlyFav) {
          // 喜好：不分页、不按日期分组，全部喜好平铺
          next = allItems.filter((it) => it.fav === true)
          pageWindow = { from: '', to: '', hasMore: false, nextBefore: '', favOnly: true, local: true }
        } else {
          const w = localWindowOf(allItems)
          next = w.items
          pageWindow = w
        }
          // 指纹：件数 / 喜好 / 关注状态 任一变化都要重建图墙，否则会显示旧状态
          const sig = next.map((i) => `${i.key}|${i.fav ? 1 : 0}|${i.followed ? 1 : 0}${i.pendingFollow ? 1 : 0}${i.pendingUnfollow ? 1 : 0}`).join(',')
          const changed = sig !== lastSig
          lastSig = sig
          items = next
          // 服务端是权威：用最新数据重置关注缓存（队列文件被后端读进 pending 标记）
          followState.clear()
          for (const it of next) {
            const id = Number(it.artistId)
            if (!Number.isFinite(id)) continue
            followState.set(id, {
              followed: it.followed === true,
              pendingFollow: it.pendingFollow === true,
              pendingUnfollow: it.pendingUnfollow === true,
            })
          }
          cfg = cfg || {}
          cfg.exists = data.exists !== false
          cfg.root = data.root || cfg.root
          // 用服务端给的 total（真实总数），别让显示卡在拉取上限上
        {
          const totalNum = Number(data?.total)
          const total = Number.isFinite(totalNum) && totalNum > 0 ? totalNum : items.length
          const w = pageWindow || {}
          const fmt = (iso) => (iso ? String(iso).slice(5, 10) : '')
          const range = w.from && w.to ? `${fmt(w.to)} ~ ${fmt(w.from)}` : ''
          if (w.favOnly) {
            title.textContent = `${cfg.title || '图库'} · 共 ${total} 件 · 喜好 ${items.length} 件`
          } else {
            title.textContent = `${cfg.title || '图库'} · 共 ${total} 件` + (range ? ` · 本页 ${range}（${items.length} 件）` : '')
          }
          updatePager()
        }
          if (viewingStats) void renderStats()
          else if (viewingTrash) void renderTrash()
          else if (view) {
            // 大图开着：只刷新角标，别把正在看的图拆掉
            try { view.refreshFollow?.() } catch { /* 忽略 */ }
          } else if (changed || manual) {
            const keep = body.scrollTop
            renderGrid()
            body.scrollTop = keep
            // 让后端只预热「当前这一页」的缩略图（不阻塞列表请求）
            try {
              void jpost('/gallery/warm', { thumbs: items.map((it) => it.thumb).filter(Boolean) }).catch(() => {})
            } catch { /* 忽略 */ }
          }
        } catch (e) {
          title.textContent = '图库 · 读取失败'
          body.textContent = ''
          const empty = document.createElement('div')
          empty.className = 'gxg-empty'
          empty.textContent = `读不到图库：${e?.message ?? e}`
          body.append(empty)
        }
      }

      /** 本地切页：按收录时间每页 ${PAGE_DAYS} 天；没有时间的按顺序兜底（最多 150 件） */
      function localWindowOf(list) {
        if (!list.length) return { items: [], from: '', to: '', hasMore: false, nextBefore: '', local: true, days: PAGE_DAYS }
        if (localStart >= list.length) localStart = 0
        const start = Math.max(0, localStart)
        const first = list[start]
        const firstTs = first ? (Date.parse(first.savedAt || '') || 0) : 0
        const out = []
        const cutoff = firstTs ? firstTs - PAGE_DAYS * 86400000 : 0
        for (let i = start; i < list.length; i++) {
          const it = list[i]
          const ts = Date.parse(it.savedAt || '') || 0
          if (cutoff && ts && ts < cutoff) break
          out.push(it)
          if (out.length >= 150) break
        }
        const last = out[out.length - 1]
        return {
          items: out,
          from: out[0]?.savedAt || '',
          to: last?.savedAt || '',
          hasMore: start + out.length < list.length,
          nextBefore: last?.savedAt || '',
          local: true,
          days: PAGE_DAYS,
        }
      }

      /** 翻页按钮状态：第一页禁用「‹‹」；没有更早禁用「››」 */
      function updatePager() {
        const w = pageWindow || {}
        const localMode = Boolean(w.local)
        pagerOlder.disabled = !w.hasMore
        pagerOlder.title = w.hasMore ? '看更早的作品' : '已经是最早的了'
        const atNewest = localMode ? localStart <= 0 : !pageBefore
        pagerNewest.disabled = atNewest
        pagerNewest.title = atNewest ? '已经在最新一页' : '回到最新一页'
        const fmt = (iso) => (iso ? String(iso).slice(5, 10) : '')
        const range = w.from && w.to ? `${fmt(w.to)} ~ ${fmt(w.from)}` : ''
        if (w.favOnly) {
          pagerOlder.disabled = true
          pagerNewest.disabled = true
          pagerInfo.textContent = `喜好 · ${items.length} 件`
          return
        }
        pagerInfo.textContent = range ? `本页 ${range} · ${items.length} 件` : ''
      }

      function dayInfo(savedAt) {
        const d = savedAt ? new Date(savedAt) : null
        const ok = d && !Number.isNaN(d.getTime())
        const local = ok ? d : new Date()
        const key = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`
        const md = `${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`
        const t0 = new Date()
        const todayKey = `${t0.getFullYear()}-${String(t0.getMonth() + 1).padStart(2, '0')}-${String(t0.getDate()).padStart(2, '0')}`
        const y = new Date(t0); y.setDate(t0.getDate() - 1)
        const yesterdayKey = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`
        const label = key === todayKey ? `今天 · ${md}` : key === yesterdayKey ? `昨天 · ${md}` : (ok ? md : '日期未知')
        return { key, label, ts: ok ? d.getTime() : 0 }
      }

      /** 一个格子：缩略图 + 喜好/删除按钮 + 右键菜单（图墙和关注画师视图共用） */
      /** 关注画师视图：每位画师一张相册封面（取最新一张），点开再看全部作品 */
      function renderArtistCards(items) {
        const byArtist = new Map()
        for (const it of items) {
          const name = String(it.artist || '未知画师').trim() || '未知画师'
          if (!byArtist.has(name)) byArtist.set(name, [])
          byArtist.get(name).push(it)
        }
        const cards = [...byArtist.entries()]
          .map(([name, list]) => {
            const sorted = list.slice().sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')))
            return { name, count: sorted.length, cover: sorted[0], latest: sorted[0]?.savedAt || '' }
          })
          .sort((a, b) => String(b.latest).localeCompare(String(a.latest)))

        if (!cards.length) {
          const empty = document.createElement('div')
          empty.className = 'gxg-empty'
          empty.textContent = '还没有关注画师的作品。\n关注流跑过之后，这里会按画师陈列。'
          body.append(empty)
          return
        }

        const grid = document.createElement('div')
        grid.className = 'gxg-artists'
        for (const card of cards) {
          const el = document.createElement('button')
          el.type = 'button'
          el.className = 'gxg-artist-card'
          el.title = card.name + ' · ' + card.count + ' 件'
          const im = document.createElement('img')
          im.loading = 'lazy'
          im.decoding = 'async'
          im.alt = card.name
          im.src = imgUrl(card.cover.thumb, 480)
          const mask = document.createElement('span')
          mask.className = 'gxg-artist-mask'
          const nameEl = document.createElement('span')
          nameEl.className = 'gxg-artist-name'
          nameEl.textContent = card.name
          const metaEl = document.createElement('span')
          metaEl.className = 'gxg-artist-meta'
          metaEl.textContent = card.count + ' 件 · ' + String(card.latest).slice(0, 10)
          mask.append(nameEl, metaEl)
          el.append(im, mask)
          el.addEventListener('click', () => { followArtist = card.name; renderGrid() })
          grid.append(el)
        }
        body.append(grid)
      }

      /** 取一个格子：旧节点存在就复用（只更新状态，不重新挂事件），否则新建 */
      function cellFor(item) {
        const cache = cellFor.cache
        const old = cache && cache.get(item.key)
        if (!old) return buildCell(item)
        const cell = old.querySelector('.gxg-cell')
        if (cell) {
          cell.dataset.fav = String(item.fav === true)
          cell.title = [item.title, item.artist, `${item.pages} 页`].filter(Boolean).join('\n')
          const fTag = cell.querySelector('.gxg-followtag')
          if (fTag) {
            const fs = followStateOf(item)
            const st = fs.pendingUnfollow ? ['cancel', '取消中'] : fs.followed ? ['yes', '已关注']
              : fs.pendingFollow ? ['pending', '排队中'] : ['no', '未关注']
            fTag.dataset.state = st[0]
            fTag.textContent = st[1]
          }
        }
        old.dataset.fav = String(item.fav === true)
        const favBtn = old.querySelector('[data-act="fav"]')
        if (favBtn) {
          favBtn.dataset.on = String(item.fav === true)
          favBtn.title = item.fav ? '取消喜好' : '标记为喜好'
        }
        return old
      }

      function buildCell(item) {
        const cell = document.createElement('button')
        cell.type = 'button'
        cell.className = 'gxg-cell'
        cell.dataset.key = item.key
        cell.dataset.role = 'cell'
        cell.dataset.fav = String(item.fav === true)
        if (isR18(item)) cell.dataset.r18 = 'true'
        cell.title = [item.title, item.artist, `${item.pages} 页`].filter(Boolean).join('\n')
        const img = document.createElement('img')
        img.loading = 'lazy'
        img.decoding = 'async'
        img.alt = item.title || 'image'
        img.src = imgUrl(item.thumb, 480)
        cell.append(img)
        // 关注状态：跟大图角标同源（followStateOf），四态一致
        const fTag = document.createElement('span')
        fTag.className = 'gxg-followtag'
        const fsCell = followStateOf(item)
        if (fsCell.pendingUnfollow) {
          fTag.dataset.state = 'cancel'
          fTag.textContent = '取消中'
        } else if (fsCell.followed) {
          fTag.dataset.state = 'yes'
          fTag.textContent = '已关注'
        } else if (fsCell.pendingFollow) {
          fTag.dataset.state = 'pending'
          fTag.textContent = '排队中'
        } else {
          fTag.dataset.state = 'no'
          fTag.textContent = '未关注'
        }
        cell.append(fTag)
        cell.addEventListener('click', () => openViewer(item))
        cell.addEventListener('contextmenu', (event) => { event.preventDefault(); openMenu(event, item) })

        const wrap = document.createElement('div')
        wrap.className = 'gxg-cellwrap'
        wrap.dataset.key = item.key
        wrap.dataset.role = 'cell'
        wrap.dataset.fav = String(item.fav === true)
        wrap.append(cell)
        wrap.dataset.artistId = item.artistId ? String(item.artistId) : ''

        const tools = document.createElement('div')
        tools.className = 'gxg-cell-tools'
        const favBtn = document.createElement('button')
        favBtn.type = 'button'
        favBtn.className = 'gxg-mini'
        favBtn.dataset.key = item.key
        favBtn.dataset.act = 'fav'
        favBtn.dataset.on = String(item.fav === true)
        favBtn.textContent = '♥'
        favBtn.title = item.fav ? '取消喜好' : '标记为喜好'
        favBtn.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); void toggleFav(item) })

        const delBtn = document.createElement('button')
        delBtn.type = 'button'
        delBtn.className = 'gxg-mini'
        delBtn.dataset.key = item.key
        delBtn.dataset.act = 'del'
        delBtn.textContent = '🗑'
        delBtn.title = '移入垃圾桶（可撤销）'
        delBtn.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); void deleteItem(item) })

        // 关注画师：写进刷 Pixiv 插件的关注队列，下一轮由它真正去关注（延迟关注）
        // 已关注 / 已排队的就不显示这颗按钮了——排队中的撤销统一走大图角标那颗
        const fsGrid = followStateOf(item)
        if (item.artistId && !fsGrid.followed && !fsGrid.pendingFollow) {
          const followBtn = document.createElement('button')
          followBtn.type = 'button'
          followBtn.className = 'gxg-mini'
          followBtn.dataset.key = item.key
          followBtn.dataset.act = 'follow'
          followBtn.textContent = '👤'
          followBtn.title = '关注画师：' + (item.artist || '')
          followBtn.addEventListener('click', async (event) => {
            event.preventDefault()
            event.stopPropagation()
            if (followBtn.dataset.done === 'true') return
            followBtn.dataset.done = 'true'
            try {
              await jpost('/gallery/follow-artist', { artistId: item.artistId, artistName: item.artist || '' })
              setFollowState(item.artistId, { followed: false, pendingFollow: true, pendingUnfollow: false })
              followBtn.dataset.on = 'true'
              // 同画师的所有格子一起收起关注入口，状态由共享缓存统一
              for (const b of body.querySelectorAll('.gxg-mini[data-act="follow"]')) {
                const owner = items.find((x) => x.key === b.dataset.key)
                const st = followStateOf(owner || item)
                if (st.followed || st.pendingFollow) b.style.display = 'none'
              }
              toast(`已排队：下一轮会关注 ${item.artist || '这位画师'}`)
            } catch (e) {
              followBtn.dataset.done = 'false'
              toast('关注失败：' + (e?.message ?? e))
            }
          })
          tools.append(followBtn)
        }

        tools.append(favBtn, delBtn)
        wrap.append(tools)
        return wrap
      }

      function renderGrid() {
        view = null
        closeMenu()
        // 先把现有格子按 key 收起来：重建时复用同一个节点，
        // 图片不会重新请求，就不会出现"整屏黑一下再加载"（每 60 秒轮询都会重建）
        const cellCache = new Map()
        for (const el of body.querySelectorAll('.gxg-cellwrap[data-key]')) cellCache.set(el.dataset.key, el)
        cellFor.cache = cellCache
        body.textContent = ''
        if (items.length === 0) {
          const empty = document.createElement('div')
          empty.className = 'gxg-empty'
          empty.textContent = cfg?.exists === false
            ? '图库目录还不存在。\n去「设置 → 图库」填一个文件夹，或者把图片放进去。'
            : '这个图库里还没有图片。'
          body.append(empty)
          return
        }
        let visible = items
        if (onlyFollow) visible = visible.filter((it) => String(it.dir || '').replace(/\\/g, '/').startsWith('关注'))
        if (onlyFav) visible = visible.filter((it) => it.fav === true)
        if (r18Mode === 'hide') visible = visible.filter((it) => !isR18(it))
        if (r18Mode === 'only') visible = visible.filter(isR18)
        visibleItems = visible
        if (visible.length === 0) {
          const empty = document.createElement('div')
          empty.className = 'gxg-empty'
          empty.textContent = '当前筛选下没有作品。\n点标题栏的 ♥ / ⊘ / 18+ 可以放宽条件。'
          body.append(empty)
          return
        }

        // ── 关注画师视图：先陈列画师（相册封面），点开再看这位画师的作品 ──
        if (onlyFollow) {
          if (followArtist === null) {
            renderArtistCards(visible)
            return
          }
          const mine = visible
            .filter((it) => String(it.artist || '未知画师').trim() === followArtist)
            .sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')))
          // 相册内左右跳转：把导航列表换成这位画师的作品（按收录时间倒序）
          visibleItems = mine
          const back = document.createElement('div')
          back.className = 'gxg-artist-bar'
          const backBtn = document.createElement('button')
          backBtn.type = 'button'
          backBtn.className = 'gxg-artist-back'
          backBtn.textContent = '← 全部画师'
          backBtn.addEventListener('click', () => { followArtist = null; renderGrid() })
          const nameEl = document.createElement('span')
          nameEl.className = 'gxg-artist-title'
          nameEl.textContent = followArtist
          const cntEl = document.createElement('span')
          cntEl.className = 'gxg-group-count'
          cntEl.textContent = mine.length + ' 件 · 按收录时间'
          back.append(backBtn, nameEl, cntEl)
          body.append(back)

          if (!mine.length) {
            const empty = document.createElement('div')
            empty.className = 'gxg-empty'
            empty.textContent = '这位画师在当前筛选下没有可显示的图'
            body.append(empty)
            return
          }
          const grid = document.createElement('div')
          grid.className = 'gxg-grid'
          for (const item of mine) grid.append(cellFor(item))
          body.append(grid)
          return
        }

        // 喜欢的视图不按日期分组：只要密集排布（收录时间在每张图的详细界面里看）
        if (onlyFav) {
          const favGrid = document.createElement('div')
          favGrid.className = 'gxg-grid'
          for (const item of visible) favGrid.append(cellFor(item))
          body.append(favGrid)
          return
        }

        const groups = new Map()
        visible.forEach((item) => {
          const info = dayInfo(item.savedAt)
          if (!groups.has(info.key)) groups.set(info.key, { label: info.label, ts: info.ts, rows: [] })
          groups.get(info.key).rows.push({ item })
        })
        const ordered = [...groups.entries()].sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0))

        for (const [, g] of ordered) {
          const groupHead = document.createElement('div')
          groupHead.className = 'gxg-group'
          const name = document.createElement('span')
          name.className = 'gxg-group-name'
          name.textContent = g.label
          const count = document.createElement('span')
          count.className = 'gxg-group-count'
          count.textContent = `${g.rows.length} 件`
          groupHead.append(name, count)
          body.append(groupHead)

          const grid = document.createElement('div')
          grid.className = 'gxg-grid'
          for (const { item } of g.rows) grid.append(cellFor(item))
          body.append(grid)
        }
      }

      /* ── 垃圾桶 ── */
      async function renderTrash() {
        view = null
        closeMenu()
        body.textContent = ''
        const wrap = document.createElement('div')
        wrap.className = 'gxg-trash'
        body.append(wrap)

        let data = null
        try { data = await jget('/gallery/trash') } catch (e) {
          const err = document.createElement('div')
          err.className = 'gxg-empty'
          err.textContent = `读不到垃圾桶：${e?.message ?? e}`
          wrap.append(err)
          return
        }
        // 客户端也排一次：按删除时间倒序（服务端没重启时也保证最新在最上面）
        const list = (Array.isArray(data?.items) ? data.items : []).slice().sort((x, y) => {
          const tx = Date.parse(x.deletedAt || '') || 0
          const ty = Date.parse(y.deletedAt || '') || 0
          return ty - tx || String(y.bin).localeCompare(String(x.bin))
        })
        const bar = document.createElement('div')
        bar.className = 'gxg-trash-bar'
        const count = document.createElement('span')
        const bytes = list.reduce((n, it) => n + (Number(it.bytes) || 0), 0)
        count.textContent = `垃圾桶 · ${list.length} 件 · ${(bytes / 1024 / 1024).toFixed(1)} MB`
        bar.append(count)
        if (list.length) {
          const clear = document.createElement('button')
          clear.type = 'button'
          clear.className = 'gxg-link'
          clear.textContent = '清空'
          clear.addEventListener('click', () => { void purgeItem({ all: true }) })
          bar.append(clear)
        }
        wrap.append(bar)

        const hint = document.createElement('div')
        hint.className = 'gxg-stats-hint'
        hint.textContent = '删除只是把文件挪进垃圾桶（可还原），占的空间还在；点「彻底删除 / 清空」才会真正释放。'
        wrap.append(hint)

        if (!list.length) {
          const empty = document.createElement('div')
          empty.className = 'gxg-empty'
          empty.textContent = '垃圾桶是空的。'
          wrap.append(empty)
          return
        }

        // 按「删除日期」分组，用缩略图格子铺开（和主图墙一样）
        const groups = new Map()
        for (const t of list) {
          const info = dayInfo(t.deletedAt)
          if (!groups.has(info.key)) groups.set(info.key, { label: info.label, ts: info.ts, items: [] })
          groups.get(info.key).items.push(t)
        }
        const ordered = [...groups.values()].sort((a, b) => b.ts - a.ts)

        for (const g of ordered) {
          const head = document.createElement('div')
          head.className = 'gxg-group'
          const name = document.createElement('div')
          name.className = 'gxg-group-name'
          name.textContent = g.label
          const cntEl = document.createElement('div')
          cntEl.className = 'gxg-group-count'
          cntEl.textContent = g.items.length + ' 件'
          head.append(name, cntEl)
          wrap.append(head)

          const gd = document.createElement('div')
          gd.className = 'gxg-grid'
          for (const t of g.items) {
            const idx = list.indexOf(t)
            const cell = document.createElement('button')
            cell.type = 'button'
            cell.className = 'gxg-cell'
            cell.dataset.bin = t.bin
            cell.title = [t.title, t.artist, t.pages > 1 ? t.pages + ' 个文件' : ''].filter(Boolean).join('\n')
            const im = document.createElement('img')
            im.loading = 'lazy'
            im.decoding = 'async'
            im.alt = t.title || 'image'
            if (t.thumb) im.src = imgUrl(t.thumb, 480)
            cell.append(im)

            // 悬停出现的小按钮：还原 / 彻底删除（点格子本身是看大图）
            const acts = document.createElement('div')
            acts.style.cssText = 'position:absolute;right:4px;top:4px;z-index:2;display:flex;gap:3px;opacity:0;transition:opacity .12s'
            const mkAct = (txt, tip, danger, fn) => {
              const b = document.createElement('button')
              b.type = 'button'
              b.className = 'gxg-link' + (danger ? ' gxg-danger' : '')
              b.textContent = txt
              b.title = tip
              b.style.cssText = 'padding:1px 5px;border-radius:6px;background:rgba(12,14,18,.82);font-size:11px'
              b.addEventListener('click', (ev) => { ev.stopPropagation(); ev.preventDefault(); fn() })
              return b
            }
            acts.append(
              mkAct('↩', '还原这件', false, () => { void restoreItem(t.bin) }),
              mkAct('🗑', '彻底删除（不可恢复）', true, () => { void purgeItem({ bin: t.bin }) }),
            )
            cell.append(acts)
            cell.addEventListener('mouseenter', () => { acts.style.opacity = '1' })
            cell.addEventListener('mouseleave', () => { acts.style.opacity = '0' })
            cell.addEventListener('click', () => openTrashView(list, idx))
            gd.append(cell)
          }
          wrap.append(gd)
        }

      }

      /** 垃圾桶里的大图查看：和主看图页同一套缩放/拖动，图不会缩成一小块 */
      function openTrashView(list, index) {
        if (!Array.isArray(list) || !list.length) return
        // 先记下滚动位置（后面会清空 body，清空之后就读不到了）
        const savedScroll = body.scrollTop
        const savedBin = list[Math.max(0, Math.min(index | 0, list.length - 1))]?.bin || ''
        let i = Math.max(0, Math.min(index | 0, list.length - 1))
        let page = 0
        const st = { fit: true, scale: 1 }
        let dragPan = null

        body.textContent = ''
        const wrap = document.createElement('div')
        wrap.className = 'gxg-view'
        wrap.style.background = 'rgba(16,18,22,.98)'
        wrap.style.borderRadius = '10px'
        wrap.style.padding = '8px'

        const bar = document.createElement('div')
        bar.className = 'gxg-viewbar'
        const back = mkTool('←', '回到垃圾桶列表', () => close())
        const zoomOut = mkTool('−', '缩小', () => zoom(1 / 1.25, true))
        const label = document.createElement('span')
        label.className = 'gxg-vlabel'
        label.textContent = '适应'
        const zoomIn = mkTool('+', '放大', () => zoom(1.25, true))
        const fitBtn = mkTool('⤢', '适应窗口（双击图片也行）', () => { st.fit = true; apply() })
        const actualBtn = mkTool('1:1', '实际大小', () => { st.fit = false; st.scale = 1; apply(); center() })

        // 注意：这里不要用 restoreItem/purgeItem —— 它们内部会 load()/renderTrash()，
        // 会把当前这个看图 DOM 直接清掉（试过，点完就没了）。直接打接口，自己维护列表。
        const doRestore = async (bin) => {
          try {
            const r = await jpost('/gallery/restore', { bin })
            toast('已还原（' + (r?.restored?.length ?? 0) + ' 个文件）')
            return true
          } catch (e) {
            toast('还原失败：' + (e?.message ?? e))
            return false
          }
        }
        const doPurge = async (bin) => {
          try {
            const r = await jpost('/gallery/purge', { bin })
            toast('已彻底删除 ' + (r?.purged?.length ?? 0) + ' 件')
            return true
          } catch (e) {
            toast('彻底删除失败：' + (e?.message ?? e))
            return false
          }
        }

        const undoBtn = mkTextTool('还原', '还原这件', async () => {
          if (!(await doRestore(list[i].bin))) return
          list.splice(i, 1)
          if (!list.length) { close(); void renderTrash(); return }
          i = Math.min(i, list.length - 1)
          page = 0
          draw()
        })
        const delBtn = mkTextTool('彻底删除', '彻底删除这件（不可恢复）', async () => {
          if (!(await doPurge(list[i].bin))) return
          list.splice(i, 1)
          if (!list.length) { close(); void renderTrash(); return }
          i = Math.min(i, list.length - 1)
          page = 0
          draw()
        })
        bar.append(back, zoomOut, label, zoomIn, fitBtn, actualBtn, undoBtn, delBtn)

        const box = document.createElement('div')
        box.className = 'gxg-viewimgbox'
        box.dataset.fit = 'true'
        const img = document.createElement('img')
        img.draggable = false
        img.alt = ''
        img.onload = () => apply()
        box.append(img)

        const prevBtn = document.createElement('button')
        prevBtn.type = 'button'
        prevBtn.className = 'gxg-nav prev'
        prevBtn.textContent = '‹'
        prevBtn.title = '上一件（←）'
        const nextBtn = document.createElement('button')
        nextBtn.type = 'button'
        nextBtn.className = 'gxg-nav next'
        nextBtn.textContent = '›'
        nextBtn.title = '下一件（→）'
        box.append(prevBtn, nextBtn)

        const info = document.createElement('div')
        info.className = 'gxg-vlabel'
        info.style.cssText = 'flex:none;padding-top:6px;white-space:normal;line-height:1.5'

        wrap.append(bar, box, info)
        body.append(wrap)

        const filesOf = (cur) => (Array.isArray(cur.files) && cur.files.length ? cur.files : (cur.thumb ? [cur.thumb] : []))

        function apply() {
          box.dataset.fit = st.fit ? 'true' : 'false'
          if (st.fit) {
            img.style.width = ''
            img.style.height = ''
          } else {
            const nat = img.naturalWidth || 800
            img.style.width = Math.round(nat * st.scale) + 'px'
            img.style.height = 'auto'
          }
          label.textContent = st.fit ? '适应' : Math.round(st.scale * 100) + '%'
        }

        function center() {
          if (st.fit) return
          box.scrollLeft = Math.max(0, Math.round((box.scrollWidth - box.clientWidth) / 2))
          box.scrollTop = Math.max(0, Math.round((box.scrollHeight - box.clientHeight) / 2))
        }

        function zoom(factor, toCenter) {
          if (st.fit) {
            const nat = img.naturalWidth || 800
            const shown = img.clientWidth || nat
            st.scale = shown / nat
            st.fit = false
          }
          st.scale = Math.max(0.1, Math.min(8, st.scale * factor))
          apply()
          if (toCenter) center()
        }

        function draw() {
          const cur = list[i]
          const files = filesOf(cur)
          if (page >= files.length) page = 0
          img.src = files.length ? imgUrl(files[page], 0) : ''
          st.fit = true
          st.scale = 1
          apply()
          const when = String(cur.deletedAt || '').replace('T', ' ').slice(0, 16)
          info.textContent = [
            cur.title || cur.bin,
            '删除于 ' + (when || '未知'),
            cur.artist ? '画师 ' + cur.artist : '',
            files.length > 1 ? '第 ' + (page + 1) + '/' + files.length + ' 页（↑ ↓ 翻页）' : '',
            '(' + (i + 1) + '/' + list.length + ')',
          ].filter(Boolean).join('  ·  ')
          prevBtn.disabled = i <= 0
          nextBtn.disabled = i >= list.length - 1
        }

        function step(delta) {
          const ni = i + delta
          if (ni < 0 || ni >= list.length) return
          i = ni
          page = 0
          draw()
        }

        function stepPage(delta) {
          const files = filesOf(list[i])
          if (files.length <= 1) return
          page = (page + delta + files.length) % files.length
          draw()
        }

        function onKey(ev) {
          if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); return }
          if (ev.key === 'ArrowLeft') { step(-1); return }
          if (ev.key === 'ArrowRight') { step(1); return }
          if (ev.key === 'ArrowUp') { stepPage(-1); return }
          if (ev.key === 'ArrowDown') { stepPage(1); return }
        }

        function onMove(ev) {
          if (dragPan === null) return
          box.scrollLeft = dragPan.left - (ev.clientX - dragPan.x)
          box.scrollTop = dragPan.top - (ev.clientY - dragPan.y)
        }

        function onUp() {
          dragPan = null
          box.dataset.panning = 'false'
          window.removeEventListener('mousemove', onMove)
          window.removeEventListener('mouseup', onUp)
        }

        function close() {
          onUp()
          document.removeEventListener('keydown', onKey, true)
          wrap.remove()
          // 回到原位置：重新渲染列表后，把刚才那件滚回视野中央（它可能已被还原/删除，那就恢复原滚动量）
          void renderTrash().then(() => {
            // 列表重渲染后高度会变（懒加载图片），所以分几次把滚动位置按回去
            const apply = () => {
              if (Math.abs(body.scrollTop - savedScroll) > 2) body.scrollTop = savedScroll
            }
            apply()
            setTimeout(apply, 60)
            setTimeout(apply, 200)
          })
        }

        box.addEventListener('wheel', (ev) => {
          ev.preventDefault()
          const before = img.getBoundingClientRect()
          if (before.width <= 0 || before.height <= 0) return
          const rx = (ev.clientX - before.left) / before.width
          const ry = (ev.clientY - before.top) / before.height
          zoom(ev.deltaY < 0 ? 1.12 : 1 / 1.12, false)
          const after = img.getBoundingClientRect()
          box.scrollLeft += after.left + rx * after.width - ev.clientX
          box.scrollTop += after.top + ry * after.height - ev.clientY
        }, { passive: false })

        img.addEventListener('dblclick', () => {
          st.fit = !st.fit
          st.scale = 1
          apply()
          center()
        })

        box.addEventListener('mousedown', (ev) => {
          // 点在按钮上不算拖动
          if (ev.button !== 0 || ev.target === prevBtn || ev.target === nextBtn) return
          if (st.fit) return
          dragPan = { x: ev.clientX, y: ev.clientY, left: box.scrollLeft, top: box.scrollTop }
          box.dataset.panning = 'true'
          window.addEventListener('mousemove', onMove)
          window.addEventListener('mouseup', onUp)
          ev.preventDefault()
        })

        prevBtn.addEventListener('click', (ev) => { ev.stopPropagation(); step(-1) })
        nextBtn.addEventListener('click', (ev) => { ev.stopPropagation(); step(1) })
        document.addEventListener('keydown', onKey, true)
        draw()
      }

      /* ── 今天的统计 ── */
      async function renderStats() {
        view = null
        closeMenu()
        body.textContent = ''
        const wrap = document.createElement('div')
        wrap.className = 'gxg-stats'
        body.append(wrap)

        let data = null
        try { data = await jget('/stats') } catch (e) {
          const err = document.createElement('div')
          err.className = 'gxg-empty'
          err.textContent = `读不到统计：${e?.message ?? e}`
          wrap.append(err)
          return
        }

        const g = data.gallery || {}
        const p = data.pixiv
        const head = document.createElement('div')
        head.className = 'gxg-stats-day'
        head.textContent = `今天 · ${data.day || ''}`
        wrap.append(head)

        const block = (name, rows) => {
          const box = document.createElement('div')
          box.className = 'gxg-stats-block'
          const h = document.createElement('div')
          h.className = 'gxg-stats-title'
          h.textContent = name
          box.append(h)
          for (const [k, v] of rows) {
            const line = document.createElement('div')
            line.className = 'gxg-stats-row'
            const kk = document.createElement('span')
            kk.className = 'gxg-stats-k'
            kk.textContent = k
            const vv = document.createElement('span')
            vv.className = 'gxg-stats-v'
            vv.textContent = v
            line.append(kk, vv)
            box.append(line)
          }
          return box
        }

        const chips = (name, list) => {
          const box = document.createElement('div')
          box.className = 'gxg-stats-block'
          const h = document.createElement('div')
          h.className = 'gxg-stats-title'
          h.textContent = name
          box.append(h)
          const row = document.createElement('div')
          row.className = 'gxg-chips'
          if (!list || !list.length) {
            const e = document.createElement('span')
            e.className = 'gxg-stats-v'
            e.textContent = '（无）'
            row.append(e)
          } else {
            for (const it of list) {
              const c = document.createElement('span')
              c.className = 'gxg-chip'
              c.textContent = `${it.k} · ${it.v}`
              row.append(c)
            }
          }
          box.append(row)
          return box
        }

        wrap.append(block('图库', [
          ['总数', `${g.total ?? 0} 件`],
          ['今天新增', `${g.todayAdded ?? 0} 件`],
          ['昨天新增', `${g.yesterdayAdded ?? 0} 件`],
          ['喜好', `${g.favs ?? 0} 件`],
          ['R18', `${g.r18 ?? 0} 件`],
          ['多页', `${g.multiPage ?? 0} 件（共 ${g.pages ?? 0} 页）`],
          ['垃圾桶', `${g.trash ?? 0} 件`],
        ]))

        if (p) {
          const tokens = Number(p.tokens) || 0
          wrap.append(block('抓取（今天）', [
            ['轮次', `${p.roundCount ?? 0} 轮`],
            ['存下', `${p.saved ?? 0} 件（R18 ${p.ratings?.r18 ?? 0} / 一般 ${p.ratings?.all ?? 0}）`],
            ['跳过', p.skipped === null ? '（没有日报）' : `${p.skipped} 件`],
            ['token', tokens ? `${(tokens / 1000).toFixed(0)}k` : '（无记账）'],
            ['花费', p.costCNY ? `¥${Number(p.costCNY).toFixed(3)}` : '—'],
          ]))
          if (p.keywords && p.keywords.length) wrap.append(chips('关键词命中', p.keywords))
          if (p.reasons && p.reasons.length) wrap.append(chips('跳过原因', p.reasons))

          if (p.rounds && p.rounds.length) {
            const box = document.createElement('div')
            box.className = 'gxg-stats-block'
            const h = document.createElement('div')
            h.className = 'gxg-stats-title'
            h.textContent = '今天各轮'
            box.append(h)
            for (const r of p.rounds) {
              const line = document.createElement('div')
              line.className = 'gxg-stats-row'
              const when = String(r.at || '').replace('T', ' ').slice(11, 16)
              const kk = document.createElement('span')
              kk.className = 'gxg-stats-k'
              kk.textContent = when || '—'
              const vv = document.createElement('span')
              vv.className = 'gxg-stats-v'
              vv.textContent = [
                `${r.saved ?? 0} 件`,
                r.tokens ? `${(Number(r.tokens) / 1000).toFixed(0)}k` : '无记账',
                r.costCNY ? `¥${Number(r.costCNY).toFixed(3)}` : '',
              ].filter(Boolean).join(' · ')
              line.append(kk, vv)
              box.append(line)
            }
            wrap.append(box)
          }
        } else {
          const tip = document.createElement('div')
          tip.className = 'gxg-stats-hint'
          tip.textContent = '没找到抓取插件的数据（$DSH_HOME/pixiv-duty），只显示图库自己的统计。'
          wrap.append(tip)
        }

        if (data.days && data.days.length) {
          const box = document.createElement('div')
          box.className = 'gxg-stats-block'
          const h = document.createElement('div')
          h.className = 'gxg-stats-title'
          h.textContent = '近 7 天收集'
          box.append(h)
          const max = Math.max(...data.days.map((d) => d.count), 1)
          for (const d of data.days) {
            const line = document.createElement('div')
            line.className = 'gxg-stats-row'
            const kk = document.createElement('span')
            kk.className = 'gxg-stats-k'
            kk.textContent = d.day.slice(5)
            const bar = document.createElement('span')
            bar.className = 'gxg-bar'
            const fill = document.createElement('i')
            fill.style.width = `${Math.max(6, Math.round((d.count / max) * 100))}%`
            bar.append(fill)
            const vv = document.createElement('span')
            vv.className = 'gxg-stats-v'
            vv.textContent = `${d.count}`
            line.append(kk, bar, vv)
            box.append(line)
          }
          wrap.append(box)
        }
      }
      /* ── 单图查看 ── */
      function openViewer(item) {
        if (!item) return
        // 回列表时要回到原来的位置（清空 body 之前先记下来）
        const gridScrollBefore = body.scrollTop
          // 打开时取最新数据：关注状态可能在这一刻之后才刷新到 items 里
          item = items.find((x) => x.key === item.key) || item
        body.textContent = ''
        const pos = visibleItems.findIndex((x) => x.key === item.key)
        view = { index: pos, fit: true, scale: 1, box: null }

        const wrap = document.createElement('div')
        wrap.className = 'gxg-view'

        const bar = document.createElement('div')
        bar.className = 'gxg-viewbar'
        const back = mkTool('←', '回到列表', () => {
          renderGrid()
          const apply = () => {
            if (Math.abs(body.scrollTop - gridScrollBefore) > 2) body.scrollTop = gridScrollBefore
          }
          apply()
          setTimeout(apply, 60)
          setTimeout(apply, 200)
        })
        const zoomOut = mkTool('−', '缩小', () => zoomBy(1 / 1.25, label, true))
        const zoomIn = mkTool('+', '放大', () => zoomBy(1.25, label, true))
        const label = document.createElement('span')
        label.className = 'gxg-vlabel'
        label.textContent = '适应'
        const fit = mkTool('⤢', '适应窗口', () => { view.fit = true; applyZoom(label) })
        const actual = mkTool('1:1', '实际大小', () => { view.fit = false; view.scale = 1; applyZoom(label); centerScroll() })

        const favBtn = mkTool('♥', item.fav ? '取消喜好' : '标记为喜好', () => { void toggleFav(item) })
        favBtn.dataset.key = item.key
        favBtn.dataset.act = 'fav'
        favBtn.dataset.on = String(item.fav === true)
        const delBtn = mkTool('🗑', '移入垃圾桶（可撤销）', () => { void deleteItem(item) })

        // 画师作品整体搬动：📥 加入「关注」图库 / 📤 移出（回普通或 R-18）
        let moveBtn = null
        if (item.artistId) {
          const inFollowTree = /(^|[\\/])关注[\\/]/.test(String(item.dir || ''))
          let moving = false
          moveBtn = mkTool(
            inFollowTree ? '📤 移出' : '📥 加入',
            inFollowTree ? '把该画师的作品移出关注图库（回普通插画 / R-18）' : '把该画师的作品收进关注图库',
            async () => {
              if (moving) return
              moving = true
              const to = inFollowTree ? 'out' : 'follow'
              try {
                const r = await jpost('/gallery/move-artist', { artistId: item.artistId, artistName: item.artist || '', to })
                toast(to === 'follow'
                  ? `已收进关注图库：${r?.moved ?? 0} 个文件`
                  : `已移出关注图库：${r?.moved ?? 0} 个文件`)
                const key = item.key
                await load(true)
                const fresh = items.find((x) => x.key === key) || items.find((x) => Number(x.artistId) === Number(item.artistId))
                if (fresh) openViewer(fresh)
                else renderGrid()
              } catch (e) {
                toast('移动失败：' + (e?.message ?? e))
              } finally {
                moving = false
              }
            },
          )
          moveBtn.classList.add('gxg-tool-text')
          moveBtn.dataset.tip = inFollowTree ? '把该画师的全部作品移出关注图库，回到 普通插画 / R-18' : '把该画师的全部作品收进「关注」图库'
        }
        bar.append(back, zoomOut, label, zoomIn, fit, actual, ...(moveBtn ? [moveBtn] : []), favBtn, delBtn)

        const box = document.createElement('div')
        box.className = 'gxg-viewimgbox'
        box.dataset.fit = 'true'
        view.box = box
        const img = document.createElement('img')
        img.draggable = false
        img.alt = item.title || 'image'
        img.onload = () => applyZoom(label)
        box.append(img)

        const pages = Array.isArray(item.files) && item.files.length ? item.files.slice() : [item.thumb]
        let pageNo = 0
        const pageLabel = document.createElement('span')
        pageLabel.className = 'gxg-vlabel'
        const prevPage = mkTool('‹', '上一页', () => showPage(pageNo - 1))
        const nextPage = mkTool('›', '下一页', () => showPage(pageNo + 1))
        const pager = document.createElement('div')
        pager.className = 'gxg-pager-float'
        pager.append(prevPage, pageLabel, nextPage)

        // 大图先显示 480 缩略图当占位（多半已缓存），再换 1600 预览；失败退回原图
        const VIEW_EDGE = 1600
        box.style.backgroundSize = 'contain'
        box.style.backgroundPosition = 'center'
        box.style.backgroundRepeat = 'no-repeat'
        function showPage(n) {
          if (!pages.length) return
          pageNo = Math.max(0, Math.min(pages.length - 1, n))
          pageLabel.textContent = `${pageNo + 1} / ${pages.length}`
          prevPage.disabled = pageNo === 0
          nextPage.disabled = pageNo === pages.length - 1
          const file = pages[pageNo]
          box.style.backgroundImage = file ? `url("${imgUrl(file, 480)}")` : ''
          // 占位背景加载完就清掉：否则放大后下面的背景图还在，看起来像上面叠了一层
          img.onload = () => {
            try { box.style.backgroundImage = '' } catch { /* 忽略 */ }
            applyZoom(label)
          }
          img.onerror = () => {
            if (String(img.src).includes('t=' + VIEW_EDGE)) img.src = imgUrl(file)
          }

          // ① 秒开：先显示 1600 预览
          img.src = imgUrl(file, VIEW_EDGE)
          img.dataset.hiLoaded = 'false'

          // ② 后台把原图换上来（不降分辨率；加载/解码完成前用户已经在看预览了）
          const hiToken = (view.pageToken = (view.pageToken || 0) + 1)
          if (file) {
            const hi = new Image()
            hi.decoding = 'async'
            hi.onload = () => {
              if (view.pageToken !== hiToken) return // 已经翻到别的图了
              if (typeof hi.decode === 'function') {
                hi.decode().then(() => { if (view.pageToken === hiToken) img.src = imgUrl(file) }).catch(() => {})
              } else {
                img.src = imgUrl(file)
              }
              img.dataset.hiLoaded = 'true'
            }
            hi.onerror = () => { /* 原图失败就保持预览 */ }
            hi.src = imgUrl(file)
          }

          box.scrollTop = 0
          box.scrollLeft = 0
        }
        showPage(0)

        box.addEventListener('wheel', (event) => {
          event.preventDefault()
          const before = img.getBoundingClientRect()
          if (before.width <= 0 || before.height <= 0) return
          const rx = (event.clientX - before.left) / before.width
          const ry = (event.clientY - before.top) / before.height
          zoomBy(event.deltaY < 0 ? 1.12 : 1 / 1.12, label)
          const after = img.getBoundingClientRect()
          box.scrollLeft += after.left + rx * after.width - event.clientX
          box.scrollTop += after.top + ry * after.height - event.clientY
        }, { passive: false })
        img.addEventListener('dblclick', () => {
          view.fit = !view.fit
          view.scale = 1
          applyZoom(label)
          centerScroll()
        })
        box.addEventListener('mousedown', (event) => {
          if (event.button !== 0 || view.fit) return
          dragPan = { x: event.clientX, y: event.clientY, left: box.scrollLeft, top: box.scrollTop }
          box.dataset.panning = 'true'
          event.preventDefault()
        })

        // 左下角角标：画师 + Pixiv ID，都能点一下复制（文字本身也能选中）
        const badge = document.createElement('div')
        badge.className = 'gxg-badge'
        const artistEl = document.createElement('span')
        artistEl.className = 'gxg-badge-item'
        const idEl = document.createElement('span')
        idEl.className = 'gxg-badge-item gxg-badge-id'
        const artistName = String(item.artist || '').trim()
        const idText = item.id ? `#${item.id}` : (String(item.key || '').startsWith('#') ? String(item.key) : '')
        artistEl.textContent = artistName || '未知画师'
        idEl.textContent = idText || '无 ID'
        for (const [el, text, label] of [[artistEl, artistName, '画师'], [idEl, idText.replace(/^#/, ''), 'ID']]) {
          if (!text) { el.dataset.disabled = 'true'; continue }
          el.title = `点击复制${label}：${text}`
          el.addEventListener('mousedown', (ev) => ev.stopPropagation())
          el.addEventListener('click', async (ev) => {
            ev.stopPropagation()
            const ok = await copyText(text)
            toast(ok ? `已复制${label}：${text}` : `复制失败，请手选文字`)
          })
        }
        // 关注按钮：排在角标最前面。未关注→点关注；已关注→点两下取消关注（延迟队列，5 分钟内生效）
        let badgeFollowBtn = null
        let unfollowArmTimer = 0
        if (item.artistId) {
          badgeFollowBtn = document.createElement('button')
          badgeFollowBtn.type = 'button'
          badgeFollowBtn.className = 'gxg-badge-follow'
          const setState = (state, text, title, disabled) => {
            badgeFollowBtn.dataset.state = state
            badgeFollowBtn.textContent = text
            badgeFollowBtn.title = title
            badgeFollowBtn.disabled = disabled === true
          }
          // 角标状态一律从共享缓存算，跟图墙格子同源，不会出现「一边排队中一边已关注」
          const paint = () => {
            const s = followStateOf(item)
            if (s.pendingUnfollow) setState('unfollowing', '取消中', `点一下恢复关注：${item.artist || ''}`, false)
            else if (s.followed) setState('followed', '已关注', `点两下取消关注：${item.artist || ''}`, false)
            else if (s.pendingFollow) setState('queued', '排队中', `点一下撤销排队：${item.artist || ''}`, false)
            else setState('idle', '＋关注', `关注画师：${item.artist || ''}`, false)
          }
          paint()
          view.refreshFollow = paint

          badgeFollowBtn.addEventListener('mousedown', (ev) => ev.stopPropagation())
          badgeFollowBtn.addEventListener('click', async (ev) => {
            ev.stopPropagation()
            const state = badgeFollowBtn.dataset.state
            if (state === 'idle') {
              badgeFollowBtn.disabled = true
              try {
                await jpost('/gallery/follow-artist', { artistId: item.artistId, artistName: item.artist || '' })
                setFollowState(item.artistId, { followed: false, pendingFollow: true, pendingUnfollow: false })
                toast(`已排队：下一轮会关注 ${item.artist || '这位画师'}`)
              } catch (e) {
                badgeFollowBtn.disabled = false
                toast('关注失败：' + (e?.message ?? e))
              }
              return
            }
            if (state === 'queued') {
              // 还没真正关注，撤销就是把它从队列里删掉，点错了再点一下「＋关注」就回来
              badgeFollowBtn.disabled = true
              try {
                const r = await jpost('/gallery/cancel-follow', { artistId: item.artistId })
                setFollowState(item.artistId, { pendingFollow: false })
                toast(r?.removed ? `已撤销排队：${item.artist || '这位画师'} 不会被关注` : '队列里已经没有这条了')
              } catch (e) {
                badgeFollowBtn.disabled = false
                paint()
                toast('撤销失败：' + (e?.message ?? e))
              }
              return
            }
            if (state === 'unfollowing') {
              // 取消关注还没真正执行：撤销排队，恢复「已关注」
              badgeFollowBtn.disabled = true
              try {
                const r = await jpost('/gallery/cancel-unfollow', { artistId: item.artistId })
                if (r?.removed) {
                  setFollowState(item.artistId, { followed: true, pendingUnfollow: false })
                  toast(`已恢复关注：${item.artist || '这位画师'}`)
                } else {
                  setFollowState(item.artistId, { followed: false, pendingUnfollow: false })
                  toast('队列里已经没有这条了（可能已经取消）')
                }
              } catch (e) {
                badgeFollowBtn.disabled = false
                paint()
                toast('撤销失败：' + (e?.message ?? e))
              }
              return
            }
            if (state === 'followed') {
              // 第一下只是「上膛」，3 秒内再点一次才真的取消，防误触
              setState('confirm', '再点一次取消', `再点一次就取消关注：${item.artist || ''}`, false)
              clearTimeout(unfollowArmTimer)
              unfollowArmTimer = setTimeout(() => {
                if (badgeFollowBtn.dataset.state === 'confirm') paint()
              }, 3000)
              return
            }
            if (state === 'confirm') {
              // 第二下：真的取消（写 unfollow-queue，5 分钟内生效）
              clearTimeout(unfollowArmTimer)
              badgeFollowBtn.disabled = true
              try {
                await jpost('/gallery/unfollow-artist', { artistId: item.artistId, artistName: item.artist || '' })
                setFollowState(item.artistId, { followed: true, pendingUnfollow: true })
                toast(`已排队：5 分钟内取消关注 ${item.artist || '这位画师'}`)
              } catch (e) {
                badgeFollowBtn.disabled = false
                paint()
                toast('取消关注失败：' + (e?.message ?? e))
              }
              return
            }
          })
        }
        badge.append(...[badgeFollowBtn, artistEl, idEl].filter(Boolean))
        badge.addEventListener('mousedown', (ev) => ev.stopPropagation())

        const cap = document.createElement('div')
        cap.className = 'gxg-cap'
        const when = fmtWhen(item.savedAt)
        const published = fmtWhen(item.publishedAt)
        cap.textContent = [
          item.title,
          item.artist,
          `${item.pages} 页`,
          published ? `发布 ${published}` : '',
          when ? `收录 ${when}` : '',
        ].filter(Boolean).join(' · ')

        const navPrev = document.createElement('button')
        navPrev.type = 'button'
        navPrev.className = 'gxg-nav prev'
        navPrev.textContent = '‹'
        navPrev.title = '上一个作品'
        navPrev.disabled = pos <= 0
        navPrev.addEventListener('click', (event) => { event.stopPropagation(); goWork(-1) })

        const navNext = document.createElement('button')
        navNext.type = 'button'
        navNext.className = 'gxg-nav next'
        navNext.textContent = '›'
        navNext.title = '下一个作品'
        navNext.disabled = pos < 0 || pos >= visibleItems.length - 1
        navNext.addEventListener('click', (event) => { event.stopPropagation(); goWork(1) })

        function goWork(delta) {
          if (pos < 0) return
          const target = visibleItems[pos + delta]
          if (target) openViewer(target)
        }

        const imgWrap = document.createElement('div')
        imgWrap.className = 'gxg-imgwrap'
        imgWrap.append(box, badge)
        if (pages.length > 1) imgWrap.append(pager)

        wrap.addEventListener('contextmenu', (event) => {
          event.preventDefault()
          openViewerMenu(event, item, pages[pageNo])
        })

        wrap.append(bar, imgWrap, cap, navPrev, navNext)
        body.append(wrap)

        function centerScroll() {
          if (!view || view.fit) return
          box.scrollLeft = Math.max(0, Math.round((box.scrollWidth - box.clientWidth) / 2))
          box.scrollTop = Math.max(0, Math.round((box.scrollHeight - box.clientHeight) / 2))
        }
        function zoomBy(factor, el = label, center = false) {
          if (view.fit) {
            const natural = img.naturalWidth || 800
            const shown = img.clientWidth || natural
            view.scale = shown / natural
            view.fit = false
          }
          view.scale = Math.max(0.1, Math.min(8, view.scale * factor))
          applyZoom(el)
          if (center) centerScroll()
        }
        function applyZoom(el) {
          if (!view) return
          box.dataset.fit = view.fit ? 'true' : 'false'
          if (view.fit) {
            img.style.width = ''
            img.style.height = ''
          } else {
            const natural = img.naturalWidth || 800
            img.style.width = `${Math.round(natural * view.scale)}px`
            img.style.height = 'auto'
          }
          el.textContent = view.fit ? '适应' : `${Math.round(view.scale * 100)}%`
        }
      }

      /* ── 拖动改大小 / 拖动图片 ── */
      for (const dir of ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se']) {
        const handle = document.createElement('div')
        handle.className = `gxg-edge ${dir}`
        panel.append(handle)
        handle.addEventListener('mousedown', (event) => {
          if (event.button !== 0) return
          const rect = panel.getBoundingClientRect()
          Object.assign(panel.style, {
            left: `${rect.left}px`, top: `${rect.top}px`,
            right: 'auto', bottom: 'auto',
            width: `${rect.width}px`, height: `${rect.height}px`,
          })
          dragResize = { dir, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, w: rect.width, h: rect.height }
          event.preventDefault()
          event.stopPropagation()
        })
      }

      window.addEventListener('mousemove', (event) => {
        if (dragResize !== null) {
          const MIN_W = 320
          const MIN_H = 260
          const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
          const dx = event.clientX - dragResize.x
          const dy = event.clientY - dragResize.y
          let { left, top, w, h } = dragResize
          if (dragResize.dir.includes('e')) w = clamp(w + dx, MIN_W, window.innerWidth - left - 8)
          if (dragResize.dir.includes('s')) h = clamp(h + dy, MIN_H, window.innerHeight - top - 8)
          if (dragResize.dir.includes('w')) {
            const next = clamp(w - dx, MIN_W, left + w - 8)
            left += w - next
            w = next
          }
          if (dragResize.dir.includes('n')) {
            const next = clamp(h - dy, MIN_H, top + h - 8)
            top += h - next
            h = next
          }
          Object.assign(panel.style, { left: `${Math.max(0, left)}px`, top: `${Math.max(0, top)}px`, width: `${w}px`, height: `${h}px` })
          return
        }
        if (dragPan !== null && view?.box) {
          view.box.scrollLeft = dragPan.left - (event.clientX - dragPan.x)
          view.box.scrollTop = dragPan.top - (event.clientY - dragPan.y)
        }
      })

      window.addEventListener('mouseup', () => {
        if (dragResize !== null && panel.dataset.open === 'true') {
          const rect = panel.getBoundingClientRect()
          try {
            window.localStorage.setItem(SIZE_KEY, JSON.stringify({ w: Math.round(rect.width), h: Math.round(rect.height) }))
          } catch { /* 忽略 */ }
          Object.assign(panel.style, {
            left: 'auto',
            right: `${Math.max(8, window.innerWidth - rect.right)}px`,
            top: `${Math.max(0, rect.top)}px`,
            bottom: 'auto',
          })
        }
        dragResize = null
        dragPan = null
        if (view?.box) delete view.box.dataset.panning
      })

      document.body.append(launcher, panel)
      syncHead()

      // 打开着就每 60 秒刷一次（数据没变不会重建 DOM；页面在后台时不刷）
      pollTimer = window.setInterval(() => {
        if (!panel.isConnected) return
        if (document.hidden) return
        if (panel.dataset.open === 'true' && view === null) void load(false)
      }, 60000)

      return {
        launcher,
        panel,
        open() { setOpen(true) },
        refresh() { if (panel.dataset.open === 'true') void load(false) },
        dispose() {
          window.clearInterval(pollTimer)
          closeMenu()
          launcher.remove()
          panel.remove()
        },
      }
    }

    /* ── 设置页：图库目录 / 显示名 ── */
    function TextField({ label, note, value, placeholder, onCommit }) {
      const [text, setText] = React.useState(value ?? '')
      const [busy, setBusy] = React.useState(false)
      React.useEffect(() => { setText(value ?? '') }, [value])
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4, padding: '10px 0' } },
        h('div', { style: { fontSize: 13 } }, label),
        note ? h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-tertiary,#8a9099)' } }, note) : null,
        h('div', { style: { display: 'flex', gap: 8 } },
          h('input', {
            value: text,
            placeholder: placeholder || '',
            onChange: (e) => setText(e.target.value),
            style: {
              flex: 1, minWidth: 0, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--dsw-alias-border-l2,rgba(128,140,160,.25))',
              background: 'var(--dsw-alias-bg-layer-2,#15171c)', color: 'inherit', font: 'inherit',
            },
          }),
          h('button', {
            type: 'button',
            disabled: busy,
            onClick: async () => {
              setBusy(true)
              try { await onCommit(text.trim()) } finally { setBusy(false) }
            },
            style: { padding: '6px 12px', borderRadius: 6, border: 0, cursor: 'pointer' },
          }, busy ? '保存中…' : '保存'),
        ),
      )
    }

    function SettingsPanel() {
      const [cfg, setCfg] = React.useState(null)
      const [err, setErr] = React.useState('')
      const [note, setNote] = React.useState('')
      const load = React.useCallback(async () => {
        try {
          const r = await jget('/config')
          setCfg(r?.cfg || null)
          setErr('')
        } catch (e) { setErr(String(e?.message ?? e)) }
      }, [])
      React.useEffect(() => { void load() }, [load])
      const save = async (patch) => {
        try {
          const r = await jpost('/config', patch)
          setCfg(r?.cfg || null)
          setNote('已保存')
          setTimeout(() => setNote(''), 2000)
        } catch (e) { setErr(String(e?.message ?? e)) }
      }
      if (err) return h('div', { style: { color: '#ff6b6b', fontSize: 12 } }, `读取配置失败：${err}`)
      if (!cfg) return h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-tertiary,#8a9099)' } }, '读取中…')
      return h('div', { style: { maxWidth: 560 } },
        h('div', { style: { fontSize: 14, marginBottom: 6 } }, '图库'),
        h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-tertiary,#8a9099)' } },
          '右上角那个图标就是图库面板。目录里如果有 _meta/*.json（抓取插件存的），按作品显示；没有就把图片文件当作品。'),
        h(TextField, {
          label: '显示名', note: '面板标题，随便叫', value: cfg.title, placeholder: '我的图库',
          onCommit: (v) => save({ title: v || '我的图库' }),
        }),
        h(TextField, {
          label: '图库目录', note: '绝对路径；留空 = 插件家目录下的 library/', value: cfg.root, placeholder: 'D:\\Pictures\\我的图库',
          onCommit: (v) => save({ root: v }),
        }),
        h(TextField, {
          label: '垃圾桶保留天数', note: '0 = 永不自动清；默认 7 天，超过就自动彻底删除', value: String(cfg.trashKeepDays ?? 7), placeholder: '7',
          onCommit: (v) => save({ trashKeepDays: Number(v) || 0 }),
        }),
        h(TextField, {
          label: '缩略图目录名', note: '作品元数据目录（默认 _meta）；改错了作品会认不出来', value: cfg.metaDir, placeholder: '_meta',
          onCommit: (v) => save({ metaDir: v || '_meta' }),
        }),
        note ? h('div', { style: { fontSize: 12, color: '#7bd88f' } }, note) : null,
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        let gallery = null
        try {
          gallery = installGallery()
          ctx.effect(() => () => gallery?.dispose(), 'gallery: 面板')
        } catch (failure) {
          console.warn('[dsh-gallery] 面板挂载失败', failure)
        }

        const slots = (typeof ctx.get === 'function' ? ctx.get('slots') : undefined) || ctx.slots
        if (!slots?.inject || !slots?.register) return
        ctx.effect(() => slots.inject('settings.section', () => slots.register(
          { name: 'settings.section', id: 'gallery', order: 40, label: '图库' },
          () => h(SettingsPanel),
        )), 'gallery: 设置页')
      },
    }
  },
})
