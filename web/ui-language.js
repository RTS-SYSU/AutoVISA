/* Shared presentation-only language switch for AutoVISA's browser interfaces. */
(() => {
  const storageKey = 'autovisa.ui-language';
  const zh = 'zh-CN';
  const defaultLanguage = document.documentElement.lang === zh ? zh : 'en';
  const phrases = new Map(`
Projects|项目
Overview|概览
Documents|文档
Modeling|建模
Reasoning|推理
Derivation|推导
Proof canvas|证明画布
Proof|证明
SOURCE REVIEW|来源核对
ORIGINAL SOURCE|论文原文
START A REVIEW|开始核对
REVIEW BEFORE CONFIRMING|确认前请核对
BIDIRECTIONAL REASONING|双向推导
SELECTED ROUTE|已选证明路线
CLAIM & EVIDENCE|声明与证据
FEEDBACK → PROPOSAL → IMPACT|反馈 → 修订建议 → 影响
REVIEWABLE CHANGES|待核对的变更
PARENT → CHILD · VERSIONED COMPARISON|父子运行 · 版本比较
01 · MODEL & TARGETS|01 · 模型与目标
02 · GRAPH & ROUTES|02 · 推导图与路线
03 · PROOFS & OPEN OBLIGATIONS|03 · 证明与待完成义务
04 · BUDGET & ACTUAL USAGE|04 · 预算与实际用量
Expert audit|专家审计
Runs|运行记录
Resources|资源
AutoVISA · Account|AutoVISA · 账号
Account|账号
Sign in or register|登录或注册
From paper to formal proof|从论文到形式证明
Turn a scheduling claim into a proof you can inspect and check with Rocq.|从调度声明出发，逐步构建可审查、可用 Rocq 检查的证明。
Verification workflow|验证流程
Source paper|论文原文
Claims and assumptions|声明与假设
Terms and proof obligations|术语与证明义务
Rocq verification|Rocq 验证
Proof and checker log|证明与检查日志
Open your workspace|进入工作台
Create your account|创建你的账号
Show|显示
Hide|隐藏
Show password|显示密码
Hide password|隐藏密码
Signing in…|正在登录…
Creating account…|正在创建账号…
Checking sign-in status…|正在检查登录状态…
Account action|账号操作
Username|用户名
Password|密码
Invitation code|邀请码
Ask the administrator for an invitation code to register.|请向管理员获取邀请码后注册。
A valid invitation code is required. Ask the administrator for a code.|邀请码缺失或无效，请向管理员获取有效邀请码。
Register|注册
Create account|创建账号
Sign in|登录
Your account|我的账号
Open workspace|打开工作台
This account is ready. The local workspace is reserved for its owner.|账号已开通。本机工作台仅供其所有者使用。
Sign out|退出登录
Use the AutoVISA login form.|请从 AutoVISA 登录页操作。
The sign-in service is unavailable. Try again later.|登录服务暂时不可用，请稍后重试。
Too many requests. Wait before trying again.|请求过于频繁，请稍后重试。
Use 3–32 letters, numbers, underscores or hyphens for the username.|用户名需为 3–32 个字母、数字、下划线或连字符。
Use a password with 8–128 characters.|密码需为 8–128 个字符。
Use a password with 8–32 characters.|密码需为 8–32 个字符。
This username is already taken.|该用户名已被使用。
The username or password is incorrect.|用户名或密码错误。
Could not reach the sign-in service. Try again.|无法连接登录服务，请重试。
This local workspace is reserved for its owner.|本机工作台仅供其所有者使用。
Sign in to continue.|请先登录。
Project navigation|项目内导航
Settings|设置
Workspace|工作台
AutoVISA Workspace|AutoVISA 工作台
AutoVISA · Proof workspace for real-time systems|AutoVISA · 实时系统证明工作台
AutoVISA · Scheduling proofs|AutoVISA · 调度证明
Make scheduling claims|让调度命题
checkable.|可验证。
AutoVISA turns a paper or a hand-written system model into a scheduling proof. Trace its dependencies, check the proof with Rocq, and review the assumptions behind the result.|从论文或手动输入的系统模型开始，追踪调度命题的依赖，用 Rocq 检查证明，再审查结论所依赖的假设。
Home navigation|首页导航
Projects ↗|项目 ↗
Uniprocessor EDF|单处理器 EDF
Proving the EDF utilization bound|证明 EDF 利用率定理
For independent implicit-deadline sporadic tasks on one fully preemptive unit-speed processor, the interval demand bound and the EDF demand criterion together establish schedulability when utilization is at most one.|对于单位速度单处理器上的独立、隐式截止期、可抢占偶发任务，区间需求界和 EDF 需求判据共同推出：利用率不超过一时，系统可调度。
LEMMA|引理
GIVEN RESULT|已知结论
THEOREM|定理
Interval demand|区间需求
EDF demand criterion|EDF 需求判据
Applies to every interval|适用于每个区间
EDF meets every deadline|EDF 满足所有截止期
Implicit deadlines · preemptive EDF|隐式截止期 · 可抢占 EDF
Replay proof animation|重播证明动画
How the workspace works|工作台的使用流程
References|参考文献
Define the inputs|定义证明输入
Extract a claim from a PDF or enter a model by hand. Choose the assumptions your proof may use.|从 PDF 提取命题，或手动输入模型，并明确证明可使用的假设。
Build the proof|构建证明
Follow the theorem and its premises on the canvas. Inspect the Rocq check for each verified obligation.|在画布中追踪定理及其前提，查看每项已验证义务的 Rocq 检查结果。
Audit the result|审查结果
Read the agents’ findings on model fidelity, semantics, and coverage. Approve the proof or return it for revision.|查看各 Agent 对模型一致性、数学语义和目标覆盖的审查意见，再决定批准证明或退回修改。
Audit|审查
View audit|查看审查
Awaiting human review|待人工评审
Human decision|人工评审决定
Audit in progress|审查进行中
Target verified · Audit complete|目标已验证 · 审查完成
AutoVISA home|AutoVISA 首页
Navigation|导航
Workspace navigation|工作台导航
Main navigation|主导航
Toggle navigation|切换导航栏
Collapse navigation|收起导航栏
Expand navigation|展开导航栏
Current module|当前模块
Utilities|工具
A proof workspace for real-time systems.|面向实时系统的证明工作台。
Turn a scheduling claim into a graph of theorems and lemmas. Inspect each statement, develop its proof, and track the evidence.|将调度结论展开为定理与引理的依赖图，逐项核对陈述、构建证明并追踪证据。
Start a project|开始新项目
Continue last project|继续上次的项目
From available service to a deadline guarantee|从可用服务到截止时间保证
The available service lemma supports an open scheduling bridge. The deadline guarantee depends on proving that bridge.|可用服务引理为待证的调度桥梁提供依据。完成该桥梁的证明才能建立截止时间保证。
Deadline guarantee under DM scheduling|截止时间单调调度下的截止时间保证
Deadline guarantee|截止时间保证
Replay|重播
Replay proof graph animation|重播证明图动画
From service to completion|从可用服务到作业完成
Scheduling bridge|调度桥梁
Available service|可用服务
Workload bound|工作量上界
Execution budget|执行预算
Sporadic arrivals|偶发到达
New project|新建项目
Create project|创建项目
Create project manually|手动创建项目
Project name|项目名称
Project description|项目描述
Description (optional)|描述（可选）
Research projects|研究项目
Your projects|我的项目
Example project|示例项目
Import PDF|导入 PDF
Last checked|最近检查
Imported|已导入
Recent verification|最近验证
Verify a claim from a paper|验证论文中的结论
Import a real-time systems paper, locate its timing guarantee and check the formal claim in Rocq.|导入实时系统论文，定位其中的时序保证，再用 Rocq 检查形式命题。
Import a paper or start with a model and a proof target.|导入论文，或从系统模型与证明目标开始。
Import a paper or enter its model, assumptions and analysis.|导入论文，或填写模型、假设和分析方法。
Open example|打开示例
Example report|示例报告
Case study|案例
Example|示例
View open obligations|查看待证明义务
Inspect open obligations|检查待证明义务
Open project|打开项目
More actions|更多操作
Delete project|删除项目
Import document|导入文档
Import paper|导入论文
Review paper inputs|核对论文输入
Enter analysis inputs|填写分析输入
Enter manually|手动填写
Manual input|手动输入
Open manual input|打开手动输入
Choose paper PDF|选择论文 PDF
Choose a paper|选择论文
Choose a document|选择文档
Choose file|选择文件
PDF, DOCX, Markdown or plain text.|支持 PDF、DOCX、Markdown 和纯文本。
Add another document|添加其他文档
Add document|添加文档
Source document|来源文档
Document preview|文档预览
Paper reader|论文阅读器
Selectable paper text|可选取的论文文字
Paper|论文
PDF page|PDF 页面
Page zoom|页面缩放
Fit width|适应宽度
Previous page|上一页
Next page|下一页
Previous|上一步
Next|下一步
Zoom|缩放
Zoom in|放大
Zoom out|缩小
Loading original page…|正在加载原始页面…
Source text|来源文本
Proof inputs|证明输入
Model preparation|模型准备
Current model|当前模型
Processors, tasks, scheduling rules or assumptions…|处理器、任务、调度规则或假设…
Paper or manuscript|论文或文稿
Describe your model or add a manuscript.|描述你的模型或导入文稿。
Choose a paper or manuscript to continue.|请选择论文或文稿。
Describe system|描述系统
Model selector|模型选择器
Version history|版本历史
Automatic|自动识别
Extract from text|从文本提取
Extract from manuscript|从文稿提取
Manuscript|文稿
Confirm model|确认模型
Scheduling rules|调度规则
Apply|应用
Add document|添加文档
Description|手动描述
Rules|规则
Preview Markdown|预览 Markdown
Choose an analysis objective in the current model.|在当前模型中选择分析目标。
Methods & proof targets|分析方法与证明目标
Choose proof targets|选择证明目标
Analysis objective|分析目标
Confirm & continue|确认并继续
Reopen|重新编辑
Describe your system|描述你的系统
Processors, tasks, scheduling rules or assumptions…|描述处理器、任务、调度规则或假设…
You can also select a model without entering a description.|也可直接选择模型，无需先填写描述。
Model settings|模型设置
Choose rules|选择规则
Choose assumptions|选择假设
Model selection|模型选择
Edited · view source|已编辑 · 查看原文
Proof draft|证明草稿
Draft view|草稿视图
Draft|草稿
System model|系统模型
M · System model|M · 系统模型
Model|模型
Analysis|分析
A · Analysis|A · 分析
Analysis inputs|分析输入
Analysis method|分析方法
Claims|结论
Scope to review|待核对范围
Review scope|核对范围
Assumptions|假设
S · Assumptions|S · 假设
Premises|前提
Applicability condition|适用条件
System description|系统描述
Scheduler|调度器
Model assumption|模型假设
Analysis statement|分析陈述
Equation|公式
Algorithm|算法
Algorithm / code|算法／代码
Claim premise|结论前提
Theorem / lemma|定理／引理
Extract from paper|从论文提取
Extraction AI setup|配置提取模型
Extract draft|提取草稿
Retry extraction|重试提取
Extracting…|正在提取…
Extraction stopped.|提取已停止。
Extract the claim and its assumptions|提取结论及其假设
Extracting contributions and locating source passages…|正在提取论文贡献并定位原文…
Select passages manually|手动选取原文
Select a passage in the paper to add it to the draft.|在论文中选取段落，将其加入草稿。
Statement|陈述
Formula · LaTeX|公式 · LaTeX
Code or pseudocode|代码或伪代码
Code language|代码语言
text, python, pseudocode|例如 text、python、pseudocode
Formula checked|已核对公式
Transcription checked against the PDF|已对照 PDF 核对转录
Entry type|条目类型
Edit entry|编辑条目
Remove entry|移除条目
Add entry|添加条目
No entries yet.|暂无条目。
Review inputs|核对输入
Confirm reasoning inputs|确认推理输入
Confirm proof inputs|确认证明输入
Proof targets|证明目标
Proof target|证明目标
Target for this run|本次运行的目标
Target premises|目标前提
Add a theorem or lemma to Claims to start reasoning.|在「结论」中添加一条定理或引理以开始推理。
Choose strategy →|选择策略 →
Back to draft|返回草稿
Strategy|策略
Choose a reasoning strategy|选择推理策略
Reasoning strategy|推理策略
Bidirectional|双向推理
Bidirectional reasoning|双向推理
Forward reasoning|正向推理
Backward reasoning|反向推理
Forward|正向
Backward|反向
Alignment|对齐
Target coverage|目标覆盖
Premise support|前提支撑
Derive lemmas and decompose targets, then align the two results.|推导引理、拆解目标，再对齐两侧的结果。
Derive lemmas from the model and check which parts of each target they cover.|从模型推导引理，并检查它们覆盖了每个目标的哪些部分。
Decompose the targets and check which premises the sources support.|拆解目标，检查哪些前提有原文依据。
AI & skills|AI 与技能
AI setup|AI 配置
AI function|AI 功能
AI model|AI 模型
Agent instructions|智能体指令
Agent instructions for this run|本次运行的智能体指令
Skill instructions|技能指令
Skill from Resources|从资源库选择技能
Built-in skills|内置技能
Custom skills|自定义技能
Skills|技能
Published skills|已发布技能
New private skill|新建个人技能
Undo model change|撤销模型修改
Review model choices|核对模型选项
Local condition|局部条件
Some quotes could not be located.|部分引文无法定位。
The source changed. Extract again.|原文已变更，请重新提取。
The draft changed. Review new suggestions before merging.|草稿已修改，请先核对新增建议。
Private skills|个人技能
Resources views|资源视图
Extract paper contributions|提取论文贡献
Select proof targets|选择证明目标
Derive from model|从模型推导
Decompose the goal|拆解目标
Construct a proof|构造证明
Model fidelity|模型保真性
Goal coverage|目标覆盖
PDF extraction|PDF 提取
General agent|通用智能体
Expert audit · model|专家审查 · 模型
Expert audit · semantics|专家审查 · 语义
Expert audit · coverage|专家审查 · 覆盖范围
Scheduling models, lemmas and analysis theorems|调度模型、引理与分析定理
Match the model, discharge the premises, then check the proof and its dependencies in Rocq.|先核对模型是否匹配，再证明所需前提，最后在 Rocq 中检查证明及其依赖。
Single-processor DM|单处理器截止期单调调度（DM）
Integer time · Sporadic tasks · Preemptive scheduling|整数时间 · 零星任务 · 抢占式调度
Use defaults|使用默认值
Model connection|模型连接
Model service|模型服务
OpenAI connection|OpenAI 连接
Use your own OpenAI API key. It is cleared when you sign out or your session expires.|请填写你自己的 OpenAI API Key。退出登录或会话过期后，系统会清除密钥。
Open the current AutoVISA workspace again to continue.|请重新打开当前的 AutoVISA 工作台后继续。
The workspace could not load your account.|工作台无法加载你的账号。
The workspace could not load your projects.|工作台无法加载你的项目。
This workspace was updated in another tab. Reload before editing.|工作台已在另一个标签页更新，请刷新后再编辑。
The workspace has reached its storage limit.|工作台已达到存储上限。
The account has reached its PDF storage limit.|账号已达到 PDF 存储上限。
The workspace is busy. Try again shortly.|工作台正忙，请稍后重试。
The proof check waited too long in the queue. Try again shortly.|证明任务排队超时，请稍后重试。
This proof batch exceeded its time limit. Check a smaller target.|此批证明任务已超时，请选择范围更小的目标。
OpenAI settings|OpenAI 设置
Configure OpenAI|配置 OpenAI
API key|API 密钥
Enter your key|输入 API 密钥
Enter your OpenAI API key|输入 OpenAI API 密钥
Enter a replacement key|输入替换用的 API 密钥
Model ID|模型 ID
Available models|可用模型
List models|列出模型
Test model access|测试模型访问
Save connection|保存连接
Reasoning effort|推理强度
Organization and project|组织与项目
Organization ID (optional)|组织 ID（可选）
OpenAI project ID (optional)|OpenAI 项目 ID（可选）
Forget saved key|清除已保存的密钥
Apply setup|应用配置
Save setup|保存配置
Reasoning setup|推理配置
Start reasoning|开始推理
Start derivation|开始推导
Reasoning progress|推理进度
Reasoning complete|推理完成
Reasoning needs attention|推理需要处理
Reasoning runs|推理运行记录
Other runs|其他运行
Saved runs|已保存的运行
View inputs|查看输入
Open proof inputs|打开证明输入
Run inputs|运行输入
Open proof canvas|打开证明画布
Open proof canvas →|打开证明画布 →
Resume from this stage|从此阶段继续
Inputs prepared|输入已准备
Snapshot saved|快照已保存
Running|运行中
Waiting|等待中
Ready to resume|可继续
Interrupted|已中断
Complete|已完成
Paper run|论文运行
Canvas run|画布运行
Project canvas|项目画布
Full graph|完整图
Direct premises|直接前提
Dependency graph|依赖图
Find node…|查找节点…
Find node by ID or title|按 ID 或标题查找节点
All nodes|全部节点
Add node|添加节点
Add proof node|添加证明节点
Add the first node|添加首个节点
Auto layout|自动布局
Fit to view|适应视图
Fit visible nodes|适应可见节点
Show full graph|显示完整图
Show inspector|显示检查器
Collapse inspector|收起检查器
Toggle inspector focus|切换检查器焦点
Node inspector|节点检查器
Node type|节点类型
Node role|节点角色
Theorem|定理
Lemma|引理
Definition|定义
Assumption|假设
Open Obligation|待证明义务
Open obligation|待证明义务
Group|分组
Given|已给定
Confirmed|已确认
Needs confirmation|待确认
Verified|已验证
✓ Verified|✓ 已验证
Unchecked|未检查
Unreviewed|待审查
Matched|已匹配
Conditional|有条件
Gap|证明缺口
Gap identified|已发现缺口
Needs input|待补充
Proof tree|证明树
Proof path|证明路径
Proof tree and needs input|证明树与待补充项
Gaps and conditions|缺口与条件
What is needed|需要补充的内容
Awaiting formal proof|等待形式证明
No outstanding input requests.|没有待补充项。
No proof nodes yet.|暂无证明节点。
Recheck paper|回查论文
Rechecking paper…|正在回查论文…
Rechecking the paper for outstanding inputs|正在回查论文中的待补充项
Paper excerpt linked|已关联论文摘录
Paper evidence linked|已关联论文证据
Partial paper evidence|部分论文依据
No paper match · needs review|未匹配到原文 · 待核对
No supporting excerpt in the pages searched|已搜索页面中没有找到支持性摘录
Source review|原文核对
AI finding and paper passage|AI 发现与论文原文
Check against paper|对照论文检查
Reviewing…|正在核对…
AI supplement|AI 补充
Add evidence and resume|添加证据并继续
Add supporting lemma|添加支撑引理
Supplement this obligation|补充这项义务
Paper excerpt or model evidence|论文摘录或模型证据
Save evidence and resume|保存证据并继续
Paper source|论文原文
Paper references|论文引用
Source or page|来源或页码
No source locations attached|尚未关联原文位置
Confirm model assumption|确认模型假设
Confirm definition|确认定义
Confirmed model assumptions|已确认的模型假设
Add to the assumptions for this target?|是否加入该目标的假设？
Resolve obligation|解决证明义务
Review condition|核对适用条件
Prepare proof|准备证明
Edit statement|编辑陈述
Edit formal claim|编辑形式命题
Draft formalization|起草形式化陈述
Formal statement|形式命题
Formal statement · Rocq|形式命题 · Rocq
Formal statement (Rocq, optional)|形式命题（Rocq，可选）
Formal proposition · Rocq|形式命题 · Rocq
Formal statement & assumptions|形式命题与假设
Formal context|形式上下文
Proof script|证明脚本
Proof script · optional|证明脚本 · 可选
Proposed Rocq proof|建议的 Rocq 证明
Prove all|检查整条证明
Resume proof|继续证明
Target verification|目标验证
Verified proof obligations|已验证的证明义务
Ready to check|可以检查
Waiting for input|等待补充输入
Proof incomplete|证明尚未完成
Proof service unavailable|证明服务不可用
Checker error|检查器错误
Reviewing sources|核对论文原文
Reading paper and checking evidence|正在阅读论文并核对证据
Starting checks|正在启动检查
Checking|正在检查
Checking…|正在检查…
Target verified|目标已验证
Target review|目标评审
Target review record|目标评审记录
Review history|评审历史
Review note|评审备注
Submit verified target|提交已验证目标
Return for revision|退回修改
Revise and recheck|修改并复查
Approve version|批准该版本
Reviewer|评审人
Submitted versions|已提交版本
View Rocq receipt|查看 Rocq 回执
Proof evidence|证明证据
Source evidence|来源证据
Rocq evidence|Rocq 证据
Checker log|检查日志
Checker evidence|检查证据
Kernel assumptions|内核假设
Exact Rocq theorem|Rocq 定理原文
Rocq proposition|Rocq 命题
Evidence|证据
Evidence & usage|证据与用量
Tasks|任务
Task|任务
Proposals|提案
History|历史
Diagnostics|诊断
Agent|智能体
Undo accepted change|撤销已接受的修改
Redo accepted change|重做已接受的修改
Alternative route|备选路线
Joint premises|联合前提
Inference route|推理路线
Dependency|依赖
Run|运行
Run details|运行详情
Run details ↗|运行详情 ↗
Run overview|运行概览
Verification target|验证目标
Verification in progress|验证进行中
Verification error|验证出错
Main theorem proved|主定理已证明
Main theorem unproved|主定理尚未证明
Awaiting proof|等待证明
Analysis IR|分析中间表示
Certificate replay|证书复核
Published claim verified|已验证论文结论
Certificate check failed|证书检查失败
Open certificate report|打开证书报告
Paper matched to a published certificate|论文与已发布证书匹配
Replaying the POET certificate in Rocq|正在用 Rocq 复核 POET 证书
Checking the proof and imported dependencies|正在检查证明和导入的依赖
General|通用
Appearance|外观
Follow system|跟随系统
Light|浅色
Dark|深色
Proof tools|证明工具
Proof tool|证明工具
Environment|环境
Not configured|未配置
Not pinned|未固定版本
Version|版本
Version pin|版本固定
Pinned|已固定
Checking proof tools…|正在检查证明工具…
Could not read proof tool status.|无法读取证明工具状态。
Start the AutoVISA server to check proof tools.|启动 AutoVISA 服务后即可检查证明工具。
Minimal proof passed|最小证明通过
Tool check failed|工具检查失败
Prosa import and proof passed|Prosa 导入及最小证明通过
Prosa import exceeded the sandbox memory limit|Prosa 导入超出沙箱内存限制
Proof libraries|证明库
Model templates|模型模板
View proof libraries|查看证明库
Open derivation →|打开推导 →
Inspect derivation →|检查推导 →
Inspect derivation|检查推导
Reading saved evidence…|正在读取已保存的证据…
Reading proof status…|正在读取证明状态…
Preparing confirmed inputs…|正在准备已确认的输入…
Inputs ready|输入已就绪
Confirmed inputs are ready.|已确认的输入已就绪。
Model and assumptions|模型与假设
Proof route|证明路线
Prosa reuse|复用 Prosa
Prefer Prosa reuse|优先复用 Prosa
Independent|独立证明
Open source|打开原文
Source|来源
Sources|来源
Source passages|来源摘录
Source inputs|来源输入
Source statements|来源陈述
Review details|审查详情
Export .md|导出 .md
Download IR|下载中间表示
Review regions|核对选区
Select region|框选区域
Undo last box|撤销上个框
Extract from selected regions|从所选区域提取
Extract with model|用模型提取
MSA field|MSA 字段
Review and edit Markdown / LaTeX|核对并编辑 Markdown／LaTeX
Apply to MSA|应用到 MSA
Confirm MSA|确认 MSA
No text yet.|暂无文本。
Loading settings…|正在加载设置…
Loading…|正在加载…
Retry preparation|重试准备
Retry check|重试检查
Retry|重试
Cancel|取消
Close|关闭
Done|完成
Back|返回
Save|保存
Apply|应用
Delete|删除
Edit|编辑
Edit source|编辑源文本
Preview|预览
Details|详情
Open|打开
Report|报告
Type|类型
Title (optional)|标题（可选）
Name|名称
Status|状态
Confirm|确认
Remove|移除
Reject|拒绝
Accept|接受
Inputs|输入
Input method|输入方式
Create & import paper|创建项目并导入论文
Starting point|项目起点
Import a paper|导入论文
Use a research paper as your source.|以研究论文为原始资料。
Start manually|手动创建
Enter your model and proof target.|填写系统模型和证明目标。
Paper PDF|论文 PDF
Drop your paper here|将论文拖到这里
PDF with selectable text|文字可选中的 PDF
Change file|更换文件
Browse files|浏览文件
e.g. Sporadic task analysis|例如：零星任务分析
A project with this name already exists.|此项目名称已存在。
Enter a project name.|请输入项目名称。
Choose one PDF file.|请选择一个 PDF 文件。
Choose a PDF file.|请选择 PDF 文件。
Choose a paper PDF to continue.|请选择论文 PDF 后继续。
Could not import the paper.|无法导入论文。
Could not read this document.|无法读取此文档。
No readable text in this document.|此文档中没有可读取的文字。
Could not read this PDF. Choose a readable digital copy.|无法读取此 PDF。请选择可读取的数字版。
Could not read the original PDF.|无法读取原始 PDF。
Unlock this PDF first.|请先解除 PDF 的加密保护。
Choose a file smaller than 32 MB.|请选择小于 32 MB 的文件。
This file has no Word document body.|此文件中没有 Word 文档正文。
The Word document contains unreadable XML.|Word 文档包含无法读取的 XML。
Save the text as UTF-8 and choose it again.|请将文本另存为 UTF-8 编码后重新选择。
Choose PDF, Markdown, TXT or DOCX.|请选择 PDF、Markdown、TXT 或 DOCX。
Original PDF unavailable. Showing saved page text.|原始 PDF 不可用，正在显示已保存的页面文字。
PDF preview unavailable. Showing saved page text.|PDF 预览不可用，正在显示已保存的页面文字。
Choose this PDF again to view its original pages. Saved excerpts are available below.|请重新选择该 PDF 以查看原始页面。下方仍可查看已保存的摘录。
Original page unavailable. Open the source text below to read the excerpt.|原始页面不可用。请打开下方来源文本查看摘录。
Reimport the original PDF to run extraction.|请重新导入原始 PDF 后再提取。
Deleting project…|正在删除项目…
Project deletion was not confirmed by the local service.|本地服务未确认删除项目。
You can retry deletion.|可以重试删除。
This permanently deletes the project’s imported copies, drafts, runs, proof evidence, audit results and logs.|此操作会永久删除项目中的导入副本、草稿、运行记录、证明证据、审计结果和日志。
Replace the current editable MSA draft?|是否替换当前可编辑的 MSA 草稿？
Remove this entry from the draft?|是否从草稿中移除这条内容？
Review MSA draft|核对 MSA 草稿
Discard draft|放弃草稿
Resume input draft|继续编辑输入草稿
Inspect inputs|检查输入
Revise inputs|修订输入
No assumptions recorded separately.|没有单独记录的假设。
Select a passage containing text.|请选择一段包含文字的内容。
Reading the selected regions…|正在读取选中的区域…
The model found no supported content for this field.|模型未在选区中找到支持此字段的内容。
The source document changed. Reopen the region review.|来源文档已变化，请重新打开选区核对。
Add to draft|加入草稿
Review suggestion|核对建议
Save changes|保存修改
Accept suggestion|接受建议
Accept all|全部接受
Review & accept|核对并接受
Review the suggested additions below.|请核对下方建议添加的内容。
No new source-linked suggestions.|没有新的原文关联建议。
Extraction failed.|提取失败。
Enter the statement, formula or code.|请输入陈述、公式或代码。
Check the LaTeX before confirming the transcription.|请先核对 LaTeX，再确认转录。
Enter a single language name.|请输入一个语言名称。
Configure a model connection to extract from this paper.|请先配置模型连接，再从论文提取。
Storage is full. Changes are available in this tab only.|浏览器存储已满，修改仅在当前标签页中可用。
Browser storage is full. Free space and resume.|浏览器存储已满，请释放空间后继续。
Browser storage is full. Choose a shorter document or enter inputs manually.|浏览器存储已满，请选择较短的文档或手动填写。
The run could not be saved in this browser.|无法在此浏览器中保存运行记录。
This change is available in this tab only.|此修改仅在当前标签页可用。
This run is active in another tab.|此运行已在另一个标签页中进行。
Go directly to the proof canvas|直接打开证明画布
Loading model and Resources…|正在加载模型和资源…
Reasoning stages|推理阶段
Configure AI & skills →|配置 AI 与技能 →
List available models|列出可用模型
Retry connection|重试连接
Choose an AI model.|请选择 AI 模型。
Choose a model from the AI model field.|请在 AI 模型字段中选择一个模型。
In progress|进行中
Needs review|待核对
Input preparation needs attention|输入准备需要处理
Ready for derivation|可以开始推导
Preparing confirmed inputs|正在准备已确认的输入
Open derivation|打开推导
Derivation interrupted.|推导已中断。
This result belongs to another input version.|此结果属于另一个输入版本。
IR unavailable. Retry from the frozen inputs.|分析中间表示不可用，请从冻结的输入重试。
Saved IR belongs to a different run.|已保存的分析中间表示属于另一次运行。
Searching the local catalog and reading the frozen MSA…|正在搜索本地索引并读取冻结的 MSA…
View verification|查看验证
View run|查看运行
Open run record|打开运行记录
Open inputs|打开输入
Run diagnostic|运行诊断
Review current target|核对当前目标
Inspect reviews and remaining work|查看审查和剩余工作
Construct and review the argument|构建并审查论证
Draft proof|起草证明
Proof status|证明状态
Main theorem|主定理
Not checked|尚未检查
Not run|尚未运行
Awaiting claim|等待结论
Report available|报告已就绪
Source unavailable.|原文不可用。
Exact passage unavailable.|无法定位确切摘录。
Select or add a node to inspect its statement.|选择或添加节点，即可查看其陈述。
Statement pending|等待输入陈述
No direct conclusions depend on this node.|没有直接结论依赖此节点。
Dashed arrows are premises on alternative proof routes.|虚线箭头表示备选证明路线的前提。
Resize inspector|调整检查器宽度
Add inference route|添加推理路线
Accept proposal|接受提案
Preview proposal|预览提案
Proposal diff|提案差异
Propose deleting node|提出删除节点
Remove node and its dependencies|移除节点及其依赖
Open verification report|打开验证报告
Export graph JSON|导出证明图 JSON
Review run candidates|核对运行候选项
No published lemma candidates in this run.|此运行没有已发布的候选引理。
Loading the published derivation…|正在加载已发布的推导…
Checked Rocq source|已检查的 Rocq 源码
View checked .v|查看已检查的 .v 文件
Loading receipt…|正在加载回执…
Download .v|下载 .v 文件
Copy source|复制源码
Copied|已复制
Copy unavailable. Use Download .v.|无法复制，请使用「下载 .v 文件」。
Supply common-period evidence|提供共同周期的证据
Create supremum variant|创建上确界变体
Original counterexample verified|原反例已验证
Awaiting review|等待评审
Returned for revision|已退回修改
Verified · ready to submit|已验证 · 可提交
Verification required|需要先验证
Open review record|打开评审记录
Save and recheck|保存并重新检查
Enter the target and formal statement.|请输入目标及其形式命题。
Change the returned item before rechecking.|请先修改被退回的条目，再重新检查。
Reload the changed graph before reviewing it.|证明图已变化，请重新加载后再评审。
Resolve the outstanding obligations on the canvas before submitting.|请先解决画布上的待证明义务，再提交评审。
The checker verifies this proposition. Its connection to the parent remains a separate obligation.|检查器会验证此命题。它与上层结论的关系仍是一项独立义务。
Lemma title|引理标题
Obligation|义务
Model, assumptions and formal target|模型、假设及形式目标
Attach and resume|关联后继续
Used by|使用方
Reviewed AI evidence|已核对的 AI 证据
Manual evidence|人工证据
Waiting for AI response|正在等待 AI 响应
Waiting for AI to draft evidence from the model and direct premises…|正在等待 AI 根据模型和直接前提起草证据…
AI draft ready. Review the evidence before saving.|AI 草稿已就绪，请在保存前核对证据。
Retry AI supplement|重试 AI 补充
The model changed. Reopen the current obligation.|模型已变化，请重新打开当前义务。
The model returned an incomplete suggestion.|模型返回的建议不完整。
The model returned an unreadable source review.|模型返回了无法读取的原文核对结果。
The paper has no readable text for source search. Add evidence from the original manually.|此论文没有可供搜索的文字，请对照原文手动添加证据。
Paper evidence could not be saved. Reload the canvas before retrying.|无法保存论文证据，请重新加载画布后重试。
Another tab updated this graph. Reload before retrying.|另一个标签页已更新此图，请重新加载后重试。
Another tab updated this graph. Reload before editing.|另一个标签页已更新此图，请重新加载后再编辑。
Graph changed. Reload before retrying.|证明图已变化，请重新加载后重试。
Model omitted this obligation. Retry source review.|模型遗漏了这项义务，请重试原文核对。
The proof has changed. Reopen this obligation to review its current premises.|证明已变化，请重新打开此义务查看当前前提。
Source review is running. Save when it finishes.|正在核对原文，请等待完成后再保存。
Evidence could not be saved. Reopen this obligation and retry.|无法保存证据，请重新打开此义务后重试。
Could not save this revision. Reload and retry.|无法保存此修订，请重新加载后重试。
Could not save the new premise.|无法保存新增前提。
Model input recorded. Check the remaining proof obligation.|已记录模型输入，请检查剩余证明义务。
Link a lemma that bridges these premises to the conclusion.|请关联一条能由这些前提推出结论的引理。
Identify the condition and derive it from the selected model.|请确定该条件，并从所选模型推导出它。
Source reference|来源引用
Found in paper|已在论文中找到
Loading skills…|正在加载技能…
Loading Resources…|正在加载资源…
New skill|新建技能
Default skill|默认技能
Copy skill|复制技能
View instructions|查看指令
Instructions|指令
Project → AI setup|项目 → AI 配置
Proof → Proof settings|证明 → 证明设置
Expert audit → Audit settings|专家审查 → 审查设置
Read & extract → Extraction AI setup|阅读与提取 → 提取 AI 配置
Derivation → Reasoning setup|推导 → 推理配置
Delete skill?|删除此技能？
No project selections found in this browser|当前浏览器的项目尚未选用此技能
Enter a name, stage and instructions.|请填写技能名称、阶段和指令。
This skill changed or is read-only. Reopen it or save a copy.|技能已更新或为只读。请重新打开或另存为副本。
Choose a custom skill from Resources.|请在资源页选择自定义技能。
This skill has changed. Reopen it before deleting.|技能已更新，请重新打开后再删除。
Edit skill|编辑技能
Edit or try skill|编辑或试用技能
Try skill|试用技能
Make a copy|创建副本
Delete skill…|删除技能…
Delete skill|删除技能
Existing selections keep their saved versions. This skill will disappear from the library and from new selections.|历史选择仍关联已保存的版本。该技能会从技能库和新选项中移除。
Configure|配置
Default workflow|默认工作流
Compare alignment|比较对齐
Save skill|保存技能
Save skill & keep alignment|保存技能并保留对齐结果
Instructions · Markdown|指令 · Markdown
Example (optional)|示例（可选）
Method and acceptance|方法与验收
When to use|适用场景
Procedure|步骤
Completion criteria|完成标准
Try on a saved run|在已保存的运行上试用
Compare against|对比版本
Describe how the agent should approach this task.|描述智能体应如何处理此任务。
Choose a run with confirmed inputs.|请选择输入已确认的运行。
Open a run with a saved detailed graph.|请打开已有详细推导图的运行。
Preview ready.|预览已就绪。
Parent record unavailable.|父记录不可用。
Replace or reset the unavailable skill before saving.|请替换或重置不可用的技能后再保存。
Could not save this setup in browser storage.|无法将此配置保存到浏览器。
Project settings could not be read. Reopen Resources to retry.|无法读取项目设置，请重新打开资源页重试。
Project selections changed. Review the updated list before deleting.|项目选择已变化，请先核对更新后的列表，再删除。
Evidence and settings|证据与设置
Audit rounds|审计轮次
Earlier audit|较早的审计
Reload status|重新加载状态
Revise derivation|修订推导
No proof or audit attempts yet.|暂无证明或审计记录。
Theorems, lemmas & dependencies|定理、引理与依赖
Derivation edition|推导版本
No local evidence saved for this edition.|此版本尚未保存本地证据。
Historical check. The recorded child question was not passed to the model.|此为历史检查，记录的子问题当时未传给模型。
Step context|步骤上下文
Forward lemma dependencies|正向引理依赖
Unlinked goals|未关联目标
Subgoal|子目标
Backward goal|反向目标
Backward obligation|反向义务
Goal connections|目标连接
Forward lemmas|正向引理
All backward steps|全部反向步骤
No corresponding steps found.|未找到对应步骤。
No forward lemma is linked to this goal.|此目标尚未关联正向引理。
No recorded cross-graph match for this step.|此步骤没有跨图匹配记录。
Preparing and checking local obligations…|正在准备并检查本地证明义务…
Continue this obligation|继续处理此义务
Theorem used|引用的定理
Calculations|推算
Outstanding conditions|未满足的条件
Direct goal dependencies|目标的直接依赖
Filter alignment routes|筛选对齐路线
Diagram layout|图布局
Steps in reading order|按阅读顺序排列的步骤
View run overview ↓|查看运行概览 ↓
Graph|图
Outline|大纲
Workflow|工作流
Artifacts|工件
All artifacts|全部工件
Artifact|工件
Find an artifact|查找工件
Clear search|清除搜索
Stage|阶段
Stage outputs|阶段输出
Outputs|输出
Focus|聚焦
Verification view|验证视图
Verification workflow|验证流程
Certificate progress|证书检查进度
Checking certificate…|正在检查证书…
Checking whether this PDF has a published certificate…|正在检查此 PDF 是否有已发布的证书…
Run certificate check again|重跑证书检查
Re-import the original PDF to check the certificate again.|请重新导入原始 PDF 以重跑证书检查。
Draft analysis inputs from a source document.|从来源文档生成分析输入草稿。
Restart the local AutoVISA service to enable OpenAI settings.|请重启本地 AutoVISA 服务以启用 OpenAI 设置。
Local service unavailable.|本地服务不可用。
Proof service unavailable.|证明服务不可用。
Key available for this service session.|此服务会话已可使用密钥。
Key saved with Windows encryption.|密钥已通过 Windows 加密保存。
Using the OPENAI_API_KEY environment variable.|正在使用 OPENAI_API_KEY 环境变量。
No key configured.|尚未配置密钥。
Saved key removed.|已移除保存的密钥。
Connection saved.|连接已保存。
AI connection|AI 连接
AI settings|AI 设置
Configure AI|配置 AI
AI provider|AI 服务商
Custom compatible API|自定义兼容接口
API base URL|API 基础地址
API protocol|接口协议
Use your own API key for the selected provider. It is cleared when you sign out or your session expires.|请使用所选服务商的 API 密钥。退出登录或会话过期时会清除密钥。
Enter your API key|请输入 API 密钥
Use a compatible API. Hosted sites require the administrator to enable its base URL.|请使用兼容接口。线上网站需要管理员预先启用该接口地址。
Use a key issued by the selected provider. PDF and image support depends on the model.|请使用所选服务商签发的密钥。PDF 和图片支持取决于模型。
Configure an AI provider API key first.|请先配置 AI 服务商的 API 密钥。
Enter a valid API model ID.|请输入有效的模型 ID。
The AI provider does not support the request origin region.|AI 服务商不支持请求来源地区。
This API base URL must be enabled by the site administrator.|此接口地址需要网站管理员预先启用。

The request failed. Please retry.|请求失败，请重试。
Configure an OpenAI API key first.|请先配置 OpenAI API 密钥。
Enter a valid OpenAI API model ID.|请输入有效的 OpenAI API 模型 ID。
Choose a reasoning effort.|请选择推理强度。
Check the organization and project IDs.|请核对组织和项目 ID。
Check the API key.|请检查 API 密钥。
Check project permissions and model access.|请检查项目权限与模型访问权限。
Check the API model ID.|请检查 API 模型 ID。
Check OpenAI quota or retry later.|请检查 OpenAI 配额或稍后重试。
Check model support, reasoning effort and document size.|请检查模型支持情况、推理强度和文档大小。
Timed out while receiving the model result.|接收模型结果时超时。
The connection closed while receiving the model result. Retry when the connection is stable.|接收模型结果时连接断开，请在连接稳定后重试。
The model did not complete the requested analysis.|模型未完成所请求的分析。
The model returned no structured analysis.|模型没有返回结构化分析结果。
OpenAI returned no readable MSA draft.|OpenAI 未返回可读取的 MSA 草稿。
Unknown action.|本地服务不支持此操作。
Supply a Rocq proposition, without a declaration, in Formal statement.|请在「形式命题」中填写 Rocq 命题正文。
Invalid proof snapshot.|证明快照无效。
Invalid proof node.|证明节点无效。
Unknown premise.|无法识别该前提。
Invalid alternative group.|备选前提组无效。
Select an obligation in this target.|请选择此目标下的一项证明义务。
Kernel replay failed.|Rocq 内核复核失败。
Proof snapshot too large.|证明快照过大。
Receipt not found.|未找到检查回执。
Review record not found.|未找到评审记录。
Enter the reviewer name.|请输入评审人姓名。
Choose the affected obligation and explain the requested change.|请选择受影响的义务，并说明请求修改的内容。
Connection reset|连接已重置
Connection refused|连接被拒绝
DNS lookup failed|DNS 查询失败
Connection timed out|连接超时
Connection closed by the remote endpoint|远程端点关闭了连接
Request timed out|请求超时
Network or TLS connection failed|网络或 TLS 连接失败
Failed to fetch|无法连接服务
Connection failed.|连接失败。
OpenAI returned an unreadable stream event.|OpenAI 返回了无法读取的流式事件。
The draft has an invalid section.|草稿包含无效的章节。
An MSA statement was empty.|有一条 MSA 陈述为空。
Choose a document with readable text.|请选择具有可读文本的文档。
Choose a valid PDF.|请选择有效的 PDF。
Choose valid PDF regions and one input field.|请选择有效的 PDF 选区和一个输入字段。
The model did not complete the region extraction. Retry with a smaller selection.|模型未完成选区提取，请缩小选区后重试。
The model returned no readable region extraction.|模型未返回可读取的选区提取结果。
OpenAI did not complete the draft. Review the model settings or choose a smaller document.|OpenAI 未完成草稿，请核对模型设置或选择较小的文档。
No MSA statements found. Choose another document or enter the fields manually.|未找到 MSA 陈述，请选择其他文档或手动填写。
Agent instructions must contain at most 8,000 characters.|智能体指令最多可包含 8,000 个字符。
The selected skill revision is unavailable. Choose another skill in AI setup.|所选技能版本不可用，请在 AI 配置中选择其他技能。
Could not read Windows proxy settings. Check the system proxy and retry.|无法读取 Windows 代理设置，请检查系统代理后重试。
The configured HTTPS proxy address is invalid.|已配置的 HTTPS 代理地址无效。
This local runner supports simple introduction, application, case and arithmetic tactics. Supply a supported proof script or leave it blank for automatic search.|本地检查器支持简单的引入、应用、分类讨论和算术策略。请填写受支持的证明脚本，或留空以进行自动搜索。
Verify the current target and resolve its conditions before submitting it.|请先验证当前目标并解决其条件，再提交评审。
This exact target version has already been submitted.|此目标版本已提交。
Submit this verified version before recording a decision.|请先提交已验证的版本，再记录评审决定。
Revise the returned item and recheck it before resubmission.|请先修改被退回的条目并重新检查，再提交。
The review changed. Reopen it to see the latest decision.|评审已变化，请重新打开以查看最新决定。
Review link expired or belongs to another node.|评审链接已过期，或属于另一个节点。
Unsupported proof operation.|不支持此证明操作。
Selected model|所选模型
Selected goal|所选目标
Model snapshot|模型快照
Scope & assumptions|适用范围与假设
Target statement|目标陈述
Source map|来源映射
Context v2|上下文 v2
General lemmas|通用引理
Claim graph|结论图
Bound candidates|上界候选项
Goal tree|目标树
Open obligations|待证明义务
Required premises|必要前提
Forward claims|正向结论
Backward obligations|反向义务
Correspondence map|对应关系图
Gap list|缺口清单
Scope checks|范围核对
Bridge construction|构建桥梁
Scheduling semantics|调度语义
Bridge candidate|桥梁候选项
Impact map|影响图
Proof assembly|组装证明
Claims and bridge lemmas|结论与桥梁引理
Allowed library resources|可用的库资源
Proof plan|证明计划
Rocq source|Rocq 源码
Library references|库引用
Proof checking|证明检查
Proof files|证明文件
Versioned environment|带版本的环境
Goal status|目标状态
Assumption audit|假设审计
Formalization, context & source|形式化、上下文及来源
Symbols and interpretation|符号与解释
Applies to|适用于
Open record|打开记录
View evidence|查看证据
View run overview|查看运行概览
Create a revision|创建修订
Compare latest revision|比较最新修订
Propose a revision|提出修订
Back to workflow|返回工作流
Inspect forward claims|检查正向结论
Compare claims|比较结论
Inspect bridge|检查桥梁
Explore example route|浏览示例路线
Select model|选择模型
Change model|更改模型
Open example model|打开示例模型
Source fingerprints|来源指纹
Prosa component|Prosa 组件
Prosa interface|Prosa 接口
Prosa matches|Prosa 匹配项
No candidates found.|未找到候选项。
Change the time domain?|是否修改时间域？
Keep paper scope|保留论文范围
Apply restriction|应用限制
Revision note|修订说明
Revision note (optional)|修订说明（可选）
Frozen MSA|已冻结的 MSA
Route|路线
Verification reports|验证报告
No runs recorded yet.|尚无运行记录。
Confirmed target|已确认的目标
Current record|当前记录
All assumptions|全部假设
Formula scratchpad|公式草稿板
LaTeX source|LaTeX 源码
Reuse requirements|复用条件
No Rocq source yet|暂无 Rocq 源码
No checker output yet|暂无检查器输出
Selected run records|所选运行记录
AutoVISA research workspace|AutoVISA 研究工作台
Mobile navigation|移动端导航
Workspace views|工作台视图
Derivation workflow|推导工作流
Selected stage and its artifacts|所选阶段及其工件
Artifact views|工件视图
Name or stage|名称或阶段
Markdown|Markdown
Natural language|自然语言陈述
Mathematical statement|数学陈述
Dependencies|依赖关系
Variables|变量
No statement recorded.|尚未记录陈述。
No formula recorded.|尚未记录公式。
No incoming dependencies.|没有直接前提。
No variables recorded.|尚未记录变量。
No additional assumptions.|没有额外假设。
Rocq proof code|Rocq 证明代码
Checker diagnostics|检查器诊断
Open run proof tools|打开运行证明工具
Proof attempts|证明尝试
No attempts recorded.|暂无尝试记录。
Waiting for direct premises.|正在等待直接前提。
No kernel receipt for this node in the current target.|该节点在当前目标下暂无内核回执。
Node conversation|节点对话
Reason about lemma|推理引理
Construct statement|构造陈述
Find dependencies|查找依赖
Decompose lemma|拆解引理
Formalize|形式化
Generate proof|生成证明
Repair proof|修复证明
Review alignment|核对对齐
Message|消息
Ask about this lemma…|提问这条引理…
Send to agent|发送给智能体
Source references|来源引用
Verification results|验证结果
Alignment review|对齐审查
Version history|版本历史
Open run history|打开运行历史
No source linked.|尚未关联来源。
No tasks have been started.|暂无已启动的任务。
No recorded task errors.|没有已记录的任务错误。
No proposals to review.|暂无待审查提案。
Transcription checked|转录已核对
Check transcription|核对转录
No matching artifacts|未找到匹配的工件
Saved page text|已保存的页面文本
Start|开始
Run reasoning|运行推理
Reading…|正在读取…
Published|已发布
Proof strategy|证明策略
Review & export|审查与导出
Active run|当前运行
Add model input|添加模型输入
Model inputs|模型输入
Proof obligations|证明义务
Expand|展开
Collapse|收起
Paper imported|论文已导入
Ready to extract draft|可提取草稿
Review claim and assumptions|核对结论与假设
Verify formal claim|验证形式命题
Create a project to begin a proof graph.|创建项目以开始构建证明图。
Findings to review|待核对的发现
Inspect and check route|检查并验证路线
Continue obligation|继续处理义务
Review check result|查看检查结果
Check local obligations|检查局部证明义务
Check interpretation|核对解释
Check environment|检查环境
Load saved setup|加载已保存的配置
Continue to reasoning|继续推理
Save and continue|保存并继续
View blocker|查看阻塞原因
No saved derivation yet.|暂无已保存的推导。
No saved runs|暂无已保存的运行
No recorded link.|暂无关联记录。
No submissions yet.|暂无提交记录。
No matching node.|没有匹配的节点。
Resources library|资源库
Review coverage|检查覆盖范围
Open route and sources →|打开路线与原文 →
Show model inputs|显示模型输入
Confirm and continue|确认并继续
PDF region selection|PDF 区域框选
Stop selecting|结束框选
Drag a box around the content to extract.|拖出矩形框以选取需要提取的内容。
Choose Select region to draw a box on a page.|点击「框选区域」，然后在页面上拖出矩形框。
Only the boxes shown below will be sent to your configured OpenAI model.|系统只会向你配置的 OpenAI 模型发送下方显示的选区。
`.trim().split('\n').map(line => line.split('|')));

  // These older workbenches ship with Simplified Chinese source labels.
  const legacyEnglish = new Map(`
autoRTA · MSA 工作台|autoRTA · MSA workspace
autoRTA · 来源核对工作台|autoRTA · Source review workspace
autoRTA · 双向推导工作区|autoRTA · Bidirectional reasoning
autoRTA · 父子运行比较|autoRTA · Parent and child run comparison
autoRTA / 语义与证明|autoRTA / Semantics and proof
MSA 工作台|MSA workspace
分析与证明工作台|Analysis and proof workspace
把模型、分析方法和目标变成可核对、可追溯的证明输入。|Turn the model, analysis method and target into traceable proof inputs.
论文案例工作台 ↗|Paper case workspace ↗
进入通用 MSA 工作台 →|Open the general MSA workspace →
开始一个分析|Start an analysis
手工填写，或导入已有 MSA。PDF 可先导入并核对原文，再填写语义条目。|Enter inputs manually or import an existing MSA. You can also import a PDF and review the source before entering the semantic fields.
空白 MSA|Blank MSA
导入 MSA JSON|Import MSA JSON
导入数字版 PDF|Import digital PDF
项目与历史|Projects and history
输入你的 MSA|Enter your MSA
从空白项目开始，或打开一个现有项目。|Start with a blank project or open an existing one.
论文来源核对|Paper source review
页码|Page number
查看页面|View page
引用到条目|Cite in entry
引用选中文字|Cite selected text
论文原文|Original paper text
PDF 原始页面|Original PDF page
选择下方原文中的文字并添加引用；公式和排版请对照右侧页图。|Select source text to add a citation, and use the page image to check equations and layout.
本地保存原始输入、修订、冻结上下文与检查证据。已核对、已映射和已证明是不同状态。|Source inputs, revisions, frozen contexts and check evidence are stored locally. Reviewed, mapped and proved are separate states.
正在打开本地项目…|Opening local projects…
正在读取冻结上下文…|Loading the frozen context…
正在读取可比较版本…|Loading comparable versions…
01 导入论文|01 Import paper
02 核对与冻结|02 Review and freeze
03 双向推导|03 Bidirectional reasoning
● 本机存储|● Local storage
导入 / 新建|Import or create
导入论文 / 新建核对项目|Import paper or create a review project
选择论文或已有草稿|Choose a paper or an existing draft
选择 PDF 文件|Choose a PDF file
已有语义草稿|Existing semantic draft
导入并提取|Import and extract
从草稿创建|Create from draft
核对原文、修订字段，再选择需要独立证明的目标。|Review the source and fields, then choose a target to prove.
新建核对项目|Create a review project
原文对照|Source comparison
原文引用、核对意见与所有修订会一同保留。|Citations, review notes and revisions are retained together.
确认并保存修订|Confirm and save revision
修订历史|Revision history
返回最新修订|Return to the latest revision
确认具体变更|Confirm the specific changes
预览冻结上下文 →|Preview frozen context →
运行双向推导 →|Run bidirectional reasoning →
模型与目标|Model and targets
从分析定义，走向证明义务|From analysis definitions to proof obligations
同一上下文，两个独立方向|Two independent directions in one context
从接受轨迹推出可用事实，从目标拆出充分义务，再检查二者的连接。|Derive facts from accepted inputs, decompose the goal into sufficient obligations, then check how they connect.
已保存运行|Saved runs
路线与开放义务|Routes and open obligations
推导图与路线|Derivation graph and routes
双向推导图|Bidirectional derivation graph
对齐关系|Alignment
核对对齐与实例化|Review alignment and instantiation
选择节点查看详情|Select a node to inspect details
推导与证明|Reasoning and proof
运行比较|Run comparison
父运行路线版本|Parent run route version
子运行路线版本|Child run route version
已保存比较|Saved comparisons
生成并保存比较 →|Generate and save comparison →
暂无比较|No comparisons yet
这次修订，改变了什么|What changed in this revision
证明与义务|Proofs and obligations
证明证据与开放义务|Proof evidence and open obligations
预算与用量|Budget and usage
反馈与修订 ↓|Feedback and revisions ↓
修改意见|Revision feedback
形成修订提案 →|Create a revision proposal →
核对 / 修订说明|Review or revision notes
目标未证明|Target unproved
当前修改尚未保存。是否放弃这些修改？|Discard the unsaved changes?
`.trim().split('\n').map(line => line.split('|')));

  const runStatuses = {
    pending:'待处理', confirmed:'已确认', excluded:'已排除', registered:'已登记',
    ready:'已就绪', running:'运行中', completed:'已完成', failed:'失败', error:'出错',
    blocked:'已阻塞', interrupted:'已中断', mapped:'已映射', partial:'部分完成',
    proved:'已证明', unproved:'尚未证明', verified:'已验证', unchecked:'未检查',
    open:'待解决', checked:'已检查', approved:'已批准', rejected:'已拒绝',
    not_run:'尚未运行', unsupported:'不支持', waiting:'等待中', attention:'需要处理'
  };
  const patterns = [
    [/^More actions for (.+)$/, name => '「'+name+'」的更多操作'],
    [/^(.+?) · (Built-in|Custom) · v(\d+)$/, (where, kind, version) =>
      translate(where)+' · '+(kind==='Built-in'?'内置':'自定义')+' · v'+version],
    [/^Remove (.+) from Resources\?$/, name => '从资源库移除「'+name+'」？'],
    [/^Used by (\d+) projects? in this browser$/, n => '当前浏览器有 '+n+' 个项目使用此技能'],
    [/^Trial input · (.+) · v(\d+)$/, (run, version) => '试用输入 · '+run+' · v'+version],
    [/^Trying (.+)…$/, phase => '正在试用 · '+translate(phase)+'…'],
    [/^状态[：:]\s*([a-z_]+)$/i, state => '状态：'+(runStatuses[state.toLowerCase()]||state)],
    [/^(.+? · )([a-z_]+)(?: · ([a-z_]+))?$/, (prefix, first, second) =>
      runStatuses[first]&&(second===undefined||runStatuses[second])
        ? prefix+runStatuses[first]+(second?' · '+runStatuses[second]:'') : null],
    [/^(?:Model access confirmed|Connection saved) · (.+)$/, model => '模型访问已确认 · '+model],
    [/^Mapping (\d+) statements into symbols, formulas and conditions…$/, n => '正在将 '+n+' 条陈述转换为符号、公式和条件…'],
    [/^(\d+) unscoped assumptions? will be excluded\.$/, n => n+' 条尚未确定适用范围的假设将被排除。'],
    [/^(\d+) unlinked target premises? will be excluded\.$/, n => n+' 条尚未关联目标的前提将被排除。'],
    [/^Confirm model assumption · (.+)$/s, statement => '确认模型假设 · '+statement],
    [/^Paper recheck stopped\. (.+)$/s, detail => '论文回查已停止。'+translate(detail)],
    [/^AI request failed · (.+)$/s, detail => 'AI 请求失败 · '+translate(detail)],
    [/^AI needs your input · (.+)$/s, detail => 'AI 需要你的补充 · '+detail],
    [/^Unsaved · (.+)$/s, detail => '尚未保存 · '+translate(detail)],
    [/^OpenAI (\d+(?: \([-\w]+\))?)\. (.+)$/s, (status, detail) => 'OpenAI 请求失败（'+status+'）。'+translate(detail)],
    [/^(.+) before AutoVISA received response headers from OpenAI\. Check the connection and retry\.$/s, detail =>
      'AutoVISA 收到 OpenAI 响应前连接失败（'+translate(detail)+'）。请检查网络连接后重试。'],
    [/^Reading (.+)…$/, file => '正在读取 '+file+'…'],
    [/^Original passage · (.+)$/, source => '原文摘录 · '+translate(source)],
    [/^p\.\s*(\d+)$/, page => '第 '+page+' 页'],
    [/^Open v(\d+)$/, revision => '打开 v'+revision],
    [/^(System model|Analysis|Claims|Scope to review|Proposals)\s+\(?([0-9]+)\)?$/, (name, n) => `${phrases.get(name)}（${n}）`],
    [/^Needs input\s*[·(]\s*(\d+)\)?$/, n => `待补充（${n}）`],
    [/^Model inputs · (\d+) \/ (\d+) accepted$/, (n, max) => `模型输入 · 已接受 ${n}／${max}`],
    [/^Proof obligations · (\d+) \/ (\d+) verified$/, (n, max) => `证明义务 · 已验证 ${n}／${max}`],
    [/^(\d+) verified supporting lemmas?$/, n => `${n} 条支撑引理已验证`],
    [/^(\d+) waiting on premises$/, n => `${n} 项等待前提`],
    [/^(\d+) (nodes?|connections?|pages?|targets?|candidate nodes?|target graphs?)$/, (n, kind) => {
      const names = {node:'个节点',connection:'条连线',page:'页',target:'个目标','candidate node':'个候选节点','target graph':'张目标图'};
      return n+names[kind.replace(/s$/, '')];
    }],
    [/^(Paper|Manual) run (\d+)$/, (kind, n) => `${kind==='Paper'?'论文':'手动'}运行 ${n}`],
    [/^Run (\d+)$/, n => `运行 ${n}`],
    [/^Revision (\d+)$/, n => `修订 ${n}`],
    [/^Page (\d+) of (\d+)$/, (n, max) => `第 ${n} 页，共 ${max} 页`],
    [/^Open source\s*(?:·\s*)?(.+)$/, source => `打开原文 · ${source}`],
    [/^Rechecked (\d+) of (\d+) inputs\.$/, (n, max) => `已回查 ${n}／${max} 项。`],
    [/^Reviewed (\d+) · (\d+) excerpts linked · (\d+) without a match(?: · (\d+) omitted by the model)?\.$/, (n, linked, missed, omitted) => `已回查 ${n} 项 · 关联摘录 ${linked} 项 · 未匹配 ${missed} 项${omitted?' · 模型漏答 '+omitted+' 项':''}。`]
  ];

  const attributes = ['aria-label', 'placeholder', 'title', 'alt', 'label'];
  const ignored = [
    '[data-i18n-ignore]', '#av-language-switch', 'script', 'style', 'template', 'pre', 'code', 'math', 'textarea', '[contenteditable]',
    '[data-paper-title]', '.rx-page', '.rx-entry p', '.rx-entry h4', '.rx-entry ul', '.rx-entry ol', '.rx-entry blockquote', '.rx-document h2', '#source-choice option', '[data-target-view] option[value]:not([value=""])', '.pc-top > strong',
    '.pc-card > strong', '.pc-identity h2', '.pc-formula', '.pc-reason', 'blockquote', '.av-reading', '.paper-claim',
    '.pr-target span', '.pr-paper', '.pr-results article p', '.pr-inputs article p'
  ].join(',');
  const originals = new WeakMap();
  let language = readLanguage();
  let controls;
  const observer = new MutationObserver(records => {
    const roots = new Set();
    for (const record of records) {
      if (record.type === 'childList') for (const node of record.addedNodes) roots.add(node);
      else roots.add(record.target);
    }
    update(roots);
  });

  function readLanguage() {
    try {
      const cookie = document.cookie.match(/(?:^|;\s*)autovisa_ui_language=(en|zh-CN)(?:;|$)/)?.[1];
      const saved = cookie || localStorage.getItem(storageKey);
      return saved === zh || saved === 'en' ? saved : defaultLanguage;
    } catch { return defaultLanguage; }
  }
  function translate(value) {
    const text = value.trim();
    if (!text) return value;
    if (language === 'en') {
      const result = legacyEnglish.get(text);
      return result ? value.replace(text, () => result) : value;
    }
    let result = phrases.get(text);
    if (!result) {
      for (const [pattern, format] of patterns) {
        const match = text.match(pattern);
        if (match && (result = format(...match.slice(1)))) break;
      }
    }
    return result ? value.replace(text, () => result) : value;
  }
  function localize(node, key, value, write) {
    let entries = originals.get(node);
    const saved = entries?.get(key);
    const source = saved?.rendered === value ? saved.source : value;
    const rendered = translate(source);
    if (rendered !== source) {
      if (!entries) { entries = new Map(); originals.set(node, entries); }
      entries.set(key, {source, rendered});
    } else entries?.delete(key);
    if (rendered !== value) write(rendered);
  }
  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      if (parent && !parent.closest(ignored)) localize(node, '', node.data, value => {
        const option = parent.closest('option');
        if (option && !option.hasAttribute('value')) option.value = option.value;
        node.data = value;
      });
    } else if (node.nodeType === Node.ELEMENT_NODE && !node.closest(ignored)) {
      for (const key of attributes) {
        if (key === 'title' && node.id === 'resume') continue;
        if (node.hasAttribute(key)) localize(node, key, node.getAttribute(key), value => node.setAttribute(key, value));
      }
      for (const child of node.childNodes) visit(child);
    }
  }
  function update(roots) {
    const pending = observer.takeRecords();
    observer.disconnect();
    try {
      for (const record of pending) {
        if (record.type === 'childList') {
          for (const node of record.addedNodes) if (node.isConnected) visit(node);
        } else if (record.target.isConnected) visit(record.target);
      }
      for (const root of roots) if (root.isConnected) visit(root);
    }
    finally {
      observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attributes});
    }
  }
  function setLanguage(next) {
    language = next;
    document.documentElement.lang = next;
    controls.setAttribute('aria-label', next === zh ? '界面语言' : 'Interface language');
    for (const button of controls.querySelectorAll('button')) button.setAttribute('aria-pressed', String(next === button.lang));
    update([document.head.querySelector('title'), document.body].filter(Boolean));
    window.dispatchEvent(new Event('autovisa-language-change'));
  }
  function install() {
    controls = document.createElement('div');
    controls.id = 'av-language-switch';
    controls.setAttribute('role', 'group');
    controls.innerHTML = '<button type="button" lang="en" aria-label="English">EN</button><button type="button" lang="zh-CN">简体中文</button>';
    controls.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      try {
        document.cookie = 'autovisa_ui_language='+button.lang+'; Path=/; Max-Age=31536000; SameSite=Lax';
        localStorage.setItem(storageKey, button.lang);
      } catch {/* The switch still works for this page. */}
      setLanguage(button.lang);
    });
    document.body.append(controls);
    setLanguage(language);
    window.addEventListener('storage', event => { if (event.key === storageKey) setLanguage(readLanguage()); });
    window.addEventListener('pageshow', () => { if(readLanguage()!==language)setLanguage(readLanguage()); });
  }
  function confirmAction(message) {
    const dialog = document.createElement('dialog');
    dialog.className = 'av-language-confirm';
    const body = document.createElement('p');
    body.id = 'av-language-confirm-message';
    body.textContent = message;
    dialog.setAttribute('aria-labelledby', body.id);
    const form = document.createElement('form');
    form.method = 'dialog';
    form.innerHTML = '<button type="submit" value="cancel" autofocus>Cancel</button><button type="submit" value="confirm">Confirm</button>';
    dialog.append(body, form);
    document.body.append(dialog);
    update([dialog]);
    return new Promise(resolve => {
      dialog.addEventListener('close', () => {
        dialog.remove();
        resolve(dialog.returnValue === 'confirm');
      }, {once:true});
      dialog.showModal();
    });
  }
  window.AutoVISALanguage = {confirm:confirmAction,text:translate};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, {once:true});
  else install();
})();
