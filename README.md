# WorkBuddy 网关（干净部署版）

这是一份**不含任何运行数据**的 WorkBuddy 网关源码，保留了完整功能代码、Web 管理面板、启动脚本、TLS 出站桥、静态定价快照和必要说明文档。代码版本：`2.2.0`。

网关把 WorkBuddy 的接口封装成 OpenAI 兼容接口（`/v1`），并提供一个本机 Web 面板来管理账号池、API Key、用量统计与各项设置。

## 一、这份源码清理了什么

### 已删除的数据（都不会进入本目录 / 不会提交到 Git）

| 原路径 | 内容 |
| --- | --- |
| `accounts/*.json` | 上游账号凭据（accessToken / refreshToken / apiKey 等） |
| `accounts/settings.json` | 面板密码哈希、API Key、代理与调度等设置 |
| `accounts/model.json`、`model_windows.json`、`quota_scan.json`、`active_realm.json` | 模型缓存、额度窗口、额度扫描、区域选择等运行状态 |
| `usage/*` | `usage.jsonl` 用量流水、聚合缓存、客户端地区统计、定价时间线、任务进度等 |
| `catalog/product-config-cn.json` | 从上游拉取并缓存的商品/模型目录 |
| `__pycache__/` | Python 字节码缓存 |
| `python/` | 随旧包分发的 Windows 精简 Python 运行时（服务器用系统 Python，不需要它） |
| `ops/aliyun/` | 旧仓库的阿里云 systemd 自动更新安装文件 |
| `docs/CHANGELOG.md` | 旧仓库的历史更新日志 |

> `pricing/pricing.json` 保留：它是随程序分发的静态定价回退表，不是任何人的账号或用量数据。

### 已删除的仓库关联

- 替换了原来的 README（原文件包含大量旧仓库链接、徽章与推广信息）。
- 移除了管理面板顶部和侧边栏指向旧 GitHub 仓库的两个链接。
- 更新检查默认不再指向任何仓库：`WB_UPDATE_REPO` 不设置时保持关闭、不联网检查；只有你显式填入自己的 `owner/repo` 才会使用 GitHub Release 作为更新源。
- 旧更新服务的运行目录和 systemd 单元名已改为中性的 `wbproxy-updater`。
- 源码注释里保留的 GitHub 链接只用于第三方协议参考或开源信息致谢，不指向原来的仓库。

## 二、部署到 Windows 10（桌面本机）

适用于 **Windows 10（64 位）**，Windows 11 同样可用。仓库自带 `.bat` 启动脚本，不需要 Docker、WSL 或额外的面板程序。

### 1. 安装 Python 3.9+

1. 从 Python 官网下载 Python 3.9 及以上版本的 Windows 64 位安装包（推荐 3.11 或 3.12）。
2. 安装时勾选 **“Add python.exe to PATH”**，并保留默认的 `py` 启动器。
3. 打开一个新的命令提示符（Win + R 输入 `cmd` 回车），执行下面的命令确认：

```bat
python --version
```

能显示 `Python 3.9` 以上版本即可。如果提示找不到 `python`，也可以试试 `py --version`。

> 这份干净源码删掉了旧包里自带的 `python\` 运行时目录，所以 Windows 上需要自己装好 Python，启动脚本会自动使用系统里的 `python` / `pythonw` / `py`。

如果要用 Clash 订阅渲染等可选功能，可以再装一个 PyYAML（不装不影响主网关）：

```bat
python -m pip install pyyaml
```

### 2. 下载源码并启动

把仓库下载或克隆到任意普通目录，例如 `D:\workbuddy-api`，进入这个目录后按下面三种方式任选一种：

- **推荐第一次使用**：双击 `start-wb-proxy-visible.bat`。它会弹出一个黑窗口并直接显示启动日志，关掉窗口就会停止服务。
- **日常后台运行**：双击 `start-wb-proxy.bat`。它使用 `pythonw` 在后台静默运行，并自动打开一个实时日志窗口；关掉日志窗口不会停服务。
- **指定 3030 端口**：在源码文件夹的地址栏输入 `cmd` 回车，然后执行：

```bat
start-wb-proxy-visible.bat 3030
```

或者用后台模式：

```bat
start-wb-proxy.bat 3030
```

（不传端口时默认使用 `8788`。）第一次启动如果 Windows 防火墙弹窗，允许 **“专用网络”** 访问即可。

启动后访问：

- 管理面板：`http://127.0.0.1:3030/`（默认端口时是 `8788`）
- OpenAI 兼容 API：`http://127.0.0.1:3030/v1`
- 默认面板密码：`admin`，首次登录后请在设置里修改

### 3. Windows 脚本一览

| 脚本 | 用途 |
| --- | --- |
| `start-wb-proxy.bat [端口]` | 后台静默启动，自动打开日志窗口 |
| `start-wb-proxy-visible.bat [端口]` | 在当前窗口前台启动，适合第一次排查问题 |
| `start-wb-proxy-lan.bat [端口] [API Key]` | 监听所有网卡，供局域网设备访问；不填 Key 会自动生成并在控制台打印 |
| `start-wb-proxy-lan-visible.bat [端口] [API Key]` | 局域网模式的可见窗口版本 |
| `allow-firewall.bat [端口]` | 自动请求管理员权限，添加 Windows 防火墙入站规则 |
| `restart-wb-proxy.bat [端口] [API Key]` | 先停掉本机所有 `wb_proxy.py` 进程，再以局域网模式重启 |
| `start-workbuddy-all.bat [端口]` | 启动网关并打开 WorkBuddy 工作台窗口（进阶用法，一般用不到） |

### 4. 局域网共享（手机、其他电脑访问）

