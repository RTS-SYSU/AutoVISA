# AutoVISA 开发日志

## 本版更新

- PDF 导入和手动输入共用证明草稿及节点分类。画布在 System model 中展示定义和假设，引理、目标定理分别记录证明进度。
- 可在 Needs input 确认目标的模型约定，或请求 AI 根据原文和直接前提补证。Rocq 验证凭据与人工确认分别记录。
- 点击引理可以查看其直接前提。从缺口的 Used by 可以定位依赖它的结论。

## 成员提交

GitHub 的[实时提交记录](https://github.com/RTS-SYSU/AutoVISA/commits/dev/)随推送更新。本页的提交清单由 `node tools/update-development-log.cjs` 生成，按提交去重。

[开发日志工作流](.github/workflows/development-log.yml)在分支推送后更新本页，每日补录，并将结果写回 `dev`。成员可以在提交正文写一行或多行 `Feature: ...`，说明用户现在可以做什么。例如 `Feature: 在证明画布点击“查看审查”可直接打开当前目标的三份审查报告。` 没有功能说明时，工作流会根据实际差异记录涉及的模块、文件操作，以及可识别的界面文字或函数变动。

<!-- commit history -->

- 2026-12-01 · ZH-Ther · Redesign the AutoVISA homepage and connect automatic proof and audit workflows ([221b036](https://github.com/RTS-SYSU/AutoVISA/commit/221b036c99038ca23e50afe026d85a116f4bab9b)) <!-- commit:221b036c99038ca23e50afe026d85a116f4bab9b -->
  - 功能变更：工作台品牌图标可返回新首页，首页提供 EDF 证明动画、新建项目和继续上次项目的入口。
  - 功能变更：画布可自动补证和调用 Rocq 复核。用户确认或修改有歧义的条件后自动继续，三个 Agent 的报告及人工签核集中在 Audit 页面。

- 2026-12-01 · On0124 · Localize the workbench and refine project navigation ([0c54976](https://github.com/RTS-SYSU/AutoVISA/commit/0c54976e9a0d9ab55bb1b8401625bd7d7a613706)) <!-- commit:0c54976e9a0d9ab55bb1b8401625bd7d7a613706 -->

- 2026-11-29 · Hui Zheng · Rename development-log.yml to development-log.yml ([55a316e](https://github.com/RTS-SYSU/AutoVISA/commit/55a316e4c2e21f46e52dd738066b6e56f0ee908f)) <!-- commit:55a316e4c2e21f46e52dd738066b6e56f0ee908f -->
- 2026-11-29 · Hui Zheng · Rename development-log.yml to development-log.yml ([117077a](https://github.com/RTS-SYSU/AutoVISA/commit/117077a299902769ac8110fcb636371514eab1a9)) <!-- commit:117077a299902769ac8110fcb636371514eab1a9 -->
- 2026-11-28 · ZH-Ther · Record the proof canvas release in the development log ([4beb7bb](https://github.com/RTS-SYSU/AutoVISA/commit/4beb7bbcde95433f6a73d19242a5b0a72add7e13)) <!-- commit:4beb7bbcde95433f6a73d19242a5b0a72add7e13 -->
- 2026-11-25 · On0124 · Add paper verification workbench and POET reproducibility guide ([bebfb34](https://github.com/RTS-SYSU/AutoVISA/commit/bebfb348c3d635c0bb1b753809191315eac888b2)) <!-- commit:bebfb348c3d635c0bb1b753809191315eac888b2 -->
- 2026-11-25 · Hui Zheng · Organize proof stages and publish the built-in skill catalog ([3672131](https://github.com/RTS-SYSU/AutoVISA/commit/3672131f0ca5caae24b8f9dfa9995bf4fc95d1b9)) <!-- commit:3672131f0ca5caae24b8f9dfa9995bf4fc95d1b9 -->
- 2026-11-25 · Hui Zheng · Show proof progress and final theorem status in the workbench ([0e54a57](https://github.com/RTS-SYSU/AutoVISA/commit/0e54a57ce321db7ffc566faf3096b28f7486a419)) <!-- commit:0e54a57ce321db7ffc566faf3096b28f7486a419 -->
- 2026-11-25 · Hui Zheng · Separate proof construction from configurable expert audits ([87db1ad](https://github.com/RTS-SYSU/AutoVISA/commit/87db1ad9f7b68b08b93fbf0b8c87a3a830f6c7c1)) <!-- commit:87db1ad9f7b68b08b93fbf0b8c87a3a830f6c7c1 -->
- 2026-11-18 · Hui Zheng · Document and retain the verified runtime contract under docs ([4181e34](https://github.com/RTS-SYSU/AutoVISA/commit/4181e34328192c274121a8d963d3dc70001371ff)) <!-- commit:4181e34328192c274121a8d963d3dc70001371ff -->
- 2026-11-18 · Hui Zheng · Keep dev focused on runtime sources and remove development-only assets ([ae28cf4](https://github.com/RTS-SYSU/AutoVISA/commit/ae28cf4b5f37aa81d7efb617cfe4e117b8a8bbd0)) <!-- commit:ae28cf4b5f37aa81d7efb617cfe4e117b8a8bbd0 -->
- 2026-11-18 · Hui Zheng · Initialize AutoVISA analysis platform and interactive workspace ([1d151fe](https://github.com/RTS-SYSU/AutoVISA/commit/1d151fe560ec4c839b844bb3ada934f0c2a24ae2)) <!-- commit:1d151fe560ec4c839b844bb3ada934f0c2a24ae2 -->

- 2026-11-28 · ZH-Ther · Unify model inputs and proof obligations in the proof canvas ([bad8ea4](https://github.com/RTS-SYSU/AutoVISA/commit/bad8ea4e4246b72ff4e564510f3d16b90288e510)) <!-- commit:bad8ea4e4246b72ff4e564510f3d16b90288e510 -->

- 2026-11-26 · On0124 · Add visual PDF extraction and refine proof workflows ([00fd7e4](https://github.com/RTS-SYSU/AutoVISA/commit/00fd7e40edad15a55fe08b111ba7ba8f57354dce)) <!-- commit:00fd7e40edad15a55fe08b111ba7ba8f57354dce -->
