# AutoVISA

AutoVISA 是面向实时系统研究者的本地证明工作台。给它一篇调度论文，或直接输入系统模型、分析方法和目标，就可以沿着一项调度保证，追踪它依赖哪些引理、哪些条件尚待补足，以及最终命题是否通过 Rocq 检查。

## 快速开始

安装 Git 和 Node.js 22.13 或更新版本，然后在终端运行：

```sh
git clone --branch dev https://github.com/RTS-SYSU/AutoVISA.git
cd AutoVISA
node tools/serve-prototype.cjs
```

打开 [本地工作台](http://127.0.0.1:8769/)，保持终端运行。如果 8769 已被占用，可加 `--port 8773` 指定备用端口。[打开备用端口](http://127.0.0.1:8773/)

右下角可在 **EN** 和 **简体中文** 之间切换，浏览器会记住语言选择。左侧的 **项目** 和 **资源** 是全局入口。打开具体项目后，可从项目内导航进入 **证明画布**。资源页可查看内置技能的中文说明、证明库和模型模板。

## 注册和登录

首次打开工作台时，点 **登录或注册 → 注册**，填写用户名和密码。账号保存在本机 `artifacts/accounts.sqlite`，密码以带随机盐的 scrypt 哈希存储。登录会话最长八小时，服务重启后用原账号重新登录。

在本地模式，第一个注册的账号是本机工作台所有者，可以访问已有项目和证明记录。其他注册用户可以登录、查看账号和退出。开放注册与独立工作台请启用下方的托管模式。

### 将账号保存到云端 PostgreSQL

在云端准备一个 PostgreSQL 数据库和专用数据库账号。账号需要能在目标数据库的默认 schema 创建和读写 `autovisa_accounts` 表。AutoVISA 用 TLS 校验数据库服务端证书。服务商提供专用 CA 时，将其保存为本地 PEM 文件并设置 `AUTOVISA_DATABASE_CA_FILE`。[node-postgres TLS 文档](https://node-postgres.com/features/ssl)

停止当前 AutoVISA 服务后，在仓库目录的 PowerShell 7 中运行：

```powershell
npm.cmd ci
$env:AUTOVISA_DATABASE_URL = Read-Host 'PostgreSQL connection URL' -MaskInput
node tools/migrate-accounts.cjs
node tools/serve-prototype.cjs
```

只想在空云库中注册新账号时，跳过迁移命令。迁移只向空的账号表复制数据，保留原用户名、密码哈希和工作台所有者身份。本机 SQLite 文件继续保留，旧账号可以用原密码登录。启动日志显示 `accounts: PostgreSQL` 时，注册和登录使用云库。未设置 `AUTOVISA_DATABASE_URL` 时使用本地 SQLite。本地模式的项目与 PDF 保留原有存储方式。

### 使用 HTTPS 开放注册

在 Linux 服务器上配置 `AUTOVISA_PUBLIC_ORIGIN=https://autovisa.example.com` 并继续使用已配置 TLS 的 PostgreSQL。托管模式下，访客可以直接浏览首页，从首页打开项目列表或新建项目时再注册或登录。项目、画布编辑和原始 PDF 写入 PostgreSQL，证明与推导记录保存在 `artifacts/accounts/`，可用 `AUTOVISA_ARTIFACTS_DIR` 指向持久目录。备份时同时包含 PostgreSQL 与该目录。既有本地项目和凭据存储于原位置，托管账号从空工作台开始。

把实际域名的 DNS A 记录指向该 ECS，然后用下面的配置把 Caddy 接到 `node tools/serve-prototype.cjs --port 8873`。安全组对网站开放 TCP `80` 和 `443`。应用与 PostgreSQL 使用回环地址，登录 Cookie 使用 HTTPS。将示例域名在 DNS、Caddy 和 `AUTOVISA_PUBLIC_ORIGIN` 中改成同一个实际域名。

```caddyfile
autovisa.example.com {
    header Strict-Transport-Security "max-age=31536000"
    reverse_proxy 127.0.0.1:8873 {
        header_up X-AutoVISA-Client-IP {remote_host}
    }
}
```

- 托管模式下，每位用户在 **设置 → 模型服务 → 配置 OpenAI** 输入自己的 API Key，并使用该密钥所属账号的额度。密钥仅保存在当前登录会话的服务端内存中，退出、会话过期或服务重启时清除。管理员可以用 `AUTOVISA_OPENAI_MODEL` 设置默认模型。每账号每小时最多 60 次模型请求，实例最多 240 次，计数保存在运行进程中。使用模型时，相关论文内容或项目输入会发送给 OpenAI。
- 普通证明需要 Ubuntu 的 `bubblewrap`、`prlimit`、Python 3 和允许使用的用户命名空间。设置 `AUTOVISA_HOSTED_ROCQ_PREFIX` 为 `/opt` 下的 Rocq switch 根目录，其中包含 `bin/rocq`、`bin/rocqchk` 和库。工作台每次运行一个证明批次，同账号可排一个批次。用户生成的证明在无外部网络的沙箱中执行。
- 复跑 POET 证书时，另设 `AUTOVISA_PAPER_ROCQ_BIN` 和 `AUTOVISA_PAPER_PROSA_ROOT`。发布前在目标服务器用下文的 POET 论文和证明画布各完成一次验证，再用两个独立账号检查项目、PDF 和证明结果的访问权限。

[Caddy 自动 HTTPS](https://caddyserver.com/docs/automatic-https) · [Ubuntu bubblewrap 说明](https://manpages.ubuntu.com/manpages/jammy/man1/bwrap.1.html)

没有域名时，可以让当前版 Caddy 为稳定的公网 IP 自动申请和续订 Let's Encrypt 短效证书。把下面的 `203.0.113.10` 换成实际 IP，并将 `AUTOVISA_PUBLIC_ORIGIN` 设为对应的 `https://` 地址。在浏览器里按 IP 打开站点时，`default_sni` 会让 Caddy 选用这个 IP 的证书。公网继续只开放网站的 `80` 和 `443`。

```caddyfile
{
    default_sni 203.0.113.10
}

203.0.113.10 {
    tls {
        issuer acme https://acme-v02.api.letsencrypt.org/directory {
            profile shortlived
        }
    }
    reverse_proxy 127.0.0.1:8873 {
        header_up X-AutoVISA-Client-IP {remote_host}
    }
}
```

证书有效期为 160 小时。上线时从服务器外部核实证书覆盖当前公网 IP，并保持 Caddy 的证书存储目录可写、可持久化。[Let's Encrypt 公网 IP 证书](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability) · [Caddy ACME 发行配置](https://caddyserver.com/docs/caddyfile/directives/tls)

## 从输入到评审

1. 首页点 **Start a project**。选择导入 PDF 或手动输入，填写项目名。两条路径都在 **Proof inputs** 整理 System model、Analysis 和 Claims。PDF 可以选段或自动提取，手动项目可以直接添加条目。
2. 确认输入和目标后进入 **Reasoning**，选择正向、反向或双向推理，在 **AI & skills** 配置模型和 Skill。外部推理需要在 **Model connection** 填写 API Key。本地模式也可在启动前设置 `OPENAI_API_KEY`。
3. 在 **Proof canvas** 中选择目标。**System model** 收纳定义和假设，**Lemma** 表示推导结论，**Theorem** 表示目标。点击节点可以单独查看直接前提；点击画布空白处恢复全图。旧项目中来源或含义不清的节点，可用 **Edit statement → Node role** 核对分类。
4. 在 **Needs input**（待补充）查看当前目标的待办。已接受的模型条目标为 **Given**。新增的建模约定须点 **Confirm model assumption**，计入模型输入。打开有关联论文的证明目标时，可点 **Recheck paper**（回查论文），让已配置的模型查找待补充项对应的原文并关联摘录。仍有缺口时，可用 **AI supplement** 生成草稿，或手动核对和补充证据。关联摘录后，证明状态仍由后续 Rocq 检查决定。
5. **Prove all** 启动当前目标的检查。证明进度统计当前路线上的引理和定理，通过 Rocq 检查后显示 **Verified**。在 **Target review** 提交已验证目标，记录评审通过、退回修改和重验结果。

[画布与验证说明](docs/proof-canvas.md) · [开发日志与成员提交](DEVELOPMENT_LOG.md)

## 用公开论文复跑验证

样例使用作者公开的 POET 证书，无需 OpenAI API Key。AutoVISA 通过文件 SHA-256 匹配已核对的出版版本。

1. 准备 **Rocq 9.0 和 Prosa 0.6 refinements**，然后启动工作台。[安装工具链与命令行复跑](proofs/papers/poet-2022/README.md)
2. 保存出版社提供的 PDF，从 **Start a project** 选择 PDF 导入入口。[ECRTS 2022 原版论文 PDF](https://drops.dagstuhl.de/storage/00lipics/lipics-vol231-ecrts2022/LIPIcs.ECRTS.2022.19/LIPIcs.ECRTS.2022.19.pdf)
3. 等待报告显示 **Published claim verified**。在 **Exact Rocq theorem** 和 **Checker log** 查看命题与内核检查记录。报告定位到第 11 页 Listing 2，验证任务 2 在论文所列假设下的 **60 ms 响应时间上界**与 **100 ms 截止时间**。

如果导入后进入普通草稿流程，核对是否选中了出版社原版 PDF。若显示 **Certificate check failed**，展开 **Checker log** 定位问题，从报告中重跑检查。当前自动证书复核覆盖上述一条声明，其它论文使用普通导入流程。

## 内置 Skills

在工作台的 **Resources** 中可阅读内置 Skill。下表链接到平台实际加载的指令；已有运行保留当时选用的版本。

| 阶段 | 仓库中的内容 |
| --- | --- |
| 提取论文贡献 | [Extract paper contributions](skills/extract-paper-contributions/SKILL.md) |
| 选择证明目标 | [Select proof targets](skills/select-proof-targets/SKILL.md) |
| 正向推导、反向推导、对齐 | [推理指令和版本](skills/builtin-reasoning.json)（`forward`、`backward`、`alignment`） |
| 证明构造与专家审计 | [证明与审计指令](skills/builtin-reasoning.json)（`proof`、`fidelity`、`semantics`、`coverage`） |

## 运行环境

| 使用目的 | 依赖与入口 |
| --- | --- |
| 本地网页 | Node.js；Windows 也可运行 `.\start-prototype.ps1` |
| 普通论文的 Rocq 检查 | Python、opam、匹配版本的 Rocq；Windows 通过 WSL 调用。先核对发行版、opam 根目录和 switch。[工具链配置](configs/toolchain.json) |
| POET 样例证书复核 | Rocq 9.0 与 Prosa 0.6 refinements，支持 Windows 原生 Rocq。[安装说明](proofs/papers/poet-2022/README.md) |
| 后端 MSA 工作台 | Windows、WSL、Python、PostgreSQL 和 Poppler。运行 `.\start-workbench.ps1` 后打开 [MSA 工作台](http://127.0.0.1:8765/msa)。[运行时合同](docs/README.md) |

项目列表和工作区状态存于浏览器，本机 `artifacts/` 保存运行证据和自定义 Skill。调用外部模型时，相应输入会发给配置的服务。仓库发布平台源码、内置 Skill 和运行配置，本地论文、凭据与研究记录保存在各自的工作环境。
