# AI SYNTH 后端与声音图

项目代码位于 `backend/`。运行需要 JDK 21、sbt 1.10.1 和一个可连接的 PostgreSQL 数据库。首次启动会建表，数据库本身须提前创建。服务只监听本机 127.0.0.1。

## 模块边界

- `services/auth` 维护账号和会话。路由读取 `userToken`，用认证服务解析出的 `userId` 覆盖外部同名字段，再构造业务消息。
- `services/synth` 负责音色、快照、波表和声音图。`services/agent` 负责模型提案、操作诊断与历史重放。共享路由、连接与事务由 `services/system` 管理。
- 每个操作由独立的 `Message` 实现，通过 `plan(connection)` 组合 IO。跨模块调用使用公开 API 或封装好的表方法。各表在自己的目录内维护 SQL、初始化、参数绑定和行映射。
- 浏览器接口按后台服务分组。页面组件和状态放在 `SynthStudioPage`。实录琴、用户 WAV、混合比例和录制的音频只在浏览器内使用，不进入模型请求、数据库或声音图。
- 每个公开响应类型都在伴生对象中提供 JSON 编码器与解码器。读取编译结果时，服务会根据音色配置重新计算声音图，并核对波表、调制顺序和版本。数据库专用的账号记录包含凭证材料，不提供面向客户端的序列化接口。

## 一份音色保存什么

入口是 [SynthPatch.scala](../backend/src/main/scala/services/synth/objects/patch/SynthPatch.scala)。每个音色都有 A/B 两个振荡器和一条主音量包络（ENV 1）。按需添加的 ENV 2–4 与 ENV 1 共用 [Adsr 类型](../backend/src/main/scala/services/synth/objects/patch/Adsr.scala)，各自保存参数。

```text
SynthPatch
├─ oscA, oscB     Oscillator     波表、波表位置、电平、声像、相对音高
├─ filter         Filter         低通截止频率、共振
├─ ampEnvelope    Adsr           起音、峰值保持、衰减、持续电平、释放
├─ modEnvelopes                  按槽号保存已启用的 ENV 2–4，每个值是 Adsr
├─ lfos           List[Lfo]      每个 LFO 的槽号、速度、波形、播放模式
└─ routes         ModulationRoute 列表，每条记录源、目标和深度
```

**包络的两个“保持”各控制什么？** `holdSeconds` 指达到峰值后停留多久，`sustain` 指衰减后停在多高，并保持到松键。例如 A=0.02 秒、H=0.1 秒、D=0.3 秒、S=0.5 时，按键后 20 毫秒到顶，在顶端停 100 毫秒，再用 300 毫秒降到一半振幅。`{"op":"setHold","envelope":1,"value":0.1}` 调整主音量的峰值保持。旧快照缺少 Hold 时按 0 秒读取。

**一份音色用几个 LFO？** 新音色自带 LFO 1，允许启用 0–10 个。只需要一个慢扫频时，`lfos` 只存一项。需要独立的速度或曲线时，用 `{"op":"addLfo","lfo":10}` 就能直接启用 LFO 10。将上限从 4 扩展到 10，后端只需扩大合法槽号、更新工具说明及边界测试。每个实例沿用同一套参数和指令。前端每个音符要计算多少个 LFO，取决于实际启用数量。[槽号定义](../backend/src/main/scala/services/synth/objects/lfo/LfoSlot.scala) · [单个 LFO 的参数](../backend/src/main/scala/services/synth/objects/lfo/Lfo.scala)

**哪些包络可以添加或删除？** ENV 1 固定控制每个音符的音量，可直接编辑。ENV 2、3、4 是可独立启用的调制源。新音色的 `modEnvelopes` 为 `{}`。例如要用 ENV 4 扫动滤波器，可以提交：

```json
[
  {"op":"addEnvelope","envelope":4},
  {"op":"setAttack","envelope":4,"value":0.42},
  {"op":"connect","source":"env4","target":"cutoff","depth":0.5}
]
```

