---
name: prosa-inspect
description: 从 AutoVISA 的已固定 Prosa 源和 MetaRocq 记录中提取就绪条件、逻辑方向、接口保证和未决语义。用于定义解读、版本复查和构建模型库的候选说明。
---

# 解读一条调度定义

只接收版本、符号、问题与可核查的公式记录。定义解读上下文不读取研究者的选择、上一轮解释或测试答案。

1. 对准模块、类型、实例和参数顺序。分清导入、引用与实际施加的限制。缺少归档或出现漂移时输出未决。
2. 对同一调度、作业和时刻，R 表示就绪，P 表示待完成，H 表示严格早到的同任务作业均已完成。JobReady 自带 R⇒P。仅在两侧均为布尔值时把等式拆成两个方向。切勿补全逆命题。
3. 就绪和执行分开。就绪不能保证立即得到服务。同一作业不占两核不能保证同任务的不同作业不会并行。同时到达者不算严格早到。
4. 每个新增条件保留来源，给出满足背景却能区分它的局部赋值。未证明可达时只称局部赋值。版本不支持、预算耗尽或不透明的内容留作未决。
5. 只返回候选。禁止注册、确认系统事实、改文件或自行运行模型建议的命令。Harness 提供请求时严格使用它指定的 JSON 字段。

## 可复现工具

从此目录运行 `python -B scripts/inspect_definition.py prosa.model.readiness.sequential.basic_sequential_readiness strict_before`。可选问题为 readiness、strict_before、dependencies 与 meaning。第三个参数可给出最大节点数。核对依据见 [检查范围](../../input/formal/CheckMapping.v)。工具返回 unknown 时不要凭记忆改写结果。

## 交付

保留 symbol、relation、additional、unknown。additional 列举相对接口新增的条件，原子名使用输入记录中的名字。若没有受支持的公式，relation 使用 unknown，附具体原因。例如顺序就绪的单向约束不会排除因挂起而尚未就绪的队首。
