# 把 Echotill 部署到 Stands 服务器

本指南使用 `whaleshi/Stands` 的 `echotill` 分支，应用位于仓库的 `echotill/` 目录。Stands 现有服务器使用 `light` 用户、PM2 和 Nginx。Echotill 使用独立的 `/var/www/echotill` 目录、三个 `echotill-*` 进程和本地端口 `4181`。

## 1. 获取并构建

用现有 SSH 方式登录 Stands 服务器，以 `light` 用户执行。部署沿用 Stands 仓库的只读 GitHub deploy key 和专用 Node。需要 Node 22 或更新版本。

```bash
ssh light@160.153.172.43
```

在服务器上确认 `ss -ltn 'sport = :4181'` 只返回表头，然后执行以下命令。

```bash
base=/var/www/echotill
repo=/var/www/stands/repo
sudo install -d -o light -g "$(id -gn)" "$base" "$base/releases"
install -d -m 0700 "$base/shared" "$base/shared/index" "$base/shared/keeper"

GIT_SSH_COMMAND='ssh -p 443 -o Hostname=ssh.github.com -i /home/light/.ssh/stands_github_v2 -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes' \
  git -C "$repo" fetch origin refs/heads/echotill:refs/remotes/origin/echotill
release=$(git -C "$repo" rev-parse refs/remotes/origin/echotill)
git -C "$repo" worktree add --detach "$base/releases/$release" "$release"
cd "$base/releases/$release/echotill"

export PATH="/var/www/stands/shared/node/bin:$PATH"
export ECHOTILL_NODE_BINARY="$(command -v node)"
node --version
npm ci
```

如果要启用 WalletConnect，在 Reown 项目里把 `https://echotill.xyz` 加入域名白名单，然后在构建前填写 `NEXT_PUBLIC_REOWN_PROJECT_ID`。只启用浏览器钱包时可以留空。这个值由 Next.js 在构建时写入前端。

```bash
read -r -p 'Reown Project ID (optional): ' NEXT_PUBLIC_REOWN_PROJECT_ID
export NEXT_PUBLIC_REOWN_PROJECT_ID
npm run build

pm2 start deploy/ecosystem.config.cjs --only echotill-web
curl -fsS http://127.0.0.1:4181/api/market >/dev/null
pm2 start deploy/ecosystem.config.cjs --only echotill-indexer
npm run keeper -- --check
```

## 2. 启动 Keeper

先停止本机使用同一钱包的 Keeper。若有正在确认的交易，等它确认再切换。服务器进程使用管理员地址 `0x1B5BaF1ae88276E24A1BeaF5C235655F95868211`，需要钱包内有 HYPE 支付 Gas。

仍在 SSH 终端、应用目录中执行。输入的是该钱包的私钥，终端会隐藏输入。Node 直接读取服务器上的私有文件，PM2 配置和 Git 中只保存公开地址。

```bash
umask 077
read -r -s -p 'Echotill keeper private key (0x…): ' keeper_key
printf '\n'
if [[ "$keeper_key" =~ ^0x[0-9a-fA-F]{64}$ ]]; then
  printf 'ECHOTILL_KEEPER_PRIVATE_KEY=%s\n' "$keeper_key" > "$base/shared/keeper.env"
  chmod 600 "$base/shared/keeper.env"
  printf '%s\n' 'Keeper configuration saved.'
else
  printf '%s\n' 'Invalid key format. Re-run this block.'
fi
unset keeper_key
```

看到 `Keeper configuration saved.` 后启动进程。

```bash
pm2 start deploy/ecosystem.config.cjs --only echotill-keeper
pm2 logs echotill-keeper --lines 15 --nostream
pm2 save
```

日志出现 `started` 并显示正确的金库、钱包地址后，Keeper 会继续轮询。没有待处理交易时会显示 `caught up`。

## 3. 配置 GoDaddy DNS 和 HTTPS

先把仓库里的 Echotill Nginx 配置启用。

```bash
sudo install -m 0644 deploy/nginx.conf /etc/nginx/sites-available/echotill
sudo ln -s /etc/nginx/sites-available/echotill /etc/nginx/sites-enabled/echotill
sudo nginx -t && sudo systemctl reload nginx
curl -fsS -H 'Host: echotill.xyz' http://127.0.0.1/api/market >/dev/null
```

登录 GoDaddy，进入 `echotill.xyz` → **DNS**。把 `@` 的停放 A 记录替换成 **一条**指向 Stands 服务器的记录。

| 类型 | 名称 | 值 | TTL |
|---|---|---|---|
| A | @ | `160.153.172.43` | 默认 |

如果 `@` 还有指向 `15.197.148.33` 或 `3.33.130.190` 的停放记录，移除这些旧记录，确保查询只返回服务器 IP。[GoDaddy 编辑 A 记录](https://www.godaddy.com/help/edit-an-a-record-19239)

等公开 DNS 返回服务器 IP，再在服务器上用现有 Certbot 安装证书、开启 HTTP 到 HTTPS 的跳转。服务器需要允许公网访问 80 和 443 端口。

```bash
dig +short @1.1.1.1 echotill.xyz A
sudo certbot --nginx --cert-name echotill.xyz -d echotill.xyz --redirect
sudo nginx -t
curl -I http://echotill.xyz/
curl -fsS https://echotill.xyz/api/market
sudo certbot renew --cert-name echotill.xyz --dry-run
```

验收时用新的浏览器会话打开 [echotill.xyz](https://echotill.xyz/)，确认页面默认英文，语言切换正常，`/api/market` 的 `status.bound` 为 `true`，并确认 PM2 的三个 Echotill 进程都在线。[Certbot 的 Nginx 部署说明](https://certbot.eff.org/instructions?ws=nginx&os=ubuntufocal)