`removeEnvelope` 接受槽号 2–4，`removeLfo` 接受槽号 1–10。删除槽位时一起移除从该槽出发的连线，其余槽号和连线保持稳定。编辑或连接空槽会返回诊断。ENV 1 通过主音量路径自动生效，调制矩阵中的包络源只包含 ENV 2–4。[包络槽位类型](../backend/src/main/scala/services/synth/objects/modulation/EnvelopeSlot.scala)

**旧音色怎样恢复？** 旧快照的第二条包络按 ENV 2 读回，保留参数和原有连线。旧指令的 `"amp"`、`"mod"` 分别指向 ENV 1、2。旧音色的单个 LFO 读为 1 号，旧指令 `setLfoHz`、`setLfoShape` 省略槽号时也指 1 号。旧连线源 `lfo` 在新声音图中写作 `lfo1`。

若重放一条曾因 `addLfo(10)` 越界而被拒绝的指令，`recordedDiagnostics` 展示当时的错误，`diagnostics` 展示当前规则的校验结果。重放保留原始版本与会话记录。

**一个音符内响两次**，可以保留主包络控制按键和松键，再让 2 号 LFO 用一条折线控制音量。将以下操作作为同一批提交到新音色。曲线在四分之一秒时到达首个峰值，中间回落，在四分之三秒时再次达到峰值，一秒结束时保持在最终的 0.7，松键时主包络继续负责释放。

```json
[
  {"op":"addLfo","lfo":2},
  {"op":"setLfoHz","lfo":2,"value":1},
  {"op":"setLfoMode","lfo":2,"value":"oneShot"},
  {"op":"setLfoShape","lfo":2,"value":{"points":[
    {"x":0,"y":0},{"x":0.25,"y":1},{"x":0.5,"y":0.1},
    {"x":0.75,"y":1},{"x":1,"y":0.7}
  ]}},
  {"op":"connect","source":"lfo2","target":"volume","depth":1}
]
```

## 启动

在 PowerShell 中进入 `backend/`。将连接信息设为本机实际的数据库账号。示例中的模型地址与模型名也须替换成所用服务的值。

```powershell
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '5432'
$env:DB_NAME = 'synth_studio'
$env:DB_USER = 'db'
$env:DB_PASSWORD = Read-Host 'PostgreSQL password' -MaskInput

# 使用自然语言生成时配置。允许匿名请求的本地模型可省略密钥。
$env:SYNTH_LLM_BASE_URL = 'http://127.0.0.1:8000/v1'
$env:SYNTH_LLM_MODEL = 'your-model-name'
$env:SYNTH_LLM_API_KEY = Read-Host 'Model API key' -MaskInput

sbt test
sbt run
```

服务默认监听 8080，可通过 `HTTP_PORT` 更改。健康检查是 `GET /api/health`。手动提交操作和历史重放只依赖 PostgreSQL。

## 三分钟演示

在第二个 PowerShell 中运行。注册成功即返回登录令牌。再次演示时可用同一账号调用 `login`。

```powershell
function Invoke-Studio($route, $body) {
    Invoke-RestMethod "http://127.0.0.1:8080/api/$route" -Method Post -ContentType 'application/json; charset=utf-8' -Body ($body | ConvertTo-Json -Depth 20)
}
$account = @{ username = 'bass_demo'; password = (Read-Host 'Demo password' -MaskInput) }
$user = Invoke-Studio registeruser $account
$patch = Invoke-Studio createpatch @{ userToken = $user.userToken; name = 'Metal Bass' }
$context = @{ userToken = $user.userToken; patchId = $patch.patchId }

# 首次请求会返回 InvalidField，重新打开音色可核对 revisionId。
$bad = Invoke-Studio executeagentdesignstep ($context + @{
    operations = @(@{ op = 'setWtPos'; osc = 'A'; value = 1.2 })
})
$bad.result | ConvertTo-Json -Depth 8
(Invoke-Studio getpatchdetail $context).revisionId

# 无需模型即可提交这批合法操作，成功后返回新 revisionId 和 graph。
$good = Invoke-Studio executeagentdesignstep ($context + @{
    operations = @(
        @{ op = 'setWtPos'; osc = 'A'; value = 0.6 }
        @{ op = 'connect'; source = 'oscB'; target = 'phaseFmA'; depth = 0.35 }
        @{ op = 'setLfoHz'; lfo = 1; value = 0.5 }
        @{ op = 'connect'; source = 'lfo1'; target = 'cutoff'; depth = 0.5 }
    )
})
$good.result.revisionId

# goal 单独提交，由真实模型生成首批操作，同时提交不合法的 operations 则可指定纠错起点。
$live = Invoke-Studio executeagentdesignstep ($context + @{ goal = '做一个带金属感、滤波器缓慢扫动的 Bass' })
$live.result.status
$replay = Invoke-Studio replayagentsession @{ userToken = $user.userToken; sessionId = $bad.sessionId }
$replay | ConvertTo-Json -Depth 12
```

