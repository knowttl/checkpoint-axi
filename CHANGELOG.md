# Changelog

## [0.2.2](https://github.com/knowttl/checkpoint-axi/compare/v0.2.1...v0.2.2) (2026-12-24)


### Bug Fixes

* keep the 20 target limit in hosted runs ([#60](https://github.com/knowttl/checkpoint-axi/issues/60)) ([5598b75](https://github.com/knowttl/checkpoint-axi/commit/5598b7504fd60647e0c667ec54f508895c1642a2))

## [0.2.1](https://github.com/knowttl/checkpoint-axi/compare/v0.2.0...v0.2.1) (2026-12-24)


### Bug Fixes

* hide registered secrets with percent escapes in any case ([#57](https://github.com/knowttl/checkpoint-axi/issues/57)) ([755e7f2](https://github.com/knowttl/checkpoint-axi/commit/755e7f250b75f3ca99f7603b53d2b97dc0b2c814))
* hide the client secret and bearer token in base64 and base64url ([#59](https://github.com/knowttl/checkpoint-axi/issues/59)) ([9946cb6](https://github.com/knowttl/checkpoint-axi/commit/9946cb6411cda2376ca5167ff80b4c1501d836f8))

## [0.2.0](https://github.com/knowttl/checkpoint-axi/compare/v0.1.6...v0.2.0) (2026-12-23)


### ⚠ BREAKING CHANGES

* A profile without writes or downloads settings now allows writes, still behind preview and exact confirmation, and downloads, and environment profiles are no longer forced to refuse them. To keep writes off, set CHECKPOINT_AXI_READ_ONLY=true or writes.allowWrites to false. CHECKPOINT_AXI_READ_ONLY=true does not stop downloads, so set downloads.allow to false in a file profile to keep them off.

### Features

* let the API account's permissions decide writes and downloads, with optional restrictions ([#56](https://github.com/knowttl/checkpoint-axi/issues/56)) ([0f8c195](https://github.com/knowttl/checkpoint-axi/commit/0f8c195878edadddc7ccfb1077f019185df35a3e))
* publish command effects and pass on the service status of refused writes ([#54](https://github.com/knowttl/checkpoint-axi/issues/54)) ([318fc79](https://github.com/knowttl/checkpoint-axi/commit/318fc7916ec5e73af4eabde1e364de75974a4bba))


### Bug Fixes

* leave Codex config.toml untouched when installing hooks ([#53](https://github.com/knowttl/checkpoint-axi/issues/53)) ([b427d18](https://github.com/knowttl/checkpoint-axi/commit/b427d18b6d36b696eb43def63d543adef28fd420))
* **test:** tighten retired-gate guard matcher and file filter ([#47](https://github.com/knowttl/checkpoint-axi/issues/47)) ([dc22f92](https://github.com/knowttl/checkpoint-axi/commit/dc22f922f3ecfcb4d4fe3f9f8e1e3b5a08da40a1))

## [0.1.6](https://github.com/knowttl/checkpoint-axi/compare/v0.1.5...v0.1.6) (2026-11-09)


### Features

* add live home summaries and opt-in session hook setup ([#32](https://github.com/knowttl/checkpoint-axi/issues/32)) ([d13b9ba](https://github.com/knowttl/checkpoint-axi/commit/d13b9ba414621f125e77a05dcdfa2608b2d91403))

## [0.1.5](https://github.com/knowttl/checkpoint-axi/compare/v0.1.4...v0.1.5) (2026-10-30)


### Bug Fixes

* preserve safe diagnostics for invalid upstream responses ([#28](https://github.com/knowttl/checkpoint-axi/issues/28)) ([e667ebb](https://github.com/knowttl/checkpoint-axi/commit/e667ebbf5e845e55a255d5ede205993d501591a4))

## [0.1.4](https://github.com/knowttl/checkpoint-axi/compare/v0.1.3...v0.1.4) (2026-10-30)


### Bug Fixes

* correct email reads, list projections, and validation errors ([#26](https://github.com/knowttl/checkpoint-axi/issues/26)) ([0109524](https://github.com/knowttl/checkpoint-axi/commit/0109524a5b6476ff306c57749033e75dce1b016f))

## [0.1.3](https://github.com/knowttl/checkpoint-axi/compare/v0.1.2...v0.1.3) (2026-10-29)


### Features

* add bounded read-only detail expansion for email and event lists ([#23](https://github.com/knowttl/checkpoint-axi/issues/23)) ([9a20d91](https://github.com/knowttl/checkpoint-axi/commit/9a20d91333fdfdd1f6348f430fa8ef2e10a58d34))
* add bounded read-only task status waiting ([#25](https://github.com/knowttl/checkpoint-axi/issues/25)) ([cf3e9b9](https://github.com/knowttl/checkpoint-axi/commit/cf3e9b9e8b0717c2530afc74c5dbb6350a1d5da6)), closes [#17](https://github.com/knowttl/checkpoint-axi/issues/17)

## [0.1.2](https://github.com/knowttl/checkpoint-axi/compare/v0.1.1...v0.1.2) (2026-10-29)


### Bug Fixes

* clarify profile options and reject URL-shaped SaaS values ([#20](https://github.com/knowttl/checkpoint-axi/issues/20)) ([45ab810](https://github.com/knowttl/checkpoint-axi/commit/45ab81021afff70e8e2280f660b77d75cfb6370f))
* diagnose invalid email responses and document search filters ([#22](https://github.com/knowttl/checkpoint-axi/issues/22)) ([2a40844](https://github.com/knowttl/checkpoint-axi/commit/2a40844e54411aa56fd42b323c523c4dd7e211fb))

## [0.1.1](https://github.com/knowttl/checkpoint-axi/compare/v0.1.0...v0.1.1) (2026-10-28)


### Bug Fixes

* add compact investigation guidance for agents ([#18](https://github.com/knowttl/checkpoint-axi/issues/18)) ([2dffd8f](https://github.com/knowttl/checkpoint-axi/commit/2dffd8faf718528cbe801ff64173bdcc7d51b254))
* align README and release metadata with shipped behavior ([#13](https://github.com/knowttl/checkpoint-axi/issues/13)) ([164863e](https://github.com/knowttl/checkpoint-axi/commit/164863ef4507a283cfe8a11bb22c355e0bce0587))

## 0.1.0 (2026-10-27)


### Features

* add bounded email reads (C3 of 12) ([#3](https://github.com/knowttl/checkpoint-axi/issues/3)) ([a426338](https://github.com/knowttl/checkpoint-axi/commit/a4263380924306704ed716676bab46d8c7e056a6))
* add bounded event and task reads (C4 of 12) ([#4](https://github.com/knowttl/checkpoint-axi/issues/4)) ([9370f7a](https://github.com/knowttl/checkpoint-axi/commit/9370f7a95f034ab7ebf13c9391f54ce577c4fecd))
* add bounded exception reads (C5 of 12) ([#5](https://github.com/knowttl/checkpoint-axi/issues/5)) ([2fa308d](https://github.com/knowttl/checkpoint-axi/commit/2fa308dc93b187c05bca23d23b1007ebadcf03d4))
* add gated anomaly and click-time exception writes ([#9](https://github.com/knowttl/checkpoint-axi/issues/9)) ([518bc3e](https://github.com/knowttl/checkpoint-axi/commit/518bc3e3e0e49c8fad997ead54b5fb4ce8e8da15))
* add gated Anti-Phishing and Spam exception writes ([#8](https://github.com/knowttl/checkpoint-axi/issues/8)) ([dc6d1ef](https://github.com/knowttl/checkpoint-axi/commit/dc6d1efa43d5c3bca6a4dd10ed7d784d48ab4e9b))
* add gated email quarantine and restore ([#6](https://github.com/knowttl/checkpoint-axi/issues/6)) ([fe20eae](https://github.com/knowttl/checkpoint-axi/commit/fe20eae1d57c33a163d0f136291c5b55bcf4724e))
* add gated malware, URL and DLP exception writes ([#10](https://github.com/knowttl/checkpoint-axi/issues/10)) ([29089bd](https://github.com/knowttl/checkpoint-axi/commit/29089bd6a9a8db2bd7df91cfe54e07fd2d2f9ca7))
* add gated name-only event actions ([#7](https://github.com/knowttl/checkpoint-axi/issues/7)) ([7607ee3](https://github.com/knowttl/checkpoint-axi/commit/7607ee3ce96af613c6650d7084b386048168a218))
* add guarded email and attachment downloads ([#11](https://github.com/knowttl/checkpoint-axi/issues/11)) ([d1f0c0f](https://github.com/knowttl/checkpoint-axi/commit/d1f0c0fee6b3ce2d182f28fa0cb2ad22f852e793))
* add regional authentication and bounded doctor checks ([#2](https://github.com/knowttl/checkpoint-axi/issues/2)) ([0eec9b5](https://github.com/knowttl/checkpoint-axi/commit/0eec9b5509cc32aa71c9d934c73a6fa9a6f2c887))
* scaffold checkpoint-axi local CLI (C1 of 12) ([#1](https://github.com/knowttl/checkpoint-axi/issues/1)) ([c708855](https://github.com/knowttl/checkpoint-axi/commit/c70885586faaf3c7e15aa2833c9d43b7a621a73a))
