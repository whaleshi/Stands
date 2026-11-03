# 图片上传

沿用 ayoo master 的后端 Pinata 上传流程。前端选择 PNG、JPEG、WebP 或 GIF（最大 5 MB），校验类型与文件头后居中裁剪为 512×512，再调用 `POST /api/ipfs/pin-file`。后端再次校验大小和文件头，以服务端凭据上传 Pinata，返回 `{ cid, uri, url }`。

草稿与创建后的数据库图片字段保存 `ipfs://<CID>`，渲染及分享导出时通过 `https://stands.mypinata.cloud/ipfs/<CID>` 加载。旧草稿中的本地 Base64 图片需要重新选择上传，避免创建成功后图片资料无法保存。链上创建参数保持现有合约接口，图片作为发行资料保存。

凭据只放在 Git 忽略的根目录 `.env`，模板是 `.env.example`：

```dotenv
PINATA_JWT=
PINATA_API_KEY=
PINATA_API_SECRET=
```

优先使用有效 JWT；未填写 JWT 时使用 API Key/Secret。不要使用 `VITE_` 前缀。更改后重启 API。上传凭据不返回浏览器，也不进入静态构建。

公开上传接口与 ayoo 一样不要求提前登录；限制为同一来源 IP 每分钟 10 次，并要求浏览器 Origin 与 `AUTH_APP_ORIGIN` 一致。若代理统一覆盖源 IP，多用户会共享这个限额。接口仅接受图片 multipart 上传，限制整个请求大小；上游超时 25 秒，Nginx 请求体上限 6 MB、读取超时 40 秒。

`checks/integration/ipfs.test.ts` 覆盖格式伪装、大小限制、鉴权封装、CID 保存、Origin 与限流。`node checks/ipfs-ui.mjs` 使用本地创建页上传真实项目 logo 到 Pinata，验证草稿 URI 和网关预览；此检查会真实固定一个小图片文件。
