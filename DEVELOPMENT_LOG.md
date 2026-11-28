# AutoVISA 开发日志

## 本版更新

- PDF 导入和手动输入共用证明草稿及节点分类。画布在 System model 中展示定义和假设，引理、目标定理分别记录证明进度。
- 可在 Needs input 确认目标的模型约定，或请求 AI 根据原文和直接前提补证。Rocq 验证凭据与人工确认分别记录。
- 点击引理可以查看其直接前提。从缺口的 Used by 可以定位依赖它的结论。

## 成员提交

GitHub 的[实时提交记录](https://github.com/RTS-SYSU/AutoVISA/commits/dev/)随推送更新。本页的提交清单由 `node tools/update-development-log.cjs` 生成，按提交去重。

要启用自动写回，具有工作流写权限的维护者可将[已准备的工作流](.github/development-log.yml)移至 `.github/workflows/development-log.yml`。启用后，GitHub Actions 在推送时汇总各分支的提交，每日补录，并将清单写回 dev。

<!-- commit history -->

- 2026-11-28 · ZH-Ther · Unify model inputs and proof obligations in the proof canvas ([bad8ea4](https://github.com/RTS-SYSU/AutoVISA/commit/bad8ea4e4246b72ff4e564510f3d16b90288e510)) <!-- commit:bad8ea4e4246b72ff4e564510f3d16b90288e510 -->

- 2026-11-26 · On0124 · Add visual PDF extraction and refine proof workflows ([00fd7e4](https://github.com/RTS-SYSU/AutoVISA/commit/00fd7e40edad15a55fe08b111ba7ba8f57354dce)) <!-- commit:00fd7e40edad15a55fe08b111ba7ba8f57354dce -->
