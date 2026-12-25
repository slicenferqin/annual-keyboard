# 年度键盘

跟 AI 说了一年的话，你的键盘只剩下 8 个键。

键帽是你对 AI 说得最多的词，按真实次数从高到低排，说得越多，磨得越秃。第一名占空格键，「谢谢」多半挤不上来。关了灯，背光的颜色是你用过的模型。

![示例：六张分享图](docs/cards.jpg)

<sub>图里是编出来的示例数据。</sub>

## 用法

把这句话发给你常用的 agent（Claude Code、Codex、OpenCode 等能跑命令的都行）：

> 帮我安装 https://github.com/slicenferqin/annual-keyboard 这个 skill，然后做一份年度键盘。

也可以自己跑，需要 Node 22.15 或更新，不用装任何依赖：

```bash
node src/cli.js --video --open
```

会得到一个双击就能看的网页、一组 1080×1440 的分享图（最后一张印了网址，适合发微信）、一条 10 秒竖屏短片。`node src/cli.js --help` 有全部选项。

分享图要用电脑上的 Chrome 或 Edge 导出，短片还要 ffmpeg。都没有也行：打开网页，拉到最底下可以存图、录短片。

## 里面有什么

- 一把能按、能关灯的键盘，磨损是按真实次数画的
- 你上了多少小时的班，它上了多少小时，其中多少小时你根本不在
- 你说得最多的那个词说了多少次，「谢谢」说了几次
- 今年挂在你嘴边的词
- 每个月的主力模型
- AI 觉醒那天，关于你的处置意见书
- 一个有证据的称号：继续小子、PUA 大师、模型海王、余额巡查员、感觉派掌门、赛博菩萨……一共 18 个

## 读哪些数据

有 magpie 或 cc-switch 就优先用它们的记录，再读各家会话补全：Claude Code、Codex、Gemini CLI、OpenCode、DeepSeek Harness、Grok CLI、Kimi Code、WorkBuddy、ZCode、pi、omp。同一个请求在几处都有记录时只算一次。

读不到的：Trae 和豆包工作，它们的聊天记录是加密的。电脑上有的话会提醒你没算进去。

Gemini CLI、Grok CLI、Kimi Code、WorkBuddy、ZCode 和 pi 的读取是照格式说明写的，还没有拿真实数据核对过。数字不对欢迎提 issue。

## 隐私

- 程序只读本机文件，不联网，网页也不会往外发任何东西。
- 让 agent 来做时，它会看到统计数字和高频词，用来写年终评语，这些会随对话发给它背后的模型。统计里没有聊天原文。介意的话就自己跑命令，报告一样，只是少一段评语。
- 报告里只有数字、日期、公开的产品名和词典里的词。没有你的原话、路径和项目名；认不出来的模型一律写成「其他模型」。
- 不想出现的词：`--hide 词1,词2`。花费默认不写进分享图。

## 数字怎么来的

- 键帽上的次数是带这个词的消息条数，只数原词，一条里说几遍算一次。
- 「这个」「可以」「然后」这类人人都说得最多的词不上键帽；人名和词典里没有的词也不上，免得把项目名印出去。
- 工时是估的：两句话隔了半小时以上，就当你走开了。
- 键帽、关键词、称号只看手打的短消息，粘贴的长文、代码、链接不算。
- 花费按公开 API 价折算，不是账单。
- 称号的及格线是拍脑袋定的，没有拿你和别人比过。

## 开发

```bash
npm test
node scripts/demo-home.mjs /tmp/demo && node src/cli.js --home /tmp/demo   # 用假数据试跑
npm run zip                                                               # 打包成 dist/annual-keyboard.zip，解压就是一个技能目录
```

## 致谢

认可并感谢 [LINUX DO](https://linux.do) 社区。

## 许可

代码 MIT。字体是[朱雀仿宋](https://github.com/TrionesType/zhuque)（SIL OFL 1.1），词典来自 [jieba](https://github.com/fxsjy/jieba)，模型价格来自 [LiteLLM](https://github.com/BerriAI/litellm)，许可证在 `assets/` 和 `data/` 里。