业务接口均为 `POST /api/<小写消息名>`，正文是 JSON。受保护的请求只需发送 `userToken`，路由器会覆盖外部传入的 `userId`。

| 接口 | 请求业务字段（令牌另计） | 返回 |
|---|---|---|
| `registeruser`、`login` | `username, password` | 账号标识、用户名、令牌 |
| `listwavetables`、`getagenttoolspec` | `{}`，公开 | 波表帧目录或操作词汇、参数范围和示例 |
| `createpatch`、`getpatchdetail` | `name` 或 `patchId` | `patchId, name, revisionId, patch, graph` |
| `listuserpatches` | 无 | 当前用户的音色摘要列表 |
| `executeagentdesignstep` | `patchId`，以及 `goal`、`operations` 中至少一个 | `sessionId, baseRevisionId, attempts, result` |
| `listagentsessions`、`replayagentsession` | `patchId` 或 `sessionId` | 会话列表，或含 `historical: true`、历史状态、逐轮诊断与重新编译结果的记录 |

## 类型、身份与事务

- **可解析的请求信封和合法的操作是两个独立条件。** `agent` 接收原始 `operations: Json`。在消息的 `plan(connection)` 内，`PatchOp.decodeBatch` 逐条收集错误，保留从 0 开始的 `opIndex`、字段、实际值和合法范围。整批解码成功后，内部消息才会收到 `List[PatchOp]`。无效 JSON 或缺失必要的信封字段走 HTTP 400，未认证请求走 401。
- **静态类型约束连线，纯函数检查整张图。** [ModTarget](../backend/src/main/scala/services/synth/objects/modulation/ModTarget.scala) 定义相位、声像、截止频率和音量端口。音频路由的构造器只接受 `ModTarget.PhaseFm`，LFO 和调制包络可连接这些目标。Scala 3 的 `typeCheckErrors` 验证音频源无法接到声像，自调制和双向 FM 则由整图校验器检查。
- **每个会话从一个固定版本出发。** 单次操作批最多 64 条。合法操作全部应用后才追加快照。音色行锁与基准版本比较防止慢模型覆盖其他编辑。API 的 `result.status` 取值为 `applied`、`rejected`、`providerUnavailable` 或 `revisionConflict`。这四种结果均可提交会话记录。数据库故障触发事务回滚。
- **修正整批替换，最多一次。** 指令被拒绝时，原始操作和结构化诊断先写入本次事务。有 `goal` 时将它们反馈给模型，再从同一基础音色尝试一次。重放从该会话的起始快照逐轮调用相同的解码器与编译器，返回当时记录和本次重算的诊断。它不调用模型，也不追加版本。
- **并发范围。** 一次请求使用一个数据库连接和事务。等待模型时占用一个池连接，音色写锁只在提交阶段获取。单次模型请求超时为 40 秒，最多请求两次。

## 声音图契约 v5

`graph.schemaVersion = 5`。图含两个振荡器的实际设置、所引用波表的完整帧、调制连线、振荡器求值顺序、主音量包络、实际启用的调制包络和 LFO。音符频率、触键和松键时间由演奏端提供。

