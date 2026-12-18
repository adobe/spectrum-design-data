# @adobe/design-data-agent-mcp

## 1.17.20

### Patch Changes

- [#2640](https://github.com/adobe/spectrum-design-data/pull/2640) [`a12dac4`](https://github.com/adobe/spectrum-design-data/commit/a12dac4145de51582f4b04bc54d9d8317ff50d6f) Thanks [@GarthDB](https://github.com/GarthDB)! - Document which surface to use: the native `design-data` CLI for local work, authoring and writes,
  `@adobe/design-data-wasm` for web experiences and in-process reads.

  Each README, `llms.txt` and the design-data skill now carries a generated "Which surface to use"
  table of capabilities (validate, diff, apply, promote/demote/move, resolve-values, render, doctor)
  with the first release that has each. `@adobe/design-data` also ships the machine-readable
  `capabilities.json`.

- [#2651](https://github.com/adobe/spectrum-design-data/pull/2651) [`239a2ba`](https://github.com/adobe/spectrum-design-data/commit/239a2bab6fe175e949998f02e57f49628680918f) Thanks [@GarthDB](https://github.com/GarthDB)! - Ask the CLI for `--detail full` when resolving the cascade. `design-data query` now defaults to a
  compact, limited output, so the full token list needs the flag. If an older CLI rejects the flag,
  the cascade bootstrap retries the plain query.
- Updated dependencies [[`a12dac4`](https://github.com/adobe/spectrum-design-data/commit/a12dac4145de51582f4b04bc54d9d8317ff50d6f), [`bb5ada4`](https://github.com/adobe/spectrum-design-data/commit/bb5ada497f885fc36b03d2460f5e4de43568e46b), [`9f30589`](https://github.com/adobe/spectrum-design-data/commit/9f3058980a1562b8cf9da111dcffb981471c1274), [`5cd37a5`](https://github.com/adobe/spectrum-design-data/commit/5cd37a5d860b3ba26b12a4e7f206f93e481e7873), [`a429bad`](https://github.com/adobe/spectrum-design-data/commit/a429badd86a8dad7ccd72f00d1bbb16e21dc6258), [`dd5db03`](https://github.com/adobe/spectrum-design-data/commit/dd5db03d14db911006ed39af88327e76f4a7374b), [`5cd37a5`](https://github.com/adobe/spectrum-design-data/commit/5cd37a5d860b3ba26b12a4e7f206f93e481e7873), [`fbc4b42`](https://github.com/adobe/spectrum-design-data/commit/fbc4b42807a7af781415a5fe4f6e6610fb010705)]:
  - @adobe/design-data@3.5.24
  - @adobe/design-data-wasm@0.52.0
  - @adobe/spectrum-design-data@4.28.1

## 1.17.19

### Patch Changes

- Updated dependencies [[`f1b4f5e`](https://github.com/adobe/spectrum-design-data/commit/f1b4f5ec17a232369a1b993f366a14902e5ce082), [`37f9fc0`](https://github.com/adobe/spectrum-design-data/commit/37f9fc08c9d4cd5c2a51bd42e501782ab1967573)]:
  - @adobe/design-data-wasm@0.51.1
  - @adobe/spectrum-design-data@4.28.0
  - @adobe/design-data@3.5.23

## 1.17.18

### Patch Changes

- Updated dependencies [[`0e2c6d9`](https://github.com/adobe/spectrum-design-data/commit/0e2c6d9fe0d6029d006720eaed02b1c6fd415936), [`9c0ac76`](https://github.com/adobe/spectrum-design-data/commit/9c0ac76332d962e845457606d520f15ef9dbf6eb), [`6db2b3f`](https://github.com/adobe/spectrum-design-data/commit/6db2b3f8710563135407727c3cc38b70d3394f00), [`a5bb8f4`](https://github.com/adobe/spectrum-design-data/commit/a5bb8f4014340de17179d41a22d14b4ae01ed320)]:
  - @adobe/design-data-wasm@0.51.0
  - @adobe/design-data@3.5.22
  - @adobe/spectrum-design-data@4.28.0

## 1.17.17

### Patch Changes

- Updated dependencies [[`059f91a`](https://github.com/adobe/spectrum-design-data/commit/059f91aac56f6211c14cd67bb641ec10f51679ea), [`7663a11`](https://github.com/adobe/spectrum-design-data/commit/7663a11b763198f0f70eda93cb59fede0a7b3326), [`b802a8e`](https://github.com/adobe/spectrum-design-data/commit/b802a8efd777c5f3b55978f604495fcc998f9ae1), [`3281ab4`](https://github.com/adobe/spectrum-design-data/commit/3281ab457e3a41f67c576c14357ebdc963f73317), [`86f0620`](https://github.com/adobe/spectrum-design-data/commit/86f0620bce09a65cf5911ef1b5bf0a8af36ee135)]:
  - @adobe/design-data-wasm@0.50.1
  - @adobe/spectrum-design-data@4.28.0
  - @adobe/design-data@3.5.21

## 1.17.16

### Patch Changes

- Updated dependencies [[`4ca1f5e`](https://github.com/adobe/spectrum-design-data/commit/4ca1f5e7a6466b186f8533a19ae28bed128f2e70), [`19936f6`](https://github.com/adobe/spectrum-design-data/commit/19936f6e3df13599df4978321fd7ea3400c39d66)]:
  - @adobe/spectrum-design-data@4.27.0
  - @adobe/design-data-wasm@0.50.0
  - @adobe/design-data@3.5.20

## 1.17.15

### Patch Changes

- Updated dependencies [[`1cf7fa7`](https://github.com/adobe/spectrum-design-data/commit/1cf7fa73e1abffdfd74fefa58d592aba4ff463f7), [`c44b18b`](https://github.com/adobe/spectrum-design-data/commit/c44b18be5cbd81143711e5768b6d4bfc41d73c3b), [`fb605af`](https://github.com/adobe/spectrum-design-data/commit/fb605afbc901757d9ca8948216395d259f23adc4)]:
  - @adobe/design-data-wasm@0.49.0
  - @adobe/design-data@3.5.19
  - @adobe/spectrum-design-data@4.26.0

## 1.17.14

### Patch Changes

- Updated dependencies [[`77e7bd6`](https://github.com/adobe/spectrum-design-data/commit/77e7bd6c35a3baae0aecff99877c38dc6f8e3b03)]:
  - @adobe/spectrum-design-data@4.26.0
  - @adobe/design-data-wasm@0.48.4
  - @adobe/design-data@3.5.18

## 1.17.13

### Patch Changes

- Updated dependencies [[`fd7b902`](https://github.com/adobe/spectrum-design-data/commit/fd7b902cef56a6943f129816ddfa500e78574c8e), [`5b720ea`](https://github.com/adobe/spectrum-design-data/commit/5b720ea347d6b5e3cc2fff0b0978aba4814a3429), [`deee912`](https://github.com/adobe/spectrum-design-data/commit/deee912a6b9418264c2e0f4c03409a73239f924f), [`fc790ad`](https://github.com/adobe/spectrum-design-data/commit/fc790ade0df4eabc26330129d249f05c863750c1), [`437bb0c`](https://github.com/adobe/spectrum-design-data/commit/437bb0c90ea767c8c1d3dab8f3ff52a310b310e9), [`f67f8ce`](https://github.com/adobe/spectrum-design-data/commit/f67f8cefc916df1a45cc583ebf168c5f2afb2a69)]:
  - @adobe/spectrum-design-data@4.25.0
  - @adobe/design-data-wasm@0.48.3
  - @adobe/design-data@3.5.17

## 1.17.12

### Patch Changes

- Updated dependencies [[`eea5835`](https://github.com/adobe/spectrum-design-data/commit/eea583586194d2a858ae92b1985f41446c2e6ec0), [`5d0f9ea`](https://github.com/adobe/spectrum-design-data/commit/5d0f9eadc7d5b6bcc6446509ffd69e024a683932), [`3d26f6d`](https://github.com/adobe/spectrum-design-data/commit/3d26f6d50c7bd5f1d792667a3c454e8da2a763d3), [`ea73418`](https://github.com/adobe/spectrum-design-data/commit/ea73418880d86564bdc8c730a20abd199e0c7cf1), [`c1eda60`](https://github.com/adobe/spectrum-design-data/commit/c1eda6013b91e2a7371e7c1c3b74b86a763db1fd), [`75e8884`](https://github.com/adobe/spectrum-design-data/commit/75e888424376016bc268484cbbd669eda018c206), [`fe98f01`](https://github.com/adobe/spectrum-design-data/commit/fe98f01a55c782df3217a082a11d059d6f79748d), [`83a6d29`](https://github.com/adobe/spectrum-design-data/commit/83a6d2985f6ae0313fe2a7df965e5047632ac9b3), [`a497e06`](https://github.com/adobe/spectrum-design-data/commit/a497e06405db4189b49b665fe73cb3a408b66a3f), [`b353334`](https://github.com/adobe/spectrum-design-data/commit/b35333407360068cf6b2542107df7bdcb4287fed), [`aef0de6`](https://github.com/adobe/spectrum-design-data/commit/aef0de6e76dd3a2e4b907d9b73951707d5c30d5e), [`b526755`](https://github.com/adobe/spectrum-design-data/commit/b526755ecc5a7aeccb45fce41e26fd6c4492f32c), [`2ed3162`](https://github.com/adobe/spectrum-design-data/commit/2ed31620ef5eb1b4278243a407868412b0a16a0f)]:
  - @adobe/spectrum-design-data@4.24.0
  - @adobe/design-data-wasm@0.48.2
  - @adobe/design-data@3.5.16

## 1.17.11

### Patch Changes

- Updated dependencies [[`e0b03e6`](https://github.com/adobe/spectrum-design-data/commit/e0b03e61379f5b28323edf6a436d40c7646802de), [`7da0abe`](https://github.com/adobe/spectrum-design-data/commit/7da0abec11c80e0d741444b098ff82bd257e6332), [`8e2a2cc`](https://github.com/adobe/spectrum-design-data/commit/8e2a2cc974c3485edc5c6e896b5b9d2c4527b9e9), [`07c8446`](https://github.com/adobe/spectrum-design-data/commit/07c8446a7ca0954fe390da9c0e8e4186ddc50670), [`49ca4fb`](https://github.com/adobe/spectrum-design-data/commit/49ca4fbb30308eab487a5dd9ee82fdcacc8a4912), [`249a550`](https://github.com/adobe/spectrum-design-data/commit/249a55036c819c17af69e6e333adb8ec4f65bbc6), [`908b306`](https://github.com/adobe/spectrum-design-data/commit/908b3061492fb317ab2d07d057bb74f4e7b2589b)]:
  - @adobe/spectrum-design-data@4.23.0
  - @adobe/design-data-wasm@0.48.1
  - @adobe/design-data@3.5.15

## 1.17.10

### Patch Changes

- Updated dependencies [[`22447a6`](https://github.com/adobe/spectrum-design-data/commit/22447a63be076fe64a597493368384fbccbb36e2), [`094ee55`](https://github.com/adobe/spectrum-design-data/commit/094ee55092bbf80de3157780c2f1cc7e9c2b6aef), [`f072923`](https://github.com/adobe/spectrum-design-data/commit/f0729239c4586400ac4ed88e438f7c02ec33b954), [`95ea17d`](https://github.com/adobe/spectrum-design-data/commit/95ea17db5d22c8fedb70c547970124465526a83e), [`2eae79c`](https://github.com/adobe/spectrum-design-data/commit/2eae79cc3b83b25277e78dc42dbe3dfd13d30440), [`995095a`](https://github.com/adobe/spectrum-design-data/commit/995095ab7f655b85808da2db14a9b935b1201e1c), [`e20c31b`](https://github.com/adobe/spectrum-design-data/commit/e20c31b325d47e77e6e25fd58e054aca0b550e82), [`2220d70`](https://github.com/adobe/spectrum-design-data/commit/2220d70dce0e86141f8d990713afe5a712c1086c), [`7e8aad9`](https://github.com/adobe/spectrum-design-data/commit/7e8aad9714a65dc6359db4be1b8138b6a19cb5f7), [`7d21961`](https://github.com/adobe/spectrum-design-data/commit/7d2196185165f640d97e10980789c71ea087f96f), [`821d819`](https://github.com/adobe/spectrum-design-data/commit/821d81914ecf90f68135c10942d4b8332eb278e3), [`34f7ba6`](https://github.com/adobe/spectrum-design-data/commit/34f7ba6cfe49befa973c1c75d0fd0a8a53a58e08), [`72d46ef`](https://github.com/adobe/spectrum-design-data/commit/72d46ef16d499c6b2490e7e6a6495e251d61f883)]:
  - @adobe/spectrum-design-data@4.22.0
  - @adobe/design-data-wasm@0.48.0
  - @adobe/design-data@3.5.14

## 1.17.9

### Patch Changes

- Updated dependencies [[`999f989`](https://github.com/adobe/spectrum-design-data/commit/999f989d6c0eb3eb082e6622aa6471f7359f1b78), [`dd53a94`](https://github.com/adobe/spectrum-design-data/commit/dd53a94b79fe77d2e2880f2bd209d3eb90749eaf), [`3da74a3`](https://github.com/adobe/spectrum-design-data/commit/3da74a3d42870eb0f5478fca1afa1e5a28011d77), [`27f212b`](https://github.com/adobe/spectrum-design-data/commit/27f212b4080c724142baf82e648d671f4034e0de), [`3bcb695`](https://github.com/adobe/spectrum-design-data/commit/3bcb695f8b03b5048b5ea001645a4874b7e5a960), [`38de31b`](https://github.com/adobe/spectrum-design-data/commit/38de31b5597662cc1fb8ad80d0c54c9bf9602424), [`97e6620`](https://github.com/adobe/spectrum-design-data/commit/97e66201e4fb811e6e91e62b027b5fda991371d8), [`dfddd84`](https://github.com/adobe/spectrum-design-data/commit/dfddd84de960ee8aabd522bb11642bf091c03c18), [`4ce033f`](https://github.com/adobe/spectrum-design-data/commit/4ce033f661b560ee63fa892d05f772c7802eb38e), [`cfcba7f`](https://github.com/adobe/spectrum-design-data/commit/cfcba7f99758a1ac80053da38d46ee9f60099fd0), [`f674be1`](https://github.com/adobe/spectrum-design-data/commit/f674be175056a1f9fa6feae45e091ff4c05692c4), [`171ec61`](https://github.com/adobe/spectrum-design-data/commit/171ec61e3138fb08c2e130fe5023a6a2d18a4aef), [`6a6a6fa`](https://github.com/adobe/spectrum-design-data/commit/6a6a6fa0916a96063509bde237fd6bb1fda731c8), [`7b60b86`](https://github.com/adobe/spectrum-design-data/commit/7b60b86dd0c7f454fcdc14ca55130b3e916f38ff), [`3a23ea6`](https://github.com/adobe/spectrum-design-data/commit/3a23ea6c250e757c75a4407f5c0e505fce90b6aa), [`dac8c86`](https://github.com/adobe/spectrum-design-data/commit/dac8c864f33757c74751a36ce1ab9725a5189ad6)]:
  - @adobe/spectrum-design-data@4.21.0
  - @adobe/design-data-wasm@0.47.0
  - @adobe/design-data@3.5.13

## 1.17.8

### Patch Changes

- Updated dependencies [[`38bd86b`](https://github.com/adobe/spectrum-design-data/commit/38bd86bb446caf6519d5794ea1f776713ed38cfa), [`38fb8cd`](https://github.com/adobe/spectrum-design-data/commit/38fb8cde571a0bc133383567b0729a9402836901)]:
  - @adobe/design-data-wasm@0.46.2
  - @adobe/spectrum-design-data@4.20.1
  - @adobe/design-data@3.5.12

## 1.17.7

### Patch Changes

- Updated dependencies [[`efbd71d`](https://github.com/adobe/spectrum-design-data/commit/efbd71d22426fd744e33ff6e07a10f5a3c9f41b4), [`daaab61`](https://github.com/adobe/spectrum-design-data/commit/daaab615fc539ad950732f435dc4afa3e033b1c5), [`c3c49ff`](https://github.com/adobe/spectrum-design-data/commit/c3c49ff9924b29f27470f33d26918ee711a0df1d), [`ee1fedf`](https://github.com/adobe/spectrum-design-data/commit/ee1fedf929c8431b27d3e11a2c5567062b104bcf), [`2c00fbb`](https://github.com/adobe/spectrum-design-data/commit/2c00fbbcc87fbcb83c4df65bbed945aabfea776c), [`bb8d21f`](https://github.com/adobe/spectrum-design-data/commit/bb8d21f39e6737f32e8a6a6aa5dd9145b34e7f04), [`5f88d47`](https://github.com/adobe/spectrum-design-data/commit/5f88d475c185b17eb558c6f9ba7c48cecaacd813)]:
  - @adobe/design-data-wasm@0.46.1
  - @adobe/spectrum-design-data@4.20.0
  - @adobe/design-data@3.5.11

## 1.17.6

### Patch Changes

- Updated dependencies [[`a58680f`](https://github.com/adobe/spectrum-design-data/commit/a58680f880f522ea313b12688ebf8677e3bf20c2), [`bb5ba19`](https://github.com/adobe/spectrum-design-data/commit/bb5ba193ef81fa19827a86f7903dea584002f36b), [`af63454`](https://github.com/adobe/spectrum-design-data/commit/af63454217d57847add768b993d51bed8b710b0c), [`8dff4e9`](https://github.com/adobe/spectrum-design-data/commit/8dff4e99bfdc41dd60d5e5e2ec29affdda1357ae), [`a6a59f6`](https://github.com/adobe/spectrum-design-data/commit/a6a59f6a85c49880056529ed9e9130561d903b8e), [`286bb34`](https://github.com/adobe/spectrum-design-data/commit/286bb341c1dab689600b50c507050f63e0d56cab), [`ee301de`](https://github.com/adobe/spectrum-design-data/commit/ee301de7f3cffb44a5c4b9f03fcb10ae0cf63279), [`97b777d`](https://github.com/adobe/spectrum-design-data/commit/97b777d328dfefe3e92ea1aef4074d4d8903ac24), [`b3483a4`](https://github.com/adobe/spectrum-design-data/commit/b3483a49517df1e059c631f9b7d6f8e8821d2122), [`9768fb8`](https://github.com/adobe/spectrum-design-data/commit/9768fb8278bade0906ec1ca6f6c732a18cec7d87)]:
  - @adobe/spectrum-design-data@4.19.0
  - @adobe/design-data-wasm@0.46.0
  - @adobe/design-data@3.5.10

## 1.17.5

### Patch Changes

- Updated dependencies [[`6c4cd40`](https://github.com/adobe/spectrum-design-data/commit/6c4cd40135cc1a780faa7cca86d6a850653d42e9), [`69204da`](https://github.com/adobe/spectrum-design-data/commit/69204da5cdf469b853bd842a37ce7a66741c9843), [`eb01078`](https://github.com/adobe/spectrum-design-data/commit/eb0107820e97b8260eba499808644f7648213151), [`30f2514`](https://github.com/adobe/spectrum-design-data/commit/30f251455b6a883bb4237093d3cc8df71120f042), [`30f2514`](https://github.com/adobe/spectrum-design-data/commit/30f251455b6a883bb4237093d3cc8df71120f042), [`82da6cb`](https://github.com/adobe/spectrum-design-data/commit/82da6cb6cd974529cbf9e3ecf04f37971a90529c), [`0f933f6`](https://github.com/adobe/spectrum-design-data/commit/0f933f6e01bf68a885c8b756dd299f37586c41b7), [`7bdacf5`](https://github.com/adobe/spectrum-design-data/commit/7bdacf5549d1f6a3a49ca0711c52d39ccd47b349), [`276c54a`](https://github.com/adobe/spectrum-design-data/commit/276c54a501806744cd8ce6a476e17564f0e6503b), [`155e81e`](https://github.com/adobe/spectrum-design-data/commit/155e81e4079d6ff6c9f4d6b4eaba6c2f1d7ab280), [`7dd3d35`](https://github.com/adobe/spectrum-design-data/commit/7dd3d3507e2efa1825b4292caae5643fc0006826), [`def2931`](https://github.com/adobe/spectrum-design-data/commit/def293107eb81af5e68849c52aa1f2407692c556), [`68e78d1`](https://github.com/adobe/spectrum-design-data/commit/68e78d14ddfb5cd9741716fe1406798b9d652797), [`0c5e6bf`](https://github.com/adobe/spectrum-design-data/commit/0c5e6bfb980c87ca9e4a25fb4f5c83be72d6121e), [`59ef387`](https://github.com/adobe/spectrum-design-data/commit/59ef3877aae477e38bd57be36043932aa1dc3768), [`4d8d89d`](https://github.com/adobe/spectrum-design-data/commit/4d8d89d0420f8f7941c1a7cb0a73d09ecaac463a)]:
  - @adobe/spectrum-design-data@4.18.0
  - @adobe/design-data-wasm@0.45.0
  - @adobe/design-data@3.5.9

## 1.17.4

### Patch Changes

- [#2368](https://github.com/adobe/spectrum-design-data/pull/2368) [`3f12383`](https://github.com/adobe/spectrum-design-data/commit/3f12383163004aef40772d9c407823a6874c26ea) Thanks [@GarthDB](https://github.com/GarthDB)! - Hide the `design-data-agent` and `s2-docs` skills from `npx skills add adobe/spectrum-design-data`.
  - **tools/design-data-agent-mcp/skills/design-data/SKILL.md**: add `metadata.internal: true`.
  - **tools/s2-docs-mcp/skills/s2-docs/SKILL.md**: add `metadata.internal: true`.

- Updated dependencies [[`9b6fdd6`](https://github.com/adobe/spectrum-design-data/commit/9b6fdd68dcda01b407144481ab0819ce094da609), [`76b78a8`](https://github.com/adobe/spectrum-design-data/commit/76b78a81388277e0827a5e132d30de15034f204b), [`cc07933`](https://github.com/adobe/spectrum-design-data/commit/cc079332fa26e86020b10b47add2523d06816100), [`e100376`](https://github.com/adobe/spectrum-design-data/commit/e1003763db31b4e715e15ea1531b8b792c3717e3), [`99913d6`](https://github.com/adobe/spectrum-design-data/commit/99913d6050817b52481fb755547786052451b68f), [`d13a409`](https://github.com/adobe/spectrum-design-data/commit/d13a40912c5786af46e2cfbea8d0adb64a7b09a7), [`5aaee4b`](https://github.com/adobe/spectrum-design-data/commit/5aaee4b0c38655e817a8db7833e92c02637d255a), [`193d411`](https://github.com/adobe/spectrum-design-data/commit/193d411e53539511d2c29e5f096bc806f7f01b4b), [`bca96af`](https://github.com/adobe/spectrum-design-data/commit/bca96af610d10ca9fe6c6ec34802a04949fc9983), [`d3bd04c`](https://github.com/adobe/spectrum-design-data/commit/d3bd04c888933e6850e643ef17adb23aa2710611)]:
  - @adobe/spectrum-design-data@4.17.0
  - @adobe/design-data-wasm@0.44.0
  - @adobe/design-data@3.5.8

## 1.17.3

### Patch Changes

- Updated dependencies [[`b1977c0`](https://github.com/adobe/spectrum-design-data/commit/b1977c08ed10dcbca23fa72b5ac5b5996690627e), [`aefe694`](https://github.com/adobe/spectrum-design-data/commit/aefe694585512f8950f8804679d55359ee3f1071), [`c254238`](https://github.com/adobe/spectrum-design-data/commit/c2542382ab053cd97364f3c94cd7bd1b266d3fa4), [`9266ceb`](https://github.com/adobe/spectrum-design-data/commit/9266ceb647de7617c2fc54d84f7e1a7a43a63c45), [`ec721cc`](https://github.com/adobe/spectrum-design-data/commit/ec721cc77218ba2cb8119de29391437355948856), [`703a27f`](https://github.com/adobe/spectrum-design-data/commit/703a27f3545374fa83d9911ba83c2858b530c09d), [`c194d57`](https://github.com/adobe/spectrum-design-data/commit/c194d57e447ef7881ed93802984e6c2999714877), [`c194d57`](https://github.com/adobe/spectrum-design-data/commit/c194d57e447ef7881ed93802984e6c2999714877), [`7f34d29`](https://github.com/adobe/spectrum-design-data/commit/7f34d29ad83d19bc9f6fa6c56fdebdf122d7743c), [`c6973f9`](https://github.com/adobe/spectrum-design-data/commit/c6973f92bbe9e25589612788eeb40eaf2dac3b91), [`6271371`](https://github.com/adobe/spectrum-design-data/commit/627137170933f6680dd5566c7413f8a0b931404d), [`9ca0880`](https://github.com/adobe/spectrum-design-data/commit/9ca0880a7ac00d0ec535f2aaf47bdc1a3409761f), [`cccf95a`](https://github.com/adobe/spectrum-design-data/commit/cccf95a9cc07d0deb2fbec881815a63891f1b455), [`db05891`](https://github.com/adobe/spectrum-design-data/commit/db058915fc2413e18644f6d70083dadecf6bbf1c)]:
  - @adobe/spectrum-design-data@4.16.0
  - @adobe/design-data-wasm@0.43.0
  - @adobe/design-data@3.5.7

## 1.17.2

### Patch Changes

- Updated dependencies [[`e66025c`](https://github.com/adobe/spectrum-design-data/commit/e66025cd58d1cf439052cba0e7842ebe1af526d5), [`e6620e8`](https://github.com/adobe/spectrum-design-data/commit/e6620e8d1ce52f7476158a23da9986fd5ae48ec3), [`2bc2577`](https://github.com/adobe/spectrum-design-data/commit/2bc2577eb71868c1457b53fcc536e523378e7071), [`f3817f0`](https://github.com/adobe/spectrum-design-data/commit/f3817f02db13ffe529a6d5080f412f73b010c38c), [`1277600`](https://github.com/adobe/spectrum-design-data/commit/1277600ad08b345e73113a4f51295d3d5e59fb4f), [`80bb941`](https://github.com/adobe/spectrum-design-data/commit/80bb9417a06d17480311c55cd093611d777e4686), [`07a4a8c`](https://github.com/adobe/spectrum-design-data/commit/07a4a8cc692fa60bd1c05e37f2055997b1a67dcd), [`6cb7e41`](https://github.com/adobe/spectrum-design-data/commit/6cb7e41d6c88e9cf3c94e66d7fc60c3577e64bf7), [`eb08e29`](https://github.com/adobe/spectrum-design-data/commit/eb08e29000f32d48740719115c64bf1ab2fd87aa), [`b12e603`](https://github.com/adobe/spectrum-design-data/commit/b12e603ce53b6271ade37939cbd8cbdf446dfa66), [`bce3fd8`](https://github.com/adobe/spectrum-design-data/commit/bce3fd86b939aed9173d7af7cbf10b56eb062add), [`ad11046`](https://github.com/adobe/spectrum-design-data/commit/ad110465d9dbd2215e5133b49683840b28af674f), [`0bfc4c9`](https://github.com/adobe/spectrum-design-data/commit/0bfc4c92d034b217233ca3d6466f32a9f93c62e4), [`a6b6d80`](https://github.com/adobe/spectrum-design-data/commit/a6b6d80a04a9f3ad3b095ab6f6b85b3fb2c49324), [`a6b6d80`](https://github.com/adobe/spectrum-design-data/commit/a6b6d80a04a9f3ad3b095ab6f6b85b3fb2c49324), [`5034a2f`](https://github.com/adobe/spectrum-design-data/commit/5034a2fec98579df82e93ec5c87ba0f1601bd0f9), [`5d07cf2`](https://github.com/adobe/spectrum-design-data/commit/5d07cf2ea58df7670371fb73106d03b0ea52a3a3)]:
  - @adobe/spectrum-design-data@4.15.0
  - @adobe/design-data-wasm@0.42.0
  - @adobe/design-data@3.5.6

## 1.17.1

### Patch Changes

- Updated dependencies [[`8bde8e7`](https://github.com/adobe/spectrum-design-data/commit/8bde8e7f040d29cd0778688e502ecd6c9c30062d), [`e55a994`](https://github.com/adobe/spectrum-design-data/commit/e55a994b93bfa50639ca8166323a30d3de2295ed), [`caa2126`](https://github.com/adobe/spectrum-design-data/commit/caa21265f866f18dde2112f9aa301893aaa6db2b), [`2250dd7`](https://github.com/adobe/spectrum-design-data/commit/2250dd718ce5d58ec85cde94fbb1ee243b427193), [`1c091eb`](https://github.com/adobe/spectrum-design-data/commit/1c091eb9c3fa38e39f76afdb754157ce89ccb4eb)]:
  - @adobe/spectrum-design-data@4.14.0
  - @adobe/design-data-wasm@0.41.5
  - @adobe/design-data@3.5.5

## 1.17.0

### Minor Changes

- [#2290](https://github.com/adobe/spectrum-design-data/pull/2290) [`d71c67d`](https://github.com/adobe/spectrum-design-data/commit/d71c67d892ebeb58b4b054f5be66ab06a76a44b5) Thanks [@GarthDB](https://github.com/GarthDB)! - `query_tokens` and `suggest_token` now show the own resolved value of alias tokens, so agents no
  longer chain `query uuid=` calls. A dark token shows its dark value; modes it does not name use
  the defaults. Composite values are not shown. Pass `view: "full"` to also get the alias `chain`.
  `query_tokens` no longer repeats `$schema` and `uuid` in `raw` or returns `schemaUrl`, so its
  output is about 28% smaller. `suggest_token` no longer returns the `file` path.

### Patch Changes

- Updated dependencies [[`f8ce10c`](https://github.com/adobe/spectrum-design-data/commit/f8ce10cca525b4e062531f982d038e009222e68f), [`2246a09`](https://github.com/adobe/spectrum-design-data/commit/2246a098788c616b5f31a49b991de224d58c5a97), [`d228f16`](https://github.com/adobe/spectrum-design-data/commit/d228f1660a5d0d9a8d7f72eb58617becdf09699d), [`08799f5`](https://github.com/adobe/spectrum-design-data/commit/08799f5a100a47c7b55d11094823d5ebc01a5002), [`f982bdf`](https://github.com/adobe/spectrum-design-data/commit/f982bdfd07353b0dc844161411f31efa89f17f77), [`8899481`](https://github.com/adobe/spectrum-design-data/commit/8899481eb97fdcb2fd3f1f68b25df830c0748f66), [`7666449`](https://github.com/adobe/spectrum-design-data/commit/7666449ae3db1654288601f3135ca6dc53666e40), [`6053bbc`](https://github.com/adobe/spectrum-design-data/commit/6053bbc3525b8fc716c199d2322639839c18f36e), [`d56e122`](https://github.com/adobe/spectrum-design-data/commit/d56e122a9d744f5e23dd6742c31d58a30f1043ad), [`d22fc86`](https://github.com/adobe/spectrum-design-data/commit/d22fc8630e5ede7cae3c03abb04799faa5040edd), [`05127b9`](https://github.com/adobe/spectrum-design-data/commit/05127b942f8426c53be0cfb198f2ecbe9e2e521f), [`3886f7d`](https://github.com/adobe/spectrum-design-data/commit/3886f7d2a7ec9b50e40a1a179e861efc068630fe), [`196b433`](https://github.com/adobe/spectrum-design-data/commit/196b4330ad07e5ba081862ad678df1c1fbd0e4a3), [`13c1fc2`](https://github.com/adobe/spectrum-design-data/commit/13c1fc26edc2a89090296252e110bafaf57fe4fc), [`269d24f`](https://github.com/adobe/spectrum-design-data/commit/269d24f2d42f975495810652c1ad75c253261983), [`d32928f`](https://github.com/adobe/spectrum-design-data/commit/d32928fd251158a3f1649da8343595588c49899e), [`764ebe7`](https://github.com/adobe/spectrum-design-data/commit/764ebe783279fc19bc5aca3cd5496d0b2742c5c5), [`0c4e70a`](https://github.com/adobe/spectrum-design-data/commit/0c4e70aae9d0e936d13c463225ee8dac0f99811e), [`64039eb`](https://github.com/adobe/spectrum-design-data/commit/64039eb426a53185fa6575ebc97b80dfe766903b), [`d9a7532`](https://github.com/adobe/spectrum-design-data/commit/d9a75327b50b079325ba05c62ea290ffddd18e60), [`2a0c8bb`](https://github.com/adobe/spectrum-design-data/commit/2a0c8bbec8f706c947f6025f6440ac6f0068353c)]:
  - @adobe/spectrum-design-data@4.13.0
  - @adobe/design-data-wasm@0.41.4
  - @adobe/design-data@3.5.4

## 1.16.25

### Patch Changes

- Updated dependencies [[`b5269ab`](https://github.com/adobe/spectrum-design-data/commit/b5269ab5a98bd7d0673e0e0cb53d5c0bc5f423f8), [`4f1b66c`](https://github.com/adobe/spectrum-design-data/commit/4f1b66c2e1f0cbfe6a541ab0c4c452c7bef72a22), [`16a62d7`](https://github.com/adobe/spectrum-design-data/commit/16a62d747f2dd46fbb8b757af4a7960d20964fb6), [`f4c5ee1`](https://github.com/adobe/spectrum-design-data/commit/f4c5ee164c08f7031fa55ce07512ab0150220654), [`536bf0e`](https://github.com/adobe/spectrum-design-data/commit/536bf0ece507d0f12ece284566012d544d8996b7), [`19b9146`](https://github.com/adobe/spectrum-design-data/commit/19b9146a6f843c059710bb07ef320cf96365c17b)]:
  - @adobe/spectrum-design-data@4.12.0
  - @adobe/design-data-wasm@0.41.3
  - @adobe/design-data@3.5.3

## 1.16.24

### Patch Changes

- Updated dependencies [[`da7c4d1`](https://github.com/adobe/spectrum-design-data/commit/da7c4d1d18da6cd357329f66363fc1166e40a8a5)]:
  - @adobe/spectrum-design-data@4.11.0
  - @adobe/design-data-wasm@0.41.2
  - @adobe/design-data@3.5.2

## 1.16.23

### Patch Changes

- Updated dependencies [[`d515b35`](https://github.com/adobe/spectrum-design-data/commit/d515b350b2c69362b5433f9a1153abcb8f1e979e), [`ba2c840`](https://github.com/adobe/spectrum-design-data/commit/ba2c840e9fc8ab1b601244fc17b94f83aa27b74d), [`0503e40`](https://github.com/adobe/spectrum-design-data/commit/0503e4088e2ec41def198bf88d5e6707da3cf5cd), [`cb17ae3`](https://github.com/adobe/spectrum-design-data/commit/cb17ae3eeb4f1293c2e4e713283d58fcc96abb76), [`2cce5ce`](https://github.com/adobe/spectrum-design-data/commit/2cce5ce06e559d3706e31b5938386cf6dd3148f2), [`37d82fc`](https://github.com/adobe/spectrum-design-data/commit/37d82fc12fcc72cbf0d64d52c196dd5daa0acaa4), [`5e583a8`](https://github.com/adobe/spectrum-design-data/commit/5e583a8cd69e218987bba2e272664d5f356bf622)]:
  - @adobe/spectrum-design-data@4.10.0
  - @adobe/design-data-wasm@0.41.1
  - @adobe/design-data@3.5.1

## 1.16.22

### Patch Changes

- [#2197](https://github.com/adobe/spectrum-design-data/pull/2197) [`7161bb0`](https://github.com/adobe/spectrum-design-data/commit/7161bb00cb098860da8b68a7859f4a2d5ae1c6f2) Thanks [@GarthDB](https://github.com/GarthDB)! - Every place that shows or matches a token name now uses the legacy name the engine
  derives (`extract_legacy_key`), pinned or not (proposal 023, slice 1).
  - Wasm `TokenResult` gains `legacyName`.
  - Recipe renders, scene `token` labels, the site and spec sheets show legacy names for
    unpinned tokens (about 1,808 live token rows, 930 distinct names; pixels do not).
  - A recipe selector's `legacyKey` matches the derived legacy name, and `rank_key` no
    longer counts the `legacyKey` pin as a name field, so site `candidates[].rank`
    changes for pinned tokens and pinned and unpinned tokens can now tie.
  - MCP `design-data-query`, `token-usage` and friends return the legacy name, resolve
    mode-dependent aliases through it, and still accept the old `field=value` text.
  - Removes 164 token `legacyKey` pins that now equal the derived name. Legacy output
    (`@adobe/spectrum-tokens`) is byte-identical.

- Updated dependencies [[`e562a93`](https://github.com/adobe/spectrum-design-data/commit/e562a932cd3a026fd9b822fe4a75263883cf5f8c), [`5317fa5`](https://github.com/adobe/spectrum-design-data/commit/5317fa5872af945bb60382908eaf0beb1862180e), [`e7ce3e2`](https://github.com/adobe/spectrum-design-data/commit/e7ce3e20426ed7809dbf428d97ca8969d8a2c28a), [`c46cf6e`](https://github.com/adobe/spectrum-design-data/commit/c46cf6eebf93a9e11d401c8c5093855db5bb12fe), [`3c88728`](https://github.com/adobe/spectrum-design-data/commit/3c887287d06b810fcc8d08d32ceab5dc742c78ce), [`be416a9`](https://github.com/adobe/spectrum-design-data/commit/be416a95f6630f10528118bacab2932042185d4f), [`a8c2821`](https://github.com/adobe/spectrum-design-data/commit/a8c28218ef86fc755f997cc7d3ff221092c61c3e), [`6f12d24`](https://github.com/adobe/spectrum-design-data/commit/6f12d245d062e6f892c216e33a714bfcc80e0eab), [`33161dc`](https://github.com/adobe/spectrum-design-data/commit/33161dce8ed8f68ccd4054131c7b85d063571e85), [`335e55c`](https://github.com/adobe/spectrum-design-data/commit/335e55cddfa2dd35ed97c9f8fa4e848487bcc300), [`1eb5fb9`](https://github.com/adobe/spectrum-design-data/commit/1eb5fb94759c238d21e97b273c3238d308b76499), [`82a1b1d`](https://github.com/adobe/spectrum-design-data/commit/82a1b1dcb80bbef7cfe0946e190167bc579162ea), [`365bf9f`](https://github.com/adobe/spectrum-design-data/commit/365bf9f3b8f185ae1047195f6a40b88d68d77f78), [`37a8405`](https://github.com/adobe/spectrum-design-data/commit/37a8405aacbd838417eca0378fc8fe98729aa8e1), [`00620bb`](https://github.com/adobe/spectrum-design-data/commit/00620bb8d94d9e80347692e5f82c36384d09cee1), [`3f4c588`](https://github.com/adobe/spectrum-design-data/commit/3f4c5884c886cfebdef8a17384b19093cc7764f7), [`9f22db7`](https://github.com/adobe/spectrum-design-data/commit/9f22db7215a4717a582c18742c14eda930984274), [`1d15af6`](https://github.com/adobe/spectrum-design-data/commit/1d15af6649c9608a16a5da0831080140c1788c5e), [`ed99a50`](https://github.com/adobe/spectrum-design-data/commit/ed99a50ff4a1d96acf6192e54f4e2d153e85685d), [`e9efde3`](https://github.com/adobe/spectrum-design-data/commit/e9efde3608f392c6b21d1d2ba81b04a1223b6f26), [`ebc93d2`](https://github.com/adobe/spectrum-design-data/commit/ebc93d2844fe357dd9bff2b407b460913da3bf6e), [`3839b90`](https://github.com/adobe/spectrum-design-data/commit/3839b90d11459e815ab2665495fa6700825f9f45), [`523e156`](https://github.com/adobe/spectrum-design-data/commit/523e156068b9ff7bad4cc24391cc559a32993282), [`6c09a68`](https://github.com/adobe/spectrum-design-data/commit/6c09a68a1a5349f4769ba9fb4f1d459bc44dc0b8), [`b47404c`](https://github.com/adobe/spectrum-design-data/commit/b47404c4d050457146073ec3bfc0478afe8954c5), [`8d8c79e`](https://github.com/adobe/spectrum-design-data/commit/8d8c79ec0131dd7fc7abbaf20844bf80472cc630), [`7161bb0`](https://github.com/adobe/spectrum-design-data/commit/7161bb00cb098860da8b68a7859f4a2d5ae1c6f2)]:
  - @adobe/spectrum-design-data@4.9.0
  - @adobe/design-data-wasm@0.41.0
  - @adobe/design-data@3.5.0

## 1.16.21

### Patch Changes

- Updated dependencies [[`33a62fc`](https://github.com/adobe/spectrum-design-data/commit/33a62fc9e19a840655b6a07320a399645c4dfa48), [`36b0fcb`](https://github.com/adobe/spectrum-design-data/commit/36b0fcb5be3f5a56fc6823d87b5f2f801f71a968), [`a302bb1`](https://github.com/adobe/spectrum-design-data/commit/a302bb18a4c62e28bcf2225cd1982565fa3b2e7c), [`19c3c5f`](https://github.com/adobe/spectrum-design-data/commit/19c3c5fc821ebc02a3d0da2ebf576cb0c0351b4d), [`7f72fe6`](https://github.com/adobe/spectrum-design-data/commit/7f72fe60e6d08a50cdc0f1c20091b09161fb7391), [`142e355`](https://github.com/adobe/spectrum-design-data/commit/142e3551826885603e908c9a0c0fb6c5ae6ee9fd), [`07569f2`](https://github.com/adobe/spectrum-design-data/commit/07569f2b0925208188b1b835236763abbec42a61), [`f9f6c7b`](https://github.com/adobe/spectrum-design-data/commit/f9f6c7b7fef02225ed6df7d5cb45237f6e6d6622), [`849bd9a`](https://github.com/adobe/spectrum-design-data/commit/849bd9a1845e7257e4db1dd89e46e4e5891378bd), [`a5c3872`](https://github.com/adobe/spectrum-design-data/commit/a5c38722cd696272eeff263af75efa8c0b0aa1d8), [`13bcdc5`](https://github.com/adobe/spectrum-design-data/commit/13bcdc59c1425704da0ec63bf7d480c5f66472a0)]:
  - @adobe/spectrum-design-data@4.8.0
  - @adobe/design-data-wasm@0.40.1
  - @adobe/design-data@3.4.9

## 1.16.20

### Patch Changes

- Updated dependencies [[`d574a13`](https://github.com/adobe/spectrum-design-data/commit/d574a1313b6ba5b5137639a0712891c53024dbda), [`6a03010`](https://github.com/adobe/spectrum-design-data/commit/6a03010383dfd24e91f6e40ea85d71ee3fc25f61), [`c0f615a`](https://github.com/adobe/spectrum-design-data/commit/c0f615a7a84012535d6f917459ec02b1dec2e554), [`2da7210`](https://github.com/adobe/spectrum-design-data/commit/2da721047556bfaa4347f1c9d6621545191c5d54), [`9fe574d`](https://github.com/adobe/spectrum-design-data/commit/9fe574d74025256d5cac834679c922ddd1e7a56f), [`bd1b27a`](https://github.com/adobe/spectrum-design-data/commit/bd1b27a7fd52b809ed92b3b734a59070ea71e4e2), [`93ab1a2`](https://github.com/adobe/spectrum-design-data/commit/93ab1a2903998c6e224e9b408015921bace540fa), [`a8a24d2`](https://github.com/adobe/spectrum-design-data/commit/a8a24d29a699a6bed5677050e24de236e3b4e72d), [`6e41b8e`](https://github.com/adobe/spectrum-design-data/commit/6e41b8e3231c197d72d751d0fd9554fe478c02ca), [`5f0cdaf`](https://github.com/adobe/spectrum-design-data/commit/5f0cdafd9ff88a89df8e0afb1dfca63072fe24da), [`a1f1b76`](https://github.com/adobe/spectrum-design-data/commit/a1f1b76b9d71353b17afb51de938cd09ad86ee80), [`2db54c1`](https://github.com/adobe/spectrum-design-data/commit/2db54c11a255a8425466b50901f39e4b6aed82fc), [`0751b09`](https://github.com/adobe/spectrum-design-data/commit/0751b091c67e1d1f6864749bc27ade960ec4306a), [`7ff7975`](https://github.com/adobe/spectrum-design-data/commit/7ff79759a691b3c885d3339fba0d7be0b091c61a), [`2ea6a24`](https://github.com/adobe/spectrum-design-data/commit/2ea6a246ae569a68facce12ae4440f81f59e5ce6), [`2db54c1`](https://github.com/adobe/spectrum-design-data/commit/2db54c11a255a8425466b50901f39e4b6aed82fc), [`4efe4f6`](https://github.com/adobe/spectrum-design-data/commit/4efe4f68e158e46f06ccfec0c65e1227050da038)]:
  - @adobe/spectrum-design-data@4.7.0
  - @adobe/design-data-wasm@0.40.0
  - @adobe/design-data@3.4.8

## 1.16.19

### Patch Changes

- Updated dependencies [[`ea5fa64`](https://github.com/adobe/spectrum-design-data/commit/ea5fa640075f81854392f207f22c5004eaef5f06), [`cfa233d`](https://github.com/adobe/spectrum-design-data/commit/cfa233d29d01dec8de0f25feb7a795ef68c3e9ed), [`ff59961`](https://github.com/adobe/spectrum-design-data/commit/ff59961021dd08b03a9490948cdfb112ea97c04b), [`3d02271`](https://github.com/adobe/spectrum-design-data/commit/3d022713e7f332d6f8eb7912b5155fad6a06b03b), [`184612a`](https://github.com/adobe/spectrum-design-data/commit/184612abb1695edca5b0415ae58c90351777cda3), [`51696d4`](https://github.com/adobe/spectrum-design-data/commit/51696d4007e14d86aaaf70b76ba9a1a47ac79b31), [`16c9590`](https://github.com/adobe/spectrum-design-data/commit/16c95907ff7452b367417d03c123ac79f5751c65), [`22a48fd`](https://github.com/adobe/spectrum-design-data/commit/22a48fda909f8a786ca8b4a3470cc6c1d54b36d3), [`af2f1e8`](https://github.com/adobe/spectrum-design-data/commit/af2f1e805cb9b96ff9adfccf62fc848b9cabec71), [`064fd46`](https://github.com/adobe/spectrum-design-data/commit/064fd46c901e7b9133929242c088a9e37a528a19), [`511dd95`](https://github.com/adobe/spectrum-design-data/commit/511dd9587e541cadb7be3fb345a7765756095c08), [`96efb8e`](https://github.com/adobe/spectrum-design-data/commit/96efb8e7adeb5ed093c4c755df110675e0ff7db3), [`bceef53`](https://github.com/adobe/spectrum-design-data/commit/bceef532dc1943f67280563cc997f1cc40b57f81), [`b1da385`](https://github.com/adobe/spectrum-design-data/commit/b1da3859c7cd25a64dab4f98fe3046d518b0a969), [`6d455ab`](https://github.com/adobe/spectrum-design-data/commit/6d455abbccf06bba76ab55ea12aef8f431894a03), [`9ac6deb`](https://github.com/adobe/spectrum-design-data/commit/9ac6deb925ea33b70d6c99cdb630cf5b4997d2e5)]:
  - @adobe/spectrum-design-data@4.6.0
  - @adobe/design-data-wasm@0.39.0
  - @adobe/design-data@3.4.7

## 1.16.18

### Patch Changes

- Updated dependencies [[`e7dd109`](https://github.com/adobe/spectrum-design-data/commit/e7dd109667fb380b6b7ef38d6ee9fe3d176e0e6d), [`53d831f`](https://github.com/adobe/spectrum-design-data/commit/53d831fc76fde3f2bb934c01256dc8229de9ccd6), [`36748e9`](https://github.com/adobe/spectrum-design-data/commit/36748e96392f05b8e41c6b2aecfe480ec614b8af), [`ac0d750`](https://github.com/adobe/spectrum-design-data/commit/ac0d75035b589ab4df3f3b2fe040068080b20767), [`5f32e67`](https://github.com/adobe/spectrum-design-data/commit/5f32e67bef710b6d1fc5dca1fca661ff06df8392), [`f3dbfc8`](https://github.com/adobe/spectrum-design-data/commit/f3dbfc82b22d5bf72b1edbda8ca95cc999313b7e), [`b32eb66`](https://github.com/adobe/spectrum-design-data/commit/b32eb6630a42f5f17cff4f59214e50afcbe1385d), [`5129ac5`](https://github.com/adobe/spectrum-design-data/commit/5129ac567430ed2f752db1d35f0f78b55e8e101a), [`db18b8f`](https://github.com/adobe/spectrum-design-data/commit/db18b8fc7cc699d4a73bf5cf09e73269b9f90d1b), [`84a4efe`](https://github.com/adobe/spectrum-design-data/commit/84a4efed661b6b64348fe86f36e4ed8726f6661f)]:
  - @adobe/spectrum-design-data@4.5.0
  - @adobe/design-data-wasm@0.38.4
  - @adobe/design-data@3.4.6

## 1.16.17

### Patch Changes

- Updated dependencies [[`7f9260e`](https://github.com/adobe/spectrum-design-data/commit/7f9260eb9ee3c2de4829c4244ec3b4035e454e69), [`a6f11f0`](https://github.com/adobe/spectrum-design-data/commit/a6f11f066167f6baff7966074daed551c1320146), [`c58d755`](https://github.com/adobe/spectrum-design-data/commit/c58d7552f51a359c06a70e0d6c54582487aa42b1), [`bb3f543`](https://github.com/adobe/spectrum-design-data/commit/bb3f5435935c03cc4524010f8c0b8afea732e45d), [`93cacaf`](https://github.com/adobe/spectrum-design-data/commit/93cacaf71c816a8487e0597ee731be0473434253)]:
  - @adobe/spectrum-design-data@4.4.0
  - @adobe/design-data-wasm@0.38.3
  - @adobe/design-data@3.4.5

## 1.16.16

### Patch Changes

- Updated dependencies [[`1501aee`](https://github.com/adobe/spectrum-design-data/commit/1501aeed0277a01d90e98f63e9a3e500af8242e8), [`7b7c335`](https://github.com/adobe/spectrum-design-data/commit/7b7c3350ac2f67ea62e2684b6c5737e7f01f344f), [`c148ebc`](https://github.com/adobe/spectrum-design-data/commit/c148ebc969a000dfcaefe717addec91b52341929), [`b62d1a4`](https://github.com/adobe/spectrum-design-data/commit/b62d1a4536b7331391f3e26f4a8661067c75329e)]:
  - @adobe/spectrum-design-data@4.3.0
  - @adobe/design-data-wasm@0.38.2
  - @adobe/design-data@3.4.4

## 1.16.15

### Patch Changes

- Updated dependencies [[`87b260b`](https://github.com/adobe/spectrum-design-data/commit/87b260bbe5d94c023288877de921a06ef084fed3), [`575b3ec`](https://github.com/adobe/spectrum-design-data/commit/575b3ece28c445b5959c8806b6dc97c975c69d5f), [`793d0af`](https://github.com/adobe/spectrum-design-data/commit/793d0af5f07fb2cbc57434b93353cdfa2fa7b6ef), [`7b4561f`](https://github.com/adobe/spectrum-design-data/commit/7b4561fcae97ec7e33358c78dbd7536063017b7e), [`d7d3e96`](https://github.com/adobe/spectrum-design-data/commit/d7d3e968328070873cf228e99fdc4cd96cfda205), [`f65c726`](https://github.com/adobe/spectrum-design-data/commit/f65c726128ebd8c1b21f021d0eb1e3a47310dd44), [`feb65dc`](https://github.com/adobe/spectrum-design-data/commit/feb65dc75506e06fe04dfc143cd80ac365945c98), [`e356cda`](https://github.com/adobe/spectrum-design-data/commit/e356cda6155f3db35a4db4cabbe9f52fa59d2f83), [`e356cda`](https://github.com/adobe/spectrum-design-data/commit/e356cda6155f3db35a4db4cabbe9f52fa59d2f83), [`4e45d4c`](https://github.com/adobe/spectrum-design-data/commit/4e45d4c97756992716e6882e3edcea2b1b52015a), [`71a0014`](https://github.com/adobe/spectrum-design-data/commit/71a0014bd670c3e6b750ded51b28fa1feee811be), [`93d07ba`](https://github.com/adobe/spectrum-design-data/commit/93d07ba3f9b8b7f531e131614c1d1e5a35d018a7)]:
  - @adobe/spectrum-design-data@4.2.0
  - @adobe/design-data-wasm@0.38.1
  - @adobe/design-data@3.4.3

## 1.16.14

### Patch Changes

- Updated dependencies [[`07fc360`](https://github.com/adobe/spectrum-design-data/commit/07fc360003c82cfd5b277ffbf941c338465dd914)]:
  - @adobe/design-data-wasm@0.38.0
  - @adobe/spectrum-design-data@4.1.0
  - @adobe/design-data@3.4.2

## 1.16.13

### Patch Changes

- Updated dependencies [[`3e55d13`](https://github.com/adobe/spectrum-design-data/commit/3e55d131306f367fc4c4e808bc6a3c12feb8a6cb), [`df4012b`](https://github.com/adobe/spectrum-design-data/commit/df4012b1d5b92bce207592e807483a734bf9255b), [`d11b4ae`](https://github.com/adobe/spectrum-design-data/commit/d11b4ae1ee5254d29a3b59981c522485898fc472), [`9d4a10c`](https://github.com/adobe/spectrum-design-data/commit/9d4a10c0ceb37513db3985e24a23022004fd7204)]:
  - @adobe/design-data-wasm@0.37.0
  - @adobe/spectrum-design-data@4.1.0
  - @adobe/design-data@3.4.1

## 1.16.12

### Patch Changes

- Updated dependencies [[`5d6bd00`](https://github.com/adobe/spectrum-design-data/commit/5d6bd008a946579c54356ac519cfb220dd07b3de), [`2ee32ce`](https://github.com/adobe/spectrum-design-data/commit/2ee32ce2e9c4de2a1542b0deb60ceb5c7de927c9), [`b836045`](https://github.com/adobe/spectrum-design-data/commit/b836045680bb838600769ba506e72bbdbb529c53), [`d6236ca`](https://github.com/adobe/spectrum-design-data/commit/d6236ca9bf616fa4a9933517061f0d3db386a895), [`55328cc`](https://github.com/adobe/spectrum-design-data/commit/55328ccb343be47b437ec1d56b40d76cfc9f19f1), [`1951adf`](https://github.com/adobe/spectrum-design-data/commit/1951adf71da6c4b0d9e5419d91134dfe522e1b69), [`f563f96`](https://github.com/adobe/spectrum-design-data/commit/f563f96ff5aef38caa8c892263495bd6efbd76c2), [`f563f96`](https://github.com/adobe/spectrum-design-data/commit/f563f96ff5aef38caa8c892263495bd6efbd76c2), [`84a3a3a`](https://github.com/adobe/spectrum-design-data/commit/84a3a3a25b832fed1b94bd2edae8141c1013dd49), [`c37b680`](https://github.com/adobe/spectrum-design-data/commit/c37b6809884cac367c148b2f1f9e3d72c81ad407), [`c37b680`](https://github.com/adobe/spectrum-design-data/commit/c37b6809884cac367c148b2f1f9e3d72c81ad407), [`fcdce33`](https://github.com/adobe/spectrum-design-data/commit/fcdce330770f35d5b768566b55219d17ee2d6940)]:
  - @adobe/spectrum-design-data@4.0.0
  - @adobe/design-data-wasm@0.36.0
  - @adobe/design-data@3.4.0

## 1.16.11

### Patch Changes

- Updated dependencies [[`2370b99`](https://github.com/adobe/spectrum-design-data/commit/2370b994c5b72d8a51672b6310d8df77c3293b8a), [`f3fa576`](https://github.com/adobe/spectrum-design-data/commit/f3fa5763b0060a71c0f9eec966078c228b38c222), [`cc2bccd`](https://github.com/adobe/spectrum-design-data/commit/cc2bccd6fde88765f41ff4be282bc7dba58d8762), [`6f91b01`](https://github.com/adobe/spectrum-design-data/commit/6f91b0186b2b8907ab6ece55b4c0a5984dcc4fdb)]:
  - @adobe/design-data-wasm@0.35.2
  - @adobe/spectrum-design-data@3.31.1
  - @adobe/design-data@3.3.39

## 1.16.10

### Patch Changes

- Updated dependencies [[`dbedcc0`](https://github.com/adobe/spectrum-design-data/commit/dbedcc0084584e4cf75d6fcfd6d32aabd6dd548b), [`1712d51`](https://github.com/adobe/spectrum-design-data/commit/1712d5161d085f81ca157cdf6b3fb4cef30b5b38), [`325fad1`](https://github.com/adobe/spectrum-design-data/commit/325fad1ff8a05ec6fe349ab5773bc1a2f8c9b85e), [`4b64f17`](https://github.com/adobe/spectrum-design-data/commit/4b64f17d6a8928e5fb3f67d7998ecaf11a96e400), [`145cdf5`](https://github.com/adobe/spectrum-design-data/commit/145cdf5d70ec23b3691a49ecbc1cc9f107484da9), [`500a4e0`](https://github.com/adobe/spectrum-design-data/commit/500a4e00ffce7eceabf26a826987fac54e2318e2), [`7130289`](https://github.com/adobe/spectrum-design-data/commit/7130289e7cdbbbb3cc278e7dfd49d7f6fb1d5057), [`003f55c`](https://github.com/adobe/spectrum-design-data/commit/003f55ca2089e2c6aeadbef21250e3bf7bc2cbe5), [`003f55c`](https://github.com/adobe/spectrum-design-data/commit/003f55ca2089e2c6aeadbef21250e3bf7bc2cbe5), [`fd29bb7`](https://github.com/adobe/spectrum-design-data/commit/fd29bb7b5b24685c04b139207165b0bfbdc4a8a0), [`fd29bb7`](https://github.com/adobe/spectrum-design-data/commit/fd29bb7b5b24685c04b139207165b0bfbdc4a8a0), [`1ae6569`](https://github.com/adobe/spectrum-design-data/commit/1ae6569690f1429b734139c8703f678e59884f64), [`1ae6569`](https://github.com/adobe/spectrum-design-data/commit/1ae6569690f1429b734139c8703f678e59884f64), [`e452a23`](https://github.com/adobe/spectrum-design-data/commit/e452a2357402f424ec10d115e23150b786a4f007), [`e452a23`](https://github.com/adobe/spectrum-design-data/commit/e452a2357402f424ec10d115e23150b786a4f007), [`57f0542`](https://github.com/adobe/spectrum-design-data/commit/57f05425d8621bdd841a24ff5dfdc019ab4c7102), [`57f0542`](https://github.com/adobe/spectrum-design-data/commit/57f05425d8621bdd841a24ff5dfdc019ab4c7102), [`ce87951`](https://github.com/adobe/spectrum-design-data/commit/ce87951b8034359e5dc7320a5eae2564ed227861), [`ce87951`](https://github.com/adobe/spectrum-design-data/commit/ce87951b8034359e5dc7320a5eae2564ed227861), [`88a4427`](https://github.com/adobe/spectrum-design-data/commit/88a44271269f3f278f8de3a2841e4ae333b35d14), [`88a4427`](https://github.com/adobe/spectrum-design-data/commit/88a44271269f3f278f8de3a2841e4ae333b35d14), [`3576f7d`](https://github.com/adobe/spectrum-design-data/commit/3576f7de9ea88eae0dd3db73734e3960d257e029), [`3576f7d`](https://github.com/adobe/spectrum-design-data/commit/3576f7de9ea88eae0dd3db73734e3960d257e029), [`1aae2d7`](https://github.com/adobe/spectrum-design-data/commit/1aae2d73e9b2f2b5ba227881a8aaed230ddadc76), [`1aae2d7`](https://github.com/adobe/spectrum-design-data/commit/1aae2d73e9b2f2b5ba227881a8aaed230ddadc76), [`4544078`](https://github.com/adobe/spectrum-design-data/commit/4544078251ccaee511a1e5aca89945d8d8f9ae82), [`4544078`](https://github.com/adobe/spectrum-design-data/commit/4544078251ccaee511a1e5aca89945d8d8f9ae82), [`76e46e3`](https://github.com/adobe/spectrum-design-data/commit/76e46e36b710a6362446a41504295b87284be80c)]:
  - @adobe/design-data-wasm@0.35.1
  - @adobe/spectrum-design-data@3.31.0
  - @adobe/design-data@3.3.38

## 1.16.9

### Patch Changes

- Updated dependencies [[`15f49f2`](https://github.com/adobe/spectrum-design-data/commit/15f49f2c55f494739e463b2029d9e91498d7f687), [`15f49f2`](https://github.com/adobe/spectrum-design-data/commit/15f49f2c55f494739e463b2029d9e91498d7f687), [`de570f2`](https://github.com/adobe/spectrum-design-data/commit/de570f2598546e75f64ec6ae4322771c26569e89), [`bc09586`](https://github.com/adobe/spectrum-design-data/commit/bc0958652fa2b1ad9cf8559f556d174be92c26cd), [`f6c40de`](https://github.com/adobe/spectrum-design-data/commit/f6c40de77fc87ca84dc1976ca6fb2e6f4e2f9230), [`f6285d8`](https://github.com/adobe/spectrum-design-data/commit/f6285d8d380fa73810b4d63c5c25b560be0b7335), [`16de304`](https://github.com/adobe/spectrum-design-data/commit/16de304f900ebb1d4021f71f5c57e9c5825668e5), [`c66f9a2`](https://github.com/adobe/spectrum-design-data/commit/c66f9a2e7a40c2414e625cf76eb3bba3574dedc5)]:
  - @adobe/design-data-wasm@0.35.0
  - @adobe/spectrum-design-data@3.30.0
  - @adobe/design-data@3.3.37

## 1.16.8

### Patch Changes

- Updated dependencies [[`5168ad1`](https://github.com/adobe/spectrum-design-data/commit/5168ad1aa4398ec0e9d67a6740537a7dfc90f8bf), [`a07d781`](https://github.com/adobe/spectrum-design-data/commit/a07d7812b11f8a319a3b240b09b05af3998ea86d), [`23810ae`](https://github.com/adobe/spectrum-design-data/commit/23810aed8b8f2fc745bbaa75b3e24a6be61c5c8a), [`beeb84b`](https://github.com/adobe/spectrum-design-data/commit/beeb84b48b539a25c67383b9a66ada585488a91c), [`fc69dda`](https://github.com/adobe/spectrum-design-data/commit/fc69dda6c1054f2a7d3be88f921690eb3a927aef), [`1eaeba5`](https://github.com/adobe/spectrum-design-data/commit/1eaeba52595db95f7efd1c333697bfdd2772052b)]:
  - @adobe/design-data-wasm@0.34.2
  - @adobe/spectrum-design-data@3.29.0
  - @adobe/design-data@3.3.36

## 1.16.7

### Patch Changes

- Updated dependencies [[`8cbc6c0`](https://github.com/adobe/spectrum-design-data/commit/8cbc6c0d92dbffc8bfa8b064e3cd4348e1bfd9de), [`505afb5`](https://github.com/adobe/spectrum-design-data/commit/505afb59188619568db1c7bfaa046bbd0556aef8)]:
  - @adobe/design-data-wasm@0.34.1
  - @adobe/spectrum-design-data@3.28.0
  - @adobe/design-data@3.3.35

## 1.16.6

### Patch Changes

- Updated dependencies [[`8707903`](https://github.com/adobe/spectrum-design-data/commit/8707903e328dc037810aa9b1568ff513ebe4f479)]:
  - @adobe/design-data-wasm@0.34.0
  - @adobe/spectrum-design-data@3.27.1
  - @adobe/design-data@3.3.34

## 1.16.5

### Patch Changes

- Updated dependencies [[`3f4978c`](https://github.com/adobe/spectrum-design-data/commit/3f4978c0bb6300e7b81cbbed898fad973b4c71e6), [`65094d9`](https://github.com/adobe/spectrum-design-data/commit/65094d9bad1b3b029869f634ce66e35721f0ab7f), [`2638998`](https://github.com/adobe/spectrum-design-data/commit/26389985bf106283474d8d375dabdd05ae069ae6), [`d030738`](https://github.com/adobe/spectrum-design-data/commit/d0307386520360093719a6910edf14ea59e6ec73), [`3f4978c`](https://github.com/adobe/spectrum-design-data/commit/3f4978c0bb6300e7b81cbbed898fad973b4c71e6)]:
  - @adobe/design-data-wasm@0.33.0
  - @adobe/spectrum-design-data@3.27.1
  - @adobe/design-data@3.3.33

## 1.16.4

### Patch Changes

- Updated dependencies [[`ff813dd`](https://github.com/adobe/spectrum-design-data/commit/ff813ddb3add6a16fdee77edd527dae8ae280d05)]:
  - @adobe/design-data-wasm@0.32.1
  - @adobe/spectrum-design-data@3.27.0
  - @adobe/design-data@3.3.32

## 1.16.3

### Patch Changes

- Updated dependencies [[`f53a93e`](https://github.com/adobe/spectrum-design-data/commit/f53a93e1a0a57c6f4b666d572fd03b5530662796), [`8390384`](https://github.com/adobe/spectrum-design-data/commit/83903848b0136b8b710154411d0719071903890b), [`3b10766`](https://github.com/adobe/spectrum-design-data/commit/3b1076632a42fddf9f5b041f085bf397ea14c5d3)]:
  - @adobe/design-data-wasm@0.32.0
  - @adobe/spectrum-design-data@3.26.0
  - @adobe/design-data@3.3.31

## 1.16.2

### Patch Changes

- Updated dependencies [[`ddf5445`](https://github.com/adobe/spectrum-design-data/commit/ddf5445ba61dbf79cc25f19ed7e16f3d415e7ed0), [`a673ead`](https://github.com/adobe/spectrum-design-data/commit/a673ead72a74ff6d91001b077fe68037e2aec854)]:
  - @adobe/design-data-wasm@0.31.2
  - @adobe/spectrum-design-data@3.25.0
  - @adobe/design-data@3.3.30

## 1.16.1

### Patch Changes

- Updated dependencies [[`676b08d`](https://github.com/adobe/spectrum-design-data/commit/676b08d9d3ed808075c931240c3a1ba438efdda4), [`22993f8`](https://github.com/adobe/spectrum-design-data/commit/22993f870acbb4d74b2f2febd6f369e95f0cc223), [`226f89b`](https://github.com/adobe/spectrum-design-data/commit/226f89bc6154fe99e20d90eac19f6d9a851de882), [`e1b3e4a`](https://github.com/adobe/spectrum-design-data/commit/e1b3e4ac83eddfbc6056b5fa247d7ae7f23583ac)]:
  - @adobe/design-data-wasm@0.31.1
  - @adobe/spectrum-design-data@3.24.0
  - @adobe/design-data@3.3.29

## 1.16.0

### Minor Changes

- [#1946](https://github.com/adobe/spectrum-design-data/pull/1946) [`90fa890`](https://github.com/adobe/spectrum-design-data/commit/90fa8906b5f45d81d4a36c8099575f6257a544a7) Thanks [@GarthDB](https://github.com/GarthDB)! - Tokens now report semantic specificity, so people and agents can pick among tokens.
  - **Specificity:** derived from the name, never stored: tier rank, then the count of purpose fields.
    It orders tokens; it does not say one fits a use.
  - **Neighbors:** same-property tokens that add or drop purpose fields, each `drop-in` (same value
    in every mode) or `consider`. CLI `design-data refinements`, WASM `Dataset.refinements`, MCP
    `design-data-refinements` and agent MCP `token_refinements`.
  - **Results:** WASM `TokenResult` has `purposeFields` and `purposeCount`; MCP query shows
    `purposeFields`; CLI `query` and `resolve` print `Purpose`; MCP query takes `sort: "specificity"`.
  - **Query:** `object`, `anatomy` and `colorRole` are filter keys.
  - **Component tokens:** MCP `design-data-component-tokens` (WASM `componentRelationships`) returns
    what a component uses for each part and state, with values, in one call.
  - **Primer and docs:** `semanticSpecificity` in the primer; taxonomy, query and agent-surface
    chapters and the skill (with a custom-component recipe).

### Patch Changes

- [#1948](https://github.com/adobe/spectrum-design-data/pull/1948) [`53e922b`](https://github.com/adobe/spectrum-design-data/commit/53e922b0293f2b5c2be0e66c99e89b62afa6d605) Thanks [@GarthDB](https://github.com/GarthDB)! - Remove the component `tokenBindings` field. Relationships carry that data.
  - **Spec (breaking):** `tokenBindings` is gone from `component.schema.json` and rule SPEC-027
    is retired. A component that still has the field now fails schema validation. Use
    `relationships/<component>.json`; SPEC-055 checks each `$ref`. To migrate, turn each
    `{ token, context }` entry into a relationship with the token's uuid as `$ref`.
  - **Button:** adds `corner-radius-button-small` (12px), `corner-radius-button-large` (20px)
    and `corner-radius-button-extra-large` (24px) for wrapping labels. The 16px wrapping
    relationship is now scoped to size `m`; `s`, `l` and `xl` have their own. The three names
    were referenced but never defined.
  - **Tabs, date picker:** four bindings with no relationship now have one.
  - **Component data:** declares anatomy parts, sizes and states that relationships already
    used (steplist, menu, table, tag-field, card, stack-item, body, heading, detail). List-view
    and radio-button relationships now name their existing parts. Illustrated message uses a
    `script: cjk` option instead of `-cjk` sizes.
  - **Validation:** `design-data:validate` no longer downgrades component-rule errors to warnings.
    Table declares the `xl` size its relationships use.
  - **Agent MCP:** `describe_component` returns `relationships`; docs drop `tokenBindings`.

- [#1932](https://github.com/adobe/spectrum-design-data/pull/1932) [`d3e7593`](https://github.com/adobe/spectrum-design-data/commit/d3e7593bc4d72a4440cc070de38378bf23b49bbd) Thanks [@NateBaldwinDesign](https://github.com/NateBaldwinDesign)! - The token tier is now visible to people and tools.
  - **Query:** `tier=<primitive|semantic|component>` is a filter key; spec `query.md` lists it.
  - **Results:** WASM `TokenResult` has `tier` and `tierSource`; the MCP query tool shows `tier`; CLI
    `query` and `resolve` print it.
  - **Primer:** fields list `allowedTokenTiers` and `impliesTokenTier`; `tokenTiers` explains the
    derivation. The MCP primer returns `tokenTiers` and `fieldTiers`.
  - **Docs:** token-format, taxonomy, authoring-workflow and agent-surface chapters and the
    design-data skill describe tiers.

- Updated dependencies [[`527173e`](https://github.com/adobe/spectrum-design-data/commit/527173e35e91574fa263aa92b7e5ce3b0cba3af5), [`8933364`](https://github.com/adobe/spectrum-design-data/commit/893336404e98fb7c1559d904843fe2fac45d04e1), [`7afe677`](https://github.com/adobe/spectrum-design-data/commit/7afe677da514a49326fdd4e6b124cf61bd29afae), [`defcfe7`](https://github.com/adobe/spectrum-design-data/commit/defcfe7ba4864bc42f70ec4ebd2ccba1f56b01da), [`9f95e99`](https://github.com/adobe/spectrum-design-data/commit/9f95e992a2723198f52a06eb9bae4ac0d1133dac), [`b62f6a5`](https://github.com/adobe/spectrum-design-data/commit/b62f6a51d96e8748bf1417e7d7eb945f4f3e4243), [`7afe677`](https://github.com/adobe/spectrum-design-data/commit/7afe677da514a49326fdd4e6b124cf61bd29afae), [`53e922b`](https://github.com/adobe/spectrum-design-data/commit/53e922b0293f2b5c2be0e66c99e89b62afa6d605), [`3530b31`](https://github.com/adobe/spectrum-design-data/commit/3530b31faf929d7712bcfa632c68821778190654), [`d3e7593`](https://github.com/adobe/spectrum-design-data/commit/d3e7593bc4d72a4440cc070de38378bf23b49bbd), [`90fa890`](https://github.com/adobe/spectrum-design-data/commit/90fa8906b5f45d81d4a36c8099575f6257a544a7), [`d3e7593`](https://github.com/adobe/spectrum-design-data/commit/d3e7593bc4d72a4440cc070de38378bf23b49bbd), [`1aee41c`](https://github.com/adobe/spectrum-design-data/commit/1aee41c0238ec008dda5babf746abd1d32db0e68), [`9c4acb1`](https://github.com/adobe/spectrum-design-data/commit/9c4acb1572a5d75ee85f713976b4c55dedd9a758)]:
  - @adobe/spectrum-design-data@3.23.0
  - @adobe/design-data-wasm@0.31.0
  - @adobe/design-data@3.3.28

## 1.15.36

### Patch Changes

- Updated dependencies [[`3d38baa`](https://github.com/adobe/spectrum-design-data/commit/3d38baa1177069600f2f3aa4810857dde98dc7d0), [`61399b3`](https://github.com/adobe/spectrum-design-data/commit/61399b3fa6f9c57e57db3f9cdc848cf2f01ef3e3), [`0b8924f`](https://github.com/adobe/spectrum-design-data/commit/0b8924f15646d42b4787537648f079eb86d0c9c3), [`67a4cab`](https://github.com/adobe/spectrum-design-data/commit/67a4cabd057de53e36b8ee3c561dbdff9ee2f3b7)]:
  - @adobe/spectrum-design-data@3.22.0
  - @adobe/design-data-wasm@0.30.0
  - @adobe/design-data@3.3.27

## 1.15.35

### Patch Changes

- Updated dependencies [[`684870c`](https://github.com/adobe/spectrum-design-data/commit/684870cc26bb38b21fd2a54df2c2bede0c870b30), [`e26c2a5`](https://github.com/adobe/spectrum-design-data/commit/e26c2a5c2689502c2bb598635473076666904ec0), [`581dcb7`](https://github.com/adobe/spectrum-design-data/commit/581dcb7dde593787893c6a905164f487cececff1), [`581dcb7`](https://github.com/adobe/spectrum-design-data/commit/581dcb7dde593787893c6a905164f487cececff1), [`c54ad0f`](https://github.com/adobe/spectrum-design-data/commit/c54ad0fcdb3450559eb80c46d5748384fa95485c)]:
  - @adobe/spectrum-design-data@3.21.0
  - @adobe/design-data-wasm@0.29.0
  - @adobe/design-data@3.3.26

## 1.15.34

### Patch Changes

- Updated dependencies [[`eb0cf53`](https://github.com/adobe/spectrum-design-data/commit/eb0cf536599de9748049b0c30d0843b6b21cb1fd), [`8a4eaa3`](https://github.com/adobe/spectrum-design-data/commit/8a4eaa3c43eadaeacbed97efb838470c72cd48cf), [`323b31e`](https://github.com/adobe/spectrum-design-data/commit/323b31e190b7585a45fafb1bf4cb34610bc1e12d), [`adb103c`](https://github.com/adobe/spectrum-design-data/commit/adb103c86d4864b2a87576d08229561f6409d6cf)]:
  - @adobe/spectrum-design-data@3.20.0
  - @adobe/design-data-wasm@0.28.0
  - @adobe/design-data@3.3.25

## 1.15.33

### Patch Changes

- Updated dependencies [[`91bd3db`](https://github.com/adobe/spectrum-design-data/commit/91bd3db6028db50eedf16cd0cbf5922ae9018505), [`004414b`](https://github.com/adobe/spectrum-design-data/commit/004414b89fe24cf5af1bc0b357cc30f0a9764b9f), [`08621b7`](https://github.com/adobe/spectrum-design-data/commit/08621b798e778b097d0384b13fa15ce10c25f111), [`0f4550d`](https://github.com/adobe/spectrum-design-data/commit/0f4550df695bd0386595d7df6c8d8ee1427fd343), [`5030209`](https://github.com/adobe/spectrum-design-data/commit/5030209fdc50f8161684368b8d0c65f2537e9620)]:
  - @adobe/spectrum-design-data@3.19.0
  - @adobe/design-data-wasm@0.27.0
  - @adobe/design-data@3.3.24

## 1.15.32

### Patch Changes

- Updated dependencies [[`12ddd7e`](https://github.com/adobe/spectrum-design-data/commit/12ddd7e78e685a853d7a1afb4ba837ab13a9660b), [`42efcfe`](https://github.com/adobe/spectrum-design-data/commit/42efcfe2c90937f421fd9b2f0aa2666505179939), [`640ae79`](https://github.com/adobe/spectrum-design-data/commit/640ae7915659ed8d6977ba7aafd1ee7c20e516c1)]:
  - @adobe/spectrum-design-data@3.18.0
  - @adobe/design-data-wasm@0.26.1
  - @adobe/design-data@3.3.23

## 1.15.31

### Patch Changes

- Updated dependencies [[`7e03e89`](https://github.com/adobe/spectrum-design-data/commit/7e03e8989899c867205be26e7beb74796d2a50fd), [`fd1c1c3`](https://github.com/adobe/spectrum-design-data/commit/fd1c1c3662fefbf6d6f0a84c010d707c8db2f4ba), [`20035e0`](https://github.com/adobe/spectrum-design-data/commit/20035e0e291e73d48509f255c52c0d2daafbceb3)]:
  - @adobe/design-data-wasm@0.26.0
  - @adobe/spectrum-design-data@3.17.0
  - @adobe/design-data@3.3.22

## 1.15.30

### Patch Changes

- Updated dependencies [[`1b01d40`](https://github.com/adobe/spectrum-design-data/commit/1b01d40baf3edafef26ca9e3a2d96c288e86cf31)]:
  - @adobe/design-data-wasm@0.25.0
  - @adobe/design-data@3.3.21
  - @adobe/spectrum-design-data@3.16.0

## 1.15.29

### Patch Changes

- Updated dependencies [[`a3c769f`](https://github.com/adobe/spectrum-design-data/commit/a3c769f4fb1ecadd645086e405076a0d07966595), [`0d84587`](https://github.com/adobe/spectrum-design-data/commit/0d845872dab9a2ef86dbd4afb688fb9e4b5e2c67), [`6ea7910`](https://github.com/adobe/spectrum-design-data/commit/6ea7910820cc3d32ca5f09c8ea33d504553428f7), [`2a1e521`](https://github.com/adobe/spectrum-design-data/commit/2a1e521b6f62f5e65f5b3db15379a7888c929392), [`2a1e521`](https://github.com/adobe/spectrum-design-data/commit/2a1e521b6f62f5e65f5b3db15379a7888c929392), [`da44b61`](https://github.com/adobe/spectrum-design-data/commit/da44b61596c59dfdd3434fca196e7f48f3ff95b1), [`d12b8bc`](https://github.com/adobe/spectrum-design-data/commit/d12b8bce115b3c2f494de0b9d3739191b4ed8287), [`8d25409`](https://github.com/adobe/spectrum-design-data/commit/8d2540928d4618fe4340b570a33eb4f8f22cb680), [`7a5a511`](https://github.com/adobe/spectrum-design-data/commit/7a5a51166a61074fd9435d415f1f7ee2248fcb2e), [`d3d8bc5`](https://github.com/adobe/spectrum-design-data/commit/d3d8bc5bcc7fcace8aa410c7d563a3ca6fcae780), [`d3d8bc5`](https://github.com/adobe/spectrum-design-data/commit/d3d8bc5bcc7fcace8aa410c7d563a3ca6fcae780)]:
  - @adobe/spectrum-design-data@3.16.0
  - @adobe/design-data-wasm@0.24.0
  - @adobe/design-data@3.3.20

## 1.15.28

### Patch Changes

- Updated dependencies [[`e755433`](https://github.com/adobe/spectrum-design-data/commit/e75543372e5a75e0e0f6580047191af3f0de2e1b), [`bb70755`](https://github.com/adobe/spectrum-design-data/commit/bb7075540461e38400ed5ab7aeacda2632fb5e11), [`6296be3`](https://github.com/adobe/spectrum-design-data/commit/6296be3701c705fb73cd370f8f65a06122cd3ec1), [`d7bec9f`](https://github.com/adobe/spectrum-design-data/commit/d7bec9ffae3b320fa4ddccd612d812c99d36570e), [`458a8a5`](https://github.com/adobe/spectrum-design-data/commit/458a8a5785ce10b782c6dc1b91de9710b38ddc92), [`897182b`](https://github.com/adobe/spectrum-design-data/commit/897182b53d1a8f814881f27d1cc05771b40fdb02), [`254adf1`](https://github.com/adobe/spectrum-design-data/commit/254adf11b565f4768a69340a5ccadc1e72303dbe), [`4dc0b99`](https://github.com/adobe/spectrum-design-data/commit/4dc0b99e96c11388055f1b21a7c8f0af6cbf5706), [`46c51e6`](https://github.com/adobe/spectrum-design-data/commit/46c51e6dc5d7a729f8836cf0a53434f428333fcd), [`2d4d639`](https://github.com/adobe/spectrum-design-data/commit/2d4d639c756af46abd6ecb0caff2a57ace6000c1), [`56221a6`](https://github.com/adobe/spectrum-design-data/commit/56221a6e992a8923ac63562c6a4ac449159c222b), [`7a1c9a1`](https://github.com/adobe/spectrum-design-data/commit/7a1c9a1f835887368a149d807fa7d3352702644e), [`17451d4`](https://github.com/adobe/spectrum-design-data/commit/17451d427120a5a0e9148c5ae8223855cfad8e4b), [`5ce2aa3`](https://github.com/adobe/spectrum-design-data/commit/5ce2aa3c4ed45b01a5fb6200d45ba478b6d9d8e9)]:
  - @adobe/spectrum-design-data@3.15.1
  - @adobe/design-data-wasm@0.23.0
  - @adobe/design-data@3.3.19

## 1.15.27

### Patch Changes

- Updated dependencies [[`4d5b3fd`](https://github.com/adobe/spectrum-design-data/commit/4d5b3fd12e0144d8c554a96e7176c5f8fe592e96), [`2e21148`](https://github.com/adobe/spectrum-design-data/commit/2e21148898b9b9df5150510c21a7c94106e0f0a8)]:
  - @adobe/spectrum-design-data@3.15.0

## 1.15.26

### Patch Changes

- Updated dependencies [[`158ff7c`](https://github.com/adobe/spectrum-design-data/commit/158ff7c6dcf3542a7c157546f84ac6f0bc52023b), [`87c45e3`](https://github.com/adobe/spectrum-design-data/commit/87c45e3f76bcac529106629619d923544ca9d1e5)]:
  - @adobe/spectrum-design-data@3.14.0
  - @adobe/design-data-wasm@0.22.0
  - @adobe/design-data@3.3.18

## 1.15.25

### Patch Changes

- Updated dependencies [[`8b06028`](https://github.com/adobe/spectrum-design-data/commit/8b06028b7d5cf01ec1d2bf824a8d8f06b0d954e8)]:
  - @adobe/spectrum-design-data@3.13.1
  - @adobe/design-data-wasm@0.21.2
  - @adobe/design-data@3.3.17

## 1.15.24

### Patch Changes

- Updated dependencies [[`039914f`](https://github.com/adobe/spectrum-design-data/commit/039914f80477d12846434c8024daa6defcf2b3e8), [`9dd92e4`](https://github.com/adobe/spectrum-design-data/commit/9dd92e4bd18784ce73d697bf8442ef6680958b4f), [`331dc43`](https://github.com/adobe/spectrum-design-data/commit/331dc43983087cfd807dd364240b234fc4ef0dab), [`0e290c0`](https://github.com/adobe/spectrum-design-data/commit/0e290c08a5542f0bf107d76c1e4a4e1d34284ba1), [`0276017`](https://github.com/adobe/spectrum-design-data/commit/027601793b6ea70dc113669d3037b0797761930f), [`5b20b30`](https://github.com/adobe/spectrum-design-data/commit/5b20b303e2eb2a24942f208bdc405beb99bd4a45)]:
  - @adobe/spectrum-design-data@3.13.0
  - @adobe/design-data-wasm@0.21.1
  - @adobe/design-data@3.3.16

## 1.15.23

### Patch Changes

- [#1780](https://github.com/adobe/spectrum-design-data/pull/1780) [`bc6caa2`](https://github.com/adobe/spectrum-design-data/commit/bc6caa297e546eb5b26b0613d0d5e50a9f52b83e) Thanks [@GarthDB](https://github.com/GarthDB)! - Document `design-data render --format png` and `design-data fonts` in the agent skill, and how
  to relay the font status to the user.
- Updated dependencies [[`2f7023f`](https://github.com/adobe/spectrum-design-data/commit/2f7023f33fcd2e3ddcbac8c5e443a26142f5c0d8), [`bc6caa2`](https://github.com/adobe/spectrum-design-data/commit/bc6caa297e546eb5b26b0613d0d5e50a9f52b83e)]:
  - @adobe/design-data-wasm@0.21.0
  - @adobe/design-data@3.3.15

## 1.15.22

### Patch Changes

- Updated dependencies [[`36b9c3d`](https://github.com/adobe/spectrum-design-data/commit/36b9c3d00a761a27cd9b50ad60da11b31a3de895), [`d5a64c4`](https://github.com/adobe/spectrum-design-data/commit/d5a64c4c59c03a38f89e70f0cb11b959d4c84d84)]:
  - @adobe/design-data-wasm@0.20.0
  - @adobe/spectrum-design-data@3.12.0
  - @adobe/design-data@3.3.14

## 1.15.21

### Patch Changes

- Updated dependencies [[`e3479b3`](https://github.com/adobe/spectrum-design-data/commit/e3479b3ea0c5855942b51e88e44b748045acae8d), [`ea86c6d`](https://github.com/adobe/spectrum-design-data/commit/ea86c6d75726d6d9b1ba24c209328a4d386cc274), [`f316446`](https://github.com/adobe/spectrum-design-data/commit/f31644653d65c700a5c603472656ec1e18d49633), [`6bf292d`](https://github.com/adobe/spectrum-design-data/commit/6bf292db462f14344b6112f027dfc56cd886fa11), [`4bb0225`](https://github.com/adobe/spectrum-design-data/commit/4bb022593f50ce0834ffe7116aa5b5721cefb00e), [`d1123a1`](https://github.com/adobe/spectrum-design-data/commit/d1123a17afa74644b4fab739e70d55077d1cd40f)]:
  - @adobe/spectrum-design-data@3.11.4
  - @adobe/design-data-wasm@0.19.3
  - @adobe/design-data@3.3.13

## 1.15.20

### Patch Changes

- Updated dependencies [[`5613216`](https://github.com/adobe/spectrum-design-data/commit/561321665edf27babb14064aa344de2188afa26f)]:
  - @adobe/spectrum-design-data@3.11.3
  - @adobe/design-data-wasm@0.19.2
  - @adobe/design-data@3.3.12

## 1.15.19

### Patch Changes

- Updated dependencies [[`0c00c78`](https://github.com/adobe/spectrum-design-data/commit/0c00c782a89e4491136cdb72ae440d2d518058ae)]:
  - @adobe/spectrum-design-data@3.11.2
  - @adobe/design-data-wasm@0.19.1
  - @adobe/design-data@3.3.11

## 1.15.18

### Patch Changes

- Updated dependencies [[`0cea3f1`](https://github.com/adobe/spectrum-design-data/commit/0cea3f1ecd14c744491458beb3720fa5bb55a7f8)]:
  - @adobe/spectrum-design-data@3.11.1

## 1.15.17

### Patch Changes

- Updated dependencies [[`fdf63d7`](https://github.com/adobe/spectrum-design-data/commit/fdf63d7badc50670759c0b28236b0f821ec190dd), [`4387ec1`](https://github.com/adobe/spectrum-design-data/commit/4387ec187851d5ffd554b437f53beb8ae72b513d), [`169c811`](https://github.com/adobe/spectrum-design-data/commit/169c811e79e009bc41d4e407b262ae7bf63ee678), [`43850b0`](https://github.com/adobe/spectrum-design-data/commit/43850b0c1cdd7eef736289cd6f3febc73afe4cb8), [`d4b0bc3`](https://github.com/adobe/spectrum-design-data/commit/d4b0bc38e51641a48cfac06328a73a9d18934b47), [`6136cd7`](https://github.com/adobe/spectrum-design-data/commit/6136cd760b966dc72b64d8284fcb0172a17aa3f9), [`7515f70`](https://github.com/adobe/spectrum-design-data/commit/7515f705b68e050efce9a88ae6fa811540a99c29), [`e0df9f5`](https://github.com/adobe/spectrum-design-data/commit/e0df9f51102037f1d0799bf8083de923e00795cd)]:
  - @adobe/spectrum-design-data@3.11.0
  - @adobe/design-data@3.3.10
  - @adobe/design-data-wasm@0.19.0

## 1.15.16

### Patch Changes

- Updated dependencies [[`f7cf8f0`](https://github.com/adobe/spectrum-design-data/commit/f7cf8f02df71ee69d116cbd1b929305ea5eb03c7), [`dcc5be9`](https://github.com/adobe/spectrum-design-data/commit/dcc5be988f302a727233ec45c88c0bca16e899ed), [`2e6bc57`](https://github.com/adobe/spectrum-design-data/commit/2e6bc5767d35ad32418b800f98b2162733eda879)]:
  - @adobe/spectrum-design-data@3.10.0
  - @adobe/design-data-wasm@0.18.1
  - @adobe/design-data@3.3.9

## 1.15.15

### Patch Changes

- Updated dependencies [[`dc9fed6`](https://github.com/adobe/spectrum-design-data/commit/dc9fed67d02e83eb2d22ec710a44d5dd845b9563), [`5f38c0a`](https://github.com/adobe/spectrum-design-data/commit/5f38c0a00507a59c5c575dfd8efedf9ca9d92251), [`5f38c0a`](https://github.com/adobe/spectrum-design-data/commit/5f38c0a00507a59c5c575dfd8efedf9ca9d92251), [`2a6ccd3`](https://github.com/adobe/spectrum-design-data/commit/2a6ccd3796290fa0e4de081072d8d28556524ce7), [`2a6ccd3`](https://github.com/adobe/spectrum-design-data/commit/2a6ccd3796290fa0e4de081072d8d28556524ce7), [`6ee52bc`](https://github.com/adobe/spectrum-design-data/commit/6ee52bc9f0e03eca4bbb063a175171b6f4e886a1), [`6ee52bc`](https://github.com/adobe/spectrum-design-data/commit/6ee52bc9f0e03eca4bbb063a175171b6f4e886a1)]:
  - @adobe/spectrum-design-data@3.9.3
  - @adobe/design-data-wasm@0.18.0
  - @adobe/design-data@3.3.8

## 1.15.14

### Patch Changes

- Updated dependencies [[`31332b8`](https://github.com/adobe/spectrum-design-data/commit/31332b8ab5b9a8987e8670c9dabd6262408fa7b1), [`2218913`](https://github.com/adobe/spectrum-design-data/commit/2218913b576cb2e60cb9a7a672613a3b4a077eea)]:
  - @adobe/spectrum-design-data@3.9.2
  - @adobe/design-data-wasm@0.17.0
  - @adobe/design-data@3.3.7

## 1.15.13

### Patch Changes

- Updated dependencies [[`c223628`](https://github.com/adobe/spectrum-design-data/commit/c2236288e5cfa47bfe9f4099abb24d03f7c10acf), [`c223628`](https://github.com/adobe/spectrum-design-data/commit/c2236288e5cfa47bfe9f4099abb24d03f7c10acf)]:
  - @adobe/spectrum-design-data@3.9.1
  - @adobe/design-data-wasm@0.16.0
  - @adobe/design-data@3.3.6

## 1.15.12

### Patch Changes

- Updated dependencies [[`176277a`](https://github.com/adobe/spectrum-design-data/commit/176277ae913a94b5985b150bf715bceeb684a96d), [`f65e062`](https://github.com/adobe/spectrum-design-data/commit/f65e0628d3e1e4adfde7c98439075e19e8382989), [`c3f714b`](https://github.com/adobe/spectrum-design-data/commit/c3f714bd2543fd7a623b6d4c00d755fe073c63c8), [`160dcb0`](https://github.com/adobe/spectrum-design-data/commit/160dcb099128afc1574ec9c7fdab5df28526eb53), [`dd30d97`](https://github.com/adobe/spectrum-design-data/commit/dd30d97159cb02c9efe6cdd916c2faf5795fb9c1), [`33a5908`](https://github.com/adobe/spectrum-design-data/commit/33a59089334aacd04e73bebf9c088bd743aa2b93), [`4887473`](https://github.com/adobe/spectrum-design-data/commit/4887473689907243213225da695cc7944f9f0dfc), [`6080645`](https://github.com/adobe/spectrum-design-data/commit/608064534fc01696964d3dae7f09d61bd7dac29e), [`dd30d97`](https://github.com/adobe/spectrum-design-data/commit/dd30d97159cb02c9efe6cdd916c2faf5795fb9c1)]:
  - @adobe/spectrum-design-data@3.9.0
  - @adobe/design-data-wasm@0.15.0
  - @adobe/design-data@3.3.5

## 1.15.11

### Patch Changes

- Updated dependencies [[`25df278`](https://github.com/adobe/spectrum-design-data/commit/25df2787641f42fbc3f845c09d36645e7846b1ac)]:
  - @adobe/design-data-wasm@0.14.3
  - @adobe/design-data@3.3.4
  - @adobe/spectrum-design-data@3.8.2

## 1.15.10

### Patch Changes

- Updated dependencies []:
  - @adobe/spectrum-design-data@3.8.2
  - @adobe/design-data@3.3.3

## 1.15.9

### Patch Changes

- Updated dependencies [[`13f4851`](https://github.com/adobe/spectrum-design-data/commit/13f4851adab6c4e01ef3299cafb8c156bcfdfa19)]:
  - @adobe/spectrum-design-data@3.8.2
  - @adobe/design-data-wasm@0.14.2
  - @adobe/design-data@3.3.2

## 1.15.8

### Patch Changes

- Updated dependencies [[`c4f6c2a`](https://github.com/adobe/spectrum-design-data/commit/c4f6c2abbbd7754deaf87c84bb4e3067364db9eb)]:
  - @adobe/spectrum-design-data@3.8.1
  - @adobe/design-data-wasm@0.14.1
  - @adobe/design-data@3.3.1

## 1.15.7

### Patch Changes

- Updated dependencies [[`9e9a6fa`](https://github.com/adobe/spectrum-design-data/commit/9e9a6fa618b8e65a3d6ba19d83e9e6f00ec6ec46), [`6423904`](https://github.com/adobe/spectrum-design-data/commit/6423904b5a2413313445e05fe8700cec3d338f7e), [`371e96d`](https://github.com/adobe/spectrum-design-data/commit/371e96da286ddbf1341a8c9e5a60df06d06384a3), [`b0fcd0a`](https://github.com/adobe/spectrum-design-data/commit/b0fcd0a4bfb3c1c7dd28290436413db866131379), [`1b331ec`](https://github.com/adobe/spectrum-design-data/commit/1b331ecf575ea170fbec2b402d5835c2822de939), [`1975c4d`](https://github.com/adobe/spectrum-design-data/commit/1975c4dafc66d83b136a270adf726ad3b105fdc0), [`435d06b`](https://github.com/adobe/spectrum-design-data/commit/435d06b705453297fbf0cb7337e3b1781c36f9a2)]:
  - @adobe/design-data-wasm@0.14.0
  - @adobe/design-data@3.3.0
  - @adobe/spectrum-design-data@3.8.0

## 1.15.6

### Patch Changes

- Updated dependencies [[`1ce36f6`](https://github.com/adobe/spectrum-design-data/commit/1ce36f66d777cd699034a2b87842a97e17315565)]:
  - @adobe/design-data-wasm@0.13.0
  - @adobe/spectrum-design-data@3.8.0
  - @adobe/design-data@3.2.12

## 1.15.5

### Patch Changes

- Updated dependencies [[`326c51f`](https://github.com/adobe/spectrum-design-data/commit/326c51f09306fb0cc5fe493ec66ae89cb0f878ff), [`21c4d24`](https://github.com/adobe/spectrum-design-data/commit/21c4d240453333a8830c68a2e0afc4b18e9403b0), [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560), [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560), [`ab105f9`](https://github.com/adobe/spectrum-design-data/commit/ab105f972f0887aeaa9e385fb74a7384d6e761fa), [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560), [`19318d9`](https://github.com/adobe/spectrum-design-data/commit/19318d96723c39526f9f909fa44734f1e49874d6), [`7b38617`](https://github.com/adobe/spectrum-design-data/commit/7b38617df24442d22724fb890cef69aa198b9e3a), [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560), [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560), [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560), [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560), [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560), [`0e42d28`](https://github.com/adobe/spectrum-design-data/commit/0e42d28bc2e6411bb950e3c4209d0c462e7ac43e), [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560), [`8934646`](https://github.com/adobe/spectrum-design-data/commit/89346465f929583bd76494270e4454df5af22381), [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560), [`4be4b79`](https://github.com/adobe/spectrum-design-data/commit/4be4b79699b7926bd59a71b3c145c673fe1bc5f2), [`706b12e`](https://github.com/adobe/spectrum-design-data/commit/706b12e542d49218571e4b9f2b478481a926c852), [`f4b0426`](https://github.com/adobe/spectrum-design-data/commit/f4b0426f1e2f6ff5f67f3d089daa6789451d2306), [`6d42e98`](https://github.com/adobe/spectrum-design-data/commit/6d42e98631aa1dd640fd244689ebb029f0f44f07), [`543d38a`](https://github.com/adobe/spectrum-design-data/commit/543d38aec31eb1b4893dc56ef710dca6b00b939e), [`2ec8e9e`](https://github.com/adobe/spectrum-design-data/commit/2ec8e9ed217a01bb81eefe8b1950be79e81cf98d), [`5770c02`](https://github.com/adobe/spectrum-design-data/commit/5770c0285f7c7d6a005752c7e37b8d89129a4e9a), [`f3d8058`](https://github.com/adobe/spectrum-design-data/commit/f3d8058832f9932aebf6732aaf176da58e0cde77), [`76edc46`](https://github.com/adobe/spectrum-design-data/commit/76edc466c835b4afa6f0368f959e2b08a39c24bc), [`bb1c83b`](https://github.com/adobe/spectrum-design-data/commit/bb1c83b3900d17aa119da65d20f388a6d98cba75), [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560), [`63c60e0`](https://github.com/adobe/spectrum-design-data/commit/63c60e09e16045552cb4b62c6b4d6e6d0b193dfb), [`7262883`](https://github.com/adobe/spectrum-design-data/commit/7262883c1d48038d08407ef6c907e896e13a415a), [`8dbea28`](https://github.com/adobe/spectrum-design-data/commit/8dbea2863b11a7dbfc1aee58314ad8a5ca040475), [`e43e55b`](https://github.com/adobe/spectrum-design-data/commit/e43e55b6570eb6350ff0a07d40823355b9b54bc7), [`63c60e0`](https://github.com/adobe/spectrum-design-data/commit/63c60e09e16045552cb4b62c6b4d6e6d0b193dfb), [`6b25821`](https://github.com/adobe/spectrum-design-data/commit/6b25821dfde7fc9d0f6401f7cb8ab436cbd34cab), [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560), [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560)]:
  - @adobe/spectrum-design-data@3.8.0
  - @adobe/design-data-wasm@0.12.0
  - @adobe/design-data@3.2.11

## 1.15.4

### Patch Changes

- Updated dependencies [[`6c59c1f`](https://github.com/adobe/spectrum-design-data/commit/6c59c1ffc26ee80e11b1354c8e97d1479023af30), [`a60aeea`](https://github.com/adobe/spectrum-design-data/commit/a60aeea243b2ac4e812d46bbd9f7140c9f62f398), [`a60aeea`](https://github.com/adobe/spectrum-design-data/commit/a60aeea243b2ac4e812d46bbd9f7140c9f62f398)]:
  - @adobe/design-data-wasm@0.11.3
  - @adobe/spectrum-design-data@3.7.1
  - @adobe/design-data@3.2.10

## 1.15.3

### Patch Changes

- Updated dependencies [[`be208ce`](https://github.com/adobe/spectrum-design-data/commit/be208cef23415ab779adbc49e2fcf7c9fdeca9b1), [`21841d7`](https://github.com/adobe/spectrum-design-data/commit/21841d7f5712234eb9b9280d6bc75205114f6870)]:
  - @adobe/design-data-wasm@0.11.2
  - @adobe/spectrum-design-data@3.7.0
  - @adobe/design-data@3.2.9

## 1.15.2

### Patch Changes

- [#1557](https://github.com/adobe/spectrum-design-data/pull/1557) [`4db31e6`](https://github.com/adobe/spectrum-design-data/commit/4db31e6a4ef0c0e456eceed8b51a96c1db3c867d) Thanks [@GarthDB](https://github.com/GarthDB)! - Correct the CLI requirement in the MCP README (h890.35).
  - **tools/design-data-agent-mcp/README.md**: the `design-data` CLI is also
    needed when `DESIGN_DATA_CONFIG` is set (the platform cascade uses
    `catalog export`), and must be 0.13.0 or newer.

## 1.15.1

### Patch Changes

- [#1554](https://github.com/adobe/spectrum-design-data/pull/1554) [`19841df`](https://github.com/adobe/spectrum-design-data/commit/19841dfca7292fef67ba22af8707e99bf06229bd) Thanks [@GarthDB](https://github.com/GarthDB)! - Document platform configuration and CLI distribution (h890.3).

  <!-- Copyright 2026 Adobe. All rights reserved. -->
  - **tools/design-data-agent-mcp/README.md**: catalogs come from
    `design-data catalog export`, which needs a CLI newer than 0.12.1.
  - **sdk/cli**: version 0.13.0 so `catalog export` ships; README drops the
    unpublished `cargo install` path and documents platform selection.

## 1.15.0

### Minor Changes

- [#1552](https://github.com/adobe/spectrum-design-data/pull/1552) [`51074f2`](https://github.com/adobe/spectrum-design-data/commit/51074f211c78002ec2807207c5dcf745bc3c85d2) Thanks [@GarthDB](https://github.com/GarthDB)! - Make component reads follow the selected platform cascade (closes h890.30).

  <!-- Copyright 2026 Adobe. All rights reserved. -->
  - **design-data component**: with a platform selected, returns the merged
    component (extension components, implementation rows, replacements).
    Unchanged with no platform.
  - **design-data catalog export --out DIR**: new command writing the
    platform-merged `components/` and `guidelines/` catalogs.
  - **sdk/core manifest::load_merged_catalogs**: loads both through
    `apply_configured`.
  - **design-data-agent-mcp**: reads catalogs from `catalog export` instead of
    copying extension files in JS. Needs a `design-data` with `catalog export`.

## 1.14.6

### Patch Changes

- Updated dependencies [[`18431aa`](https://github.com/adobe/spectrum-design-data/commit/18431aa6bb40fee2838030592940195c42a6a1d4)]:
  - @adobe/spectrum-design-data@3.6.1
  - @adobe/design-data@3.2.8

## 1.14.5

### Patch Changes

- Updated dependencies [[`54ee322`](https://github.com/adobe/spectrum-design-data/commit/54ee322dc2fa9c6556549597a74610c290638664), [`15f371e`](https://github.com/adobe/spectrum-design-data/commit/15f371e50e2ce95a624a93152e408e1bbe8844dc), [`54ee322`](https://github.com/adobe/spectrum-design-data/commit/54ee322dc2fa9c6556549597a74610c290638664)]:
  - @adobe/spectrum-design-data@3.6.0
  - @adobe/design-data-wasm@0.11.1
  - @adobe/design-data@3.2.7

## 1.14.4

### Patch Changes

- Updated dependencies [[`a5fc42f`](https://github.com/adobe/spectrum-design-data/commit/a5fc42ff5dc5b1c0dbc569a733021061e3a57115), [`da64677`](https://github.com/adobe/spectrum-design-data/commit/da6467789ff0277102c4972703842fc0112e73eb)]:
  - @adobe/design-data@3.2.6
  - @adobe/design-data-wasm@0.11.0
  - @adobe/spectrum-design-data@3.5.0

## 1.14.3

### Patch Changes

- [#1533](https://github.com/adobe/spectrum-design-data/pull/1533) [`6375e4b`](https://github.com/adobe/spectrum-design-data/commit/6375e4b83333f51f012d8f95df35a20d8a792340) Thanks [@GarthDB](https://github.com/GarthDB)! - Ship a generated `llms.txt` with each consumer-facing package (closes #1533).
  - **package.json (10 packages)**: add `llms.txt` to the npm `files` list.
  - **llms.txt**: generated from each README and `.ai/inventory.json` by `pnpm ai:sync`.

- Updated dependencies [[`418cc0d`](https://github.com/adobe/spectrum-design-data/commit/418cc0d4b95e3b6b7cc70779e55d09173c88c357), [`6375e4b`](https://github.com/adobe/spectrum-design-data/commit/6375e4b83333f51f012d8f95df35a20d8a792340)]:
  - @adobe/spectrum-design-data@3.5.0
  - @adobe/design-data-wasm@0.10.4
  - @adobe/design-data@3.2.5

## 1.14.2

### Patch Changes

- Updated dependencies [[`e693b15`](https://github.com/adobe/spectrum-design-data/commit/e693b15fb1d233b6f70aed2a85532afdf949c8eb), [`a0154dc`](https://github.com/adobe/spectrum-design-data/commit/a0154dc39e460942cd4ab4a755e9e76130400d5d), [`ec3376f`](https://github.com/adobe/spectrum-design-data/commit/ec3376fa833f2c31dd0b2340590134b2747b00c4), [`1cce74b`](https://github.com/adobe/spectrum-design-data/commit/1cce74b35a7ecb48302b7114cd89063604ca8440)]:
  - @adobe/design-data-wasm@0.10.3
  - @adobe/spectrum-design-data@3.4.0
  - @adobe/design-data@3.2.4

## 1.14.1

### Patch Changes

- Updated dependencies [[`738ff48`](https://github.com/adobe/spectrum-design-data/commit/738ff487e7a858d846e998f6b370755fe5929b6b)]:
  - @adobe/design-data-wasm@0.10.2
  - @adobe/design-data@3.2.3

## 1.14.0

### Minor Changes

- [#1514](https://github.com/adobe/spectrum-design-data/pull/1514) [`9d3a14f`](https://github.com/adobe/spectrum-design-data/commit/9d3a14fb4c7ed956f93b87ccee6565c73b940ed5) Thanks [@GarthDB](https://github.com/GarthDB)! - Make the MCP honor named `[platforms.<id>]` entries, not just the legacy
  top-level `manifest` key (closes DNA-1741).
  - **src/config.js**: adds `platformId`, read from a new `DESIGN_DATA_PLATFORM`
    env var, mirroring the CLI's own `--platform`/`DESIGN_DATA_PLATFORM`.
  - **src/cascade-bootstrap.js**: passes `--platform <id>` to the CLI query
    shell-out and materializes that named entry's `extensions/` catalogs when
    `platformId` is set, instead of always resolving the legacy `manifest` key.
    Also resolves `default_platform` via the CLI when `platformId` is unset, so
    catalogs stay consistent with the token query in that case too.
  - **README.md**: documents `DESIGN_DATA_PLATFORM`.

### Patch Changes

- Updated dependencies [[`b9888b8`](https://github.com/adobe/spectrum-design-data/commit/b9888b8ce9a0e4ec5b607e088942999629d5d43d), [`9d3a14f`](https://github.com/adobe/spectrum-design-data/commit/9d3a14fb4c7ed956f93b87ccee6565c73b940ed5)]:
  - @adobe/design-data-wasm@0.10.1
  - @adobe/spectrum-design-data@3.3.0
  - @adobe/design-data@3.2.2

## 1.13.0

### Minor Changes

- [#1505](https://github.com/adobe/spectrum-design-data/pull/1505) [`03f76ad`](https://github.com/adobe/spectrum-design-data/commit/03f76ad686fc99954c7fde05017280a874150654) Thanks [@GarthDB](https://github.com/GarthDB)! - Add a standalone natural-language token suggestion tool to the agent MCP.
  - **tools/design-data-agent-mcp**: expose ranked `suggest_token` results from user intent.

## 1.12.0

### Minor Changes

- [#1500](https://github.com/adobe/spectrum-design-data/pull/1500) [`da4e7d1`](https://github.com/adobe/spectrum-design-data/commit/da4e7d14b5a35a6c1e516b54b1797425145599c0) Thanks [@GarthDB](https://github.com/GarthDB)! - Add narrowing and ambiguity metadata to property-based token resolution.
  - **resolve_token**: support component, variant, state, and colorRole narrowing while reporting
    deprecated and ambiguous matches.

### Patch Changes

- [#1504](https://github.com/adobe/spectrum-design-data/pull/1504) [`814f84e`](https://github.com/adobe/spectrum-design-data/commit/814f84ede4d207e5e24c40a1b6f054fb58462b70) Thanks [@GarthDB](https://github.com/GarthDB)! - Fix `primer` returning empty `modeSets` arrays (closes spectrum-design-data-v9bb).
  - **tools/design-data-agent-mcp/src/tools/read.js**: build `modeSets` from the
    `modeSets` array already returned by `ds.primer()` instead of the
    field-catalog-only `getFieldValues("colorScheme"|"scale"|"contrast")`, which
    never had entries for mode-set dimensions.

- [#1500](https://github.com/adobe/spectrum-design-data/pull/1500) [`da4e7d1`](https://github.com/adobe/spectrum-design-data/commit/da4e7d14b5a35a6c1e516b54b1797425145599c0) Thanks [@GarthDB](https://github.com/GarthDB)! - Fix broken example calls in read-tool docstrings and the design-data skill.
  - **tools/design-data-agent-mcp/src/tools/read.js**: `query_tokens`'s docstring example
    (`category=color`) never worked — replaced with a real filter and a note that
    `component=<id>` is currently unindexed. `resolve_token`'s docstring example
    (`accent-background-color-default`) was a legacyKey-shaped name that never resolves —
    replaced with guidance on the accepted bare-property format and its disambiguation limits.
  - **tools/design-data-agent-mcp/skills/design-data/SKILL.md**: same two examples corrected,
    with gotcha notes for both tools.

- Updated dependencies [[`2ee9fa8`](https://github.com/adobe/spectrum-design-data/commit/2ee9fa8ccc042e00a57811477a6abdd341b13c1b), [`da4e7d1`](https://github.com/adobe/spectrum-design-data/commit/da4e7d14b5a35a6c1e516b54b1797425145599c0), [`da4e7d1`](https://github.com/adobe/spectrum-design-data/commit/da4e7d14b5a35a6c1e516b54b1797425145599c0)]:
  - @adobe/design-data-wasm@0.10.0
  - @adobe/design-data@3.2.1

## 1.11.0

### Minor Changes

- [#1492](https://github.com/adobe/spectrum-design-data/pull/1492) [`2b5462d`](https://github.com/adobe/spectrum-design-data/commit/2b5462d8c57541abc0dc400dc2bdd2ac0f2a5dc3) Thanks [@GarthDB](https://github.com/GarthDB)! - Add guideline discovery to the agent MCP server.
  - **tools/design-data-agent-mcp**: add the `list_guidelines` read tool and shared catalog loading.
  - **tools/design-data**: expose manifest-backed guideline catalog loading.
  - **tools/design-data-mcp**: reuse the shared guideline catalog loader.

### Patch Changes

- [#1493](https://github.com/adobe/spectrum-design-data/pull/1493) [`c26e183`](https://github.com/adobe/spectrum-design-data/commit/c26e183e4b2d1f5ff82aa810a6d1bf45dd4514dc) Thanks [@GarthDB](https://github.com/GarthDB)! - Honor the active cascade dataset when reading components and guidelines.
  - **tools/design-data-agent-mcp**: route component, relationship, and guideline reads
    through the resolved cascade while preserving the embedded fallback.

- Updated dependencies [[`132e66c`](https://github.com/adobe/spectrum-design-data/commit/132e66c541eaf4749d6e1b199705f8feb5621b56), [`2b5462d`](https://github.com/adobe/spectrum-design-data/commit/2b5462d8c57541abc0dc400dc2bdd2ac0f2a5dc3)]:
  - @adobe/spectrum-design-data@3.2.5
  - @adobe/design-data@3.2.0

## 1.10.1

### Patch Changes

- Updated dependencies [[`a6b8360`](https://github.com/adobe/spectrum-design-data/commit/a6b83605ff76405d4de830169ab5101b04eb788c)]:
  - @adobe/spectrum-design-data@3.2.4

## 1.10.0

### Minor Changes

- [#1472](https://github.com/adobe/spectrum-design-data/pull/1472) [`c49217b`](https://github.com/adobe/spectrum-design-data/commit/c49217b058ceeb9102bcd39decb493821660e739) Thanks [@GarthDB](https://github.com/GarthDB)! - Add a guideline-read tool to design-data-agent-mcp, closing the read/write
  asymmetry with describe_component (closes spectrum-design-data-9fe.7).
  - **tools/design-data/src/guideline.js**: new shared `loadGuideline(dir, id)`
    helper (path-traversal guarded, `manifest` id rejected) used by both MCP
    servers.
  - **tools/design-data-mcp/src/tools/design-data.js**: `design-data-guideline`
    now delegates to the shared loader instead of duplicating it.
  - **tools/design-data-agent-mcp/src/tools/read.js**: new `describe_guideline`
    tool reads a guideline's documentBlocks back by slug ID.
  - **tools/design-data-agent-mcp/src/config.js**: new `guidelinesDir` /
    `DESIGN_DATA_GUIDELINES` resolution, mirroring `componentsDir`.

### Patch Changes

- Updated dependencies [[`c49217b`](https://github.com/adobe/spectrum-design-data/commit/c49217b058ceeb9102bcd39decb493821660e739)]:
  - @adobe/design-data@3.1.0

## 1.9.13

### Patch Changes

- Updated dependencies [[`d88be4e`](https://github.com/adobe/spectrum-design-data/commit/d88be4e0204abb31d9f02ce680acd0fe478057a7)]:
  - @adobe/spectrum-design-data@3.2.3

## 1.9.12

### Patch Changes

- Updated dependencies [[`63daf55`](https://github.com/adobe/spectrum-design-data/commit/63daf55e40fe469dc1b30248e57df7664afa005a)]:
  - @adobe/spectrum-design-data@3.2.2

## 1.9.11

### Patch Changes

- Updated dependencies [[`009ccdd`](https://github.com/adobe/spectrum-design-data/commit/009ccdd50f5e73ee7cb2d25658797e6b2e19efd5)]:
  - @adobe/spectrum-design-data@3.2.1

## 1.9.10

### Patch Changes

- Updated dependencies [[`e357170`](https://github.com/adobe/spectrum-design-data/commit/e3571706e0aba86418b7d97c3986684c8159775c)]:
  - @adobe/spectrum-design-data@3.2.0

## 1.9.9

### Patch Changes

- Updated dependencies [[`47db5e9`](https://github.com/adobe/spectrum-design-data/commit/47db5e9c8069b90e7377a0096ad18fa72c86fb2c), [`905bc1d`](https://github.com/adobe/spectrum-design-data/commit/905bc1d31e059349767bd4f9faf0deb4d4893ebe)]:
  - @adobe/design-data-wasm@0.9.0
  - @adobe/spectrum-design-data@3.1.0
  - @adobe/design-data@3.0.9

## 1.9.8

### Patch Changes

- Updated dependencies [[`0c2efe3`](https://github.com/adobe/spectrum-design-data/commit/0c2efe3b039cf5ee59e9dcbaa0c1fa9a59d807ee), [`d3ae6e3`](https://github.com/adobe/spectrum-design-data/commit/d3ae6e3e0a5a35223ac687a72e4b7e6580256eea)]:
  - @adobe/design-data-wasm@0.8.0
  - @adobe/design-data@3.0.8

## 1.9.7

### Patch Changes

- Updated dependencies [[`6005339`](https://github.com/adobe/spectrum-design-data/commit/6005339a0678226eee3e827fd5bbfa793f5bccc7)]:
  - @adobe/spectrum-design-data@3.0.0

## 1.9.6

### Patch Changes

- [#1418](https://github.com/adobe/spectrum-design-data/pull/1418) [`1843984`](https://github.com/adobe/spectrum-design-data/commit/1843984e12ea8d923df53b33805186241ce74937) Thanks [@GarthDB](https://github.com/GarthDB)! - Warn at runtime when the embedded dataset is behind latest published
  @adobe/spectrum-design-data (closes spectrum-design-data-9fe.5).
  - **tools/design-data-agent-mcp/src/dataset-freshness.js**: new best-effort
    npm-registry version check, silent on any network failure.
  - **tools/design-data-agent-mcp/src/tools/read.js**: `primer` now returns
    `provenance.datasetStatus` and logs a stderr warning once when stale.
  - **tools/design-data-mcp/src/dataset-freshness.js**: same check, duplicated
    per package (no shared dependency between the two servers).
  - **tools/design-data-mcp/src/tools/design-data.js**: `design-data-primer`
    gets the same `datasetStatus` field and warning.

## 1.9.5

### Patch Changes

- Updated dependencies [[`936b203`](https://github.com/adobe/spectrum-design-data/commit/936b20300349220b9d8f30baf8f592b929d847c6), [`5e22a7a`](https://github.com/adobe/spectrum-design-data/commit/5e22a7a18cd1a4f2a5957cba9cafa66bef73ed63)]:
  - @adobe/spectrum-design-data@2.7.0

## 1.9.4

### Patch Changes

- Updated dependencies [[`7f7b1d4`](https://github.com/adobe/spectrum-design-data/commit/7f7b1d465d7280551fffc8a3ab2b66132c50a1b8), [`9acf536`](https://github.com/adobe/spectrum-design-data/commit/9acf53640c3e02a4efdf38aba81b1f087666d8f9), [`7cc6005`](https://github.com/adobe/spectrum-design-data/commit/7cc600534a0cd5666b0b82d2b99731c5d6ef9b4f), [`b09aa84`](https://github.com/adobe/spectrum-design-data/commit/b09aa84a062456b3ae875b40053792e057a74c6a), [`715bc9d`](https://github.com/adobe/spectrum-design-data/commit/715bc9d19da54eb39a3397bba3bca8cb0149a38c), [`294486e`](https://github.com/adobe/spectrum-design-data/commit/294486e8c753c69b4786fb7d6cdbcb09fde606f9), [`1750f5d`](https://github.com/adobe/spectrum-design-data/commit/1750f5d1bcc4db52a64bb7d4c68eb2addb175587)]:
  - @adobe/spectrum-design-data@2.6.0

## 1.9.3

### Patch Changes

- Updated dependencies [[`11e8084`](https://github.com/adobe/spectrum-design-data/commit/11e8084a80d68a7a08ac5f02a04e389485f37772), [`ac24aa5`](https://github.com/adobe/spectrum-design-data/commit/ac24aa5c754c11fdb236baf8d43f91eed0d3acc5), [`c23cc54`](https://github.com/adobe/spectrum-design-data/commit/c23cc5457a50e3253ce57a7e04d93e92f20300a1), [`11e8084`](https://github.com/adobe/spectrum-design-data/commit/11e8084a80d68a7a08ac5f02a04e389485f37772), [`11e8084`](https://github.com/adobe/spectrum-design-data/commit/11e8084a80d68a7a08ac5f02a04e389485f37772)]:
  - @adobe/spectrum-design-data@2.5.0

## 1.9.2

### Patch Changes

- Updated dependencies [[`05e89b2`](https://github.com/adobe/spectrum-design-data/commit/05e89b2a6c440837de12362b24a526b9f160d7f4), [`f122a90`](https://github.com/adobe/spectrum-design-data/commit/f122a901858ca1ed3d833e934b8c94197534b22f), [`13ec65c`](https://github.com/adobe/spectrum-design-data/commit/13ec65cd489c0cdb75258c071e3d6e6fa743b20d)]:
  - @adobe/spectrum-design-data@2.4.0

## 1.9.1

### Patch Changes

- [#1395](https://github.com/adobe/spectrum-design-data/pull/1395) [`7ca8513`](https://github.com/adobe/spectrum-design-data/commit/7ca8513eaf40c2ee1291385b81796410eafe6f3c) Thanks [@GarthDB](https://github.com/GarthDB)! - Tell agents how to stay on the latest bundled dataset (closes the Protopack Web
  stale-dataset gap surfaced in Slack).
  - **tools/design-data-mcp/src/index.js**: server now sends an `instructions` string
    explaining the embedded dataset travels with the package version and how to check it.
  - **tools/design-data-mcp/README.md**: pin `@latest` in the npx configs; add a "Staying
    current" note.
  - **tools/design-data-agent-mcp/src/index.js**: same `instructions` addition.
  - **tools/design-data-agent-mcp/README.md**: pin `@latest`; add a "Staying current" note.
  - **tools/design-data-agent-mcp/skills/design-data/SKILL.md**: pin `@latest` in the
    bootstrap config; note the same.

- Updated dependencies [[`63d0ef4`](https://github.com/adobe/spectrum-design-data/commit/63d0ef4a7d82db80caf6229dac55c9d820443927)]:
  - @adobe/spectrum-design-data@2.3.1

## 1.9.0

### Minor Changes

- [#1383](https://github.com/adobe/spectrum-design-data/pull/1383) [`2a96db9`](https://github.com/adobe/spectrum-design-data/commit/2a96db9fd2816e2fd7166ef80b352e8c92e0ab91) Thanks [@GarthDB](https://github.com/GarthDB)! - MCP read tools now honor a `.design-data.toml` cascade, not just the embedded
  snapshot (closes bead h890.14).
  - **src/cascade-bootstrap.js**: new — resolves `DESIGN_DATA_CONFIG` via the CLI
    once at startup, materializes to a temp dataset.
  - **src/tools/read.js**: `primer` reflects the cascade when active;
    `describe_component` stays out of scope.
  - **src/config.js**, **src/index.js**, **src/cli.js**: wiring for the new
    `DESIGN_DATA_CONFIG` env var and startup bootstrap.
  - Cascade state lives in `config.cascadeDataPath`, separate from `dataPath`/
    `dataRoot`, so it can't leak into unrelated write/authoring/data tools.

### Patch Changes

- Updated dependencies [[`17239f3`](https://github.com/adobe/spectrum-design-data/commit/17239f31fe23279e1034ef4dd1d1c3072d550a16), [`eb6e57f`](https://github.com/adobe/spectrum-design-data/commit/eb6e57f47c6bb38e2675418e9ef7f0737a385f3b), [`3aa312d`](https://github.com/adobe/spectrum-design-data/commit/3aa312db6a055108f685b832dfafdf195ab088fc), [`e0300ab`](https://github.com/adobe/spectrum-design-data/commit/e0300ab6167bc237c83d9d45885a10405c10b974), [`6d070af`](https://github.com/adobe/spectrum-design-data/commit/6d070af0f289fc18d23b7406ed23bc606ccc7e65)]:
  - @adobe/design-data-wasm@0.7.0
  - @adobe/spectrum-design-data@2.3.0
  - @adobe/design-data@3.0.7

## 1.8.26

### Patch Changes

- Updated dependencies [[`cc15f52`](https://github.com/adobe/spectrum-design-data/commit/cc15f524d616e7fe602fa7445950ec89ec7a7279), [`adf5595`](https://github.com/adobe/spectrum-design-data/commit/adf55951bf3c753f5c448d869c04959cc229bf6b)]:
  - @adobe/design-data-wasm@0.6.0
  - @adobe/spectrum-design-data@2.2.0
  - @adobe/design-data@3.0.6

## 1.8.25

### Patch Changes

- Updated dependencies [[`a7d3693`](https://github.com/adobe/spectrum-design-data/commit/a7d369357d997fa3f678225a220d26e5cb7f81ee), [`4b841f2`](https://github.com/adobe/spectrum-design-data/commit/4b841f2dba5089bd37f96afd6c22d98c93401f62), [`30a282c`](https://github.com/adobe/spectrum-design-data/commit/30a282c7c6493188cc6370e20be5eb3bd783048c), [`01e7a9c`](https://github.com/adobe/spectrum-design-data/commit/01e7a9cce239d42167dc88fdc998c3a87413c1dd), [`fdff7f5`](https://github.com/adobe/spectrum-design-data/commit/fdff7f5af05b19e61ecb6d20c87df0b77445109b)]:
  - @adobe/design-data-wasm@0.5.0
  - @adobe/design-data@3.0.5

## 1.8.24

### Patch Changes

- Updated dependencies [[`46a5a8b`](https://github.com/adobe/spectrum-design-data/commit/46a5a8baf54063697b476c90196adf186231654b), [`46a5a8b`](https://github.com/adobe/spectrum-design-data/commit/46a5a8baf54063697b476c90196adf186231654b), [`33225fb`](https://github.com/adobe/spectrum-design-data/commit/33225fb76a313247bcd054a6ef21eb6dbeb7ebbc)]:
  - @adobe/design-data-wasm@0.4.5
  - @adobe/design-data@3.0.4

## 1.8.23

### Patch Changes

- Updated dependencies [[`9c697cf`](https://github.com/adobe/spectrum-design-data/commit/9c697cfcee3820ddc7bc3688ea000552de708641)]:
  - @adobe/spectrum-design-data@2.2.0

## 1.8.22

### Patch Changes

- Updated dependencies [[`0b2d328`](https://github.com/adobe/spectrum-design-data/commit/0b2d328b9dbfe7adf3cb762853faa15a4ba92dd0)]:
  - @adobe/spectrum-design-data@2.1.1

## 1.8.21

### Patch Changes

- [#1330](https://github.com/adobe/spectrum-design-data/pull/1330) [`afbadb2`](https://github.com/adobe/spectrum-design-data/commit/afbadb23a3ddd75640777909cdf97b849fc0daa7) Thanks [@GarthDB](https://github.com/GarthDB)! - Fix `describe_component` silently dropping token bindings for CTR-migrated
  components (closes spectrum-design-data-x29.4).
  - **tools/design-data-agent-mcp/src/tools/read.js**: `describe_component` now
    resolves bindings from `relationships/*.json` (CTRs) in addition to the
    legacy `tokenBindings` field, so migrated components (91 files) no longer
    report empty bindings.

- Updated dependencies [[`afbadb2`](https://github.com/adobe/spectrum-design-data/commit/afbadb23a3ddd75640777909cdf97b849fc0daa7)]:
  - @adobe/spectrum-design-data@2.1.0

## 1.8.20

### Patch Changes

- Updated dependencies [[`6ef9247`](https://github.com/adobe/spectrum-design-data/commit/6ef9247f997dc34c2eea54f12bc9c9a4cbcda2df), [`fe338ee`](https://github.com/adobe/spectrum-design-data/commit/fe338ee9143b3fa95dc045ac43b3a0b9e5934af2), [`b879343`](https://github.com/adobe/spectrum-design-data/commit/b8793437edeb815c960263de896b9c56b79aa6c5), [`d35aea8`](https://github.com/adobe/spectrum-design-data/commit/d35aea805d1315d294f312c7bedba4de3edaf2ae), [`6ef9247`](https://github.com/adobe/spectrum-design-data/commit/6ef9247f997dc34c2eea54f12bc9c9a4cbcda2df)]:
  - @adobe/spectrum-design-data@2.0.0

## 1.8.19

### Patch Changes

- Updated dependencies [[`f7f8bef`](https://github.com/adobe/spectrum-design-data/commit/f7f8beff6b82d9431c17a84e8286677aa3e27e61)]:
  - @adobe/spectrum-design-data@1.0.3

## 1.8.18

### Patch Changes

- Updated dependencies [[`3f5f00f`](https://github.com/adobe/spectrum-design-data/commit/3f5f00fe724257099316e33d608305fe86e1fffa)]:
  - @adobe/spectrum-design-data@1.0.2

## 1.8.17

### Patch Changes

- Updated dependencies [[`3862608`](https://github.com/adobe/spectrum-design-data/commit/3862608509174f10e92d3c90aeae29f2fe9a4769), [`3f91a83`](https://github.com/adobe/spectrum-design-data/commit/3f91a8388a0fb0675721d1eebbd747c83fadba8e), [`3862608`](https://github.com/adobe/spectrum-design-data/commit/3862608509174f10e92d3c90aeae29f2fe9a4769), [`1d9a3b3`](https://github.com/adobe/spectrum-design-data/commit/1d9a3b36ad03dd772f4fd1f3db93a38538404b94), [`3862608`](https://github.com/adobe/spectrum-design-data/commit/3862608509174f10e92d3c90aeae29f2fe9a4769), [`4358f73`](https://github.com/adobe/spectrum-design-data/commit/4358f736dfe999f786af618c7395a2596ac1baf7)]:
  - @adobe/spectrum-design-data@1.0.1

## 1.8.16

### Patch Changes

- Updated dependencies [[`50d0ffe`](https://github.com/adobe/spectrum-design-data/commit/50d0ffe75b7303bea6b113877b7e559fd4a985de)]:
  - @adobe/spectrum-design-data@1.0.0

## 1.8.15

### Patch Changes

- Updated dependencies [[`2065df4`](https://github.com/adobe/spectrum-design-data/commit/2065df4d9703daa92065579976546d64561f25f7)]:
  - @adobe/spectrum-design-data@0.17.0

## 1.8.14

### Patch Changes

- Updated dependencies [[`51ceb0b`](https://github.com/adobe/spectrum-design-data/commit/51ceb0bce5744858549ef5157ec44f3857ecd2b7)]:
  - @adobe/spectrum-design-data@0.16.3

## 1.8.13

### Patch Changes

- Updated dependencies [[`a869f46`](https://github.com/adobe/spectrum-design-data/commit/a869f46db5a6e2a1d2d10fddcd96a95a6acdf4a9), [`a869f46`](https://github.com/adobe/spectrum-design-data/commit/a869f46db5a6e2a1d2d10fddcd96a95a6acdf4a9)]:
  - @adobe/spectrum-design-data@0.16.2

## 1.8.12

### Patch Changes

- Updated dependencies [[`3b7af28`](https://github.com/adobe/spectrum-design-data/commit/3b7af28c5bb071ac4f0374d2efa0dfbc03cd76ee)]:
  - @adobe/spectrum-design-data@0.16.1

## 1.8.11

### Patch Changes

- Updated dependencies [[`7652ef9`](https://github.com/adobe/spectrum-design-data/commit/7652ef92131342c3c2b8c3c1f3371f31ddc62fa8)]:
  - @adobe/design-data-wasm@0.4.4
  - @adobe/design-data@3.0.3

## 1.8.10

### Patch Changes

- Updated dependencies [[`5684c8a`](https://github.com/adobe/spectrum-design-data/commit/5684c8afbf34fc391717fdb975699e06eb677a4e), [`018f18e`](https://github.com/adobe/spectrum-design-data/commit/018f18e4175e4058fee2ad8f7678c8b07bd278c8), [`6acda22`](https://github.com/adobe/spectrum-design-data/commit/6acda2204f29884a09760076357ddd89954889f5)]:
  - @adobe/spectrum-design-data@0.16.0
  - @adobe/design-data-wasm@0.4.3
  - @adobe/design-data@3.0.2

## 1.8.9

### Patch Changes

- Updated dependencies [[`fb94215`](https://github.com/adobe/spectrum-design-data/commit/fb942159265526230b069ffd38f6f52590979582), [`2f1c008`](https://github.com/adobe/spectrum-design-data/commit/2f1c0088309739e4a8c7d8aa5bba24da8833d7d4), [`49fd896`](https://github.com/adobe/spectrum-design-data/commit/49fd8968146f9c0fd6acb95e004d00f1df66731e)]:
  - @adobe/spectrum-design-data@0.15.0

## 1.8.8

### Patch Changes

- Updated dependencies [[`b3d1803`](https://github.com/adobe/spectrum-design-data/commit/b3d1803e4c3bb0c3189525d6683571fcc8ce2b1b), [`fe842e9`](https://github.com/adobe/spectrum-design-data/commit/fe842e99a4f95ee4bac624ad956cd06dde170b97)]:
  - @adobe/spectrum-design-data@0.14.2

## 1.8.7

### Patch Changes

- Updated dependencies [[`d3c2323`](https://github.com/adobe/spectrum-design-data/commit/d3c23237f90cfa8053bd6949b06c5d88fe270c9e)]:
  - @adobe/spectrum-design-data@0.14.1

## 1.8.6

### Patch Changes

- [#1271](https://github.com/adobe/spectrum-design-data/pull/1271) [`df80f34`](https://github.com/adobe/spectrum-design-data/commit/df80f347baa0a9ae056804232228ae9fe3e55fae) Thanks [@GarthDB](https://github.com/GarthDB)! - Fixes a packaging bug where the `@adobe/design-data-wasm` npm tarball omitted
  the nested `pkg/node/package.json` and `pkg/web/package.json` files. Without
  them, Node's ESM/CJS module-type resolution incorrectly inherited
  `"type": "module"` from the wasm package root, causing every real consumer's
  `import("@adobe/design-data-wasm")` to crash with `ENOENT: no such file or
directory, open './design_data_wasm_bg.wasm'`. The previously published
  `0.4.0` is permanently broken and unusable — this releases a fixed version and
  republishes the two dependents against it.
  - **@adobe/design-data-wasm**: fix the `files` allowlist to include the
    per-target `package.json` manifests.
  - **@adobe/design-data-agent-mcp**: bump `@adobe/design-data-wasm` dependency
    to the fixed version.
  - **@adobe/design-data**: bump `@adobe/design-data-wasm` dependency to the
    fixed version.

- Updated dependencies [[`555f25d`](https://github.com/adobe/spectrum-design-data/commit/555f25d6dcba8a5e8918039f2bab2020b8cf72c7), [`df80f34`](https://github.com/adobe/spectrum-design-data/commit/df80f347baa0a9ae056804232228ae9fe3e55fae)]:
  - @adobe/spectrum-design-data@0.14.0
  - @adobe/design-data-wasm@0.4.2
  - @adobe/design-data@3.0.1

## 1.8.5

### Patch Changes

- Updated dependencies [[`e0c0411`](https://github.com/adobe/spectrum-design-data/commit/e0c0411f6242d1ba4a3972d4fad6084f069a4439), [`e6c8cd4`](https://github.com/adobe/spectrum-design-data/commit/e6c8cd4b8ef5bb7e6cf1245f6eeb89cdd9d01693), [`cd5c385`](https://github.com/adobe/spectrum-design-data/commit/cd5c385487d58c0615b432ca6c07c42c00975fa6), [`2f59ddf`](https://github.com/adobe/spectrum-design-data/commit/2f59ddf14bdc0a46741e0d00ffc1ab281ef445e6), [`d9bdf1c`](https://github.com/adobe/spectrum-design-data/commit/d9bdf1c4ac3211d1c0916265e0f5c24ee090b990), [`47a35e9`](https://github.com/adobe/spectrum-design-data/commit/47a35e97708f4e9e793a011c6e2ad01bf4e523f4), [`7573ed3`](https://github.com/adobe/spectrum-design-data/commit/7573ed3a243470e549bfcec672f3729a91b2710a), [`cb762ce`](https://github.com/adobe/spectrum-design-data/commit/cb762ce98de91253b4d52b8e694886a5d52c4926), [`7dfc335`](https://github.com/adobe/spectrum-design-data/commit/7dfc33565899295084de1eef40e72763673f8810), [`d1dc7cc`](https://github.com/adobe/spectrum-design-data/commit/d1dc7cce646b1fa50fa07a3fe4a488911101922c), [`c9fab75`](https://github.com/adobe/spectrum-design-data/commit/c9fab753d8779f4c83f0a054bc30accde0184c0f), [`10c04a0`](https://github.com/adobe/spectrum-design-data/commit/10c04a0e33626009c538f4073f3e1d75939f0760), [`92ad1bf`](https://github.com/adobe/spectrum-design-data/commit/92ad1bfd3f93fa8b946de37f495be8fa6e8ce531), [`c591174`](https://github.com/adobe/spectrum-design-data/commit/c591174961dc3837b3f0f5d8ab95e65157a89cf9)]:
  - @adobe/spectrum-design-data@0.13.0

## 1.8.4

### Patch Changes

- Updated dependencies [[`6717f58`](https://github.com/adobe/spectrum-design-data/commit/6717f58d3c0e6ed756d15a540e0482155e23f624)]:
  - @adobe/spectrum-design-data@0.12.0

## 1.8.3

### Patch Changes

- Updated dependencies [[`f9f339c`](https://github.com/adobe/spectrum-design-data/commit/f9f339cabb15ecc27170c7230a9d5f7fdafea00c)]:
  - @adobe/spectrum-design-data@0.11.0

## 1.8.2

### Patch Changes

- Updated dependencies [[`a214eba`](https://github.com/adobe/spectrum-design-data/commit/a214eba18b230b24cbf99f0ca05cebbd70bb83b5), [`e6a8046`](https://github.com/adobe/spectrum-design-data/commit/e6a80463a9fc5603afaf14898e015056816f3670)]:
  - @adobe/spectrum-design-data@0.10.0

## 1.8.1

### Patch Changes

- Updated dependencies [[`e77c2b3`](https://github.com/adobe/spectrum-design-data/commit/e77c2b3519e75a07815c2905ac0bd0d7bef042c2), [`555047a`](https://github.com/adobe/spectrum-design-data/commit/555047a1c54366342a3a1fc550918b14cb3d5820), [`84c3f09`](https://github.com/adobe/spectrum-design-data/commit/84c3f09d7b48744c24d45e63ecba7f07cc94e5fd), [`14d3b48`](https://github.com/adobe/spectrum-design-data/commit/14d3b48b7efd80f06f42587b05b230fa2f353a6e), [`519c444`](https://github.com/adobe/spectrum-design-data/commit/519c4443474e01f807f383fc482cabe30fa1a456), [`9f5401f`](https://github.com/adobe/spectrum-design-data/commit/9f5401f1281932e7efff0bcbdbc50f69d2f3fea5), [`204d1ad`](https://github.com/adobe/spectrum-design-data/commit/204d1ad43300d516d75e384509c33b480342b217), [`46449db`](https://github.com/adobe/spectrum-design-data/commit/46449dbcbdbeffb256fb857d3f878b8b376ccb91), [`b97a7ef`](https://github.com/adobe/spectrum-design-data/commit/b97a7ef5a205969f83eeca421e75983b8b214a72), [`96ec195`](https://github.com/adobe/spectrum-design-data/commit/96ec1957d0e7ad064c5d25b5b876c2fd3d61c450), [`d7976e0`](https://github.com/adobe/spectrum-design-data/commit/d7976e05dc1d70b8330ff716f35d74f6b2f8fcbb), [`62e74d7`](https://github.com/adobe/spectrum-design-data/commit/62e74d7f4d59bcc3e63fbc5b7c594f65ef78b024), [`b4f79db`](https://github.com/adobe/spectrum-design-data/commit/b4f79db78d8b889b46b98d0fc26d424c1d4fe5fe), [`ecd5f38`](https://github.com/adobe/spectrum-design-data/commit/ecd5f38dd679730bf1f2b9b3980cd5032ac4a9f1), [`62e74d7`](https://github.com/adobe/spectrum-design-data/commit/62e74d7f4d59bcc3e63fbc5b7c594f65ef78b024), [`62e74d7`](https://github.com/adobe/spectrum-design-data/commit/62e74d7f4d59bcc3e63fbc5b7c594f65ef78b024), [`8d8bf09`](https://github.com/adobe/spectrum-design-data/commit/8d8bf0904e716ed86b10f890251980f73f0215c7), [`02cc09f`](https://github.com/adobe/spectrum-design-data/commit/02cc09fc2a40c8b93ff759dec5573d360815c707)]:
  - @adobe/spectrum-design-data@0.9.0

## 1.8.0

### Minor Changes

- [#1198](https://github.com/adobe/spectrum-design-data/pull/1198) [`70c1685`](https://github.com/adobe/spectrum-design-data/commit/70c1685ec68f483b23ca0f971de159b3679df992) Thanks [@GarthDB](https://github.com/GarthDB)! - feat(authoring): B6 — MCP authoring parity via CLI shell-out (closes #122.6).
  - **tools/design-data-agent-mcp/src/tools/authoring.js**: rewritten as CLI adapters; adds
    10 new tools (edit_token, deprecate_token, rename_token, rewire_alias, remove_token,
    add_mode, rename_mode, remove_mode, create_mode_set, remove_mode_set); all session tools
    now shell out to `design-data authoring-session` so commit writes a cascade element;
    classification is catalog-aware via the CLI's validate_classification.
  - **tools/design-data-agent-mcp/src/tools/write.js**: repointed to `design-data write` CLI.
  - **tools/design-data/src/write.js** (removed): legacy flat-file helpers superseded by cascade.
  - **tools/design-data/src/session.js** (removed): in-process session superseded by CLI;
    exported API removed from @adobe/design-data (breaking).

- [#1201](https://github.com/adobe/spectrum-design-data/pull/1201) [`11c4d5a`](https://github.com/adobe/spectrum-design-data/commit/11c4d5a937064ba24f69437c59ab5ad1bfbe5f8c) Thanks [@GarthDB](https://github.com/GarthDB)! - feat(authoring): Phase C — create/edit authoring for non-token data categories.
  - **tools/design-data-agent-mcp**: adds `data_create` and `data_edit` MCP tools for
    components, fields, registry, mode-sets, and guidelines; delegate to the CLI.
  - **packages/design-data/AUTHORING.md**: documents the new `design-data data create|edit`
    CLI commands and the `data_create`/`data_edit` MCP tools.

### Patch Changes

- Updated dependencies [[`c923bd2`](https://github.com/adobe/spectrum-design-data/commit/c923bd27bba0ee484ba251d9baf6a63c5cfc68d0), [`e38c4e1`](https://github.com/adobe/spectrum-design-data/commit/e38c4e19f97aa590991b0c1ac40c2e1b24620cde), [`f9585da`](https://github.com/adobe/spectrum-design-data/commit/f9585daf01d5dab651793ce6f1d816f320623204), [`09b3970`](https://github.com/adobe/spectrum-design-data/commit/09b39705547954ba44dabe41c70c5b76a6f8b43e), [`82bb4c4`](https://github.com/adobe/spectrum-design-data/commit/82bb4c46f67a0b4a1a74fb18514d53925f85a3ca), [`212ec82`](https://github.com/adobe/spectrum-design-data/commit/212ec825e25c5ce7ae7342072522423b3ce07483), [`70c1685`](https://github.com/adobe/spectrum-design-data/commit/70c1685ec68f483b23ca0f971de159b3679df992), [`11c4d5a`](https://github.com/adobe/spectrum-design-data/commit/11c4d5a937064ba24f69437c59ab5ad1bfbe5f8c), [`0297e7e`](https://github.com/adobe/spectrum-design-data/commit/0297e7ee77e102a3756302f83ab9236cd142ee58), [`5e7db36`](https://github.com/adobe/spectrum-design-data/commit/5e7db3605547e680f777fc345f0005d7e3637a7e), [`73e5bbf`](https://github.com/adobe/spectrum-design-data/commit/73e5bbfcb90bf9b0672bf6d32e2aee1cad9deca4), [`4218d6a`](https://github.com/adobe/spectrum-design-data/commit/4218d6a1694db70cb37f656cd0250e306e48912d), [`035a1f9`](https://github.com/adobe/spectrum-design-data/commit/035a1f95d909f8e443a5e51baee6e30d11eedde5), [`bb9421a`](https://github.com/adobe/spectrum-design-data/commit/bb9421a0d96067c2cd3a335d982a94b845c98570)]:
  - @adobe/spectrum-design-data@0.8.0
  - @adobe/design-data@3.0.0

## 1.7.2

### Patch Changes

- Updated dependencies [[`dcf0832`](https://github.com/adobe/spectrum-design-data/commit/dcf083214d56989817db192801638e3ec20e2306)]:
  - @adobe/spectrum-design-data@0.7.1

## 1.7.1

### Patch Changes

- [#1176](https://github.com/adobe/spectrum-design-data/pull/1176) [`559710e`](https://github.com/adobe/spectrum-design-data/commit/559710ebc3cb9867a2e608d55067bb8326e3b471) Thanks [@GarthDB](https://github.com/GarthDB)! - Automate SKILL.md metadata.version sync on release so CI passes without manual edits.
  - **scripts/sync-skill-version.mjs**: new shared script that rewrites `metadata.version`
    (and `metadata.designDataVersion` where present) in a SKILL.md frontmatter from the
    package's `package.json` version after `changeset version` runs.
  - **tools/design-data-skill/moon.yml**, **tools/design-data-agent-mcp/moon.yml**,
    **tools/s2-docs-mcp/moon.yml**: add a `version` moon task that calls the script so
    `moon run :version` (invoked by the `pnpm run version` release script) keeps SKILL.md
    in sync automatically.
  - **.github/ci-targets.json**: add the three new `version` tasks to `excludedFromCI`.

## 1.7.0

### Minor Changes

- [#1175](https://github.com/adobe/spectrum-design-data/pull/1175) [`a3b66f6`](https://github.com/adobe/spectrum-design-data/commit/a3b66f6c6fea32218b837d8fa87c0712ed4862d5) Thanks [@GarthDB](https://github.com/GarthDB)! - Add version metadata to agent skills; surface dataset provenance in MCP primer output.
  - **design-data/SKILL.md**: add `metadata.version` and `metadata.designDataVersion`
    to frontmatter (agentskills.io spec `metadata` block).
  - **design-data-agent/SKILL.md**: add `metadata.version` to frontmatter.
  - **s2-docs/SKILL.md**: add `metadata.version` to frontmatter.
  - **design-data-mcp primer**: return `provenance` object (includes `designDataVersion`).
  - **design-data-agent-mcp primer**: return `provenance` for dataset version metrics.
  - **skill-version.test.js** (all three packages): AVA tests assert SKILL.md
    `metadata.version` stays in sync with `package.json` on every version bump.

## 1.6.6

### Patch Changes

- Updated dependencies [[`a23dafb`](https://github.com/adobe/spectrum-design-data/commit/a23dafb1805dac8203baba669c61085133160454), [`a23dafb`](https://github.com/adobe/spectrum-design-data/commit/a23dafb1805dac8203baba669c61085133160454)]:
  - @adobe/spectrum-design-data@0.7.0

## 1.6.5

### Patch Changes

- Updated dependencies [[`e7fbcb0`](https://github.com/adobe/spectrum-design-data/commit/e7fbcb00b6afe1c1a272ed72b7ed22c08fe8e978), [`e7fbcb0`](https://github.com/adobe/spectrum-design-data/commit/e7fbcb00b6afe1c1a272ed72b7ed22c08fe8e978)]:
  - @adobe/spectrum-design-data@0.6.0

## 1.6.4

### Patch Changes

- Updated dependencies [[`f84bce2`](https://github.com/adobe/spectrum-design-data/commit/f84bce215d20f1bc8b109f3f23b15bfab6b239d0)]:
  - @adobe/spectrum-design-data@0.4.0

## 1.6.3

### Patch Changes

- Updated dependencies [[`cece05d`](https://github.com/adobe/spectrum-design-data/commit/cece05de03dd8b43cfeb697d045eb4302a34b26c)]:
  - @adobe/design-data-wasm@0.4.0
  - @adobe/design-data@2.0.3

## 1.6.2

### Patch Changes

- Updated dependencies [[`f829426`](https://github.com/adobe/spectrum-design-data/commit/f8294264fdcc5905a8d33dbdde391d8d452597b6), [`f829426`](https://github.com/adobe/spectrum-design-data/commit/f8294264fdcc5905a8d33dbdde391d8d452597b6)]:
  - @adobe/design-data@2.0.2
  - @adobe/design-data-wasm@0.3.0

## 1.6.1

### Patch Changes

- Updated dependencies [[`87f07af`](https://github.com/adobe/spectrum-design-data/commit/87f07af51cfdaa80788e943cd948232d78e6cfd7), [`87f07af`](https://github.com/adobe/spectrum-design-data/commit/87f07af51cfdaa80788e943cd948232d78e6cfd7)]:
  - @adobe/design-data@2.0.1
  - @adobe/design-data-wasm@0.2.0

## 1.6.0

### Minor Changes

- [#1139](https://github.com/adobe/spectrum-design-data/pull/1139) [`b08627f`](https://github.com/adobe/spectrum-design-data/commit/b08627f0841925dea5781a08946420ab38ac8b35) Thanks [@GarthDB](https://github.com/GarthDB)! - Migrate `primer` and `describe_component` read tools off the native CLI to in-process wasm.
  - **tools/read.js**: replace `runCli` for `primer` with wasm `getWasm`/`getDataset`/`getFieldValues`
    composing the primer response; matches sibling `design-data-mcp` pattern.
  - **tools/read.js**: replace `runCli` for `describe_component` with direct filesystem read;
    add `validateComponentId` (mirrors `component.rs:validate_id`) to block path traversal.
  - **test/read.test.js**: tests for primer shape, id-validation edge cases, and not-found
    error listing available components.
  - **package.json**, **README.md**: note that the `design-data` binary is now only needed
    for `authoring_session_step_intent`.

## 1.5.0

### Minor Changes

- [#1135](https://github.com/adobe/spectrum-design-data/pull/1135) [`43cc2c5`](https://github.com/adobe/spectrum-design-data/commit/43cc2c584e17dc6fceeb1de8cc11033fd393245e) Thanks [@GarthDB](https://github.com/GarthDB)! - Fix review findings from Phase C MCP wasm migration.
  - **design-data-mcp**: replace hardcoded `indexed` field list with `getIndexedFields()`
    wasm call (was missing `$schema`); cache `Dataset.embedded()`; extract
    `scoreTokensByKeyword` helper; update suggest description to disclose keyword scoring.
  - **design-data-agent-mcp validate**: restore Layer-1 JSON-Schema validation via
    `@adobe/design-data-js/validate`; expose `schema_path` input; document exceptions limit.
  - **design-data-agent-mcp diff**: fix filter to use camelCase `oldName`/`newName`;
    extract `filterDiffByName` helper.
  - **design-data-agent-mcp authoring**: restore `schema_path` on `authoring_session_commit`
    and wire it to Layer-1 validation in `commitSession`.
  - **design-data-skill SKILL.md**: fix `allowed-tools` to correct tool names; rewrite
    body to use MCP tool descriptions instead of CLI `npx` commands.
  - **design-data-agent-mcp SKILL.md**: fix `allowed-tools` prefix to
    `mcp__design-data-agent__`; rewrite body to use MCP tool descriptions.
  - **sdk/core query.rs**: expose `indexed_fields()` public accessor.
  - **sdk/wasm registry.rs**: add `getIndexedFields()` wasm export.

### Patch Changes

- [#1138](https://github.com/adobe/spectrum-design-data/pull/1138) [`a393c71`](https://github.com/adobe/spectrum-design-data/commit/a393c7132af49b92852e88b2632451f61a1e67bb) Thanks [@GarthDB](https://github.com/GarthDB)! - Rename `@adobe/design-data-js` → `@adobe/design-data`; remove binary npm packages.
  - **@adobe/design-data** (was `@adobe/design-data-js`): package renamed; all
    import paths (`@adobe/design-data/load`, `/write`, `/session`, `/validate`) are
    unchanged. Update your `package.json` dependency name to `@adobe/design-data`.
  - **sdk/npm/\***: platform binary packages (`darwin-arm64`, `darwin-x64`,
    `linux-x64`, `win32-x64`) and the CLI npm wrapper removed; use the Rust CLI
    binary directly or the wasm package instead.
  - **tools/design-data-agent-mcp**: dependency name updated to `@adobe/design-data`.

- Updated dependencies [[`a393c71`](https://github.com/adobe/spectrum-design-data/commit/a393c7132af49b92852e88b2632451f61a1e67bb), [`a393c71`](https://github.com/adobe/spectrum-design-data/commit/a393c7132af49b92852e88b2632451f61a1e67bb), [`a393c71`](https://github.com/adobe/spectrum-design-data/commit/a393c7132af49b92852e88b2632451f61a1e67bb)]:
  - @adobe/design-data-wasm@0.1.0
  - @adobe/design-data@2.0.0

## 1.4.1

### Patch Changes

- Updated dependencies [[`60a4835`](https://github.com/adobe/spectrum-design-data/commit/60a4835e245965639a4ac89b41d2884dd63a0bbb)]:
  - @adobe/spectrum-design-data@0.3.0

## 1.4.0

### Minor Changes

- [#1120](https://github.com/adobe/spectrum-design-data/pull/1120) [`5d99d24`](https://github.com/adobe/spectrum-design-data/commit/5d99d2440f55e37cad5ab972749945fff42057f2) Thanks [@GarthDB](https://github.com/GarthDB)! - Resolve design data paths independently of the working directory so MCP tools
  work when launched from a monorepo subdirectory (closes #1109).
  - **package.json**: depend on `@adobe/spectrum-design-data` (`workspace:*`) so the
    data package is linked into the server.
  - **src/config.js**: when no env override is set, resolve `tokens`/`components`/
    `fields` from the `@adobe/spectrum-design-data` package via Node module
    resolution (CWD-independent). Explicit `DESIGN_DATA_*` env overrides still win;
    relative values are anchored to the new `DESIGN_DATA_ROOT` (or the server
    package root when unset).
  - **src/cli.js**: spawn the `design-data` CLI with `cwd` set to the resolved root.
  - **moon.yml / .moon/workspace.yml**: register the project and add
    `dependsOn: ["design-data"]` so moon orders tasks and syncs the dependency.
  - **README.md**: document the resolution precedence and `DESIGN_DATA_ROOT`.

## 1.3.1

### Patch Changes

- [#1102](https://github.com/adobe/spectrum-design-data/pull/1102) [`f163915`](https://github.com/adobe/spectrum-design-data/commit/f163915c3bbe76a8eae1a047f3148ec7f3386b2c) Thanks [@GarthDB](https://github.com/GarthDB)! - Fix the MCP server failing to start when launched via npx or a node_modules/.bin shim.
  - **src/index.js**: the entry-point guard compared `process.argv[1]` to the
    module URL directly, which never matched when invoked through a symlink (npx,
    pnpm `.bin`). The server exited 0 without starting, surfacing to clients as
    `Failed to reconnect: -32000`. The check now compares resolved real paths.

## 1.3.0

### Minor Changes

- [#1076](https://github.com/adobe/spectrum-design-data/pull/1076) [`0ec2f98`](https://github.com/adobe/spectrum-design-data/commit/0ec2f98eb54ceb01d126a7f23006f80c9ce13b95) Thanks [@GarthDB](https://github.com/GarthDB)! - Publish design-data agent surface for Claude Code and Cursor distribution.
  - **tools/design-data-agent-mcp**: publish to npm with bundled `skills/` and
    `.claude-plugin/`; register as `design-data-agent` marketplace plugin.
  - **tools/design-data-skill**: add `@adobe/design-data-skill` npm package for
    versioned Spectrum skill installs.

## 1.2.0

### Minor Changes

- [#997](https://github.com/adobe/spectrum-design-data/pull/997) [`efd7737`](https://github.com/adobe/spectrum-design-data/commit/efd773751477875bb9a68c18fa8176e5c2350bae) Thanks [@GarthDB](https://github.com/GarthDB)! - Calibrate suggest threshold and wire reuse-first banner (RFC #973 Q1).
  - **sdk/core/src/authoring/session.rs**: replace `ALIAS_THRESHOLD = 0.5` placeholder
    with `alias_threshold()` (default 0.35, overridable via `DESIGN_DATA_ALIAS_THRESHOLD`);
    calibrated against `packages/tokens/src`.
  - **sdk/core/tests/suggest_calibration.rs**: new benchmark — positive matches 0.6–1.0,
    nonsense 0.0, threshold 0.35 sits cleanly between.
  - **sdk/tui/src/wizard.rs**: `refresh_suggestions` sets `can_alias` via `alias_threshold()`.
  - **sdk/tui/src/main.rs**: `render_intent_screen` shows RFC §3.10 reuse-first banner
    (accent-colored, 2-line) when `can_alias` is true.

- [#995](https://github.com/adobe/spectrum-design-data/pull/995) [`3b6c20f`](https://github.com/adobe/spectrum-design-data/commit/3b6c20f483443e2627193cb8074bd1f5fd498bfb) Thanks [@GarthDB](https://github.com/GarthDB)! - Add MCP authoring-session tools — wizard state machine for agents (RFC #973 Q4).
  - **sdk/core/src/authoring/draft.rs** (new): serializable DTOs shared between
    TUI wizard and MCP sessions.
  - **sdk/core/src/authoring/session.rs** (new): on-disk session state machine
    (`start`, `step_intent`, `step_classification`, `step_values`,
    `commit`, `cancel`, `get`, `list`).
  - **sdk/tui/src/wizard.rs**: import `WizardScreen`, `WizardPath`, `ValueKind`
    from core; remove local definitions.
  - **sdk/cli/src/authoring.rs** (new): `authoring-session` CLI subcommand with
    JSON output.
  - **tools/design-data-agent-mcp/src/tools/authoring.js** (new): 8 MCP tools
    wrapping the CLI subcommand.

## 1.1.0

### Minor Changes

- [#874](https://github.com/adobe/spectrum-design-data/pull/874) [`b62360b`](https://github.com/adobe/spectrum-design-data/commit/b62360b657a083578d0db3d10a1d406d00c99204) Thanks [@GarthDB](https://github.com/GarthDB)! - feat: add design-data-agent-mcp MCP server (Phase 8.3)

### Patch Changes

- [#876](https://github.com/adobe/spectrum-design-data/pull/876) [`5409f6c`](https://github.com/adobe/spectrum-design-data/commit/5409f6c98f434f165e527428034d56af96bc7948) Thanks [@GarthDB](https://github.com/GarthDB)! - feat(skill): add Claude Code Agent Skill for design-data (Phase 8.4)
