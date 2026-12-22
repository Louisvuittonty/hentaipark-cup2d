/*
 * Cup2D 第三方站点插件（HentaiPark）。
 * 改写自 HentaiPark 官方模板 tools/source-templates/wordpress-gallery.js，按 AGPL-3.0 发布。
 * 列表与详情使用站点公开的 WordPress REST API；图片来自原站引用的 Blogger 图床。
 */
(function () {
  'use strict';
  const HOME = 'https://cup2d.com';
  const DOMAIN = 'cup2d.com';
  const API = HOME + '/wp-json/wp/v2';
  const PAGE_SIZE = 20;
  const UNCATEGORIZED = 1;
  const PHOTOGRAPHER = 5;
  // AI Art 父分类及其子分类；站点给子分类作品同时标了父分类，查询时按父分类排除。
  const AI_CATEGORY = 1049;
  const AI_CATEGORIES = [1049, 1058, 1063, 1452, 1454, 1489, 1918, 1919, 1921, 1925, 1927, 1941,
    2102, 2105, 2117, 2175, 2315, 2321, 2388, 2390, 3784];
  // 不展示的标签：Loli（未成年外观的性化内容）与 Leak（泄露的私密内容，且几乎都要原站密码）。
  const HIDDEN_TAGS = [2529, 22];
  const FEED_TAGS = {latest: '', favorite: '2929', cosplay: '30'};
  const REGIONS = [
    {value: '10', label: '华人'}, {value: '4', label: '韩国'}, {value: '7', label: '越南'},
    {value: '991', label: '日本'}, {value: '6', label: '泰国'}, {value: '8', label: '欧美'},
    {value: '3894', label: '马来西亚'},
  ];
  // 题材取自原站导航菜单，名称保留原站写法。
  const SUBJECTS = [
    ['38', 'BDSM'], ['1983', 'Bodypainting'], ['465', 'Booty'], ['2310', 'Busty'], ['523', 'Chuppy'],
    ['380', 'Fitness'], ['30', 'Cosplay'], ['45', 'Coser'], ['2311', 'Ao Dai'], ['24', 'Bikini'],
    ['1775', 'Bodycon'], ['72', 'Dress'], ['983', 'Hanbok'], ['419', 'Jeans'], ['39', 'Jumpsuit'],
    ['209', 'Kimono'], ['496', 'Leggings'], ['23', 'Lingerie'], ['90', 'Qipao / Cheongsam'],
    ['1132', 'Shirt'], ['1184', 'Skirt'], ['215', 'Swimsuit'], ['155', 'Sportswear'], ['112', 'Yukata'],
    ['2499', 'Lifestyle'], ['219', 'Bath'], ['44', 'Bathtub'], ['327', 'Biker'], ['249', 'Bride'],
    ['722', 'Camping'], ['504', 'Car'], ['720', 'Doctor'], ['994', 'Gymer'], ['28', 'Office Girl'],
    ['182', 'Nurse'], ['562', 'Rider'], ['27', 'Tattoo'], ['820', 'Teacher'], ['415', 'The Muse'],
    ['627', 'Vintage'], ['1000', 'Worker'], ['26', 'Nude'], ['737', 'Topless'], ['2309', 'Bottomless'],
    ['1943', 'Erotic'], ['1153', 'Sport'], ['1302', 'Basketball'], ['226', 'Football'], ['1431', 'Gym'],
    ['2412', 'Gym Girl'], ['431', 'Tenis'], ['692', 'Trekking'], ['1103', 'Volleyball'],
  ].map(([value, label]) => ({value, label}));
  const FILTERS = [
    {key: 'region', label: '地区', type: 'select', default: '', values: [{value: '', label: '全部'}, ...REGIONS]},
    {key: 'studio', label: '工作室', type: 'select', default: '', dynamic: true, values: []},
    {key: 'subject', label: '题材', type: 'select', default: '', values: [{value: '', label: '全部'}, ...SUBJECTS]},
  ];
  const SIZES = ['2048', '3000', 'original'];
  const RESERVED = new Set(['tag', 'category', 'page', 'author', 'feed', 'comments', 'search', 'wp-json',
    'wp-content', 'wp-admin', 'wp-includes', 'wp-login.php', 'xmlrpc.php']);
  const LIST_FIELDS = 'id,date,link,title,categories,tags,meta,content.protected,_links,_embedded';
  const cache = new Map();
  let studioCache = null;

  function hostAllowed(url) {
    try {
      const u = new URL(url);
      return u.protocol === 'https:' && !u.username && !u.password && (!u.port || u.port === '443') &&
        (u.hostname === DOMAIN || u.hostname.endsWith('.' + DOMAIN));
    } catch (_) { return false; }
  }
  // 图片地址只要求是公网 HTTPS，作品身份仍按站点域名校验。
  function imageAllowed(url) {
    try { const u = new URL(String(url || '').trim()); return !!Park.url.parse(u.href, u.href, [u.hostname]); } catch (_) { return false; }
  }
  function blogger(u) {
    return u.hostname === 'blogger.googleusercontent.com' || /^lh\d\.googleusercontent\.com$/.test(u.hostname) ||
      /\.bp\.blogspot\.com$/.test(u.hostname);
  }
  const SIZE_SEGMENT = /\/(?:s\d{1,5}|w\d{1,5}-h\d{1,5})(?:-[a-z0-9-]+)?\/(?=[^/]+$)/i;
  const SIZE_SUFFIX = /=(?:s\d{1,5}|w\d{1,5}-h\d{1,5})(?:-[a-z0-9-]+)?$/i;
  // Blogger 按地址里的尺寸段缩放，且不会放大小于目标尺寸的原图。
  function sized(url, size) {
    if (size === 'original') return url;
    let u;
    try { u = new URL(url); } catch (_) { return url; }
    if (!blogger(u)) return url;
    let path;
    if (SIZE_SEGMENT.test(u.pathname)) path = u.pathname.replace(SIZE_SEGMENT, '/s' + size + '/');
    else if (SIZE_SUFFIX.test(u.pathname)) path = u.pathname.replace(SIZE_SUFFIX, '=s' + size);
    else return url;
    return u.origin + path + u.search;
  }
  function identity(url) {
    try {
      const u = new URL(url);
      return blogger(u) ? u.hostname + u.pathname.replace(SIZE_SEGMENT, '/').replace(SIZE_SUFFIX, '') : u.href;
    } catch (_) { return url; }
  }
  function isImage(url) {
    try {
      const u = new URL(url);
      return blogger(u) || /\.(?:jpe?g|png|webp|gif|avif)$/i.test(u.pathname);
    } catch (_) { return false; }
  }
  function pageNumber(value) { return Math.max(1, Math.floor(Number(value) || 1)); }
  function text(value) { return Park.html.strip(String(value || '')); }
  function title(post) { return text(post.title && post.title.rendered); }
  function postId(value) {
    const id = String(value === undefined || value === null ? '' : value).trim();
    if (!/^[1-9]\d{0,14}$/.test(id)) throw Park.error('NOT_FOUND', '图集编号无效');
    return id;
  }
  function slugValue(value) {
    let slug = String(value === undefined || value === null ? '' : value).trim();
    try { slug = decodeURIComponent(slug); } catch (_) { throw Park.error('NOT_FOUND', '图集编号无效'); }
    if (!slug || slug.length > 400 || /[\s/?#,\u0000-\u001f\u007f]/.test(slug) || RESERVED.has(slug.toLowerCase()))
      throw Park.error('NOT_FOUND', '图集编号无效');
    return slug;
  }
  function ids(values) {
    const out = [];
    for (const value of values) {
      if (value === undefined || value === null || value === '') continue;
      const id = String(value);
      if (!/^[1-9]\d{0,9}$/.test(id)) throw Park.error('CONFIG', '图片筛选参数无效');
      if (!out.includes(id)) out.push(id);
    }
    return out;
  }
  function taxonomy(params, name, list) {
    if (list.length === 1) params[name] = list[0];
    else if (list.length > 1) {
      params[name + '[terms]'] = list.join(',');
      params[name + '[operator]'] = 'AND';
    }
  }
  function query(source, feed, filters = {}) {
    if (!Object.prototype.hasOwnProperty.call(FEED_TAGS, feed)) throw Park.error('CONFIG', '未知图片列表');
    const region = filters.region || '', subject = filters.subject || '';
    if (region && !REGIONS.some(r => r.value === String(region))) throw Park.error('CONFIG', '图片筛选参数无效');
    if (subject && !SUBJECTS.some(s => s.value === String(subject))) throw Park.error('CONFIG', '图片筛选参数无效');
    const params = {tags_exclude: HIDDEN_TAGS.join(',')};
    taxonomy(params, 'categories', ids([region, filters.studio, filters.category]));
    taxonomy(params, 'tags', ids([FEED_TAGS[feed], subject, filters.tag]));
    if (source.config.blockAI) params.categories_exclude = String(AI_CATEGORY);
    return params;
  }
  function terms(post, name) {
    return (post._embedded && post._embedded['wp:term'] || []).flat()
      .filter(t => t && t.taxonomy === name && Number.isSafeInteger(t.id) && text(t.name));
  }
  function visible(source, post) {
    if (!post || !Number.isSafeInteger(post.id) || post.id < 1) return false;
    if (post.content && post.content.protected) return false;
    const tags = Array.isArray(post.tags) ? post.tags : [], categories = Array.isArray(post.categories) ? post.categories : [];
    if (tags.some(t => HIDDEN_TAGS.includes(t))) return false;
    return !(source.config.blockAI && categories.some(c => AI_CATEGORIES.includes(c)));
  }
  function guard(source, post) {
    if (post.content && post.content.protected) throw Park.error('BLOCKED', '此图集需要在原站输入密码');
    if (!visible(source, post)) throw Park.error('BLOCKED', '此图集已被站点的筛选规则屏蔽');
  }
  function featured(post) {
    return (post._embedded && post._embedded['wp:featuredmedia'] || [])[0] || null;
  }
  function cover(post) {
    const media = featured(post);
    for (const url of [post.meta && post.meta.fifu_image_url, media && media.source_url]) {
      if (typeof url === 'string' && imageAllowed(url.trim())) return sized(url.trim(), '640');
    }
    return '';
  }
  function summary(post) {
    const name = title(post);
    if (!name) return null;
    const media = featured(post), size = media && media.media_details || {};
    const categories = terms(post, 'category').filter(t => t.id !== UNCATEGORIZED).map(t => text(t.name));
    return {id: String(post.id), title: name, cover: cover(post), uploaded: post.date || '',
      ...(size.width > 0 && size.height > 0 ? {coverAspect: size.width / size.height} : {}),
      category: categories.join(' · '), tags: terms(post, 'post_tag').map(t => text(t.name))};
  }
  // 正文是若干个 <a href="原图"><img src="缩略图"></a>。
  function pictures(post) {
    const doc = Park.html.parse(post.content && post.content.rendered || ''), out = [], seen = new Set();
    for (const img of doc.querySelectorAll('img')) {
      const thumb = Park.html.unescape(img.getAttribute('data-src') || img.getAttribute('src') || '').trim();
      const link = img.closest('a[href]');
      const href = link ? Park.html.unescape(link.getAttribute('href') || '').trim() : '';
      // 链接到短链或网盘的图片是下载按钮，不属于图集；站内页面链接仍使用缩略图地址。
      const linkedImage = !!link && imageAllowed(href) && isImage(href);
      if (link && !linkedImage && !hostAllowed(href)) continue;
      const full = linkedImage ? href : thumb;
      if (!imageAllowed(full) || !isImage(full)) continue;
      const width = Number(img.getAttribute('width')) || 0, height = Number(img.getAttribute('height')) || 0;
      if (width && height && Math.max(width, height) < 200) continue;
      const key = identity(full);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({full, thumb: imageAllowed(thumb) && isImage(thumb) ? thumb : sized(full, '320')});
    }
    return out;
  }
  function headerNumber(response, name) {
    const pair = Object.entries(response.headers || {}).find(([key]) => key.toLowerCase() === name);
    return pair && /^\d+$/.test(String(pair[1])) ? Number(pair[1]) : null;
  }
  function httpError(response) {
    return Park.error('HTTP', '站点返回 HTTP {status}', {params: {status: response.status}, status: response.status});
  }
  async function posts(source, params, fields = LIST_FIELDS, embed = 'wp:term,wp:featuredmedia') {
    const response = await source.http.get(API + '/posts', {params: {
      _fields: fields, ...(embed ? {_embed: embed} : {}), ...params,
    }});
    if (!response.ok) {
      let code;
      try { code = response.json().code; } catch (_) { /* 以 HTTP 状态为准 */ }
      if (response.status === 400 && code === 'rest_post_invalid_page_number') return {data: [], response, ended: true};
      throw httpError(response);
    }
    let data;
    try { data = response.json(); } catch (_) { throw Park.error('PARSE', '图集数据格式无效'); }
    if (!Array.isArray(data)) throw Park.error('PARSE', '图集数据格式无效');
    return {data, response, ended: false};
  }
  async function validatedFilters(source, filters = {}) {
    if (!filters || typeof filters !== 'object' || Array.isArray(filters) ||
        Object.keys(filters).some(key => !['region', 'studio', 'subject', 'category', 'tag'].includes(key)))
      throw Park.error('CONFIG', '图片筛选参数无效');
    ids([filters.category]);
    const tag = ids([filters.tag])[0];
    if (tag && HIDDEN_TAGS.includes(Number(tag))) throw Park.error('CONFIG', '图片筛选参数无效');
    const value = filters.studio;
    if (value !== undefined && value !== null && value !== '') {
      if (!/^[1-9]\d{0,9}$/.test(String(value))) throw Park.error('CONFIG', '图片筛选参数无效');
      const options = await studios(source);
      if (!options.some(option => option.value === String(value))) throw Park.error('CONFIG', '图片筛选参数无效');
    }
    return {...filters};
  }
  async function listing(source, feed, req, filters, extra = {}) {
    const page = pageNumber(req.page), safeFilters = await validatedFilters(source, filters || {});
    const {data, response, ended} = await posts(source, {per_page: PAGE_SIZE, page, ...query(source, feed, safeFilters), ...extra});
    const totalPages = headerNumber(response, 'x-wp-totalpages'), total = headerNumber(response, 'x-wp-total');
    return {items: data.filter(p => visible(source, p)).map(summary).filter(Boolean), page,
      ...(totalPages !== null ? {totalPages} : {}), ...(total !== null ? {total} : {}),
      hasNext: !ended && (totalPages !== null ? page < totalPages : data.length === PAGE_SIZE)};
  }
  async function studios(source) {
    if (studioCache && Date.now() - studioCache.time < 30 * 60 * 1000) return studioCache.rows;
    const rows = [];
    for (let page = 1, pages = 1; page <= pages; page++) {
      const response = source.http.ensureOk(await source.http.get(API + '/categories', {params: {
        parent: PHOTOGRAPHER, hide_empty: true, per_page: 100, page, orderby: 'count', order: 'desc', _fields: 'id,name,count',
      }}));
      let batch;
      try { batch = response.json(); } catch (_) { throw Park.error('PARSE', '分类数据格式无效'); }
      if (!Array.isArray(batch)) throw Park.error('PARSE', '分类数据格式无效');
      rows.push(...batch);
      pages = headerNumber(response, 'x-wp-totalpages') || 1;
      if (pages > 4) throw Park.error('PARSE', '分类数据格式无效');
    }
    const seen = new Set(), result = [{value: '', label: '全部'}];
    for (const row of rows) {
      const label = row && text(row.name).slice(0, 256);
      if (!row || !Number.isSafeInteger(row.id) || !(row.count > 0) || !label || seen.has(row.id)) continue;
      seen.add(row.id);
      result.push({value: String(row.id), label});
    }
    studioCache = {time: Date.now(), rows: result};
    return result;
  }
  function remember(post) {
    cache.delete(String(post.id));
    cache.set(String(post.id), {post, time: Date.now()});
    while (cache.size > 40) cache.delete(cache.keys().next().value);
  }
  async function lookupSlug(source, value) {
    const {data} = await posts(source, {slug: slugValue(value), per_page: 1}, 'id', '');
    if (!data[0] || !Number.isSafeInteger(data[0].id)) throw Park.error('NOT_FOUND', '图集不存在');
    return String(data[0].id);
  }
  async function getPost(source, value) {
    const raw = String(value === undefined || value === null ? '' : value).trim();
    const id = /^[1-9]\d{0,14}$/.test(raw) ? raw : await lookupSlug(source, raw);
    const cached = cache.get(id);
    if (cached && Date.now() - cached.time < 5 * 60 * 1000) return cached.post;
    const response = await source.http.get(API + '/posts/' + postId(id), {params: {_embed: 'wp:term,wp:featuredmedia'}});
    if (response.status === 404 || response.status === 401) throw Park.error('NOT_FOUND', '图集不存在');
    if (!response.ok) throw httpError(response);
    let post;
    try { post = response.json(); } catch (_) { throw Park.error('PARSE', '图集数据格式无效'); }
    if (!post || String(post.id) !== id) throw Park.error('NOT_FOUND', '图集不存在');
    remember(post);
    return post;
  }
  function description(post) {
    return text(post.excerpt && post.excerpt.rendered).replace(/RAR password:\s*\S+/ig, '').trim();
  }
  function imageSize(source) {
    const size = String(source.config.imageSize || '2048');
    return SIZES.includes(size) ? size : '2048';
  }

  Park.register({
    i18n: {
      'zh-Hant': {
        'Cup2D': 'Cup2D',
        '亚洲写真与 Cosplay 图集，支持最新、精选、地区与工作室筛选、搜索和整套阅读': '亞洲寫真與 Cosplay 圖集，支援最新、精選、地區與工作室篩選、搜尋和整套閱讀',
        '精选': '精選', '地区': '地區', '工作室': '工作室', '题材': '題材',
        '华人': '華人', '韩国': '韓國', '越南': '越南', '日本': '日本', '泰国': '泰國', '欧美': '歐美', '马来西亚': '馬來西亞',
        '图片尺寸': '圖片尺寸', '2048 像素（推荐）': '2048 像素（推薦）', '3000 像素': '3000 像素', '原图（体积较大）': '原圖（體積較大）',
        '分类数据格式无效': '分類資料格式無效', '站点返回 HTTP {status}': '站點返回 HTTP {status}',
        '此图集需要在原站输入密码': '此圖集需要在原站輸入密碼',
      },
      'ja': {
        'Cup2D': 'Cup2D',
        '亚洲写真与 Cosplay 图集，支持最新、精选、地区与工作室筛选、搜索和整套阅读': 'アジアのグラビア・コスプレ写真集。新着・厳選・地域とスタジオの絞り込み・検索・全画像の閲覧に対応',
        '精选': '厳選', '地区': '地域', '工作室': 'スタジオ', '题材': 'ジャンル',
        '华人': '中華圏', '韩国': '韓国', '越南': 'ベトナム', '日本': '日本', '泰国': 'タイ', '欧美': '欧米', '马来西亚': 'マレーシア',
        '图片尺寸': '画像サイズ', '2048 像素（推荐）': '2048 ピクセル（推奨）', '3000 像素': '3000 ピクセル', '原图（体积较大）': 'オリジナル（容量大）',
        '分类数据格式无效': 'カテゴリデータの形式が無効です', '站点返回 HTTP {status}': 'サイトが HTTP {status} を返しました',
        '此图集需要在原站输入密码': 'このギャラリーは元サイトでパスワードの入力が必要です',
      },
      'ko': {
        'Cup2D': 'Cup2D',
        '亚洲写真与 Cosplay 图集，支持最新、精选、地区与工作室筛选、搜索和整套阅读': '아시아 화보·코스프레 갤러리, 최신·엄선·지역 및 스튜디오 필터·검색·전체 감상 지원',
        '精选': '엄선', '地区': '지역', '工作室': '스튜디오', '题材': '테마',
        '华人': '중화권', '韩国': '한국', '越南': '베트남', '日本': '일본', '泰国': '태국', '欧美': '서양', '马来西亚': '말레이시아',
        '图片尺寸': '이미지 크기', '2048 像素（推荐）': '2048픽셀 (권장)', '3000 像素': '3000픽셀', '原图（体积较大）': '원본 (용량 큼)',
        '分类数据格式无效': '분류 데이터 형식이 잘못되었습니다', '站点返回 HTTP {status}': '사이트가 HTTP {status}을(를) 반환했습니다',
        '此图集需要在原站输入密码': '이 갤러리는 원본 사이트에서 비밀번호를 입력해야 합니다',
      },
      'en': {
        'Cup2D': 'Cup2D',
        '亚洲写真与 Cosplay 图集，支持最新、精选、地区与工作室筛选、搜索和整套阅读': 'Asian photo and cosplay galleries with latest, picks, region and studio filters, search and full-set viewing',
        '精选': 'Picks', '地区': 'Region', '工作室': 'Studio', '题材': 'Subject',
        '华人': 'Chinese', '韩国': 'Korean', '越南': 'Vietnamese', '日本': 'Japanese', '泰国': 'Thai', '欧美': 'Western', '马来西亚': 'Malaysian',
        '图片尺寸': 'Image size', '2048 像素（推荐）': '2048 px (recommended)', '3000 像素': '3000 px', '原图（体积较大）': 'Original (large files)',
        '分类数据格式无效': 'Invalid category data format', '站点返回 HTTP {status}': 'The site returned HTTP {status}',
        '此图集需要在原站输入密码': 'This gallery requires a password on the original site',
      },
      'es': {
        'Cup2D': 'Cup2D',
        '亚洲写真与 Cosplay 图集，支持最新、精选、地区与工作室筛选、搜索和整套阅读': 'Galerías asiáticas de fotografía y cosplay con novedades, selección, filtros por región y estudio, búsqueda y lectura completa',
        '精选': 'Selección', '地区': 'Región', '工作室': 'Estudio', '题材': 'Temática',
        '华人': 'China', '韩国': 'Corea', '越南': 'Vietnam', '日本': 'Japón', '泰国': 'Tailandia', '欧美': 'Occidente', '马来西亚': 'Malasia',
        '图片尺寸': 'Tamaño de imagen', '2048 像素（推荐）': '2048 px (recomendado)', '3000 像素': '3000 px', '原图（体积较大）': 'Original (archivos grandes)',
        '分类数据格式无效': 'Formato de datos de categoría no válido', '站点返回 HTTP {status}': 'El sitio devolvió HTTP {status}',
        '此图集需要在原站输入密码': 'Esta galería requiere una contraseña en el sitio original',
      },
      'ru': {
        'Cup2D': 'Cup2D',
        '亚洲写真与 Cosplay 图集，支持最新、精选、地区与工作室筛选、搜索和整套阅读': 'Азиатские фотосеты и косплей: новинки, избранное, фильтры по региону и студии, поиск и просмотр полного набора',
        '精选': 'Избранное', '地区': 'Регион', '工作室': 'Студия', '题材': 'Тематика',
        '华人': 'Китай', '韩国': 'Корея', '越南': 'Вьетнам', '日本': 'Япония', '泰国': 'Таиланд', '欧美': 'Запад', '马来西亚': 'Малайзия',
        '图片尺寸': 'Размер изображений', '2048 像素（推荐）': '2048 пикс. (рекомендуется)', '3000 像素': '3000 пикс.', '原图（体积较大）': 'Оригинал (большие файлы)',
        '分类数据格式无效': 'Неверный формат данных категорий', '站点返回 HTTP {status}': 'Сайт вернул HTTP {status}',
        '此图集需要在原站输入密码': 'Для этой галереи нужен пароль на исходном сайте',
      },
      'ar': {
        'Cup2D': 'Cup2D',
        '亚洲写真与 Cosplay 图集，支持最新、精选、地区与工作室筛选、搜索和整套阅读': 'معارض صور وكوسبلاي آسيوية مع الأحدث والمختارات وتصفية حسب المنطقة والاستوديو وبحث وعرض المجموعة كاملة',
        '精选': 'مختارات', '地区': 'المنطقة', '工作室': 'الاستوديو', '题材': 'الموضوع',
        '华人': 'الصين', '韩国': 'كوريا', '越南': 'فيتنام', '日本': 'اليابان', '泰国': 'تايلاند', '欧美': 'الغرب', '马来西亚': 'ماليزيا',
        '图片尺寸': 'حجم الصورة', '2048 像素（推荐）': '2048 بكسل (موصى به)', '3000 像素': '3000 بكسل', '原图（体积较大）': 'الأصلية (ملفات كبيرة)',
        '分类数据格式无效': 'تنسيق بيانات التصنيف غير صالح', '站点返回 HTTP {status}': 'أعاد الموقع HTTP {status}',
        '此图集需要在原站输入密码': 'يتطلب هذا المعرض كلمة مرور على الموقع الأصلي',
      },
    },
    key: 'cup2d', name: 'Cup2D', version: '0.1.1', minAppVersion: '0.17.6', type: 'comic', category: 'gallery',
    color: '#D94F70', description: '亚洲写真与 Cosplay 图集，支持最新、精选、地区与工作室筛选、搜索和整套阅读',
    homepage: HOME, domains: [DOMAIN], language: 'en',
    network: {mode: 'auto', vpnHint: true}, imageHeaders: {Referer: HOME + '/'},
    linkPatterns: ['cup2d\\.com/([^/?#\\s]+)/?(?:[?#\\s]|$)', 'cup2d\\.com/\\?p=([1-9]\\d{0,14})(?:[&#\\s]|$)'],
    idPattern: '^[1-9]\\d{0,14}$',
    defaultFeed: 'latest',
    feeds: [
      {key: 'latest', label: '最新', options: FILTERS},
      {key: 'favorite', label: '精选', options: FILTERS},
      {key: 'cosplay', label: 'Cosplay', options: FILTERS},
    ],
    searchFilters: FILTERS,
    searchHint: '搜索角色、作品名、模特或 Coser',
    settings: [
      {key: 'blockAI', label: '屏蔽 AI 图片', type: 'switch', default: true},
      {key: 'imageSize', label: '图片尺寸', type: 'select', default: '2048', values: [
        {value: '2048', label: '2048 像素（推荐）'}, {value: '3000', label: '3000 像素'}, {value: 'original', label: '原图（体积较大）'},
      ]},
    ],
    async filterOptions(request) {
      return request.filter === 'studio' ? studios(this) : [];
    },
    async feed(key, req) { return listing(this, key, req, req.options || {}); },
    async search(req) {
      const keyword = String(req.keyword || '').trim().slice(0, 200);
      return listing(this, 'latest', req, req.filters || {}, keyword ? {search: keyword} : {});
    },
    async resolveLink(value) {
      const raw = String(value === undefined || value === null ? '' : value).trim();
      return /^[1-9]\d{0,14}$/.test(raw) ? raw : lookupSlug(this, raw);
    },
    async random() {
      const params = query(this, 'latest', {}), fields = 'id,tags,categories,content.protected';
      const first = await posts(this, {per_page: 1, page: 1, ...params}, fields, '');
      const total = Math.min(headerNumber(first.response, 'x-wp-total') || 0, 100000);
      for (let attempt = 0; total && attempt < 4; attempt++) {
        const {data} = await posts(this, {per_page: 1, page: Math.floor(Math.random() * total) + 1, ...params}, fields, '');
        const found = data.find(p => visible(this, p));
        if (found) return String(found.id);
      }
      throw Park.error('NOT_FOUND', '没有可用图集');
    },
    async comments(value, req = {}) {
      const id = String((await getPost(this, value)).id), page = pageNumber(req.page);
      const parent = req.parentId ? ids([req.parentId])[0] : null;
      const response = await this.http.get(API + '/comments', {params: {post: id, page, per_page: 20, ...(parent ? {parent} : {})}});
      if (!response.ok) {
        let code;
        try { code = response.json().code; } catch (_) { /* 以 HTTP 状态为准 */ }
        if (response.status === 400 && code === 'rest_comment_invalid_page_number') return {items: [], hasNext: false};
        throw httpError(response);
      }
      let rows;
      try { rows = response.json(); } catch (_) { throw Park.error('PARSE', '评论数据无效'); }
      if (!Array.isArray(rows) || rows.some(c => !c || !c.id || String(c.post) !== id || typeof (c.content && c.content.rendered) !== 'string'))
        throw Park.error('PARSE', '评论数据无效');
      const items = rows.map(c => ({id: String(c.id), author: {name: String(c.author_name || ''),
        avatar: c.author_avatar_urls && (c.author_avatar_urls['96'] || c.author_avatar_urls['48']) || undefined},
        body: Park.comments.html(c.content.rendered, HOME), date: c.date_gmt ? c.date_gmt + 'Z' : c.date,
        parentId: c.parent ? String(c.parent) : undefined})).filter(c => c.body.length);
      const totalPages = headerNumber(response, 'x-wp-totalpages'), total = headerNumber(response, 'x-wp-total');
      return {items, hasNext: totalPages !== null && page < totalPages, ...(total !== null ? {total} : {})};
    },
    async detail(id) {
      const post = await getPost(this, id);
      guard(this, post);
      const entry = summary(post), pages = pictures(post);
      if (!entry || !pages.length) throw Park.error('NOT_FOUND', '此图集没有可用图片');
      const groups = [
        {namespace: 'category', label: '分类', tags: terms(post, 'category').filter(t => t.id !== UNCATEGORIZED)
          .map(t => ({name: text(t.name), keyword: '', filters: {category: String(t.id)}}))},
        {namespace: 'tag', label: '标签', tags: terms(post, 'post_tag').filter(t => !HIDDEN_TAGS.includes(t.id))
          .map(t => ({name: text(t.name), keyword: '', filters: {tag: String(t.id)}}))},
      ].filter(group => group.tags.length);
      return {...entry, cover: entry.cover || sized(pages[0].full, '640'), pages: pages.length,
        url: hostAllowed(post.link) ? post.link : HOME + '/', chapters: null, authors: [],
        description: description(post), thumbnails: pages.map(p => p.thumb), tags: groups};
    },
    async chapter(id) {
      const post = await getPost(this, id);
      guard(this, post);
      const size = imageSize(this);
      const pages = pictures(post).map(p => {
        const url = sized(p.full, size);
        return url === p.full ? {url} : {url, fallbacks: [p.full]};
      });
      if (!pages.length) throw Park.error('NOT_FOUND', '此图集没有可用图片');
      return {pages};
    },
  });
})();

// 关注更新：按搜索关键词，或从详情页的分类/标签菜单订阅。
Park.enableUpdateSubscriptions(Park.__pending, {dimensions: [
  {key: 'search', label: '搜索关键词', hint: '输入作品、作者或话题关键词'},
  {key: 'filter', label: '标签或作者筛选', hint: '从详情页标签菜单添加'},
]});