1. 运行 `start-wb-proxy-lan.bat 3030`（会自动生成并打印一个 API Key，请记下来）。
2. 运行一次 `allow-firewall.bat 3030`，在用户账户控制（UAC）提示里点“是”。
3. 用 `ipconfig` 查看这台 Windows 电脑的 IPv4 地址，比如 `192.168.1.20`。
4. 其他设备访问 `http://192.168.1.20:3030/`，API 地址是 `http://192.168.1.20:3030/v1`，调用时需要带上刚才的 API Key。

只在自己电脑上用的话，用 `127.0.0.1` 访问最安全，不要把 3030 端口映射到公网。

### 5. 停止、重启与开机自启

- **停止**：面板右上角的关机按钮；或者对前台窗口按 `Ctrl+C` / 直接关窗口；后台模式可以在任务管理器里结束 `pythonw.exe`。
- **重启**：先停掉旧的，再双击对应的启动脚本。
- **开机自启（可选）**：Win + R 输入 `shell:startup` 回车，在打开的启动文件夹里放一个指向 `start-wb-proxy.bat` 的快捷方式，并在快捷方式属性里把端口参数加上（例如 `3030`）。

> 运行后产生的账号、设置、用量等数据都在源码目录下的 `accounts\`、`usage\`、`catalog\` 里，升级或移动源码时请保留这几个目录，但不要把它们提交到 Git。

## 三、部署到 Linux 服务器

### 环境要求

- Python 3.9 及以上（Linux 一般自带 `python3`，可先执行 `python3 --version` 确认）。
- 可选：如果要用 Clash 订阅渲染相关功能，需要额外安装 PyYAML：

```bash
python3 -m pip install pyyaml
```

不装也不影响网关主体运行。

### 上传并启动

把整个 `workbuddy2api-clean` 目录上传到服务器，例如 `/opt/workbuddy2api-clean`，然后：

```bash
cd /opt/workbuddy2api-clean
chmod +x start-wb-proxy.sh
./start-wb-proxy.sh 3030
```

脚本会前台运行并占用当前终端，`Ctrl+C` 停止。需要长期后台运行可以配合 `tmux`、`screen` 或自己写一个 systemd 服务。

启动后：

- 管理面板：`http://127.0.0.1:3030/`
- OpenAI 兼容 API：`http://127.0.0.1:3030/v1`
- 默认面板密码：`admin`（首次登录后请在面板设置里修改）

远程访问建议用 SSH 隧道，例如在自己电脑执行：

```bash
ssh -L 3030:127.0.0.1:3030 你的用户名@服务器地址
```

然后本机浏览器打开 `http://127.0.0.1:3030/`。面板用明文 HTTP，不建议直接暴露到公网；一定要公网访问时请套一层带 TLS 的反向代理。

### 首次使用

因为这份源码不带账号和数据：

1. 打开面板登录（默认密码 `admin`，登录后先改密码）。
2. 在面板里导入或 OAuth 添加 WorkBuddy 账号。
3. 在面板里创建 API Key，按需配置代理、模型和权限。
4. 用客户端调用 `http://127.0.0.1:3030/v1`，把 API Key 当成 Bearer Token 使用。

首次启动和首次访问时，程序会自动重新创建 `accounts/`、`usage/` 等目录及默认设置文件；这几个目录里的内容由你运行后产生，**不要提交到 Git**。

## 四、目录结构

```text
workbuddy2api-clean/
├── start-wb-proxy.sh             # Linux / macOS 启动脚本（./start-wb-proxy.sh 3030）
├── start-wb-proxy.bat            # Windows 10/11 后台启动脚本（可带端口参数）
├── start-wb-proxy-visible.bat    # Windows 10/11 前台窗口启动脚本
├── start-wb-proxy-lan*.bat       # Windows 局域网共享启动脚本
├── allow-firewall.bat            # Windows 防火墙入站规则
├── restart-wb-proxy.bat          # Windows 停止旧实例并以局域网模式重启
├── *.sh / *.command / *.bat      # 其余平台启动与维护脚本
├── restart-wb-proxy.*
├── allow-firewall.*
├── wb_*.py                       # 网关、账号池、调度、面板、更新等源码
├── console_tail.py               # 日志窗口辅助
├── dashboard.html                # Web 管理面板（内嵌 CSS/JS）
├── bin/                          # TLS 出站桥的各平台二进制
├── tools/wb-tls-bridge/          # TLS 桥协议与许可证说明
├── docs/                         # 出站请求审计与排查文档
├── pricing/pricing.json          # 静态定价回退表
├── accounts/                     # 运行数据（空目录，运行时生成内容）
├── usage/                        # 用量数据（空目录，运行时生成内容）
├── catalog/                      # 目录缓存（空目录，运行时生成内容）
├── .gitignore                    # 防止数据目录和缓存进入 Git
└── README.md
```

## 五、更新功能说明

- 默认情况下，更新检查处于关闭状态，并且没有任何默认仓库地址，后台不会自动联网检查更新。
- 如果想使用代码内置的更新检查，可以设置环境变量 `WB_UPDATE_REPO=你的GitHub用户名/仓库名`，并自行准备对应格式的 Release 资源；不设置就保持原样即可。
- 之前依赖旧仓库的阿里云自动更新部署文件没有包含在这份源码里。

## 六、重新上传 Git 时的注意事项

本目录已经带有 `.gitignore`，会忽略 `accounts/`、`usage/`、`catalog/` 里的运行数据以及 `__pycache__/`、`updates/`、`python/` 等。上传前可以再确认一下：

```bash
git status --short
git ls-files accounts usage catalog
```

确认输出里没有账号、用量、缓存之类的文件后再提交。

## 七、许可证

MIT License，见 `LICENSE`。
