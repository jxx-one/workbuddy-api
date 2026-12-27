# WorkBuddy 网关（干净部署版）

这是一份**不含任何运行数据**的 WorkBuddy 网关源码，保留了完整功能代码、Web 管理面板、启动脚本、TLS 出站桥、静态定价快照和必要说明文档。代码版本：`2.2.0`。

网关把 WorkBuddy 的接口封装成 OpenAI 兼容接口（`/v1`），并提供一个本机 Web 面板来管理账号池、API Key、用量统计与各项设置。

## Windows 安装程序（exe）下载

不想折腾 Python/Node 环境的话，直接下载编译好的 Windows 安装包：

**[下载 WorkBuddy-Gateway-Setup-2.2.0-x64.exe](https://github.com/jxx-one/workbuddy-api/releases/download/v2.2.0/WorkBuddy-Gateway-Setup-2.2.0-x64.exe)**

- 文件大小：140,152,667 字节（约 133.66 MiB）
- SHA-256：`4C37AA7171E886DC51F150987D2799FC7E300C687CF8101C115D90DCAC0C93C0`
- 支持系统：Windows 10 x64 / Windows 11 x64（已在 Windows 10 专业版 22H2 10.0.19045 实测）
- 安装包已内置：Electron 45.8.2（独立应用窗口 + 内置 Chromium）、Python 3.12.15 便携运行时、PyYAML 6.0.5、网关源码与全部资源。目标电脑**不需要**安装 Python、Node.js、.NET、Chrome 或 WebView2。
- 安装时可自定义安装目录（实际安装到所选目录下的 `WorkBuddy Gateway` 子文件夹），自动创建桌面和开始菜单快捷方式。
- 启动后以独立窗口直接进入管理面板，不打开系统浏览器、不访问 GitHub 仓库页面；默认密码 `admin`，仍为默认密码时会自动登录进入总览界面，自行修改密码后启动会显示登录框。
- 默认本地面板地址 `http://127.0.0.1:8788/`，API 地址 `http://127.0.0.1:8788/v1`。如果 8788 端口被占用会自动改用空闲端口，实际端口记录在 `%APPDATA%\WorkBuddyGateway\logs\gateway.log`。
- 账号、设置、用量等数据保存在 `%APPDATA%\WorkBuddyGateway\data\`，卸载程序不会删除这些数据；卸载入口在安装目录中的 `Uninstall WorkBuddy Gateway.exe` 或 Windows“已安装的应用”列表。
- 安装程序未使用商业代码签名证书，首次在别的电脑运行如果提示 Windows SmartScreen，请点“更多信息 → 仍要运行”。
- 编译方法见本文档最后一节“从源码编译 Windows 安装程序”。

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

适用于 **Windows 10（64 位）**，Windows 11 同样可用。仓库自带 `.bat` 启动脚本，不需要 Docker、WSL 或额外的面板程序。有两种使用方式：直接安装编译好的 exe（推荐），或者用系统 Python 跑源码。

### 方式 A：使用编译好的安装程序（推荐，零运行环境）

1. 点击上面的[Windows 安装程序下载链接](https://github.com/jxx-one/workbuddy-api/releases/download/v2.2.0/WorkBuddy-Gateway-Setup-2.2.0-x64.exe)，下载 `WorkBuddy-Gateway-Setup-2.2.0-x64.exe`。
2. 双击运行，在“安装选项”页选择安装范围，在“选定安装位置”页自定义安装目录。
3. 安装完成后从桌面快捷方式或开始菜单打开 **WorkBuddy Gateway**，应用会在独立窗口中直接进入管理面板。
4. 不需要执行下面方式 B 的 Python 安装步骤。

### 方式 B：从源码运行（需要系统 Python）

#### 1. 安装 Python 3.9+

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
├── windows-desktop/              # Windows 独立窗口外壳与安装程序构建工程
│   ├── main.js                   # Electron 主进程：拉起内置 Python 网关、独立窗口加载本地面板
│   ├── loading.html              # 启动等待画面
│   ├── package.json              # electron-builder 打包配置（NSIS 安装程序）
│   ├── package-lock.json         # 锁定 Electron / electron-builder 版本
│   ├── build-windows.ps1         # 一键打包脚本（组装运行时并调用 electron-builder）
│   └── assets/icon.ico / icon.png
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

## 七、从源码编译 Windows 安装程序（教程）

这一节说明上面那个 `WorkBuddy-Gateway-Setup-2.2.0-x64.exe` 是怎么编译出来的，照做可以自己重新打一个安装包。

### 1. 构建环境

需要在 **Windows 10/11 x64** 上准备：

| 工具 | 要求 | 用途 |
| --- | --- | --- |
| Node.js + npm | Node.js 22 及以上（本次使用 Node.js 26 / npm 11） | 运行 Electron 和 electron-builder |
| Python | 3.9 及以上，在 PATH 中（只用于 pip 下载 PyYAML 轮子） | 下载打包所需的可选依赖 |
| 便携 Python 3.12 运行时 | Windows x64，目录内要有 `python.exe`、`DLLs\`、`Lib\`（本次使用 Python 3.12.15） | 打进安装包，让目标电脑无需安装 Python |
| Git | 可选，但推荐用 `git clone` 获取源码 | 需要用它列出干净的跟踪文件 |

便携 Python 3.12 运行时可以从本次 Release 附件下载：

**[下载 Python 3.12.15 x64 便携运行时](https://github.com/jxx-one/workbuddy-api/releases/download/v2.2.0/WorkBuddy-Python-3.12.15-win-x64-runtime.zip)**

下载后解压到任意目录（例如 `D:\tools\python-3.12.15-x64`），该目录里应直接能看到 `python.exe`。这个压缩包已经带好 PyYAML，构建脚本检测到后会自动跳过 PyYAML 下载步骤；也可以复用旧发布包里的 `python\` 目录，或自己准备一个完整的 Windows Python 3.12 x64 便携目录（构建脚本会在缺少 PyYAML 时自动补装）。

### 2. 获取源码

```powershell
git clone https://github.com/jxx-one/workbuddy-api.git
cd workbuddy-api
```

没有 Git 的话，下载仓库 ZIP 解压后进入目录也可以（构建脚本会退回到复制源码文件的方式，自动跳过数据目录和构建缓存）。

### 3. 一键构建

在仓库根目录打开 PowerShell，执行：

```powershell
powershell -ExecutionPolicy Bypass -File .\windows-desktop\build-windows.ps1 `
  -PythonRuntime "D:\tools\python-3.12.15-x64"
```

脚本会自动完成这些步骤：

1. 用 `git ls-files`（没有 Git 时用目录复制）把干净的网关源码复制到 `windows-desktop\gateway\`，不会带上 `accounts\`、`usage\`、`catalog\` 等运行数据。
2. 把 `-PythonRuntime` 指向的便携 Python 3.12 运行时复制到 `gateway\python\`。
3. 如果运行时里还没有 PyYAML，就用系统 Python 的 pip 下载 `PyYAML` 的 cp312 win_amd64 轮子，解压到 `gateway\python\Lib\site-packages\`（也可以提前用 `-PyYamlWheelDir` 指定本地轮子目录，离线构建时用得上）。
4. 在 `windows-desktop\` 执行 `npm install` 安装 Electron 45.8.2 和 electron-builder 26.18.0（脚本默认使用 npmmirror 镜像下载 Electron；如已配置 `ELECTRON_MIRROR` / `ELECTRON_BUILDER_BINARIES_MIRROR` 环境变量则优先使用你的配置）。
5. 执行 `npm run dist`，也就是：
   `electron-builder --win nsis --x64 --publish never`
6. 在 `windows-desktop\dist\WorkBuddy-Gateway-Setup-2.2.0-x64.exe` 生成安装程序，并打印文件大小和 SHA-256。

常用参数：

```powershell
# 已经 npm install 过，跳过依赖安装
powershell -ExecutionPolicy Bypass -File .\windows-desktop\build-windows.ps1 `
  -PythonRuntime "D:\tools\python-3.12.15-x64" -SkipNpmInstall

# 使用事先下载好的 PyYAML 轮子目录（cp312 win_amd64 的 .whl）
powershell -ExecutionPolicy Bypass -File .\windows-desktop\build-windows.ps1 `
  -PythonRuntime "D:\tools\python-3.12.15-x64" `
  -PyYamlWheelDir "D:\tools\pyyaml-wheel"
```

### 4. 不依赖脚本的手动步骤

想自己逐步操作也可以，效果和脚本一样：

1. 在 `windows-desktop\` 下新建 `gateway\` 目录，把仓库里除 `windows-desktop\`、`.git\`、数据目录之外的所有源码文件复制进去。
2. 把便携 Python 3.12 运行时整个复制到 `gateway\python\`。
3. 如果运行时没有 PyYAML，执行：
   ```powershell
   python -m pip download PyYAML --only-binary=:all: --no-deps `
     --platform win_amd64 --python-version 312 --implementation cp --abi cp312 -d wheels
   # 把 wheels 里的 PyYAML-*.whl 解压到 gateway\python\Lib\site-packages\
   ```
4. 进入 `windows-desktop\`，执行 `npm install`，再执行 `npm run dist`。
5. 到 `windows-desktop\dist\` 取 `WorkBuddy-Gateway-Setup-2.2.0-x64.exe`。

### 5. 打包配置说明

配置在 `windows-desktop\package.json` 的 `build` 字段里，关键项：

- `extraResources`：把 `windows-desktop\gateway`（源码 + 内置 Python 运行时）复制到安装包的 `resources\gateway\`。
- `nsis.oneClick: false`、`perMachine: false`、`allowToChangeInstallationDirectory: true`：生成带向导的安装程序，默认安装给当前用户，允许在安装时自选安装目录。
- `createDesktopShortcut`、`createStartMenuShortcut`：生成桌面和开始菜单快捷方式。
- `runAfterFinish: true`：安装完成后可直接勾选运行。
- `deleteAppDataOnUninstall: false`：卸载不删除 `%APPDATA%\WorkBuddyGateway` 里的用户数据。
- `win.icon` 和 `nsis.installerIcon`：使用 `windows-desktop\assets\icon.ico`。

`main.js` 的工作方式：优先使用 8788 端口（如果被占用就改用随机空闲端口）启动安装包内置的 `python.exe wb_proxy.py`，等 `/health` 就绪后在 Electron 窗口里加载 `http://127.0.0.1:端口/`；退出窗口或点击“关闭网关”时结束 Python 子进程。所有数据路径通过 CLI 参数和环境变量指向 `%APPDATA%\WorkBuddyGateway\data\`。

### 6. 修改版本号和签名

- 改版本号：同时修改 `windows-desktop\package.json` 的 `version` 和 `wb_proxy.py` 里的 `server_version`（当前为 `wb-proxy/2.2.0`），重新构建后安装包文件名会自动变成 `WorkBuddy-Gateway-Setup-<新版本>-x64.exe`。
- 代码签名：本次发布未签名，所以首次运行可能见到 SmartScreen 提示。正式分发时可给 electron-builder 配置证书（如设置 `CSC_LINK` / `CSC_KEY_PASSWORD` 环境变量，或关闭 `CSC_IDENTITY_AUTO_DISCOVERY=false` 的跳过策略），签名后即可减少系统拦截提示。

## 八、许可证

MIT License，见 `LICENSE`。