| 字段 | 渲染含义 |
|---|---|
| `oscA`、`oscB` | `wavetable` 对应图内 `wavetables[].id`，振荡频率为当前音符频率乘以 `2^(pitch/12)`，相对音高以半音计。`wtPos` 和线性增益 `level` 为 0–1，`pan` 为 −1（左）到 +1（右）。 |
| `wavetables[].frames` | `format = cycleSamples` 时，公式波表有 17 帧，每帧 256 个周期采样点。整张表共用缩放系数。`format = sineHarmonics` 时，每帧为从基频开始的正弦谐波系数，直流为 0。令 `p = wtPos * (帧数 - 1)`，按 `p` 的小数部分线性插值相邻两帧的同次谐波系数。构建 PeriodicWave 时余弦项全零，正弦项在系数前补一个零，关闭逐帧自动归一化。 |
| `oscillatorOrder`、`routes` | 先算调制源再算目标。音频源在 level 和 pan 之前取样，因此可将 B 的输出增益设为零，仅用作 A 的调制源。 |
| `phaseFmA`、`phaseFmB` | 这里定义的是相位调制。目标振荡器瞬时相位偏移为 `sourceSample * depth * fmDepthRadiansAtFullScale`。有多个源时偏移相加，深度范围 −1 到 +1，满幅常数为 2π 弧度。前端可在 AudioWorklet 中按所给顺序逐采样求值。 |
| `lfos[]` | 每项含 `slot`、`rateHz`（0.05–20 Hz）、`shape` 和 `mode`。内置波形是 `sine`、`triangle`、`square`、`saw`。自定义形状为 `{"points":[{"x":0,"y":0},{"x":1,"y":1}]}`，允许 2–32 个点，x/y 均在 [0,1]。x 是周期内的相对时间，首尾 x 必须为 0、1，且严格递增。相邻点按 x 线性插值。 |
| LFO 播放模式 | 以触键为时间原点，`t` 为已过秒数。每个周期长 `1 / rateHz` 秒。`loop` 以 `t * rateHz` 的小数部分为相位，`oneShot` 取 `min(t * rateHz, 1)`，到达终点后保持末值直到音符结束。 |
| 调制的极性与音量 | 记 LFO 的单极输出为 `u`（0–1）。自定义曲线的 `u` 是插值后的 y，内置双极波形用 `u=(sample+1)/2` 换算。LFO 连接声像、截止频率或 FM 时用 `2*u-1`。连音量时用 `u`。包络源 `env2`、`env3`、`env4` 直接使用各自的线性包络电平。设连线深度为 `d`，单条音量连线的增益为 `1-abs(d)+abs(d)*(d>=0 ? u : 1-u)`。各音量连线的增益与主包络相乘，深度为 0 时增益为 1。 |
| `cutoffHz`、`resonance` | 基础截止频率为 20–20000 Hz，共振为 0–1，Web Audio 低通节点的 Q 参数取 `1 + 17 * resonance`。截止频率乘以 `2^(sum(sourceSample * depth) * cutoffDepthOctavesAtFullScale)`，满幅为 4 个八度，限制在声明范围和可渲染频带内。声像调制对基准声像加各源的加权和，限制到 [−1,1]。 |
| `amplitudeEnvelope`、`modEnvelopes` | 主音量包络作用于低通之后的输出。调制包络对象以启用的槽号命名，例如只启用 ENV 4 时仅有 `modEnvelopes.env4`，对应连线源 `env4`。每条包络随按键起音至峰值、保持峰值、衰减到持续电平，直到松键。`attackSeconds`、`holdSeconds`、`decaySeconds`、`releaseSeconds` 以秒计，`sustain` 为线性电平。任一阶段松键都从当时的电平释放到零。 |

Web Audio 的余弦项、正弦项与归一化选项，以及逐块处理入口见 [MDN PeriodicWave 构造方法](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/createPeriodicWave) 和 [MDN AudioWorkletProcessor.process](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor/process)。

## 重复验收

`sbt test` 运行类型、图编译与 Agent 测试。启动后端后，在 `backend/` 中运行下列命令进行 PostgreSQL + HTTP 验收。脚本会创建带随机后缀的测试账号和音色，宜使用独立测试库。

```powershell
python tests/http_acceptance.py
```

要重复测试“模型先给出越界值，收到诊断后改正”，以 `SYNTH_LLM_BASE_URL=http://127.0.0.1:19191/v1` 和 `SYNTH_LLM_MODEL=protocol-fixture` 启动测试后端，再运行 `python tests/http_acceptance.py --model-port 19191`。脚本自行启停本地兼容协议测试服务。真实模型的自然语言生成质量需用所选模型单独验收。
