# Humming Lab（本地调优平台）

用于哼唱识别算法调优的本地工具，支持：

- 上传 WAV 录音（服务端最多分析前 15 秒）
- 浏览器直接录音（自动导出为 WAV）
- 可视化查看：波形、音高轨迹、分段时间、识别结果
- 人工打标期望结果并计算差异
- 本地持久化，重启后可继续分析

## 快速启动

```powershell
cd tools/humming-lab
npm install
npm run install:all
npm run dev
```

默认地址：

- Web: `http://localhost:5173`
- API: `http://localhost:14310`

## 内网访问（手机调试）

- Web 与 API 默认监听 `0.0.0.0`
- 启动后服务端会打印 LAN 地址（如 `http://192.168.x.x:14310`）

## 数据位置

- 上传录音：`server/uploads/`
- 识别与打标：`server/data/db.json`

## 调参分析脚本

使用网格搜索做可复现实验（而不是仅靠经验）：

```powershell
cd tools/humming-lab
npm run analyze:tuning -- --quick --mode token --top 8 --out reports/tuning-token.json
```

参数说明：

- `--quick`: 使用较小网格，跑得更快
- `--mode token|pitch|pitch-no-rest`:
  - `token`: 完整 token 评分（音高+时值）
  - `pitch`: 只看音高序列（保留休止）
  - `pitch-no-rest`: 只看音高序列（忽略休止）
- `--top N`: 输出前 N 个组合
- `--out <path>`: 输出 JSON 报告文件

## 样本量建议

- `<10`：只能判断方向，不足以下最终结论
- `10-29`：可做小步迭代，仍需继续扩样本
- `30-79`：能形成较稳定调参结论
- `>=80`：可做更细粒度对照实验

## 当前限制

- 识别输入仅支持 `16-bit PCM WAV`（mono/stereo）
- 移动端直接录音受浏览器安全策略影响（非 HTTPS/非 localhost 可能受限）
