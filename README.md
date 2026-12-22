# Cup2D · HentaiPark 站点仓库

> **18+** 仅限成年人在当地法律允许的范围内使用。内容来自第三方站点 [cup2d.com](https://cup2d.com)，本仓库不托管任何图片。

给 [HentaiPark](https://github.com/twobirdsfly/Hentai-Park) 使用的第三方站点仓库，只包含一个插件：Cup2D（亚洲写真与 Cosplay 图集）。

## 添加到 HentaiPark

在应用的「我的 → 站点 → 添加站点」中填入任一仓库地址，然后安装 Cup2D：

| 方式 | 地址 |
| --- | --- |
| jsDelivr（中国大陆可直连） | `https://cdn.jsdelivr.net/gh/Louisvuittonty/hentaipark-cup2d@main/index.json` |
| GitHub Raw | `https://raw.githubusercontent.com/Louisvuittonty/hentaipark-cup2d/main/index.json` |

两个地址读取同一份 `index.json`。jsDelivr 有缓存，新版本发布后最长约 12 小时才会更新，急用时可改用 GitHub Raw。

要求 HentaiPark **0.17.6** 或更高版本。

## 功能

| 项目 | 说明 |
| --- | --- |
| 列表 | 最新（默认）、精选（原站 Favorite 标签）、Cosplay，每页 20 条 |
| 筛选 | 地区、工作室（从原站读取，约 80 个）、题材（原站导航菜单），可组合 |
| 搜索 | 原站搜索，支持同样的筛选；也可直接粘贴作品链接 |
| 详情 | 标题、封面、分类、标签、缩略图预览；点分类或标签可浏览同类作品 |
| 阅读 | 整套阅读，默认 2048 像素，可在站点设置中改为 3000 像素或原图 |
| 其他 | 评论、随机作品、关注更新（订阅搜索关键词、分类或标签） |

站点没有热门或排行榜接口，因此默认进入「最新」。

## 内容过滤

- 原站需要输入密码（带 reCAPTCHA）才能查看的图集不会出现在列表中，插件不会尝试绕过。
- 带 Loli 标签和 Leak 标签的图集始终不显示。
- 「屏蔽 AI 图片」默认开启，会隐藏原站 AI Art 分类；可在站点设置中关闭。
- 正文里的网盘下载按钮不计入图集页面。

## 网络

站点和图片在中国大陆通常需要代理：图片位于 `blogger.googleusercontent.com`（Google）。插件声明了 `vpnHint`，加载缓慢时应用会提示。

## 维护

修改 `cup2d.js` 时同时提高其中的 `version`，再运行：

```sh
node tools/update-index.mjs
```

脚本会按插件注册信息重写 `index.json` 并更新 SHA-256。应用会拒绝内容与 `sha256` 不一致的脚本，也会拒绝降版。

## 许可

插件改写自 HentaiPark 官方模板 `tools/source-templates/wordpress-gallery.js`，与上游一样使用 [AGPL-3.0](LICENSE)。
