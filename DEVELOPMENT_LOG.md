# AutoVISA 开发日志

## 本版更新

- PDF 导入和手动输入共用证明草稿及节点分类。画布在 System model 中展示定义和假设，引理、目标定理分别记录证明进度。
- 可在 Needs input 确认目标的模型约定，或请求 AI 根据原文和直接前提补证。Rocq 验证凭据与人工确认分别记录。
- 点击引理可以查看其直接前提。从缺口的 Used by 可以定位依赖它的结论。

## 成员提交

GitHub 的[实时提交记录](https://github.com/RTS-SYSU/AutoVISA/commits/dev/)随推送更新。本页的提交清单由 `node tools/update-development-log.cjs` 生成，按提交去重。

[开发日志工作流](.github/workflows/development-log.yml)在分支推送后更新本页，每日补录，并将结果写回 `dev`。成员可以在提交正文写一行或多行 `Feature: ...`，说明用户现在可以做什么。例如 `Feature: 在证明画布点击“查看审查”可直接打开当前目标的三份审查报告。` 没有功能说明时，工作流会根据实际差异记录涉及的模块、文件操作，以及可识别的界面文字或函数变动。

<!-- commit history -->

- 2026-12-21 · ZH-Ther · Separate research objectives and cited paper knowledge in model preparation ([64dd7f5](https://github.com/RTS-SYSU/AutoVISA/commit/64dd7f51797c5398fce448bec034a9a6146f9d8e)) <!-- commit:64dd7f51797c5398fce448bec034a9a6146f9d8e -->
  - 文件变更：修改 skills/extract-scheduling-model/SKILL.md、新增 skills/extract-scheduling-model/references/v1.md、修改 skills/workflows.json、修改 tools/ai-registry.cjs、修改 tools/ai-runtime.cjs，共涉及 15 个文件。
  - 文件变更：tools/ai-registry.cjs 的函数变动涉及 normalize、available、inventory、skills。
  - 文件变更：tools/ai-runtime.cjs 的函数变动涉及 methodSkill、publicPlan。
  - 文件变更：tools/openai-service.cjs 的函数变动涉及 draft。

- 2026-12-21 · ZH-Ther · Unify paper and manuscript model preparation, inline source decisions and move MIR inspection to local admin ([df8d5cf](https://github.com/RTS-SYSU/AutoVISA/commit/df8d5cf71d2b2588a0b448b50d90d4cc000d4454)) <!-- commit:df8d5cf71d2b2588a0b448b50d90d4cc000d4454 -->
  - 文件变更：修改 tools/ai-runtime.cjs、修改 tools/input-admin.cjs、模型连接（修改 tools/openai-service.cjs）、修改 tools/serve-prototype.cjs、工作台与导航（修改 web/autovisa-workspace.html），共涉及 16 个文件。
  - 文件变更：tools/ai-runtime.cjs 的函数变动涉及 resolve、pdfPrompt。
  - 文件变更：tools/input-admin.cjs 的函数变动涉及 serveFile、listen、forget。
  - 文件变更：tools/openai-service.cjs 的函数变动涉及 draft。

- 2026-12-21 · ZH-Ther · Compile typed input predicates with source links, formula previews and checked exports ([1419cfa](https://github.com/RTS-SYSU/AutoVISA/commit/1419cfa1738da9f740ac3a70f4f07a7cc1564f22)) <!-- commit:1419cfa1738da9f740ac3a70f4f07a7cc1564f22 -->
  - 文件变更：新增 input/avinput/typed\_mir.py、修改 input/gateway.py、修改 web/input-picker.css、修改 web/input-picker.js、修改 web/paper-model.js，共涉及 6 个文件。
  - 文件变更：web/input-picker.js 的函数变动涉及 rematch。
  - 文件变更：web/paper-model.js 的函数变动涉及 taskParameters、mathEvidence。

- 2026-12-21 · ZH-Ther · Guide symbolic uniform-platform choices and export traceable candidate inputs ([5646e51](https://github.com/RTS-SYSU/AutoVISA/commit/5646e51fab8a94dfc6a7f0c4832bc4db2cc9e5b4)) <!-- commit:5646e51fab8a94dfc6a7f0c4832bc4db2cc9e5b4 -->
  - 文件变更：新增 input/avinput/guidance.py、修改 input/gateway.py、修改 web/input-picker.css、修改 web/input-picker.js、论文导入与核对（修改 web/read-extract.js）。
  - 文件变更：web/input-picker.js 的函数变动涉及 catalogue、guidedFacts、currentPacket、conditions。

- 2026-12-21 · ZH-Ther · Align paper links with model choices and distinguish job demand from scheduling rules ([1195cbc](https://github.com/RTS-SYSU/AutoVISA/commit/1195cbcf8a17014aedfdd6734504cab54870ab42)) <!-- commit:1195cbcf8a17014aedfdd6734504cab54870ab42 -->
  - 文件变更：修改 web/input-picker.css、修改 web/input-picker.js、修改 web/paper-model.js、论文导入与核对（修改 web/read-extract.js）。
  - 文件变更：web/input-picker.js 的函数变动涉及 rows。
  - 文件变更：web/paper-model.js 的函数变动涉及 section。

- 2026-12-21 · ZH-Ther · Group cited model facts, separate task streams from jobs and rematch saved drafts ([4fdb000](https://github.com/RTS-SYSU/AutoVISA/commit/4fdb0006e5933b79423f88e7f7de6a2576fc7dd2)) <!-- commit:4fdb0006e5933b79423f88e7f7de6a2576fc7dd2 -->
  - 文件变更：修改 input/avinput/selection.py、修改 input/gateway.py、修改 tools/scheduling-input.cjs、修改 tools/serve-prototype.cjs、工作台与导航（修改 web/autovisa-workspace.html），共涉及 9 个文件。
  - 文件变更：tools/scheduling-input.cjs 的函数变动涉及 gaps、review。
  - 文件变更：tools/serve-prototype.cjs 的函数变动涉及 serve。

- 2026-12-20 · ZH-Ther · Extract cited scheduling models into reviewable project candidates and prefill compatible choices ([cd5f4f7](https://github.com/RTS-SYSU/AutoVISA/commit/cd5f4f7812e97874303f71e8e7cb5d86e616dc90)) <!-- commit:cd5f4f7812e97874303f71e8e7cb5d86e616dc90 -->
  - 文件变更：新增 skills/extract-scheduling-model/SKILL.md、新增 skills/extract-scheduling-model/checkpoints.json、修改 skills/workflows.json、修改 tools/ai-registry.cjs、修改 tools/ai-runtime.cjs，共涉及 11 个文件。
  - 文件变更：tools/ai-registry.cjs 的函数变动涉及 normalize、inventory。
  - 文件变更：tools/ai-runtime.cjs 的函数变动涉及 methodSkill、publicPlan。
  - 文件变更：tools/openai-service.cjs 的函数变动涉及 draft。

- 2026-12-20 · ZH-Ther · Allow ordered per-function skills and optional agents with confirmed atomic unbinding ([bc95e2f](https://github.com/RTS-SYSU/AutoVISA/commit/bc95e2f98ce481ba3dad8109f0bd3c975fb1a27c)) <!-- commit:bc95e2f98ce481ba3dad8109f0bd3c975fb1a27c -->
  - 文件变更：修改 input/avinput/agent.py、修改 input/avinput/authoring.py、修改 input/avinput/harness.py、修改 input/avinput/management.py、修改 skills/workflows.json，共涉及 16 个文件。
  - 文件变更：tools/ai-registry.cjs 的函数变动涉及 effectiveSkills、layersFor、scopeFor、validate。
  - 文件变更：tools/ai-runtime.cjs 的函数变动涉及 run、forStage、note、paperSkill。
  - 文件变更：tools/argument-review.cjs 的函数变动涉及 selectedSkill、directions。

- 2026-12-20 · ZH-Ther · Manage shared skill and agent lifecycles with versioned links and dependency guards ([bd968c6](https://github.com/RTS-SYSU/AutoVISA/commit/bd968c657c722cef82637b4af8c15870edcef413)) <!-- commit:bd968c657c722cef82637b4af8c15870edcef413 -->
  - 文件变更：修改 input/avinput/management.py、修改 tools/ai-registry.cjs、修改 tools/ai-runtime.cjs、修改 tools/input-admin.cjs、修改 web/input-admin.css，共涉及 6 个文件。
  - 文件变更：tools/ai-registry.cjs 的函数变动涉及 inspect、enabled、effectiveSkills、validate。
  - 文件变更：tools/ai-runtime.cjs 的函数变动涉及 bound、publicPlan。
  - 文件变更：tools/input-admin.cjs 的函数变动涉及 listen。

- 2026-12-20 · ZH-Ther · Unify release history, workspace navigation and source-backed model suggestions ([834fe5b](https://github.com/RTS-SYSU/AutoVISA/commit/834fe5bdffb562873e09bf27812ec75ae19c16e2)) <!-- commit:834fe5bdffb562873e09bf27812ec75ae19c16e2 -->
  - 文件变更：修改 input/avinput/management.py、修改 input/gateway.py、修改 skills/workflows.json、修改 tools/ai-registry.cjs、修改 tools/ai-runtime.cjs，共涉及 18 个文件。
  - 文件变更：tools/ai-registry.cjs 的函数变动涉及 connect、stored、hasTable、latest。
  - 文件变更：tools/ai-runtime.cjs 的函数变动涉及 compose、publicPlan。
  - 文件变更：tools/input-admin.cjs 的函数变动涉及 serveFile、listen。

- 2026-12-20 · ZH-Ther · Publish versioned skills, agents and workflow bindings to the local workspace and Input harness ([fca570d](https://github.com/RTS-SYSU/AutoVISA/commit/fca570d96421276f00f215762c02850d7b5505cb)) <!-- commit:fca570d96421276f00f215762c02850d7b5505cb -->
  - 文件变更：修改 input/avinput/\_\_main\_\_.py、修改 input/avinput/agent.py、修改 input/avinput/authoring.py、修改 input/avinput/discrimination.py、修改 input/avinput/harness.py，共涉及 24 个文件。
  - 文件变更：tools/ai-registry.cjs 的函数变动涉及 connect、stored、snapshot、read。
  - 文件变更：tools/ai-runtime.cjs 的函数变动涉及 resolve、run、forStage、bound。
  - 文件变更：tools/argument-review.cjs 的函数变动涉及 selectedSkill、directions。

- 2026-12-20 · ZH-Ther · input: integrate model preparation, source navigation and versioned rule selection ([81d0bf0](https://github.com/RTS-SYSU/AutoVISA/commit/81d0bf058c113bb08b17bf38398f37f370404dbf)) <!-- commit:81d0bf058c113bb08b17bf38398f37f370404dbf -->
  - 文件变更：修改 input/avinput/selection.py、修改 input/gateway.py、工作台与导航（修改 web/autovisa-workspace.html）、修改 web/input-picker.css、修改 web/input-picker.js，共涉及 7 个文件。
  - 文件变更：web/autovisa-workspace.html 的函数变动涉及 sourceDirectory。
  - 文件变更：web/input-picker.js 的函数变动涉及 label、publicLabel、describe、open。

- 2026-12-20 · AutoVISA Input · input: constrain choices in the original draft editor and separate local registry, profiles and account administration ([b9f35a6](https://github.com/RTS-SYSU/AutoVISA/commit/b9f35a6c1134017f1df8577b4d6c4de6f4514181)) <!-- commit:b9f35a6c1134017f1df8577b4d6c4de6f4514181 -->
  - 文件变更：修改 input/avinput/\_\_main\_\_.py、修改 input/avinput/agent.py、修改 input/avinput/harness.py、修改 input/avinput/library.py、新增 input/avinput/management.py，共涉及 24 个文件。
  - 文件变更：tools/account-auth.cjs 的函数变动涉及 createAccountAuth。
  - 文件变更：tools/account-store.cjs 的函数变动涉及 openSqliteAccounts。
  - 文件变更：tools/input-accounts.cjs 的函数变动涉及 normalizeName、text、accountManagement、active。

- 2026-12-19 · AutoVISA Input · input: check mandated release domains and preserve explicit model evidence ([36f692a](https://github.com/RTS-SYSU/AutoVISA/commit/36f692ab895aa22b3fed1a1a4c653ccca16e348f)) <!-- commit:36f692ab895aa22b3fed1a1a4c653ccca16e348f -->
  - 文件变更：修改 input/avinput/applicability.py、修改 input/avinput/compiler.py、新增 input/avinput/domains.py、修改 input/avinput/intake.py、修改 input/avinput/ledger.py，共涉及 6 个文件。

- 2026-12-19 · AutoVISA Input · input: add typed suspension profiles and scoped joint feasibility checks ([777b6ae](https://github.com/RTS-SYSU/AutoVISA/commit/777b6aea3597876e73c5c4a2c4c74e0b2eded2a6)) <!-- commit:777b6aea3597876e73c5c4a2c4c74e0b2eded2a6 -->
  - 文件变更：修改 input/avinput/applicability.py、修改 input/avinput/authoring.py、修改 input/avinput/comparison.py、修改 input/avinput/compiler.py、修改 input/avinput/environment.py，共涉及 8 个文件。

- 2026-12-19 · AutoVISA Input · input: add typed modeling harness, agent tools, component and Prosa libraries ([22b80ca](https://github.com/RTS-SYSU/AutoVISA/commit/22b80caa1fdb7905a72846170cd5ef6fa5fc06c2)) <!-- commit:22b80caa1fdb7905a72846170cd5ef6fa5fc06c2 -->
  - 文件变更：新增 input/.gitattributes、新增 input/.gitignore、新增 input/agents/input.json、新增 input/agents/system.md、新增 input/avinput/\_\_init\_\_.py，共涉及 55 个文件。

- 2026-12-19 · AutoVISA Input · input: fix the quote-level evaluation protocol and 24 synthetic fields before sampling ([3a69693](https://github.com/RTS-SYSU/AutoVISA/commit/3a696931593e1b5375f28dae1fbb5b20947581ac)) <!-- commit:3a696931593e1b5375f28dae1fbb5b20947581ac -->
  - 文件变更：修改 input/research/state.json、修改 input/research/tree.json、新增 input/study/claim-fixtures.json、新增 input/study/claim-protocol.md、新增 input/study/claim\_sample.py。

- 2026-12-19 · AutoVISA Input · input: separate controlled claims, test identity leakage and pin Prosa counterexamples ([6cb6283](https://github.com/RTS-SYSU/AutoVISA/commit/6cb628312ebf07aa9654cb551e44ed8664b99707)) <!-- commit:6cb628312ebf07aa9654cb551e44ed8664b99707 -->
  - 文件变更：修改 input/avinput/\_\_main\_\_.py、修改 input/avinput/grounding.py、修改 input/avinput/harness.py、新增 input/avinput/identities.py、新增 input/avinput/references.py，共涉及 46 个文件。

- 2026-12-19 · AutoVISA Input · input: certify finite Prosa data and replay observable choices with bounded evidence ([57690b2](https://github.com/RTS-SYSU/AutoVISA/commit/57690b28250efe2c56ef2f8f39005dd81b0f342a)) <!-- commit:57690b28250efe2c56ef2f8f39005dd81b0f342a -->
  - 文件变更：修改 input/agents/input.json、修改 input/avinput/\_\_main\_\_.py、修改 input/avinput/comparison.py、修改 input/avinput/compiler.py、修改 input/avinput/composition.py，共涉及 50 个文件。

- 2026-12-19 · AutoVISA Input · input: publish structural contracts, CPU and OpenCode study and linked Prosa views ([302f59b](https://github.com/RTS-SYSU/AutoVISA/commit/302f59b63d5a565bf655e95c063c2c0adc43eb38)) <!-- commit:302f59b63d5a565bf655e95c063c2c0adc43eb38 -->
  - 文件变更：修改 input/avinput/base.py、修改 input/avinput/compiler.py、修改 input/avinput/harness.py、修改 input/avinput/intake.py、修改 input/avinput/ledger.py，共涉及 33 个文件。
  - 文件变更：tools/serve-prototype.cjs 的函数变动涉及 serve。
  - 文件变更：web/autovisa-workspace.html 的界面文字变动涉及 Prosa、Reuse requirements、Single-processor DM。

- 2026-12-19 · AutoVISA Input · input: bind source templates, test extension proposals and guard against vacuous handoff ([3085f49](https://github.com/RTS-SYSU/AutoVISA/commit/3085f49ee98bc96fafa41b933f71941356d5dc40)) <!-- commit:3085f49ee98bc96fafa41b933f71941356d5dc40 -->
  - 文件变更：修改 input/agents/input.json、修改 input/avinput/\_\_main\_\_.py、新增 input/avinput/authoring.py、修改 input/avinput/comparison.py、修改 input/avinput/composition.py，共涉及 37 个文件。

- 2026-12-19 · AutoVISA Input · input: measure paired Codex behavior and check bounded solver with independent CPU histories ([ed4d10b](https://github.com/RTS-SYSU/AutoVISA/commit/ed4d10b4002b3bde413d98ea4ded7e9de4b8f0db)) <!-- commit:ed4d10b4002b3bde413d98ea4ded7e9de4b8f0db -->
  - 文件变更：新增 input/design/experiments.md、新增 input/research/ablations.json、修改 input/research/decisions.json、修改 input/research/evidence.json、新增 input/research/live.json，共涉及 15 个文件。

- 2026-12-19 · AutoVISA Input · input: ground statements, isolate skills and gate reviewed snapshots ([ee6c349](https://github.com/RTS-SYSU/AutoVISA/commit/ee6c34979c698d6c68e061a416b5034446b03eac)) <!-- commit:ee6c34979c698d6c68e061a416b5034446b03eac -->
  - 文件变更：新增 input/agents/input.json、新增 input/agents/system.md、新增 input/avinput/\_\_main\_\_.py、新增 input/avinput/agent.py、新增 input/avinput/comparison.py，共涉及 34 个文件。

- 2026-12-19 · AutoVISA Input · input: quote pinned Prosa definitions and verify local translations with Rocq ([0fd20ef](https://github.com/RTS-SYSU/AutoVISA/commit/0fd20ef195382680d0ad5a63f7ded4ffbbad46b3)) <!-- commit:0fd20ef195382680d0ad5a63f7ded4ffbbad46b3 -->
  - 文件变更：新增 input/avinput/prosa.py、新增 input/avinput/quotation.py、新增 input/avinput/readiness.py、新增 input/design/formal.md、新增 input/formal/CheckMapping.v，共涉及 17 个文件。

- 2026-12-19 · AutoVISA Input · input: add typed MIR, component contracts and finite causal consistency checks ([33502ad](https://github.com/RTS-SYSU/AutoVISA/commit/33502ad7c12bc7b9b41edfc1bb08a2ef283e47a2)) <!-- commit:33502ad7c12bc7b9b41edfc1bb08a2ef283e47a2 -->
  - 文件变更：新增 input/.gitattributes、新增 input/.gitignore、新增 input/avinput/\_\_init\_\_.py、新增 input/avinput/base.py、新增 input/avinput/compiler.py，共涉及 34 个文件。

- 2026-12-19 · AutoVISA Input · input: establish research tree, evidence matrix and provisional decision log ([5f04367](https://github.com/RTS-SYSU/AutoVISA/commit/5f043671a0f8e7e587a25bee5f17d653afb380a1)) <!-- commit:5f043671a0f8e7e587a25bee5f17d653afb380a1 -->
  - 文件变更：新增 input/research/decisions.json、新增 input/research/matrix.json、新增 input/research/state.json、新增 input/research/tree.json、新增 input/research/validation.json。

- 2026-12-08 · On0124 · Merge local AutoVISA changes with upstream dev ([ef72ab3](https://github.com/RTS-SYSU/AutoVISA/commit/ef72ab3f7d4965d0dc4f1c2d1be17364856d8143)) <!-- commit:ef72ab3f7d4965d0dc4f1c2d1be17364856d8143 -->
  - 文件变更：文档（修改 README.md）、修改 tools/account-auth.cjs、修改 tools/account-auth.test.cjs、修改 tools/hosted-workspace.test.cjs、修改 tools/serve-prototype.cjs，共涉及 13 个文件。
  - 文件变更：tools/account-auth.cjs 的函数变动涉及 createAccountAuth。
  - 文件变更：tools/serve-prototype.cjs 的函数变动涉及 serve。
  - 文件变更：web/appearance.js 的函数变动涉及 apply、restore。

- 2026-12-08 · ZH-Ther · Support DeepSeek and configurable compatible AI providers ([e50121e](https://github.com/RTS-SYSU/AutoVISA/commit/e50121e5e1dfcac34a59836c4bbcd6ae9cf76f2d)) <!-- commit:e50121e5e1dfcac34a59836c4bbcd6ae9cf76f2d -->
  - 文件变更：文档（新增 docs/ai-providers.md）、新增 tools/ai-provider.cjs、新增 tools/ai-provider.test.cjs、模型连接（修改 tools/openai-service.cjs）、工作台与导航（修改 web/autovisa-workspace.html），共涉及 6 个文件。
  - 文件变更：tools/ai-provider.cjs 的函数变动涉及 connection、chatRequest、validate、chatResponse。
  - 文件变更：tools/openai-service.cjs 的函数变动涉及 currentKey、summary、configure、openai。
  - 文件变更：web/autovisa-workspace.html 的界面文字变动涉及 OpenAI connection、Close、AI connection、Organization and project。

- 2026-12-04 · ZH-Ther · Simplify the ProsaBuddy homepage citation ([21f0091](https://github.com/RTS-SYSU/AutoVISA/commit/21f00914920a9e0c604db53b0d9ee00d8ea55896)) <!-- commit:21f00914920a9e0c604db53b0d9ee00d8ea55896 -->
  - 文件变更：项目首页（修改 web/welcome.html）。

- 2026-12-04 · ZH-Ther · Add GAIRS and ProsaBuddy references to the homepage ([e78578c](https://github.com/RTS-SYSU/AutoVISA/commit/e78578c744ff45e15e949100e44a253a982df67d)) <!-- commit:e78578c744ff45e15e949100e44a253a982df67d -->
  - 文件变更：界面语言（修改 web/ui-language.js）、项目首页（修改 web/welcome.html）。
  - 文件变更：web/welcome.html 的界面文字变动涉及 References。

- 2026-12-04 · ZH-Ther · Support multiple named invitation codes alongside the shared code ([24d62cd](https://github.com/RTS-SYSU/AutoVISA/commit/24d62cdb1da93c508c58b4168655273d13e2ab51)) <!-- commit:24d62cdb1da93c508c58b4168655273d13e2ab51 -->
  - 文件变更：文档（修改 README.md）、修改 tools/account-auth.cjs、修改 tools/account-auth.test.cjs、修改 tools/serve-prototype.cjs。
  - 文件变更：tools/account-auth.cjs 的函数变动涉及 readForm、createAccountAuth。
  - 文件变更：tools/serve-prototype.cjs 的函数变动涉及 start。

- 2026-12-04 · ZH-Ther · Add shared invitation codes for account registration ([7790696](https://github.com/RTS-SYSU/AutoVISA/commit/779069682bd9bd59a01dcc9932f32aa2032f88d5)) <!-- commit:779069682bd9bd59a01dcc9932f32aa2032f88d5 -->
  - 文件变更：文档（修改 README.md）、修改 tools/account-auth.cjs、修改 tools/account-auth.test.cjs、修改 tools/serve-prototype.cjs、修改 web/login.html，共涉及 7 个文件。
  - 文件变更：tools/account-auth.cjs 的函数变动涉及 readForm、createAccountAuth。
  - 文件变更：tools/serve-prototype.cjs 的函数变动涉及 start。

- 2026-12-03 · On0124 · Sync the deployed welcome flow and appearance ([45e99f5](https://github.com/RTS-SYSU/AutoVISA/commit/45e99f54d0c2f59327cb785aa4256d425af1d56c)) <!-- commit:45e99f54d0c2f59327cb785aa4256d425af1d56c -->
  - 文件变更：文档（修改 README.md）、修改 tools/account-auth.cjs、修改 tools/account-auth.test.cjs、修改 tools/hosted-workspace.test.cjs、修改 tools/serve-prototype.cjs，共涉及 13 个文件。
  - 文件变更：tools/account-auth.cjs 的函数变动涉及 createAccountAuth。
  - 文件变更：tools/serve-prototype.cjs 的函数变动涉及 serve。
  - 文件变更：web/appearance.js 的函数变动涉及 apply、restore。

- 2026-12-03 · Dawn1240 · Merge pull request #1 from RTS-SYSU/codex/sync-cloud-version-20261203 ([846efdc](https://github.com/RTS-SYSU/AutoVISA/commit/846efdcad2347fd2c1983b23e5d9b387e96a9d84)) <!-- commit:846efdcad2347fd2c1983b23e5d9b387e96a9d84 -->
  - 文件变更：修改 .gitignore、文档（修改 README.md）、新增 package-lock.json、新增 package.json、新增 tools/account-auth.cjs，共涉及 37 个文件。
  - 文件变更：tools/account-auth.cjs 的函数变动涉及 passwordHash、reply、sessionCookie、projectDestination。
  - 文件变更：tools/account-store.cjs 的函数变动涉及 openSqliteAccounts、postgresOptions、openPostgresAccounts、writeAccounts。
  - 文件变更：tools/analysis-ir.cjs 的函数变动涉及 status、start。
- 2026-12-03 · On0124 · Sync the deployed AutoVISA workspace ([45472d1](https://github.com/RTS-SYSU/AutoVISA/commit/45472d14d0425eea1e02c21340097477bdf41218)) <!-- commit:45472d14d0425eea1e02c21340097477bdf41218 -->
  - 文件变更：修改 .gitignore、文档（修改 README.md）、新增 package-lock.json、新增 package.json、新增 tools/account-auth.cjs，共涉及 37 个文件。
  - 文件变更：tools/account-auth.cjs 的函数变动涉及 passwordHash、reply、sessionCookie、projectDestination。
  - 文件变更：tools/account-store.cjs 的函数变动涉及 openSqliteAccounts、postgresOptions、openPostgresAccounts、writeAccounts。
  - 文件变更：tools/analysis-ir.cjs 的函数变动涉及 status、start。

- 2026-12-02 · On0124 · Clarify the project directory and proof status previews ([ec56bdd](https://github.com/RTS-SYSU/AutoVISA/commit/ec56bdd989a44385c48e4d334a54750858f267f3)) <!-- commit:ec56bdd989a44385c48e4d334a54750858f267f3 -->
  - 文件变更：工作台与导航（修改 web/autovisa-workspace.html）、证明画布与检查（修改 web/proof-canvas.css）、界面语言（修改 web/ui-language.js）。
  - 文件变更：web/autovisa-workspace.html 的界面文字变动涉及 Open record、Delete、Research projects、Start a project。

- 2026-12-01 · ZH-Ther · Describe feature changes in the automated development log ([1ac539d](https://github.com/RTS-SYSU/AutoVISA/commit/1ac539dc7dcd241d54e64b01bbf50de7c3dac7fa)) <!-- commit:1ac539dc7dcd241d54e64b01bbf50de7c3dac7fa -->
  - 功能变更：开发日志按成员和提交展示具体功能说明；未填写 Feature 的提交会依据实际差异列出文件操作及可识别的界面文字或函数改动。
  - 功能变更：首次运行会补充旧条目，之后重复运行保持幂等，并保留已有的人工功能说明。
- 2026-12-01 · ZH-Ther · Sync Prosa indexing and streaming proof requests ([6553e9b](https://github.com/RTS-SYSU/AutoVISA/commit/6553e9b9883bcc428cd820f693eeb17f4dbdeffe)) <!-- commit:6553e9b9883bcc428cd820f693eeb17f4dbdeffe -->
  - 功能变更：Analysis IR 的 Prosa 声明索引现在可以用仓库内工具从已安装的 Prosa 0.6 源码重新生成，并记录声明位置和文件哈希。
  - 功能变更：形式化上下文、引理和审查请求也使用流式响应，长任务可在等待最终结果时持续接收模型事件。

- 2026-12-01 · ZH-Ther · Redesign the AutoVISA homepage and connect automatic proof and audit workflows ([221b036](https://github.com/RTS-SYSU/AutoVISA/commit/221b036c99038ca23e50afe026d85a116f4bab9b)) <!-- commit:221b036c99038ca23e50afe026d85a116f4bab9b -->
  - 功能变更：工作台品牌图标可返回新首页，首页提供 EDF 证明动画、新建项目和继续上次项目的入口。
  - 功能变更：画布可自动补证和调用 Rocq 复核。用户确认或修改有歧义的条件后自动继续，三个 Agent 的报告及人工签核集中在 Audit 页面。

- 2026-12-01 · On0124 · Localize the workbench and refine project navigation ([0c54976](https://github.com/RTS-SYSU/AutoVISA/commit/0c54976e9a0d9ab55bb1b8401625bd7d7a613706)) <!-- commit:0c54976e9a0d9ab55bb1b8401625bd7d7a613706 -->
  - 文件变更：文档（修改 README.md）、修改 src/platform\_core/review/http.py、修改 tools/serve-prototype.cjs、修改 web/app.js、工作台与导航（修改 web/autovisa-workspace.html），共涉及 16 个文件。
  - 文件变更：tools/serve-prototype.cjs 的函数变动涉及 serve。
  - 文件变更：web/app.js 的函数变动涉及 run、discard、render。

- 2026-11-29 · Hui Zheng · Rename development-log.yml to development-log.yml ([55a316e](https://github.com/RTS-SYSU/AutoVISA/commit/55a316e4c2e21f46e52dd738066b6e56f0ee908f)) <!-- commit:55a316e4c2e21f46e52dd738066b6e56f0ee908f -->
  - 文件变更：开发日志（重命名 .github/workslows/development-log.yml → .github/workflows/development-log.yml）。
- 2026-11-29 · Hui Zheng · Rename development-log.yml to development-log.yml ([117077a](https://github.com/RTS-SYSU/AutoVISA/commit/117077a299902769ac8110fcb636371514eab1a9)) <!-- commit:117077a299902769ac8110fcb636371514eab1a9 -->
  - 文件变更：开发日志（重命名 .github/development-log.yml → .github/workslows/development-log.yml）。
- 2026-11-28 · ZH-Ther · Record the proof canvas release in the development log ([4beb7bb](https://github.com/RTS-SYSU/AutoVISA/commit/4beb7bbcde95433f6a73d19242a5b0a72add7e13)) <!-- commit:4beb7bbcde95433f6a73d19242a5b0a72add7e13 -->
  - 文件变更：开发日志（修改 DEVELOPMENT\_LOG.md）。
- 2026-11-25 · On0124 · Add paper verification workbench and POET reproducibility guide ([bebfb34](https://github.com/RTS-SYSU/AutoVISA/commit/bebfb348c3d635c0bb1b753809191315eac888b2)) <!-- commit:bebfb348c3d635c0bb1b753809191315eac888b2 -->
  - 文件变更：修改 .gitattributes、文档（修改 README.md）、新增 proofs/papers/poet-2022/LICENSE、新增 proofs/papers/poet-2022/PaperClaim.v、文档（新增 proofs/papers/poet-2022/README.md），共涉及 11 个文件。
  - 文件变更：tools/paper-verification.cjs 的函数变动涉及 replay、check、verifyPaper、servePaperVerification。
  - 文件变更：tools/prepare-paper-prosa.py 的函数变动涉及 dependency\_graph、build、compile\_module。
  - 文件变更：tools/serve-prototype.cjs 的函数变动涉及 serve。
- 2026-11-25 · Hui Zheng · Organize proof stages and publish the built-in skill catalog ([3672131](https://github.com/RTS-SYSU/AutoVISA/commit/3672131f0ca5caae24b8f9dfa9995bf4fc95d1b9)) <!-- commit:3672131f0ca5caae24b8f9dfa9995bf4fc95d1b9 -->
  - 文件变更：文档（修改 README.md）、推理与技能（新增 skills/builtin-reasoning.json）、推理与技能（修改 tools/reasoning-skills.cjs）、评审（修改 web/argument-audit.js）、工作台与导航（修改 web/autovisa-workspace.html）。
  - 文件变更：tools/reasoning-skills.cjs 的函数变动涉及 library、fields。
  - 文件变更：web/argument-audit.js 的界面文字变动涉及 Next step、Check connection、Revise inputs、Formal model。
- 2026-11-25 · Hui Zheng · Show proof progress and final theorem status in the workbench ([0e54a57](https://github.com/RTS-SYSU/AutoVISA/commit/0e54a57ce321db7ffc566faf3096b28f7486a419)) <!-- commit:0e54a57ce321db7ffc566faf3096b28f7486a419 -->
  - 文件变更：文档（修改 README.md）、评审（修改 tools/argument-review.cjs）、修改 tools/local-obligations.cjs、模型连接（修改 tools/openai-service.cjs）、评审（修改 web/argument-audit.js），共涉及 7 个文件。
  - 文件变更：tools/argument-review.cjs 的函数变动涉及 tasks、construct、history、previousOutcome。
  - 文件变更：tools/local-obligations.cjs 的函数变动涉及 ledger。
  - 文件变更：tools/openai-service.cjs 的函数变动涉及 translateIR。
- 2026-11-25 · Hui Zheng · Separate proof construction from configurable expert audits ([87db1ad](https://github.com/RTS-SYSU/AutoVISA/commit/87db1ad9f7b68b08b93fbf0b8c87a3a830f6c7c1)) <!-- commit:87db1ad9f7b68b08b93fbf0b8c87a3a830f6c7c1 -->
  - 文件变更：修改 .gitignore、文档（修改 README.md）、分析模型与 Prosa 声明（新增 configs/prosa-ir-catalog.json）、新增 skills/extract-paper-contributions/SKILL.md、新增 skills/select-proof-targets/SKILL.md，共涉及 34 个文件。
  - 文件变更：tools/analysis-ir.cjs 的函数变动涉及 snapshot、searchLibrary、statements、expressions。
  - 文件变更：tools/argument-review.cjs 的函数变动涉及 term、encode、tasks、construct。
  - 文件变更：tools/check\_argument.py 的函数变动涉及 check、run。
- 2026-11-18 · Hui Zheng · Document and retain the verified runtime contract under docs ([4181e34](https://github.com/RTS-SYSU/AutoVISA/commit/4181e34328192c274121a8d963d3dc70001371ff)) <!-- commit:4181e34328192c274121a8d963d3dc70001371ff -->
  - 文件变更：修改 .gitattributes、修改 .gitignore、文档（修改 README.md）、修改 configs/case11-ir-profile.json、修改 configs/case11-project-choices.json，共涉及 9 个文件。
- 2026-11-18 · Hui Zheng · Keep dev focused on runtime sources and remove development-only assets ([ae28cf4](https://github.com/RTS-SYSU/AutoVISA/commit/ae28cf4b5f37aa81d7efb617cfe4e117b8a8bbd0)) <!-- commit:ae28cf4b5f37aa81d7efb617cfe4e117b8a8bbd0 -->
  - 文件变更：修改 .gitattributes、修改 .gitignore、删除 .impeccable/design.json、删除 DESIGN.md、删除 GLOSSARY.md，共涉及 96 个文件。
  - 文件变更：tools/check\_msa.py 的函数变动涉及 check。
- 2026-11-18 · Hui Zheng · Initialize AutoVISA analysis platform and interactive workspace ([1d151fe](https://github.com/RTS-SYSU/AutoVISA/commit/1d151fe560ec4c839b844bb3ada934f0c2a24ae2)) <!-- commit:1d151fe560ec4c839b844bb3ada934f0c2a24ae2 -->
  - 文件变更：新增 .gitattributes、新增 .gitignore、新增 .impeccable/design.json、新增 DESIGN.md、新增 GLOSSARY.md，共涉及 175 个文件。
  - 文件变更：src/platform\_core/analysis\_ir/case11.py 的函数变动涉及 var、call、binary、quantify。
  - 文件变更：src/platform\_core/analysis\_ir/language.py 的函数变动涉及 \_\_init\_\_、identifier、expression、shape。
  - 文件变更：src/platform\_core/analysis\_ir/service.py 的函数变动涉及 \_\_init\_\_、install、prepare、\_differences。

- 2026-11-28 · ZH-Ther · Unify model inputs and proof obligations in the proof canvas ([bad8ea4](https://github.com/RTS-SYSU/AutoVISA/commit/bad8ea4e4246b72ff4e564510f3d16b90288e510)) <!-- commit:bad8ea4e4246b72ff4e564510f3d16b90288e510 -->
  - 文件变更：开发日志（新增 .github/development-log.yml）、修改 .gitignore、开发日志（新增 DEVELOPMENT\_LOG.md）、文档（修改 README.md）、证明画布与检查（新增 docs/proof-canvas.md），共涉及 26 个文件。
  - 文件变更：tools/canvas-proof.cjs 的函数变动涉及 file、read、write、exec。
  - 文件变更：tools/check\_canvas\_module.py 的函数变动涉及 run。
  - 文件变更：tools/openai-service.cjs 的函数变动涉及 methodInstructions、withMethod、translateIR、draft。

- 2026-11-26 · On0124 · Add visual PDF extraction and refine proof workflows ([00fd7e4](https://github.com/RTS-SYSU/AutoVISA/commit/00fd7e40edad15a55fe08b111ba7ba8f57354dce)) <!-- commit:00fd7e40edad15a55fe08b111ba7ba8f57354dce -->
  - 文件变更：推理与技能（修改 skills/builtin-reasoning.json）、评审（修改 tools/argument-review.cjs）、修改 tools/check\_argument.py、修改 tools/derivation-graph.cjs、修改 tools/local-obligations.cjs，共涉及 14 个文件。
  - 文件变更：tools/argument-review.cjs 的函数变动涉及 tasks、construct、history、previousOutcome。
  - 文件变更：tools/check\_argument.py 的函数变动涉及 check。
  - 文件变更：tools/derivation-graph.cjs 的函数变动涉及 validReasoningEvidence、expand、forReader。
